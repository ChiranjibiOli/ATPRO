import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { JsonStore } from '../src/store.js';
import { newToken, tokenDigest } from '../src/auth.js';
import { roadShape } from '../src/osrm.js';
import { createTracking } from '../src/tracking.js';
import { sendPush } from '../src/direct.js';

const point = (latitude) => ({ latitude, longitude: 85.32 });
const date = '2030-05-10';
const morning = Date.parse(date + 'T01:15:00Z');
const load = {
  productName: 'Tomatoes',
  category: 'vegetable',
  handling: 'standard',
  quantityKg: 300,
  pickupAddress: 'Bhaktapur',
  marketName: 'Kalimati',
  pickupDate: date,
  pickupTime: '09:00',
  maxTransitHours: 4,
  publishPickup: true,
  openMatching: true,
  pickupCoordinates: point(27.65),
  marketCoordinates: point(27.69),
};
const shift = {
  date,
  startTime: '08:00',
  endTime: '15:00',
  startAddress: 'Banepa',
  startCoordinates: point(27.61),
};
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'atpro-direct-'));
  const store = new JsonStore(join(dir, 'auth.json'));
  const messages = [];
  let now = morning,
    server;
  const tokens = {};
  await store.transaction((db) => {
    for (const [name, role] of Object.entries({
      Sita: 'farmer',
      Rita: 'farmer',
      Hari: 'driver',
      Maya: 'driver',
    })) {
      const id = randomUUID();
      tokens[name] = newToken();
      db.users.push({ name, role, id, email: name + '@example.org' });
      db.sessions.push({
        userId: id,
        tokenHash: tokenDigest(tokens[name]),
        expiresAt: new Date(now + 8 * 3600000).toISOString(),
      });
    }
    return { write: true };
  });
  const close = () => new Promise((resolve) => server.close(resolve));
  async function start() {
    if (server) await close();
    server = createApp({
      store,
      now: () => now,
      pushProvider: async (items) => messages.push(...items),
      matrixProvider: async (pins) => {
        const matrix = (n) => pins.map((_, i) => pins.map((_, j) => (i === j ? 0 : n)));
        return { distancesMeters: matrix(1000), durationsSeconds: matrix(300) };
      },
      routeLine: async (pins) => pins.map((p) => [p.longitude, p.latitude]),
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  }
  await start();
  t.after(async () => {
    await close();
    await rm(dir, { recursive: true, force: true });
  });
  async function api(name, path, status = 200, body, method = body ? 'POST' : 'GET') {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method,
      headers: { Authorization: 'Bearer ' + tokens[name] },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    assert.equal(res.status, status, path + ' ' + JSON.stringify(data));
    return data;
  }
  async function register(name, registrationPlate) {
    return (
      await api(name, 'driver/vehicles', 201, {
        registrationPlate,
        vehicleType: 'truck',
        bodyType: 'covered',
        maximumWeightKg: 500,
      })
    ).vehicle.id;
  }
  const vehicleId = await register('Hari', 'BA 123');
  const rival = await register('Maya', 'BA 456');
  const request = (await api('Sita', 'farmer/requests', 201, load)).request;
  const url = 'farmer/requests/' + request.id;
  return {
    store,
    api,
    url,
    vehicleId,
    rival,
    messages,
    restart: start,
    advance: (ms) => {
      now += ms;
    },
    request,
  };
}
test('an offline driver receives a dated request, sets a shift and manually books a shared route', async (t) => {
  const { api, store, url, vehicleId, rival, messages, restart, advance, request } = await fixture(t);
  const device = 'driver/notifications';
  const token = 'ExpoPushToken[example_device]';
  await api('Sita', device, 403, { token });
  await api('Hari', device, 400, { token: 'invalid' });
  await api('Hari', device, 200, { token });
  const entry = (await api('Sita', url + '/matches')).candidates.find((v) => v.vehicleId === vehicleId);
  assert.equal(entry.driverName, 'Hari');
  assert.equal(entry.canRequest, true);
  assert.equal(entry.shift, null);
  assert.equal(entry.eligible, false);
  assert.doesNotMatch(JSON.stringify(entry), /email|latitude|plate|token/i);
  const action = url + '/direct',
    data = { vehicleId, revision: 1 };
  await api('Rita', action, 404, data);
  await api('Maya', action, 403, data);
  await api('Maya', 'driver/vehicles/' + rival + '/availability', 200, shift);
  const route = 'driver/requests/' + request.id + '/vehicles/' + rival + '/route';
  const stale = (await api('Maya', route, 200, {})).plan;
  const { offer } = await api('Sita', action, 201, data);
  assert.equal(offer.needsShift, true);
  assert.equal(offer.farmerName, 'Sita');
  assert.equal(offer.expiresAt, date + 'T04:15:00.000Z');
  assert.equal((await api('Sita', url)).request.openMatching, false);
  await api('Sita', action, 409, { vehicleId: rival, revision: 2 });
  await api('Sita', url + '/offers', 409, { vehicleId: rival });
  await api('Maya', 'driver/plans/' + stale.planId + '/accept', 409, {});
  await api('Maya', route, 409, {});
  await api('Hari', 'driver/offers/' + offer.id + '/route', 409, {});
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, token);
  assert.equal(messages[0].ttl, 3600);
  assert.match(messages[0].body, /09:00 NPT/);
  assert.match(messages[0].body, /300 kg/);
  assert.doesNotMatch(messages[0].body, /Sita|Hari|Bhaktapur|Kalimati/);
  await restart();
  advance(31 * 60000);
  assert.equal((await api('Hari', 'driver/requests')).latestRequest.id, offer.id);
  assert.equal((await api('Maya', 'driver/offers')).offers.length, 0);
  assert.equal((await api('Hari', 'driver/offers')).offers[0].status, 'proposed');
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, { ...shift, startTime: '11:00' });
  assert.equal((await api('Hari', 'driver/offers')).offers[0].needsShift, true);
  await api('Hari', 'driver/offers/' + offer.id + '/route', 409, {});
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  assert.equal((await api('Hari', 'driver/offers')).offers[0].needsShift, false);
  const other = (
    await api('Rita', 'farmer/requests', 201, {
      ...load,
      quantityKg: 200,
      pickupCoordinates: point(27.67),
      pickupAddress: 'Thimi',
    })
  ).request;
  const { plan } = await api('Hari', 'driver/offers/' + offer.id + '/route', 200, {});
  assert.equal(plan.weightKg, 500);
  assert.equal((await api('Sita', url)).progress, null);
  const { trip } = await api('Hari', 'driver/plans/' + plan.planId + '/accept', 200, {});
  const path = 'driver/trips/' + trip.id;
  const shape = await api('Hari', path + '/shape');
  assert.equal(shape.line.length, 4);
  assert.deepEqual(shape.line[0], [85.32, 27.61]);
  assert.deepEqual(shape.line.at(-1), [85.32, 27.69]);
  await api('Maya', path + '/shape', 404);
  await api('Sita', path + '/shape', 403);
  const post = (name, point, code = 200) => api(name, path + '/location', code, { point });
  await post('Maya', point(27.63), 404);
  await post('Sita', point(27.63), 403);
  await post('Hari', point(91), 400);
  await post('Hari', point(27.63));
  await api('Rita', url, 404);
  const detail = await api('Sita', url);
  assert.equal(detail.offers[0].status, 'accepted');
  assert.equal(detail.progress.driverName, 'Hari');
  assert.deepEqual(detail.progress.location.point, point(27.63));
  assert.doesNotMatch(JSON.stringify(detail), /Rita|Thimi|27\.67|Banepa/);
  assert.doesNotMatch(JSON.stringify(await store.read()), /27\.63/);
  advance(90000);
  assert.equal((await api('Sita', url)).progress.location, null);
  await post('Hari', point(27.64));
  await post('Hari', null);
  assert.equal((await api('Sita', url)).progress.location, null);
  await post('Hari', point(27.64));
  const { stops } = (await api('Hari', path)).trip;
  assert.ok(stops.some((s) => s.requestId === other.id));
  for (const stop of stops) await api('Hari', path + '/pickups/' + stop.requestId + '/confirm', 200, {});
  await api('Hari', path + '/deliver', 200, {});
  assert.equal((await api('Sita', url)).progress.location, null);
  await post('Hari', point(27.66), 409);
  await api('Hari', path + '/shape', 404);
});
test('decline, edit, deadline and sign-out keep the inbox and driver assignment consistent', async (t) => {
  const { api, url, vehicleId, rival, messages, advance } = await fixture(t);
  const action = url + '/direct';
  await api('Hari', 'driver/notifications', 200, { token: 'ExpoPushToken[another_device]' });
  await api('Hari', 'driver/notifications', 200, { token: null });
  const { offer } = await api('Sita', action, 201, { vehicleId, revision: 1 });
  await api('Maya', 'driver/offers/' + offer.id + '/decline', 404, {});
  await api('Hari', 'driver/offers/' + offer.id + '/decline', 200, {});
  assert.equal((await api('Sita', url)).offers[0].status, 'declined');
  assert.equal(messages.length, 0);
  await api('Sita', action, 201, { vehicleId: rival, revision: 2 });
  await api('Sita', url, 200, { ...load, revision: 3, deliveryTime: '09:30' }, 'PATCH');
  assert.equal((await api('Maya', 'driver/offers')).offers[0].status, 'unavailable');
  await api('Hari', 'auth/logout', 200, {});
  await api('Sita', action, 201, { vehicleId, revision: 4 });
  advance(150 * 60000);
  assert.equal((await api('Sita', url)).offers[0].status, 'expired');
  assert.equal(messages.length, 0);
});
test('no shift does not bypass capacity, handling or required pins', async (t) => {
  const { api, vehicleId } = await fixture(t);
  for (const change of [{ quantityKg: 501 }, { handling: 'chilled' }, { pickupCoordinates: null }]) {
    const { request } = await api('Sita', 'farmer/requests', 201, { ...load, ...change });
    await api('Sita', 'farmer/requests/' + request.id + '/direct', 409, { revision: 1, vehicleId });
  }
});
test('location is restricted to the Nepal trip day', () => {
  const t = createTracking(),
    db = { trips: [{ id: 'trip', driverId: 'driver', pickupDate: date, status: 'accepted' }] };
  const update = (now) => t.update(db, 'driver', 'trip', { point: point(27) }, now);
  assert.equal(update(morning - 7 * 3600000 - 1).status, 409);
  assert.equal(update(morning - 7 * 3600000).status, 200);
  t.clear('trip');
});
test('OSRM uses the saved order and rejects malformed geometry, Expo errors surface to the sender', async () => {
  const coords = [
    [85.32, 27.61],
    [85.32, 27.69],
  ];
  async function line(coordinates) {
    return roadShape([point(27.61), point(27.69)], {
      fetchImpl: async (url) => {
        assert.match(url, /route\/v1\/driving\/85.32,27.61;85.32,27.69/);
        return Response.json({ code: 'Ok', routes: [{ geometry: { coordinates } }] });
      },
    });
  }
  assert.deepEqual(await line(coords), coords);
  await assert.rejects(() =>
    line([
      [0, 500],
      [0, 0],
    ]),
  );
  await assert.rejects(() => sendPush([{}], async () => Response.json({ data: [{ status: 'error' }] })));
});
