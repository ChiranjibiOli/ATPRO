import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { JsonStore } from '../src/store.js';
import { newToken, tokenDigest, passwordHash } from '../src/auth.js';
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
  maxTruckKg:50000,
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
async function fixture(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'atpro-direct-'));
  const store = new JsonStore(join(dir, 'auth.json'));
  const messages = [];
  let now = morning,
    server;
  const tokens = {};
  await store.transaction((db) => {
    for (const [name, role] of Object.entries({
      Admin: 'admin',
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
      strict: false,
      store,
      ...options,
      now: () => now,
      pushProvider: async (items) => messages.push(...items),
      matrixProvider: options.matrixProvider ?? (async (pins) => {
        const matrix = (n) => pins.map((_, i) => pins.map((_, j) => (i === j ? 0 : n)));
        return { distancesMeters: matrix(1000), durationsSeconds: matrix(300) };
      }),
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
    // Older lifecycle cases depart at the configured pin with a simulated device fix.
    if(path.endsWith('/start') && body && !('timestamp' in body))
      body={...api.fix(body.point??shift.startCoordinates),...body};
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method,
      headers: { Authorization: 'Bearer ' + tokens[name] },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (Array.isArray(status)) {
      assert.ok(status.includes(res.status), path + ' ' + JSON.stringify(data));
      return {...data,httpStatus:res.status};
    }
    assert.equal(res.status, status, path + ' ' + JSON.stringify(data));
    return data;
  }
  // Simulate a device at the requested pin using the running API and fixture clock.
  api.fix=(point,overrides={})=>({point,accuracy:6,timestamp:now,...overrides});
  api.driveTo=async(name,path)=>{
    const [base,requestId]=path.split('/pickups/');
    const {trip}=await api(name,base);
    const target=requestId?trip.stops.find(s=>s.requestId===requestId).point:trip.marketPoint;
    await api(name,base+'/location',200,api.fix(target));
  };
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
  assert.equal(entry.plate, 'BA 123');
  assert.doesNotMatch(JSON.stringify(entry), /email|latitude|password|document|token/i);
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
  const post = (name, point, code = 200) => api(name, path + '/location', code, api.fix(point));
  await post('Maya', point(27.63), 404);
  await post('Sita', point(27.63), 403);
  await post('Hari', point(27.63), 409);
  assert.equal((await api('Sita', url)).progress.estimatedAt, undefined);
  const start = { revision: 1, rate: 30, fullLoad: 1000, loadMinutes: 5 };
  await api('Hari', path + '/start', 409, start);
  advance(89 * 60000);
  await api('Maya', path + '/start', 404, start);
  await api('Hari', path + '/start', 200, start);
  await api('Hari', path + '/start', 409, start);
  assert.ok((await api('Sita', url)).progress.estimatedAt);
  assert.match((await api('Sita', 'auth/notifications')).events[0].body, /Pickup .* NPT/);
  await post('Hari', point(91), 400);
  await post('Hari', point(27.63));
  await api('Rita', url, 404);
  await api('Maya', 'admin/rides', 403);
  const active = (await api('Admin', 'admin/rides')).trips;
  assert.equal(active.length, 1);
  assert.deepEqual(active[0].location.point, point(27.63));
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
  for (const stop of stops) {
    const base = path + '/pickups/' + stop.requestId;
    await api('Hari', base + '/confirm', 409, {});
    await api.driveTo('Hari', base);
    await api('Hari', base + '/arrive', 200, {});
    await api('Hari', base + '/confirm', 409, { actualKg: stop.weightKg + 1 });
    await api('Hari', base + '/confirm', 200, { actualKg: stop.weightKg });
  }
  const loaded = (await api('Hari', path)).trip;
  assert.equal(loaded.loadedKg, 500);
  assert.equal(loaded.cost, 5000);
  assert.equal(
    loaded.stops.reduce((s, a) => s + a.share, 0),
    5000,
  );
  assert.equal(
    loaded.stops[0].share,
    loaded.stops[0].weightKg * 10,
  );
  await api.driveTo('Hari', path);
  await api('Hari', path + '/deliver', 200, {});
  assert.equal((await api('Sita', url)).progress.location, null);
  assert.equal((await api('Admin', 'admin/rides')).trips.length, 0);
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
    db = { trips: [{ id: 'trip', driverId: 'driver', pickupDate: date, status: 'in_transit' }] };
  const update = (now) => t.update(db, 'driver', 'trip', { point: point(27), accuracy:5,timestamp:now }, now);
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

test('switching the selected driver invalidates a pending invitation and its route preview', async (t) => {
  const { api, url, vehicleId, rival } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const { offer } = await api('Sita', url + '/direct', 201, { vehicleId, revision: 1 });
  const { plan } = await api('Hari', 'driver/offers/' + offer.id + '/route', 200, {});
  const withdraw = { revision: 2, offerId: offer.id };
  await api('Rita', url + '/direct/withdraw', 404, withdraw);
  await api('Sita', url + '/direct/withdraw', 200, withdraw);
  await api('Sita', url + '/direct/withdraw', 409, withdraw);
  await api('Hari', 'driver/plans/' + plan.planId + '/accept', 409, {});
  const { offer: next } = await api('Sita', url + '/direct', 201, { vehicleId: rival, revision: 3 });
  assert.equal(next.driverName, 'Maya');
  assert.equal((await api('Hari', 'driver/offers')).offers[0].status, 'withdrawn');
});

test('only the owner can accept a driver proposal, booking exactly the chosen load', async (t) => {
  const { api, url, vehicleId, request, advance, messages } = await fixture(t);
  await api('Sita', 'auth/notifications', 200, { token: 'ExpoPushToken[example_farmer]' });
  await api('Sita', url, 200, { ...load, revision: 1, openMatching: false, allowProposals: true }, 'PATCH');
  await api('Rita', 'farmer/requests', 201, { ...load, quantityKg: 50 });
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const path = 'driver/requests/' + request.id;
  await api('Hari', path + '/vehicles/' + vehicleId + '/route', 409, {});
  const offer = { vehicleId, revision: 2 };
  const { id } = await api('Hari', path + '/propose', 201, offer);
  await api('Hari', path + '/propose', 409, offer);
  assert.equal((await api('Sita', url)).proposals[0].id, id);
  assert.equal((await api('Sita', 'auth/notifications')).events[0].data.id, request.id);
  assert.equal(messages[0].to, 'ExpoPushToken[example_farmer]');
  assert.deepEqual((await api('Rita', 'auth/notifications')).events.map(n=>n.title), ['Pickup posted']);
  const approve = 'farmer/proposals/' + id + '/accept';
  await api('Hari', approve, 403, {});
  await api('Rita', approve, 404, {});
  await api('Sita', approve, 200, {});
  await api('Sita', approve, 409, {});
  const [trip] = (await api('Hari', 'driver/trips')).trips;
  assert.equal(trip.stops.length, 1);
  assert.equal(trip.stops[0].requestId, request.id);
  assert.equal(trip.estimatedDelivery, undefined);
  assert.equal((await api('Hari', 'auth/notifications')).events[0].title, 'Pickup approved');
  advance(7200000);
  const base = 'driver/trips/' + trip.id;
  await api('Hari', base + '/start', 200, {
    revision: trip.revision,
    rate: 20,
    fullLoad: 500,
    loadMinutes: 5,
    point: point(27.601),
  });
  const a = base + '/pickups/' + request.id;
  assert.equal((await api('Sita', url)).progress.share, 5000);
  await api.driveTo('Hari', a);
  await api('Hari', a + '/arrive', 200, {});
  await api('Hari', a + '/confirm', 200, { actualKg: 290 });
  assert.equal((await api('Sita', url)).progress.share, 5000);
  assert.equal((await api('Hari', base)).trip.loadedKg, 290);
});
test('a declined proposal cannot be accepted and a changed post voids old offers', async (t) => {
  const { api, url, vehicleId, request } = await fixture(t);
  const body = { ...load, revision: 1, openMatching: false, allowProposals: true };
  await api('Sita', url, 200, body, 'PATCH');
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const send = () =>
    api('Hari', 'driver/requests/' + request.id + '/propose', 201, { vehicleId, revision: 2 });
  const { id } = await send();
  await api('Sita', 'farmer/proposals/' + id + '/decline', 200, {});
  await api('Sita', 'farmer/proposals/' + id + '/accept', 409, {});
  const another = await send();
  await api('Sita', url, 200, { ...body, revision: 2, pickupTime: '10:00' }, 'PATCH');
  assert.equal((await api('Sita', url)).proposals.length, 0);
  await api('Sita', 'farmer/proposals/' + another.id + '/accept', 409, {});
  assert.equal((await api('Hari', 'driver/trips')).trips.length, 0);
});
test('a missed pre-departure window releases only that farmer when rescheduled', async (t) => {
  const { api, url, vehicleId, request, advance } = await fixture(t);
  const later = await api('Rita', 'farmer/requests', 201, { ...load, pickupTime: '10:15', quantityKg: 100 });
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const { plan } = await api(
    'Hari',
    'driver/requests/' + request.id + '/vehicles/' + vehicleId + '/route',
    200,
    {},
  );
  assert.equal(plan.stops.length, 2);
  const { trip } = await api('Hari', 'driver/plans/' + plan.planId + '/accept', 200, {});
  const change = { ...load, revision: 2, pickupDate: '2030-05-11', deliveryTime: '13:00' };
  await api('Sita', url, 409, change, 'PATCH');
  advance(181 * 60000);
  assert.equal((await api('Sita', url)).request.canReschedule, true);
  const result = await api('Sita', url, 200, change, 'PATCH');
  assert.equal(result.request.status, 'pending');
  assert.equal((await api('Sita', url)).progress, null);
  const remaining = (await api('Hari', 'driver/trips/' + trip.id)).trip;
  assert.equal(remaining.stops.length, 1);
  assert.equal(remaining.stops[0].requestId, later.request.id);
  assert.equal(remaining.remainingKg, 400);
  advance(14*60000);
  await api('Hari', 'driver/trips/' + trip.id + '/start', 200, {
    revision: remaining.revision,
    rate: 10,
    fullLoad: 0,
    loadMinutes: 5,
  });
});
test('strict mode requires SMS and independent document review, including each new vehicle', async (t) => {
  const options = {
    strict: false,
    sms: async (phone, code, sid) =>
      code === undefined ? 'test-' + phone : code === '345678' && sid === 'test-' + phone,
  };
  const { api, url, vehicleId, restart } = await fixture(t, options);
  options.strict = true;
  await restart();
  const review = 'admin/reviews',
    identity = 'auth/identity';
  await api('Sita', review, 403);
  await api('Admin', identity, 403);
  await api('Sita', 'farmer/requests', 403, load);
  await api('Sita', identity + '/submit', 403, { district: 'Surkhet' });
  async function verify(name, phone) {
    await api(name, identity + '/send', 200, { phone });
    await api(name, identity + '/confirm', 400, { code: '000000' });
    await api(name, identity + '/confirm', 200, { code: '345678' });
    await api(name, identity + '/submit', 200, { district: 'Surkhet' });
    const {
      reviews: [u],
    } = await api('Admin', review);
    assert.equal(u.name, name);
    assert.ok(!u.phone.includes(phone));
    if (name === 'Hari') assert.equal(u.vehicles[0].plate, 'BA 123');
    assert.equal((await api(name, identity)).verified, false);
    const approval = { id: u.id, decision: 'approved' };
    await api(name, review, 403, { ...approval, checked: true });
    await api('Admin', review, 400, approval);
    await api('Admin', review, 200, { ...approval, checked: true });
    assert.equal((await api(name, identity)).verified, true);
  }
  await verify('Sita', '9800000001');
  await api('Sita', url + '/direct', 409, { vehicleId, revision: 1 });
  await api('Hari', identity + '/send', 429, { phone: '9800000001' });
  await verify('Hari', '9800000002');
  const { vehicle } = await api('Hari', 'driver/vehicles', 201, {
    registrationPlate: 'BA 890',
    vehicleType: 'truck',
    bodyType: 'covered',
    maximumWeightKg: 900,
    rate: 45,
    fullLoad: 2000,
  });
  assert.equal((await api('Hari', identity)).newVehicle, true);
  await api('Sita', url + '/direct', 409, { vehicleId: vehicle.id, revision: 1 });
  const { offer } = await api('Sita', url + '/direct', 201, { vehicleId, revision: 1 });
  assert.equal(offer.farmerVerified, true);
});
test('test mode allows bookings without granting a verified badge for paperwork alone', async (t) => {
  const { api, url, vehicleId } = await fixture(t, { strict: false });
  await api('Sita', 'auth/identity/submit', 200, { district: 'Kathmandu' });
  const {
    reviews: [u],
  } = await api('Admin', 'admin/reviews');
  await api('Admin', 'admin/reviews', 200, { id: u.id, decision: 'approved', checked: true });
  assert.equal((await api('Sita', 'auth/identity')).verified, false);
  assert.equal(
    (await api('Sita', url + '/direct', 201, { vehicleId, revision: 1 })).offer.farmerVerified,
    false,
  );
});

test('the server prices each kg and ignores old and substituted driver prices', async (t) => {
  const { api, url, vehicleId, request, advance } = await fixture(t);
  const path = 'driver/vehicles/' + vehicleId;
  const prices = { rate: 42.75, fullLoad: 975.5 };
  await api('Hari', path + '/prices', 404, prices);
  const entry=(await api('Sita',url+'/matches')).candidates.find(v=>v.vehicleId===vehicleId);
  assert.equal(entry.perKg,10);
  assert.equal(entry.fullLoad,5000);
  assert.equal(entry.rate,undefined);
  await api('Hari', path + '/availability', 200, shift);
  const { plan } = await api(
    'Hari',
    'driver/requests/' + request.id + '/vehicles/' + vehicleId + '/route',
    200,
    {},
  );
  const { trip } = await api('Hari', 'driver/plans/' + plan.planId + '/accept', 200, {});
  advance(7200000);
  const start = 'driver/trips/' + trip.id + '/start';
  await api('Hari', start, 200, {revision:1,...prices,perKg:42,loadMinutes:5});
  assert.equal((await api('Sita',url)).progress.share,5000);
});

test('pooling quotes, cancellation and history stay consistent across accounts and restarts', async (t) => {
  const {api,store,url,vehicleId,request,advance,restart}=await fixture(t);
  const vehicle='driver/vehicles/'+vehicleId;
  await api('Hari',vehicle+'/availability',200,shift);
  const route=id=>'driver/requests/'+id+'/vehicles/'+vehicleId+'/route';
  const accept=p=>api('Hari','driver/plans/'+p.planId+'/accept',200,{});
  const first=(await api('Hari',route(request.id),200,{})).plan;
  assert.equal(first.fare.total,5000);
  const trip=(await accept(first)).trip;
  const path='driver/trips/'+trip.id;
  const other=(await api('Rita','farmer/requests',201,{...load,quantityKg:200,pickupAddress:'Thimi',pickupCoordinates:point(27.67)})).request;
  const otherUrl='farmer/requests/'+other.id;
  const m=(await api('Hari','driver/requests')).requests.find(r=>r.id===other.id).matches[0];
  assert.equal(m.extendingTripId,trip.id);
  const plan=(await api('Hari',route(other.id),200,{})).plan;
  assert.equal(plan.farmerCount,2);
  assert.equal(plan.fare.total,5000);
  assert.equal(plan.plannedLoadMinutes,5);
  assert.equal(plan.stops.reduce((sum,a)=>sum+a.quote.share,0),5000);
  assert.equal((await accept(plan)).trip.id,trip.id);
  const details=await api('Sita',url);
  assert.equal(details.progress.plannedShare.share,plan.stops.find(s=>s.id===request.id).quote.share);
  assert.equal(details.progress.estimatedAt,undefined);
  assert.equal(details.request.canCancel,true);
  assert.doesNotMatch(JSON.stringify(details),/Rita|Thimi/);
  await api('Sita',url+'/archive',409,{revision:2});
  await api('Rita',url+'/cancel',404,{revision:2});
  await api('Sita',url+'/cancel',409,{revision:1});
  const cancelled=(await api('Sita',url+'/cancel',200,{revision:2})).request;
  assert.equal(cancelled.status,'cancelled');
  const remaining=(await api('Hari',path)).trip;
  assert.equal(remaining.weightKg,200);
  assert.equal(remaining.remainingKg,300);
  assert.equal(remaining.stops.length,1);
  assert.equal(remaining.needsReplan,true);
  assert.equal(remaining.plannedFare.total,5000);
  assert.equal((await api('Rita',otherUrl)).progress.plannedShare.share,5000);
  assert.equal((await api('Hari','auth/notifications')).events[0].title,'Pickup cancelled');
  assert.equal((await api('Sita','auth/notifications')).history[0].status,'cancelled');
  assert.equal((await api('Rita','auth/notifications')).history.length,0);
  await api('Sita',url+'/archive',200,{revision:cancelled.revision});
  assert.equal((await api('Sita','farmer/requests')).requests.some(r=>r.id===request.id),false);
  assert.equal((await api('Sita','auth/notifications')).history.length,0);
  assert.equal((await api('Admin','admin/requests')).requests.find(r=>r.id===request.id).status,'cancelled');
  const next=(await api('Sita','farmer/requests',201,{...load,quantityKg:150,openMatching:false,allowProposals:true})).request;
  const candidate=(await api('Hari','driver/requests')).requests.find(r=>r.id===next.id).matches[0];
  assert.equal(candidate.extendingTripId,trip.id);
  assert.equal(candidate.canPropose,true);
  const bid=(await api('Hari','driver/requests/'+next.id+'/propose',201,{vehicleId,revision:1})).id;
  const nextUrl='farmer/requests/'+next.id;
  assert.ok((await api('Sita',nextUrl)).proposals[0].quote.share>0);
  await api('Sita','farmer/proposals/'+bid+'/accept',200,{});
  const updated=(await api('Hari',path)).trip;
  assert.equal(updated.weightKg,350);
  assert.equal(updated.farmerCount,2);
  assert.equal(updated.needsReplan,false);
  advance(7200000);
  await api('Hari',path+'/start',200,{revision:updated.revision,rate:30,fullLoad:1000,loadMinutes:5});
  await api('Rita',otherUrl+'/cancel',409,{revision:2});
  assert.equal((await api('Rita',otherUrl)).request.canCancel,false);
  for(const stop of (await api('Hari',path)).trip.stops){
    const pickup=path+'/pickups/'+stop.requestId;
    await api.driveTo('Hari', pickup);
    await api('Hari',pickup+'/arrive',200,{});
    await api('Hari',pickup+'/confirm',200,{actualKg:stop.weightKg});
  }
  await api.driveTo('Hari', path);
  await api('Hari',path+'/deliver',200,{});
  // History comes from the requests, not the bounded notifications list.
  await store.transaction(db=>{db.notifications=[];return {write:true};});
  await restart();
  const receipt=(await api('Rita','auth/notifications')).history[0];
  assert.equal(receipt.status,'delivered');
  assert.equal(receipt.id,other.id);
  const delivered=(await api('Rita',otherUrl)).request;
  assert.ok(receipt.fare>0);
  await api('Rita',otherUrl+'/archive',200,{revision:delivered.revision});
  assert.equal((await api('Rita','auth/notifications')).history.length,0);
  assert.equal((await api('Admin','admin/requests')).requests.find(r=>r.id===other.id).status,'delivered');
});

const usersPath = 'admin/users';
const resetPath = 'admin/test-data/reset';
async function managed(t, options = { strict: false }) {
  const env = await fixture(t, options);
  const { api, store } = env;
  const ids = Object.fromEntries((await store.read()).users.map((u) => [u.name, u.id]));
  const urlFor = (n) => usersPath + '/' + ids[n];
  const detail = (n) => api('Admin', urlFor(n));
  async function act(n, action, expected = 200, body = {}) {
    const { version } = await detail(n);
    return api('Admin', urlFor(n) + '/' + action, expected, { version, confirm: ids[n], ...body });
  }
  const erase = (n, kind, id, expected = 200) => act(n, 'records/remove', expected, { kind, id });
  async function reset(mode, expected = 200, confirm = 'RESET', version) {
    return api('Admin', resetPath, expected, {
      mode,
      confirm,
      version: version ?? (await api('Admin', resetPath)).version,
    });
  }
  async function book() {
    await api('Hari', 'driver/vehicles/' + env.vehicleId + '/availability', 200, shift);
    const other = (
      await api('Rita', 'farmer/requests', 201, {
        ...load,
        quantityKg: 200,
        pickupAddress: 'Thimi',
        pickupCoordinates: point(27.67),
      })
    ).request;
    const { plan } = await api(
      'Hari',
      'driver/requests/' + env.request.id + '/vehicles/' + env.vehicleId + '/route',
      200,
      {},
    );
    const { trip } = await api('Hari', 'driver/plans/' + plan.planId + '/accept', 200, {});
    assert.equal(plan.stops.length, 2);
    return { other, trip, path: 'driver/trips/' + trip.id };
  }
  async function start(path) {
    env.advance(7200000);
    await api('Hari', path + '/start', 200, { revision: 1, rate: 30, fullLoad: 1000, loadMinutes: 5 });
  }
  async function complete(path) {
    for (const a of (await api('Hari', path)).trip.stops) {
      const pickup = path + '/pickups/' + a.requestId;
      await api.driveTo('Hari', pickup);
      await api('Hari', pickup + '/arrive', 200, {});
      await api('Hari', pickup + '/confirm', 200, { actualKg: a.weightKg });
    }
    await api.driveTo('Hari', path);
    await api('Hari', path + '/deliver', 200, {});
  }
  return { ...env, ids, urlFor, detail, act, erase, reset, book, start, complete };
}

test('admin directory shows separate farmer and driver activity, with masked identity and no secrets', async (t) => {
  const { api, store, detail, ids, urlFor, request, vehicleId } = await managed(t);
  await store.transaction((db) => {
    Object.assign(
      db.users.find((u) => u.id === ids.Sita),
      {
        phoneVerifiedAt: '2030-01-01',
        phone: '9800000001',
        passwordHash: 'private',
        passwordSalt: 'secret',
        review: { status: 'approved', district: 'Surkhet', vehicleIds: [] },
      },
    );
    return { write: true };
  });
  await api('none', usersPath, 401);
  for (const role of ['Sita', 'Hari']) {
    await api(role, usersPath, 403);
    await api(role, urlFor('Sita'), 403);
    await api(role, urlFor('Sita') + '/remove', 403, { confirm: ids.Sita });
    await api(role, resetPath, 403, { confirm: 'RESET', mode: 'accounts' });
  }
  await api('Admin', urlFor('Admin'), 404);
  await api('Admin', urlFor('Admin') + '/remove', 404, { confirm: ids.Admin });
  const directory = await api('Admin', usersPath);
  assert.equal(directory.users.length, 4);
  assert.ok(directory.users.every((u) => u.role !== 'admin'));
  assert.equal(directory.users.find((u) => u.id === ids.Sita).verified, true);
  const sita = await detail('Sita');
  assert.doesNotMatch(
    JSON.stringify([sita, directory]),
    /9800000001|password|tokenHash|pushToken|latitude|longitude|challenge|private|secret/,
  );
  assert.equal(sita.groups.requests[0].id, request.id);
  assert.equal(sita.groups.vehicles.length, 0);
  assert.equal((await detail('Hari')).groups.vehicles[0].id, vehicleId);
  await api('Admin', urlFor('Sita') + '/remove', 400, {});
  await api('Admin', urlFor('Sita') + '/remove', 409, { confirm: ids.Sita, version: 'stale' });
  await api('Admin', urlFor('Sita') + '/clear', 400, { confirm: ids.Rita, version: sita.version });
  await api('Admin', urlFor('Hari') + '/remove', 405);
  await api('Admin', urlFor('Hari') + '/records/remove', 400, {
    confirm: ids.Hari,
    version: (await detail('Hari')).version,
    kind: 'sessions',
    id: ids.Sita,
  });
});

test('deleting individual work respects owner boundaries, linked offers, shifts and notices', async (t) => {
  const { api, store, erase, detail, vehicleId, rival, url, request } = await managed(t);
  await erase('Rita', 'requests', request.id, 404);
  await erase('Hari', 'vehicles', rival, 404);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const { id } = await api('Hari', 'driver/requests/' + request.id + '/propose', 201, {
    revision: 1,
    vehicleId,
  });
  assert.equal((await detail('Sita')).groups.proposals[0].id, id);
  assert.equal((await detail('Hari')).groups.proposals[0].id, id);
  const alert = (await detail('Sita')).groups.notifications[0];
  await erase('Rita', 'notifications', alert.id, 404);
  await erase('Sita', 'notifications', alert.id);
  await erase('Hari', 'proposals', id);
  await api('Sita', 'farmer/proposals/' + id + '/accept', 404, {});
  const { offer } = await api('Sita', url + '/direct', 201, { revision: 1, vehicleId });
  await erase('Hari', 'offers', offer.id);
  assert.equal((await api('Sita', url)).offers.length, 0);
  const slot = (await detail('Hari')).groups.schedules[0].id;
  await erase('Hari', 'schedules', slot);
  assert.equal((await api('Hari', 'driver/availability')).availability.length, 0);
  await erase('Hari', 'vehicles', vehicleId);
  assert.equal((await api('Hari', 'driver/vehicles')).vehicles.length, 0);
  await erase('Sita', 'requests', request.id);
  assert.equal((await store.read()).requests.length, 0);
  assert.equal((await api('Admin', 'admin/requests')).requests.length, 0);
  assert.equal((await api('Maya', 'driver/vehicles')).vehicles[0].id, rival);
});

test('removing one booked farmer releases capacity without losing another farmer or resending old alerts', async (t) => {
  const { api, store, act, book, request, ids, detail, erase, messages } = await managed(t);
  const { path, other } = await book();
  await erase('Hari', 'schedules', (await detail('Hari')).groups.schedules[0].id, 409);
  await api('Rita', 'auth/notifications', 200, { token: 'ExpoPushToken[still_booked]' });
  await act('Sita', 'remove');
  await api('Sita', 'auth/me', 401);
  const trip = (await api('Hari', path)).trip;
  assert.equal(trip.weightKg, 200);
  assert.equal(trip.remainingKg, 300);
  assert.equal(trip.stops[0].requestId, other.id);
  assert.equal(trip.stops[0].sequence, 1);
  assert.equal(trip.needsReplan, true);
  assert.equal((await api('Rita', 'farmer/requests/' + other.id)).request.status, 'assigned');
  assert.equal((await api('Hari', 'auth/notifications')).events[0].title, 'Pickup removed');
  assert.equal((await api('Rita', 'auth/notifications')).events[0].title, 'Route changed');
  assert.equal(messages.filter((m) => m.title === 'Booking confirmed').length, 0);
  const stored = JSON.stringify(await store.read());
  assert.ok(!stored.includes(ids.Sita) && !stored.includes(request.id));
  await act('Hari', 'clear');
  assert.equal((await detail('Hari')).groups.vehicles.length, 1);
  assert.equal((await detail('Hari')).groups.schedules.length, 0);
  assert.equal((await api('Rita', 'farmer/requests/' + other.id)).request.status, 'pending');
  await api('Hari', 'auth/me', 401);
});

test('active trip, its accounts and its vehicle are protected and completed farmer fares survive driver deletion', async (t) => {
  const { api, erase, act, start, book, complete, vehicleId, url, store, ids, request, detail } =
    await managed(t);
  const { trip, path } = await book();
  await start(path);
  await act('Hari', 'remove', 409);
  await act('Sita', 'clear', 409);
  assert.equal((await detail('Hari')).groups.trips[0].canDelete, false);
  await erase('Hari', 'trips', trip.id, 409);
  await erase('Hari', 'vehicles', vehicleId, 409);
  await erase('Sita', 'requests', request.id, 409);
  await complete(path);
  const total = (await api('Sita', url)).progress.share;
  await act('Hari', 'remove');
  const db = await store.read();
  assert.equal(db.trips.length, 0);
  assert.equal(db.tripAssignments.length, 0);
  assert.ok(!db.sessions.some((s) => s.userId === ids.Hari));
  assert.equal((await api('Sita', 'auth/notifications')).history[0].fare, total);
  assert.equal((await api('Sita', url)).progress.share, total);
  assert.equal((await api('Sita', url)).request.status, 'delivered');
});

test('deleting one completed pickup leaves the other delivery and fare intact', async (t) => {
  const { api, book, erase, start, complete, request } = await managed(t);
  const { path, other, trip } = await book();
  await start(path);
  await complete(path);
  const url = 'farmer/requests/' + other.id;
  const fare = (await api('Rita', url)).progress.share;
  await erase('Sita', 'requests', request.id);
  const result = (await api('Hari', path)).trip;
  assert.equal(result.stops.length, 1);
  assert.equal(result.stops[0].share, fare);
  assert.equal(result.cost, fare);
  assert.equal((await api('Sita', 'auth/notifications')).history.length, 0);
  await erase('Hari', 'trips', trip.id);
  assert.equal((await api('Rita', url)).progress.share, fare);
});

test('bulk demo reset checks preview, protects admin sessions and stores a private backup', async (t) => {
  const { api, reset, store, book, start, ids, detail, vehicleId, restart } = await managed(t);
  const password = newToken(),
    { hash, salt } = await passwordHash(password);
  await store.transaction((db) => {
    Object.assign(
      db.users.find((u) => u.id === ids.Admin),
      {
        email: 'admin@example.org',
        passwordHash: hash,
        passwordSalt: salt,
      },
    );
    return { write: true };
  });
  const preview = await api('Admin', resetPath);
  assert.equal(preview.allowed, true);
  await reset('activity', 400, '');
  await reset('other', 400);
  const { path } = await book();
  await reset('activity', 409, 'RESET', preview.version);
  await start(path);
  await reset('activity', 400);
  const { readFile, stat } = await import('node:fs/promises');
  const backup = store.path + '.before-reset.bak';
  await assert.rejects(readFile(backup), { code: 'ENOENT' });
  const result = await reset('activity', 200, 'RESET RIDES');
  assert.equal(result.counts.active, 0);
  await reset('activity', 409);
  const data = JSON.parse(await readFile(backup, 'utf8'));
  assert.equal(data.sessions.length, 0);
  assert.equal(data.trips[0].status, 'in_transit');
  assert.equal((await stat(backup)).mode & 0o777, 0o600);
  assert.equal((await detail('Hari')).groups.vehicles[0].id, vehicleId);
  assert.equal((await detail('Sita')).groups.requests.length, 0);
  await api('Rita', 'auth/me', 401);
  await reset('accounts');
  await restart();
  assert.deepEqual(
    (await store.read()).users.map((u) => u.id),
    [ids.Admin],
  );
  assert.equal((await api('Admin', usersPath)).users.length, 0);
  assert.equal((await api('Admin', 'admin/requests')).summary.vehicles, 0);
  assert.equal((await api('Admin', 'auth/me')).user.id, ids.Admin);
  const login = await api('none', 'auth/login', 200, { role: 'admin', email: 'admin@example.org', password });
  assert.equal(login.user.id, ids.Admin);
});

test('strict mode rejects bulk reset and a failed backup aborts the demo reset', async (t) => {
  const options = { strict: false };
  const { api, reset, store, restart } = await managed(t, options);
  options.strict = true;
  await restart();
  assert.equal((await api('Admin', resetPath)).allowed, false);
  await reset('accounts', 403);
  options.strict = false;
  await restart();
  const { mkdir } = await import('node:fs/promises');
  await mkdir(store.path + '.before-reset.bak');
  t.mock.method(console, 'error', () => {});
  await reset('activity', 503);
  assert.equal((await store.read()).requests.length, 1);
});
test('approved vehicle receives one public pickup alert per post, even before setting a shift', async (t) => {
  const { api, vehicleId, store, messages } = await fixture(t, { strict: false });
  await api('Hari', 'driver/vehicles', 201, {
    registrationPlate: 'BA 999',
    vehicleType: 'truck',
    bodyType: 'covered',
    maximumWeightKg: 700,
  });
  await api('Hari', 'auth/identity/submit', 200, { district: 'Bhaktapur' });
  const {
    reviews: [review],
  } = await api('Admin', 'admin/reviews');
  await api('Admin', 'admin/reviews', 200, { id: review.id, decision: 'approved', checked: true });
  await api('Hari', 'auth/notifications', 200, { token: 'ExpoPushToken[test_device]' });
  const post = async (change) => (await api('Rita', 'farmer/requests', 201, { ...load, ...change })).request;
  const events = async (who) =>
    (await api(who, 'auth/notifications')).events.filter((e) => e.data.screen === 'pickup');
  await post({ openMatching: false });
  await post({ handling: 'chilled' });
  await post({ quantityKg: 701 });
  assert.equal((await events('Hari')).length, 0);
  const r = await post({ openMatching: false, allowProposals: true });
  assert.equal((await events('Maya')).length, 0);
  const alerts = await events('Hari');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].data.id, r.id);
  assert.match(alerts[0].body, /Tomatoes/);
  assert.equal(messages.filter((m) => m.data.id === r.id).length, 1);
  assert.ok(!messages[0].body.includes(r.pickupAddress));
  const path = 'driver/requests/nearby';
  const origin = point(27.689123);
  await api('Sita', path, 403, { origin });
  await api('Hari', path, 400, { origin: { latitude: 99, longitude: 80 } });
  const nearby = await api('Hari', path, 200, { origin });
  const seen = nearby.requests.find((x) => x.id === r.id);
  assert.equal(seen.distanceSource, 'gps');
  assert.equal(seen.distanceToPickup, 4400);
  assert.ok(!JSON.stringify(nearby).includes('latitude'));
  assert.ok(!JSON.stringify(await store.read()).includes('27.689123'));
  assert.equal(
    (await api('Maya', path, 200, { origin })).requests.find((x) => x.id === r.id).distanceToPickup,
    undefined,
  );
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const scheduled = (await api('Hari', 'driver/requests')).requests.find((x) => x.id === r.id);
  assert.equal(scheduled.distanceSource, 'shift');
  assert.equal(scheduled.matches[0].canPropose, true);
  const bid = await api('Hari', 'driver/requests/' + r.id + '/propose', 201, { revision: 1, vehicleId });
  assert.ok((await api('Rita', 'auth/notifications')).events.some((e) => e.data.offerId === bid.id));
  await api('Rita', 'farmer/proposals/' + bid.id + '/accept', 200, {});
  assert.equal((await events('Hari')).length, 0);
  const old = await post({ pickupCoordinates: null, quantityKg: 100 });
  const [notice] = await events('Hari');
  assert.equal(notice.data.id, old.id);
  assert.match(notice.body, /Waiting for pickup/);
  await api('Rita', 'farmer/requests/' + old.id + '/pins', 200,
    { revision: 1, pickupCoordinates: point(27.66) });
  assert.deepEqual((await events('Hari')).map(e => e.title), ['Map pins added']);
});

test('shared route honors the visible selection and requires two authorized pickups', async (t) => {
  const { api, vehicleId, request } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const route = 'driver/requests/' + request.id + '/vehicles/' + vehicleId + '/route';
  const post = async (more) =>
    (
      await api('Rita', 'farmer/requests', 201, {
        ...load,
        quantityKg: 90,
        pickupCoordinates: point(27.66),
        ...more,
      })
    ).request.id;
  const pending = await post({ openMatching: false, allowProposals: true });
  const hidden = await post({ productName: 'Apples' });
  const second = await post({ quantityKg: 100, pickupCoordinates: point(27.67) });
  await api('Hari', route, 400, { include: [hidden] });
  await api('Hari', route, 409, { include: [request.id, pending] });
  const { plan } = await api('Hari', route, 200, { include: [request.id, pending, second] });
  assert.equal(plan.farmerCount, 2);
  assert.deepEqual(new Set(plan.stops.map((a) => a.id)), new Set([request.id, second]));
  await api('Hari', 'driver/plans/' + plan.planId + '/accept', 200, {});
  for (const id of [pending, hidden])
    assert.equal((await api('Rita', 'farmer/requests/' + id)).request.status, 'pending');
});

test('role-specific review images are admin only, never listed and removed after a decision', async (t) => {
  const { api, store, vehicleId } = await fixture(t, { strict: false });
  const photo =
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AL+AD//Z';
  const path = 'auth/identity/submit',
    district = 'Kathmandu';
  await api('Hari', path, 400, { district, photos: { identity: photo, licence: photo } });
  await api('Sita', path, 400, { district, photos: { identity: 'not an image', farm: photo } });
  for (const [name, photos] of [
    ['Sita', { identity: photo, farm: photo }],
    ['Hari', { identity: photo, licence: photo, [vehicleId]: photo }],
  ]) {
    await api(name, path, 200, { district, photos });
    const {
      reviews: [review],
    } = await api('Admin', 'admin/reviews');
    const preview = 'admin/reviews/' + review.id + '/documents';
    assert.ok(review.hasPhotos);
    assert.ok(!JSON.stringify(review).includes(photo));
    await api(name, preview, 403);
    await api('none', preview, 401);
    const { documents } = await api('Admin', preview);
    assert.equal(documents.length, Object.keys(photos).length);
    assert.equal(documents[0].photo, photo);
    await api('Admin', 'admin/reviews', 200, {
      id: review.id,
      decision: name === 'Hari' ? 'approved' : 'rejected',
      checked: true,
    });
    await api('Admin', preview, 404);
    assert.ok(!JSON.stringify(await store.read()).includes(photo));
  }
});

test('live suggestions are driver-scoped, ordered and read-only, with separate consent for each farmer', async t=>{
  const {api,request,vehicleId,store,url}=await fixture(t);
  const live=()=>api('Hari','driver/pools',200,{});
  await api('Sita','driver/pools',403,{});
  assert.deepEqual((await live()).routes,[]);
  await api('Hari','driver/vehicles/'+vehicleId+'/availability',200,shift);
  const post={...load,openMatching:false,allowProposals:true,quantityKg:125,pickupCoordinates:point(27.66)};
  const second=(await api('Rita','farmer/requests',201,post)).request;
  const before=await store.read();
  const {routes:[route]}=await live();
  assert.equal(route.weightKg,425);
  assert.equal(route.savedMeters,1000);
  assert.equal(route.total,5000);
  assert.deepEqual(route.stops.map(s=>s.action).sort(),['offer','review']);
  assert.doesNotMatch(JSON.stringify(route),/latitude|longitude|farmerId|planId|email/);
  assert.deepEqual(await store.read(),before);
  const path='driver/requests/'+request.id+'/vehicles/'+vehicleId+'/route';
  const selected=route.stops.map(({id,revision})=>({id,revision}));
  await api('Hari',path,409,{selected});
  const bid=await api('Hari','driver/requests/'+second.id+'/propose',201,{vehicleId,revision:1});
  assert.ok((await live()).routes[0].stops.some(s=>s.action==='sent'));
  await api('Rita','farmer/proposals/'+bid.id+'/accept',200,{});
  const [addition]=(await live()).routes;
  assert.equal(addition.stops.find(s=>s.id===second.id).action,'booked');
  assert.equal((await api('Sita',url)).request.status,'pending');
  const {plan}=await api('Hari',path,200,{selected:[{id:request.id,revision:1}]});
  assert.equal(plan.existingCount,1);
  assert.equal(plan.marketLegMeters,1000);
  const {trip}=await api('Hari','driver/plans/'+plan.planId+'/accept',200,{});
  assert.equal(trip.id,addition.tripId);
  assert.deepEqual((await live()).routes,[]);
  assert.equal((await api('Sita',url)).progress.estimatedAt,undefined);
});

test('exact review never adds unselected pickups or silently drops edits, and a direct review can be solo',async t=>{
  const {api,url,request,vehicleId}=await fixture(t);
  await api('Hari','driver/vehicles/'+vehicleId+'/availability',200,shift);
  const post={...load,quantityKg:50};
  const second=(await api('Rita','farmer/requests',201,post)).request;
  const path='driver/requests/'+request.id+'/vehicles/'+vehicleId+'/route';
  const one={id:request.id,revision:1};
  const selected=[one,{id:second.id,revision:1}];
  await api('Hari',path,400,{selected:[one,one]});
  assert.equal((await api('Hari',path,200,{selected:[one]})).plan.stops.length,1);
  assert.equal((await api('Hari',path,200,{selected})).plan.stops.length,2);
  await api('Rita','farmer/requests/'+second.id,200,{...post,revision:1,quantityKg:51},'PATCH');
  await api('Hari',path,409,{selected});
  const {offer}=await api('Sita',url+'/direct',201,{vehicleId,revision:1});
  const solo=await api('Hari','driver/offers/'+offer.id+'/route?single=1',200,{});
  assert.deepEqual(solo.plan.stops.map(s=>s.id),[request.id]);
});

test('Kapan and Sukedhara from one account fit one 700 kg truck after pin confirmation', async (t) => {
  const { api, store, request, url, vehicleId } = await fixture(t);
  await store.transaction((db) => {
    Object.assign(
      db.vehicles.find((v) => v.id === vehicleId),
      { vehicleType: 'mini_truck', maximumWeightKg: 700 },
    );
    return { write: true };
  });
  const post = { ...load, openMatching: false, allowProposals: true, maxTransitHours: 6 };
  await api(
    'Sita',
    url,
    200,
    { ...post, productName: 'TomatoesB', pickupAddress: 'Kapan', quantityKg: 150, revision: 1 },
    'PATCH',
  );
  const { request: second } = await api('Sita', 'farmer/requests', 201, {
    ...post,
    productName: 'ToamtoB',
    pickupAddress: 'Sukedhara, Budhanilkantha, Kathmandu',
    quantityKg: 145,
    pickupCoordinates: null,
  });
  const detail = 'farmer/requests/' + second.id;
  const path = 'driver/requests/' + second.id;
  const live = () => api('Hari', 'driver/pools', 200, {});
  const offer = { vehicleId, revision: 1, pendingPins: true };
  await api('Hari', path + '/propose', 409, offer); // No shift.
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const first = await api('Hari', 'driver/requests/' + request.id + '/propose', 201, {
    vehicleId,
    revision: 2,
  });
  const { routes, pendingLoads } = await live();
  assert.deepEqual(routes, []);
  assert.equal(pendingLoads.length, 1);
  const [preview] = pendingLoads;
  assert.equal(preview.weightKg, 295);
  assert.equal(preview.remainingKg, 405);
  assert.equal(preview.total, 7000);
  assert.equal(preview.items.length, 2);
  assert.doesNotMatch(JSON.stringify(preview), /latitude|longitude|farmerId|duration|distance|planId/);
  const item = (await api('Hari', 'driver/requests')).requests.find((r) => r.id === second.id);
  assert.deepEqual(item.missingPins, ['pickup']);
  assert.equal(item.matches[0].canPropose, true);
  await api('Hari', path + '/vehicles/' + vehicleId + '/route', 409, {});
  await api('Hari', path + '/propose', 409, { vehicleId, revision: 1 });
  const bid = await api('Hari', path + '/propose', 201, offer);
  await api('Hari', path + '/propose', 409, offer);
  assert.equal((await api('Sita', detail)).proposals[0].pendingPins, true);
  assert.equal((await api('Sita', 'auth/notifications')).events[0].data.id, second.id);
  const accept = 'farmer/proposals/' + bid.id + '/accept';
  await api('Sita', accept, 409, {});
  assert.equal((await api('Hari', 'driver/trips')).trips.length, 0);
  const pins = { revision: 1, pickupCoordinates: point(27.67) };
  await api('Rita', detail + '/pins', 404, pins);
  await api('Hari', detail + '/pins', 403, pins);
  await api('Sita', detail + '/pins', 400, { ...pins, quantityKg: 1 });
  await api('Sita', detail + '/pins', 400, { ...pins, marketCoordinates: point(27.7) });
  await api('Sita', detail + '/pins', 400, { ...pins, pickupCoordinates: point(91) });
  await api('Sita', detail + '/pins', 200, pins);
  await api('Sita', detail + '/pins', 409, pins);
  const repaired = await api('Sita', detail);
  assert.equal(repaired.request.revision, 2);
  assert.equal(repaired.proposals[0].id, bid.id);
  assert.equal(repaired.proposals[0].pendingPins, false);
  const suggestions = await live();
  assert.deepEqual(suggestions.pendingLoads, []);
  const [route] = suggestions.routes;
  assert.equal(route.farmerCount, 1);
  assert.deepEqual(
    route.stops.map((s) => s.action),
    ['sent', 'sent'],
  );
  assert.equal(route.weightKg, 295);
  await api('Sita', accept, 200, {});
  assert.equal((await live()).routes[0].stops.filter((s) => s.action === 'booked').length, 1);
  await api('Sita', 'farmer/proposals/' + first.id + '/accept', 200, {});
  const { trips } = await api('Hari', 'driver/trips');
  assert.equal(trips.length, 1);
  const [trip] = trips;
  assert.equal(trip.status, 'accepted');
  assert.equal(trip.stops.length, 2);
  assert.equal(trip.weightKg, 295);
  assert.equal(trip.capacityKg - trip.weightKg, 405);
  assert.equal(trip.plannedFare.total, 7000);
  assert.equal((await api('Sita', detail)).progress.estimatedAt, undefined);
});

test('pending map pins never bypass vehicle, privacy, market or booked payload checks', async (t) => {
  const { api, url, vehicleId, request } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const path = 'driver/requests/' + request.id + '/vehicles/' + vehicleId + '/route';
  const { plan } = await api('Hari', path, 200, {});
  const { trip } = await api('Hari', 'driver/plans/' + plan.planId + '/accept', 200, {});
  const create = async (fields, name = 'Rita') =>
    (
      await api(name, 'farmer/requests', 201, {
        ...load,
        pickupCoordinates: null,
        quantityKg: 200,
        ...fields,
      })
    ).request.id;
  const send = (id, status) =>
    api('Hari', 'driver/requests/' + id + '/propose', status, { vehicleId, revision: 1, pendingPins: true });
  for (const fields of [
    { quantityKg: 201 },
    { handling: 'chilled' },
    { marketName: 'Another market' },
    { marketCoordinates: point(27.7) },
    { openMatching: false, publishPickup: false },
  ]) {
    await send(await create(fields, 'Sita'), 409);
  }
  const live = () => api('Hari', 'driver/pools', 200, {});
  assert.deepEqual((await live()).pendingLoads, []);
  const other = await create({ marketCoordinates: null });
  assert.equal((await api('Rita', 'farmer/requests/' + other)).savedMarketPin, undefined);
  const id = await create({ marketCoordinates: null, allowProposals: true, openMatching: false }, 'Sita');
  const detail = 'farmer/requests/' + id;
  const { savedMarketPin } = await api('Sita', detail);
  assert.deepEqual(savedMarketPin, load.marketCoordinates);
  const bid = await send(id, 201);
  const pending = (await live()).pendingLoads.find((p) => p.items[0].id === id);
  assert.equal(pending.tripId, trip.id);
  assert.equal(pending.remainingKg, 0);
  const pins = { revision: 1, pickupCoordinates: point(27.7) };
  await api('Sita', detail + '/pins', 400, pins);
  await api('Sita', detail + '/pins', 200, { ...pins, marketCoordinates: savedMarketPin });
  await api('Sita', 'farmer/proposals/' + bid.id + '/accept', 200, {});
  assert.equal((await api('Sita', url)).progress.weightKg, 500);
  assert.deepEqual((await live()).pendingLoads, []);
});

test('a new pin triggers actual road checks before booking, including an unreachable second stop', async (t) => {
  let lookups = 0;
  const { api, vehicleId, request, url } = await fixture(t, {
    matrixProvider: async (points) => {
      lookups++;
      assert.ok(points.every((p) => Number.isFinite(p.latitude)));
      const matrix = (n) => points.map((_, i) => points.map((_, j) => (i === j ? 0 : n)));
      return { distancesMeters: matrix(1000), durationsSeconds: matrix(points.length === 4 ? 6000 : 300) };
    },
  });
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const { request: other } = await api('Rita', 'farmer/requests', 201, {
    ...load,
    quantityKg: 150,
    pickupCoordinates: null,
    openMatching: false,
    allowProposals: true,
  });
  const bid = await api('Hari', 'driver/requests/' + other.id + '/propose', 201, {
    vehicleId,
    revision: 1,
    pendingPins: true,
  });
  const preview = await api('Hari', 'driver/pools', 200, {});
  assert.equal(preview.pendingLoads.length, 1);
  assert.equal(lookups, 0);
  const { plan } = await api(
    'Hari',
    'driver/requests/' + request.id + '/vehicles/' + vehicleId + '/route',
    200,
    {},
  );
  await api('Hari', 'driver/plans/' + plan.planId + '/accept', 200, {});
  await api('Rita', 'farmer/requests/' + other.id + '/pins', 200, {
    revision: 1,
    pickupCoordinates: point(28.9),
  });
  const checked = await api('Hari', 'driver/pools', 200, {});
  assert.deepEqual(checked.routes, []);
  assert.deepEqual(checked.pendingLoads, []);
  const response = await api('Rita', 'farmer/proposals/' + bid.id + '/accept', 409, {});
  assert.match(response.error, /window closes at 10:00/);
  assert.equal((await api('Sita', url)).progress.totalStops, 1);
  assert.equal(lookups, 3);
});

test('pin requests can be declined and cannot revive an expired post or a superseded offer', async (t) => {
  const { api, vehicleId, advance, url, request } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const edit = (revision) => api('Sita', url, 200, { ...load, revision, pickupCoordinates: null }, 'PATCH');
  await edit(1);
  const offer = (revision) =>
    api('Hari', 'driver/requests/' + request.id + '/propose', 201, {
      revision,
      vehicleId,
      pendingPins: true,
    });
  const declined = await offer(2);
  await api('Sita', 'farmer/proposals/' + declined.id + '/decline', 200, {});
  const old = await offer(2);
  await edit(2);
  assert.equal((await api('Sita', url)).proposals.length, 0);
  await api('Sita', 'farmer/proposals/' + old.id + '/accept', 409, {});
  await offer(3);
  advance(3 * 3600000);
  await api('Sita', url + '/pins', 409, { revision: 3, pickupCoordinates: point(27.66) });
  assert.equal((await api('Sita', url)).proposals.length, 0);
});

const selectedRefs=(...requests)=>requests.map(r=>({id:r.id,revision:r.revision??1}));
async function chooseAndBook(api,vehicleId,...requests) {
 const path='driver/requests/'+requests[0].id+'/vehicles/'+vehicleId+'/route';
 const {plan}=await api('Hari',path,200,{selected:selectedRefs(...requests)});
 const {trip}=await api('Hari','driver/plans/'+plan.planId+'/accept',200,{});
 return {trip,path:'driver/trips/'+trip.id, plan};
}
test('Auto and Choose pickups use the same vehicle and enforce the exact chosen posts',async t=>{
 const {api,vehicleId,rival,request,store}=await fixture(t);
 const choose=(selected,status=200,id=vehicleId)=>api('Hari','driver/pools',status,{selected,vehicleId:id});
 const auto=()=>api('Hari','driver/pools',200,{includeSolo:true});
 await api('Hari','driver/vehicles/'+vehicleId+'/availability',200,shift);
 const {vehicles}=await api('Hari','driver/requests');
 assert.deepEqual(vehicles.map(v=>v.id),[vehicleId]);
 const [solo]=(await auto()).routes;
 assert.equal(solo.stops.length,1);
 assert.equal(solo.vehicleType,'truck');
 assert.equal(solo.bodyType,'covered');
 assert.equal(solo.total,5000);
 assert.equal(solo.distanceMeters,2000);
 assert.deepEqual((await choose(selectedRefs(request))).routes,[solo]);
 await choose([],400);
 await choose(selectedRefs(request,request),400);
 await choose(selectedRefs(request),404,rival);
 await choose([{id:request.id,revision:99}],409);
 const add=async attrs=>(await api('Rita','farmer/requests',201,{...load,quantityKg:150,pickupCoordinates:point(27.67),...attrs})).request;
 const second=await add({productName:'Carrots'});
 const third=await add({productName:'Potatoes',quantityKg:70});
 const chilled=await add({productName:'Peas',handling:'chilled'});
 const elsewhere=await add({marketName:'Other market',marketCoordinates:point(27.72)});
 const before=await store.read();
 await choose(selectedRefs(request,chilled),409);
 await choose(selectedRefs(request,elsewhere),409);
 await choose(selectedRefs(request,second,third),409);
 const [paired]=(await choose(selectedRefs(second,request))).routes;
 assert.equal(paired.weightKg,450);
 assert.equal(paired.total,5000);
 assert.equal(paired.checkedAll,true);
 assert.deepEqual(paired.stops.map(s=>s.id).sort(),[request.id,second.id].sort());
 assert.deepEqual(paired.stops.map(s=>s.suggestedAt),[date+'T03:20:00.000Z',date+'T03:30:00.000Z']);
 assert.ok((await auto()).routes.some(r=>r.weightKg===450));
 assert.equal((await choose(selectedRefs(third))).routes[0].weightKg,70);
 assert.deepEqual(await store.read(),before);
 const {plan}=await chooseAndBook(api,vehicleId,second,request);
 assert.equal(plan.stops.length,2);
 assert.equal(plan.checkedAll,true);
 assert.equal(plan.remainingKg,50);
});
test('future booking suggests individual times, practice is isolated, and schedules can change without starting',async t=>{
 const {api,vehicleId,url,store}=await fixture(t);
 const tomorrow='2030-05-11';
 const update={...load,pickupDate:tomorrow};
 await api('Hari','driver/vehicles/'+vehicleId+'/availability',200,{...shift,date:tomorrow});
 await api('Sita',url,200,{...update,revision:1},'PATCH');
 const first=(await api('Sita',url)).request;
 const second=(await api('Rita','farmer/requests',201,{...update,quantityKg:200,pickupCoordinates:point(27.67)})).request;
 const {path}=await chooseAndBook(api,vehicleId,first,second);
 const {trip}=await api('Hari',path);
 assert.equal(trip.departure,'later');
 assert.equal(trip.departAt,tomorrow+'T03:15:00.000Z');
 assert.equal(trip.durationSeconds,1500);
 const farmers=[['Sita',url],['Rita','farmer/requests/'+second.id]];
 for(const [name,link] of farmers){
   const {progress}=await api(name,link);
   assert.equal(progress.suggestedAt,trip.stops[progress.sequence-1].suggestedAt);
   assert.ok(progress.suggestedAt);
   assert.equal(progress.estimatedAt,undefined);
 }
 const before=await store.read();
 const input={revision:trip.revision,loadMinutes:8};
 await api('Hari',path+'/start',409,input);
 await api('Maya',path+'/preview',404,input);
 await api('Sita',path+'/schedule',403,input);
 const {preview}=await api('Hari',path+'/preview',200,input);
 assert.equal(preview.status,'preview');
 assert.equal(preview.line.length,4);
 assert.equal(preview.stops[1].estimatedAt,tomorrow+'T03:33:00.000Z');
 assert.deepEqual(await store.read(),before);
 await api('Hari',path+'/schedule',400,{...input,point:point(27.63)});
 const saved=await api('Hari',path+'/schedule',200,input);
 assert.equal(saved.updated,1);
 const changed=(await api('Hari',path)).trip;
 assert.equal(changed.revision,trip.revision+1);
 assert.equal(changed.status,'accepted');
 assert.equal(changed.plannedLoadMinutes,8);
 assert.equal(changed.stops[1].suggestedAt,preview.stops[1].estimatedAt);
 assert.equal(changed.startedAt,undefined);
 assert.equal(changed.estimatedDelivery,undefined);
 assert.equal((await store.read()).notifications[0].title,'Pickup time updated');
 await api('Hari',path+'/schedule',409,input);
});
test('starting a trip closes additions even while parked and preserves the actual payload and privacy',async t=>{
 const {api,vehicleId,request,advance,store,url}=await fixture(t);
 await api('Hari','driver/vehicles/'+vehicleId+'/availability',200,shift);
 const extra=(await api('Rita','farmer/requests',201,{...load,quantityKg:220,pickupCoordinates:point(27.67)})).request;
 const tooHeavy=(await api('Rita','farmer/requests',201,{...load,productName:'Carrots',quantityKg:221,pickupCoordinates:point(27.68)})).request;
 const {path,trip}=await chooseAndBook(api,vehicleId,request);
 const read=async()=>(await api('Hari',path)).trip;
 const start={revision:1,loadMinutes:5};
 advance(7199000);
 await api('Hari',path+'/start',409,start);
 assert.equal((await read()).departure,'later');
 advance(1000);
 assert.equal((await read()).departure,'ready');
 await api('Hari',path+'/start',200,start);
 const pickup=path+'/pickups/'+request.id;
 advance(300000);
 await api.driveTo('Hari', pickup);
 await api('Hari',pickup+'/arrive',200,{});
 await api('Hari',path+'/search',409,{revision:(await read()).revision,atStop:true});
 await api('Hari',pickup+'/confirm',200,{actualKg:280});
 const revision=(await read()).revision;
 const manual=(r,status=200)=>api('Hari','driver/pools',status,{vehicleId,selected:selectedRefs(r)});
 await manual(extra,409);
 await api('Maya',path+'/search',404,{revision,atStop:true});
 await api('Hari',path+'/location',200,{point:null});
 const origin=point(27.654321);
 await api('Hari',path+'/search',409,{revision,point:origin});
 assert.doesNotMatch(JSON.stringify(await store.read()),/27\.654321/);
 assert.equal((await api('Sita',url)).progress.location??null,null);
 await manual(extra,409);
 await manual(tooHeavy,409);
 const active=await read();
 assert.equal(active.status,'in_transit');
 assert.equal(active.loadedKg,280);
 assert.equal(active.remainingKg,220);
 assert.equal(active.stops.length,1);
 assert.equal(active.stops[0].actualKg,280);
 const shape=await api('Hari',path+'/shape');
 assert.equal(shape.offset,1);
 assert.deepEqual(shape.origin,request.pickupCoordinates);
 assert.equal(shape.line.length,2);
 await api.driveTo('Hari', path);
 await api('Hari',path+'/deliver',200,{});
 assert.equal((await read()).status,'completed');
});

test('category filters respect each vehicle shift, payload and refrigerated body requirement',async t=>{
 const {api,vehicleId}=await fixture(t);
 const register=async (plate,vehicleType,bodyType,maximumWeightKg)=>(await api('Hari','driver/vehicles',201,
   {registrationPlate:plate,vehicleType,bodyType,maximumWeightKg})).vehicle.id;
 const mini=await register('BA 345','mini_truck','refrigerated',500);
 const bike=await register('BA 777','bike','open',45);
 for(const id of [vehicleId,mini,bike])await api('Hari','driver/vehicles/'+id+'/availability',200,shift);
 const create=async (handling,quantityKg)=>(await api('Rita','farmer/requests',201,
   {...load,handling,quantityKg,pickupCoordinates:point(27.67)})).request;
 const chilled=await create('chilled',80);
 const small=await create('standard',40);
 const routes=async vehicleType=>(await api('Hari','driver/pools',200,{includeSolo:true,vehicleType})).routes;
 const twoWheel=await routes('bike');
 assert.equal(twoWheel.length,1);
 assert.equal(twoWheel[0].vehicleId,bike);
 assert.deepEqual(twoWheel[0].stops.map(s=>s.id),[small.id]);
 assert.ok((await routes('mini_truck')).some(r=>r.vehicleId===mini&&r.stops[0].id===chilled.id));
 assert.ok((await routes('truck')).every(r=>r.vehicleId===vehicleId&&r.stops.every(s=>s.id!==chilled.id)));
 await api('Hari','driver/pools',400,{vehicleType:'other'});
});
test('a departure locks even uncollected stops and rejects an earlier review',async t=>{
 const {api,vehicleId,request,advance}=await fixture(t);
 await api('Hari','driver/vehicles/'+vehicleId+'/availability',200,shift);
 const {path}=await chooseAndBook(api,vehicleId,request);
 const later=(await api('Rita','farmer/requests',201,{...load,quantityKg:120,pickupTime:'09:40',pickupCoordinates:point(27.67)})).request;
 const reviewPath='driver/requests/'+later.id+'/vehicles/'+vehicleId+'/route';
 const {plan}=await api('Hari',reviewPath,200,{selected:selectedRefs(later)});
 advance(7200000);
 await api('Hari',path+'/start',200,{revision:1,loadMinutes:5});
 await api('Hari',path+'/search',409,{revision:2,atStop:true});
 await api('Hari',reviewPath,409,{selected:selectedRefs(later)});
 await api('Hari','driver/plans/'+plan.planId+'/accept',409,{});
 assert.equal((await api('Hari',path)).trip.stops.length,1);
 const collect=async (r,status)=>{
    const stop=path+'/pickups/'+r.id;
    await api.driveTo('Hari', stop);
    await api('Hari',stop+'/arrive',200,{});
    await api('Hari',stop+'/confirm',status,{});
 };
 await collect(request,200);
 await api('Hari',path+'/pickups/'+later.id+'/arrive',409,{});
});

test('Nepal calendar excludes own and private posts and shows shared market details and bookable space', async (t) => {
  const { api, vehicleId, request, advance } = await fixture(t);
  const days = async (name) => (await api(name, 'farmer/calendar')).days;
  await api('Hari', 'farmer/calendar', 403);
  assert.deepEqual(await days('Sita'), {});
  const [slot] = (await days('Rita'))[date];
  assert.equal(slot.market, 'Kalimati');
  assert.equal(slot.pin, null);
  assert.deepEqual(slot.times, ['09:00']);
  assert.deepEqual(slot.categories, ['vegetable']);
  assert.deepEqual(slot.windows,[{from:'09:00', until:'10:00', category:'vegetable'}]);
  assert.equal(slot.farmers, 1);
  assert.equal(slot.weightKg, 300);
  assert.doesNotMatch(JSON.stringify(slot), /Bhaktapur|Sita|latitude|driverId|farmerId|requestId/);
  await api('Rita', 'farmer/requests', 201, {
    ...load,
    openMatching: false,
    allowProposals: false,
    maxTruckKg: null,
  });
  assert.deepEqual(await days('Sita'), {});
  const other = (
    await api('Rita', 'farmer/requests', 201, {
      ...load,
      shareDate: true,
      category: 'fruit',
      quantityKg: 100,
      pickupCoordinates: point(27.66),
    })
  ).request;
  const [shared] = (await days('Sita'))[date];
  assert.equal(shared.count, 1);
  assert.deepEqual(shared.pin, point(27.69));
  assert.deepEqual(shared.categories, ['fruit']);
  assert.doesNotMatch(JSON.stringify(shared), /27.66|Rita/);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  await chooseAndBook(api, vehicleId, request);
  const [trip] = (await days('Rita'))[date];
  assert.equal(trip.remainingKg, 200);
  assert.equal(trip.capacityKg, 500);
  assert.match(trip.windows[0].estimate,/^09:\d\d$/);
  assert.doesNotMatch(JSON.stringify(trip),/Bhaktapur|Sita|driverId|farmerId|requestId|tripId|27\.65|vehicleId/);
  const match = (await api('Rita', 'farmer/requests/' + other.id + '/matches')).candidates.find(
    (x) => x.vehicleId === vehicleId,
  );
  const notice = (await api('Rita', 'auth/notifications')).events.find(
    (n) => n.title === 'Space on a shared trip',
  );
  assert.equal(notice.data.id, other.id);
  assert.match(notice.body, /Hari.*1 farmer.*1 pickup.*200 kg free/);
  assert.equal(match.bookedPickups, 1);
  assert.equal(match.bookedFarmers, 1);
  assert.equal(match.bookedKg, 300);
  assert.equal(match.quote.share, 1500);
  advance(3 * 3600000);
  assert.deepEqual(await days('Rita'), {});
});

test('farmers set an open booking limit or explicitly agree to a full vehicle before confirming', async (t) => {
  const { api, vehicleId } = await fixture(t);
  const create = 'farmer/requests';
  await api('Sita', create, 400, { ...load, maxTruckKg: null });
  await api('Sita', create, 400, { ...load, maxTruckKg: 250 });
  const small = (await api('Sita', create, 201, { ...load, maxTruckKg: 400 })).request;
  const url = create + '/' + small.id;
  assert.equal(
    (await api('Sita', url + '/matches')).candidates.some((v) => v.canRequest),
    false,
  );
  await api('Sita', url + '/direct', 409, { vehicleId, revision: 1, maxFare: 5000 });
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  await api('Hari', 'driver/requests/' + small.id + '/vehicles/' + vehicleId + '/route', 409, {});
  const post = { ...load, openMatching: false, allowProposals: true, maxTruckKg: null, quantityKg: 100 };
  const { request } = await api('Rita', create, 201, post);
  const invite = create + '/' + request.id + '/direct';
  await api('Rita', invite, 409, { vehicleId, revision: 1 });
  const bid = await api('Hari', 'driver/requests/' + request.id + '/propose', 201, {
    vehicleId,
    revision: 1,
  });
  assert.match((await api('Rita', 'auth/notifications')).events[0].body, /only farmer.*5000/);
  const approve = 'farmer/proposals/' + bid.id + '/accept';
  await api('Rita', approve, 409, {});
  await api('Rita', approve, 409, { maxFare: 1000 });
  await api('Rita', approve, 200, { maxFare: 5000 });
  assert.match((await api('Rita', 'auth/notifications')).events[0].body, /5000/);
  assert.match((await api('Hari', 'auth/notifications')).events[0].body, /5000/);
});

test('one private introduction per post and driver, with recipient consent, decline and cancellation', async (t) => {
  const { api, url, request, vehicleId, rival, store } = await fixture(t);
  const rooms = 'auth/chats',
    base = rooms + '/' + request.id + '/',
    chat = base + vehicleId;
  const send = { action: 'send', text: 'Can you take tomatoes?' };
  await api('Admin', chat, 403);
  await api('Rita', chat, 404);
  await api('Maya', chat, 404, send);
  await api('Sita', chat, 400, { ...send, text: '  ' });
  await api('Sita', chat, 400, { ...send, text: 'x'.repeat(501) });
  assert.equal((await api('Sita', chat, 200, send)).state, 'waiting');
  await api('Sita', chat, 409, send);
  const second = (
    await api('Hari', 'driver/vehicles', 201, {
      registrationPlate: 'BA 789',
      vehicleType: 'truck',
      bodyType: 'covered',
      maximumWeightKg: 500,
    })
  ).vehicle;
  await api('Sita', base + second.id, 409, send);
  await api('Sita', chat, 409, { action: 'accept' });
  await api('Hari', chat, 409, send);
  assert.equal((await api('Hari', rooms)).chats[0].incoming, true);
  assert.equal((await api('Hari', chat, 200, { action: 'accept' })).state, 'connected');
  await api('Hari', chat, 200, { action: 'send', text: 'Yes, at 9.' });
  const replies = (await api('Sita', chat)).messages;
  assert.deepEqual(
    replies.map((m) => m.mine),
    [true, false],
  );
  assert.equal(replies[1].text, 'Yes, at 9.');
  assert.doesNotMatch(JSON.stringify((await api('Sita', 'auth/notifications')).events), /Yes, at 9/);
  await api('Maya', base + rival, 200, send);
  await api('Sita', base + rival, 200, { action: 'decline' });
  await api('Maya', base + rival, 409, send);
  assert.deepEqual((await api('Rita', rooms)).chats, []);
  await api('Sita', url + '/cancel', 200, { revision: 1 });
  await api('Hari', chat, 404);
  assert.deepEqual((await api('Hari', rooms)).chats, []);
  assert.deepEqual((await store.read()).chats, []);
});

test('booking opens chat and updates all shares for actual weight, delivery removes messages and links', async (t) => {
  const { api, store, vehicleId, rival, request, url, advance } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const second = (
    await api('Rita', 'farmer/requests', 201, {
      ...load,
      quantityKg: 100,
      pickupCoordinates: point(27.67),
      shareDate: true,
    })
  ).request;
  const chat = 'auth/chats/' + request.id + '/';
  const send = { action: 'send', text: 'Space for tomatoes?' };
  await api('Sita', chat + vehicleId, 200, send);
  await api('Maya', chat + rival, 200, send);
  const { trip, path } = await chooseAndBook(api, vehicleId, request, second);
  assert.equal((await api('Hari', path)).trip.plannedFare.total, 5000);
  assert.equal((await api('Sita', url)).progress.plannedShare.share, 3500);
  assert.equal((await api('Hari', chat + vehicleId)).state, 'connected');
  assert.deepEqual((await api('Maya', 'auth/chats')).chats, []);
  await api('Maya', chat + rival, 404);
  advance(7200000);
  await api('Hari', path + '/start', 200, { revision: 1, loadMinutes: 5 });
  const read = async () => (await api('Hari', path)).trip;
  for (const stop of (await read()).stops) {
    const p = path + '/pickups/' + stop.requestId;
    await api.driveTo('Hari', p);
    await api('Hari', p + '/arrive', 200, {});
    await api('Hari', p + '/confirm', 200, { actualKg: stop.requestId === request.id ? 250 : 100 });
  }
  await api('Hari', chat + vehicleId, 200, { action: 'send', text: 'At the market.' });
  assert.equal((await api('Sita', url)).progress.share, 3250);
  assert.equal((await api('Rita', 'farmer/requests/' + second.id)).progress.share, 1750);
  assert.equal((await read()).cost, 5000);
  await api.driveTo('Hari', path);
  await api('Hari', path + '/deliver', 200, {});
  await api('Sita', chat + vehicleId, 404, send);
  assert.deepEqual((await api('Sita', 'auth/chats')).chats, []);
  const db = await store.read();
  assert.deepEqual(db.chats, []);
  assert.equal(
    db.notifications.some((n) => n.data?.chatId),
    false,
  );
  assert.equal((await api('Sita', url)).progress.emptyCost, 750);
});

test('new invitations require the full fare, close unrelated chats and confirm both sides of a solo booking', async (t) => {
  const { api, vehicleId, rival, request, url } = await fixture(t);
  const rooms = 'auth/chats/' + request.id + '/';
  const send = { action: 'send', text: 'Can we arrange pickup?' };
  await api(
    'Sita',
    url,
    200,
    { ...load, openMatching: false, allowProposals: true, shareDate: true, maxTruckKg: null, revision: 1 },
    'PATCH',
  );
  await api('Maya', rooms + rival, 200, send);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  await api('Sita', url + '/offers', 409, { vehicleId });
  await api('Sita', url + '/direct', 409, { vehicleId, revision: 2, maxFare: 3000 });
  const { offer } = await api('Sita', url + '/direct', 201, { vehicleId, revision: 2, maxFare: 5000 });
  assert.equal(offer.fullLoad, 5000);
  assert.deepEqual((await api('Rita', 'farmer/calendar')).days, {});
  await api('Maya', rooms + rival, 404);
  assert.deepEqual((await api('Maya', 'auth/chats')).chats, []);
  assert.match((await api('Hari', 'auth/notifications')).events[0].body, /Vehicle NPR 5000/);
  await api('Hari', rooms + vehicleId, 200, send);
  await api('Hari', 'driver/offers/' + offer.id + '/accept', 200, {});
  const farmer = (await api('Sita', 'auth/notifications')).events[0];
  assert.equal(farmer.title, 'Booking confirmed');
  assert.match(farmer.body, /NPR 5000/);
  const driver = (await api('Hari', 'auth/notifications')).events[0];
  assert.equal(driver.title, 'Trip booked');
  assert.match(driver.body, /NPR 5000/);
  assert.equal((await api('Sita', rooms + vehicleId)).state, 'connected');
});

test('two more stops join a booked truck together and a repeat farmer pays one unused share', async (t) => {
  const { api, vehicleId, request, url } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const { path } = await chooseAndBook(api, vehicleId, request);
  const add = async (name, lat) =>
    (await api(name, 'farmer/requests', 201, { ...load, quantityKg: 50, pickupCoordinates: point(lat) }))
      .request;
  const a = await add('Sita', 27.64);
  const b = await add('Rita', 27.68);
  assert.match(
    (await api('Rita', 'auth/notifications')).events[0].body,
    /Hari.*1 farmer.*1 pickup.*200 kg free/,
  );
  const { routes } = await api('Hari', 'driver/pools', 200, { vehicleId, selected: selectedRefs(a, b) });
  assert.equal(routes[0].farmerCount, 2);
  assert.equal(routes[0].weightKg, 400);
  assert.equal(routes[0].total, 5000);
  await chooseAndBook(api, vehicleId, a, b);
  assert.equal((await api('Hari', path)).trip.stops.length, 3);
  const first = (await api('Sita', url)).progress.plannedShare;
  const second = (await api('Sita', 'farmer/requests/' + a.id)).progress.plannedShare;
  const third = (await api('Rita', 'farmer/requests/' + b.id)).progress.plannedShare;
  assert.equal(first.farmerTotal, 4000);
  assert.equal(first.emptyCost + second.emptyCost, 500);
  assert.equal(third.share, 1000);
});

test('flexible pickup stays open today, pools with a range and shows only booking details to participants', async (t) => {
  const { api, url, vehicleId, advance } = await fixture(t);
  const first = (
    await api('Sita', url, 200, { ...load, revision: 1, pickupMode: 'any', pickupTime: undefined }, 'PATCH')
  ).request;
  assert.equal(first.pickupAt, '2030-05-09T18:15:00.000Z');
  assert.equal(first.pickupUntil, date + 'T18:15:00.000Z');
  const pool = () => api('Hari', 'driver/pools', 200, { includeSolo: true });
  const empty = await pool();
  assert.equal(empty.routes.length, 0);
  assert.match(empty.issues[0].reason, /No shift on 2030-05-10/);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, {
    ...shift,
    startTime: '12:00',
    endTime: '18:00',
  });
  const later = {
    ...load,
    pickupMode: 'range',
    pickupTime: '14:00',
    pickupEndTime: '16:00',
    quantityKg: 100,
    pickupCoordinates: point(27.67),
  };
  const second = (await api('Rita', 'farmer/requests', 201, later)).request;
  const board = (await api('Hari', 'driver/requests')).requests;
  assert.deepEqual(board.map((r) => r.farmerName).sort(), ['Rita', 'Sita']);
  assert.equal(board[0].matches[0].plate, 'BA 123');
  const options = await pool();
  assert.deepEqual(options.issues, []);
  const combined = options.routes.find((r) => r.stops.length === 2);
  assert.deepEqual(combined.stops.map((r) => r.farmerName).sort(), ['Rita', 'Sita']);
  assert.equal(combined.durationSeconds, 1500);
  assert.equal(combined.weightKg, 400);
  const { plan, path } = await chooseAndBook(api, vehicleId, first, second);
  const { trip } = await api('Hari', path);
  assert.equal(plan.plate, 'BA 123');
  assert.equal(plan.vehicleType, 'truck');
  assert.equal(trip.plannedDeparture, plan.plannedDeparture);
  assert.equal(trip.departure, 'later');
  assert.equal(trip.bodyType, 'covered');
  assert.equal(trip.capacityKg, 500);
  assert.equal(trip.stops[0].category, 'vegetable');
  const stop = trip.stops.find((s) => s.requestId === second.id);
  assert.ok(stop.suggestedAt >= second.pickupAt && stop.suggestedAt <= second.pickupUntil);
  const { progress } = await api('Sita', url);
  assert.equal(progress.driverName, 'Hari');
  assert.equal(progress.plate, 'BA 123');
  assert.equal(progress.vehicleType, 'truck');
  assert.equal(progress.suggestedAt, trip.stops.find((s) => s.requestId === first.id).suggestedAt);
  assert.equal(progress.estimatedAt, undefined);
  const [mine] = (await api('Sita', 'farmer/requests')).requests;
  assert.equal(mine.driverUpdate.suggestedAt, progress.suggestedAt);
  assert.equal(mine.driverUpdate.plate, plan.plate);
  assert.doesNotMatch(
    JSON.stringify([board, combined, plan, trip, progress, mine]),
    /password|salt|email|token|document|phone|@example/i,
  );
  assert.doesNotMatch(JSON.stringify(progress), /Rita/);
  const admin = (await api('Admin', 'admin/requests')).requests.find((r) => r.id === first.id);
  assert.equal(admin.farmerName, 'Sita');
  assert.equal(admin.trip.driverName, 'Hari');
  assert.equal(admin.trip.plate, plan.plate);
  assert.equal(admin.trip.suggestedAt, progress.suggestedAt);
  const input = { revision: trip.revision, loadMinutes: 5 };
  await api('Hari', path + '/start', 409, input);
  advance(7 * 3600000);
  await api('Hari', path + '/start', 200, input);
  const live = (await api('Sita', url)).progress;
  assert.ok(live.estimatedAt);
  assert.equal(live.suggestedAt, undefined);
});
test('flexible and timed bookings stay on their own Nepal dates and all-day drivers get a daytime plan', async (t) => {
  const { api, url, vehicleId, request } = await fixture(t);
  const tomorrow = '2030-05-11';
  const post = { ...load, pickupMode: 'any', pickupTime: undefined, pickupDate: tomorrow, quantityKg: 100 };
  const next = (await api('Rita', 'farmer/requests', 201, post)).request;
  for (const day of [date, tomorrow]) {
    const { availability } = await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, {
      ...shift,
      date: day,
      allDay: true,
      startTime: undefined,
      endTime: undefined,
    });
    assert.equal(availability.allDay, true);
  }
  const { routes } = await api('Hari', 'driver/pools', 200, { includeSolo: true });
  assert.equal(routes.length, 2);
  const future = routes.find((r) => r.pickupDate === tomorrow);
  assert.equal(future.plannedDeparture, tomorrow + 'T02:15:00.000Z');
  assert.equal(future.stops[0].suggestedAt, tomorrow + 'T02:20:00.000Z');
  const manual = await api('Hari', 'driver/pools', 409, { vehicleId, selected: selectedRefs(request, next) });
  assert.match(manual.error, /Different pickup dates/);
  const { path } = await chooseAndBook(api, vehicleId, next);
  await api('Hari', path + '/start', 409, { revision: 1, loadMinutes: 5 });
  assert.equal((await api('Sita', url)).request.status, 'pending');
});
test('flexible validation rejects closed dates and reversed ranges but allows a window already in progress', async (t) => {
  const { api, url } = await fixture(t);
  const update = (fields, expected = 400) =>
    api('Sita', url, expected, { ...load, revision: 1, pickupMode: 'range', ...fields }, 'PATCH');
  await update({ pickupMode: 'any', pickupDate: '2030-05-09' });
  await update({ pickupMode: 'tomorrow' });
  await update({ pickupTime: '07:00', pickupEndTime: '06:59' });
  await update({ pickupTime: '06:00', pickupEndTime: '07:00' });
  await update({ pickupTime: '06:00', pickupEndTime: '08:00', deliveryTime: '06:55' });
  const { request } = await update({ pickupTime: '06:00', pickupEndTime: '08:00' }, 200);
  assert.equal(request.pickupUntil, date + 'T02:15:00.000Z');
});
test('Auto, manual selection and direct review explain the same late market arrival', async (t) => {
  const { api, vehicleId, request } = await fixture(t);
  const set = (endTime) =>
    api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, { ...shift, endTime });
  await set('09:10');
  const result = await api('Hari', 'driver/pools', 200, { includeSolo: true });
  assert.equal(result.routes.length, 0);
  assert.match(result.issues[0].reason, /Market arrival is 09:15 NPT. The shift ends at 09:10/);
  const manual = await api('Hari', 'driver/pools', 409, { selected: selectedRefs(request), vehicleId });
  assert.equal(manual.error, result.issues[0].reason);
  const review = await api(
    'Hari',
    'driver/requests/' + request.id + '/vehicles/' + vehicleId + '/route',
    409,
    {},
  );
  assert.equal(review.error, manual.error);
  await set('09:30');
  assert.equal((await api('Hari', 'driver/pools', 200, { includeSolo: true })).routes.length, 1);
});

test('flexible starts respect early delivery, shift changes and the remaining day', async (t) => {
  const { api, url, vehicleId, advance } = await fixture(t);
  const save = (body) =>
    api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, { ...shift, ...body });
  const pools = () => api('Hari', 'driver/pools', 200, { includeSolo: true });
  const edit = (revision, fields) =>
    api(
      'Sita',
      url,
      200,
      { ...load, pickupMode: 'any', pickupTime: undefined, revision, ...fields },
      'PATCH',
    );
  await edit(1, { deliveryTime: '07:35' });
  await save({ allDay: true });
  const [early] = (await pools()).routes;
  assert.equal(early.plannedDeparture, date + 'T01:35:00.000Z');
  assert.equal(early.stops[0].suggestedAt, date + 'T01:40:00.000Z');
  await save({ startTime: '07:30' });
  assert.match((await pools()).issues[0].reason, /07:45 NPT.*07:35 delivery deadline/);
  await save({ startTime: '08:00' });
  assert.match((await pools()).issues[0].reason, /Delivery is due by 07:35 NPT.*08:00/);
  await edit(2, { pickupMode: 'range', pickupTime: '17:00', pickupEndTime: '18:00' });
  assert.match((await pools()).issues[0].reason, /08:00–15:00 misses pickup 17:00–18:00/);
  await edit(3, {});
  advance(6 * 3600000);
  const [today] = (await pools()).routes;
  assert.equal(today.plannedDeparture, date + 'T07:15:00.000Z');
  assert.equal(today.stops[0].suggestedAt, date + 'T07:20:00.000Z');
});

test('a short product transit limit explains why a day without a fixed pickup is still blocked', async (t) => {
  const { api, url, vehicleId } = await fixture(t, {
    matrixProvider: async () => ({
      distancesMeters: [
        [0, 1000, 2000],
        [1000, 0, 1000],
        [2000, 1000, 0],
      ],
      durationsSeconds: [
        [0, 300, 4200],
        [300, 0, 3900],
        [4200, 3900, 0],
      ],
    }),
  });
  await api('Sita', url, 200, { ...load, revision: 1, pickupMode: 'any', maxTransitHours: 1 }, 'PATCH');
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, { ...shift, allDay: true });
  const result = await api('Hari', 'driver/pools', 200, { includeSolo: true });
  assert.equal(result.routes.length, 0);
  assert.match(result.issues[0].reason, /70 min from collection to market.*limit is 60 min/);
  const preview = await api('Sita', url + '/optimized-preview?vehicleId=' + vehicleId);
  assert.equal(preview.explanation, result.issues[0].reason);
});

const allDayShift = { ...shift, allDay: true, startTime: undefined, endTime: undefined };
const flexible = { ...load, pickupMode: 'any', pickupTime: undefined };
const approveDocuments = async (api, name) => {
  await api(name, 'auth/identity/submit', 200, { district: 'Kaski' });
  const pending = (await api('Admin', 'admin/reviews')).reviews.find((u) => u.name === name);
  assert.ok(pending.checklist.length >= 2);
  await api('Admin', 'admin/reviews', 200, { id: pending.id, checked: true, decision: 'approved' });
  assert.equal((await api(name, 'auth/identity')).verified, true);
};
async function secondVehicle(api) {
  return (
    await api('Hari', 'driver/vehicles', 201, {
      registrationPlate: 'BA 999',
      vehicleType: 'truck',
      bodyType: 'covered',
      maximumWeightKg: 600,
    })
  ).vehicle.id;
}
test('approval: default app requires admin review and keeps the first approved vehicle available during a new review', async (t) => {
  const options = {};
  const { api, restart, vehicleId, url } = await fixture(t, options);
  options.strict = undefined;
  await restart();
  await api('Rita', 'farmer/requests', 403, flexible);
  await api('Rita', 'auth/identity/submit', 200, { district: 'Kaski' });
  const [review] = (await api('Admin', 'admin/reviews')).reviews;
  await api('Rita', 'admin/reviews', 403);
  assert.equal(review.checklist.length, 2);
  await api('Admin', 'admin/reviews', 400, { id: review.id, decision: 'approved' });
  await api('Admin', 'admin/reviews', 200, {
    id: review.id,
    decision: 'rejected',
    feedback: 'Bring farm record',
  });
  assert.equal((await api('Rita', 'auth/identity')).feedback, 'Bring farm record');
  await approveDocuments(api, 'Rita');
  await api('Rita', 'farmer/requests', 201, flexible);
  await approveDocuments(api, 'Sita');
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, allDayShift);
  assert.equal((await api('Hari', 'driver/pools', 200, { includeSolo: true })).routes.length, 0);
  await approveDocuments(api, 'Hari');
  const b = await secondVehicle(api);
  await api('Hari', 'driver/vehicles/' + b + '/availability', 200, allDayShift);
  await api('Hari', 'auth/identity/submit', 200, { district: 'Kaski' });
  const { routes } = await api('Hari', 'driver/pools', 200, { includeSolo: true });
  assert.ok(routes.length && routes.every((r) => r.vehicleId === vehicleId));
  const { candidates } = await api('Sita', url + '/matches');
  assert.ok(candidates.find((c) => c.vehicleId === vehicleId && c.canRequest));
  assert.ok(!candidates.some((c) => c.vehicleId === b && c.canRequest));
});
async function fleet(t) {
  const options = {};
  const f = await fixture(t, options),
    { api, vehicleId, restart, url } = f;
  const b = await secondVehicle(api);
  options.strict = undefined;
  await restart();
  for (const name of ['Sita', 'Rita', 'Hari', 'Maya']) await approveDocuments(api, name);
  for (const id of [vehicleId, b])
    await api('Hari', 'driver/vehicles/' + id + '/availability', 200, allDayShift);
  const a = (await api('Sita', url, 200, { ...flexible, revision: 1 }, 'PATCH')).request;
  const first = await chooseAndBook(api, vehicleId, a);
  const other = (
    await api('Rita', 'farmer/requests', 201, {
      ...flexible,
      quantityKg: 100,
      pickupCoordinates: point(27.67),
    })
  ).request;
  return { ...f, b, a, first, other };
}
const startInput = { revision: 1, loadMinutes: 5 };
test('fleet: only the running truck closes. Another approved driver accepts and operates B independently', async (t) => {
  const { api, first, other, b, vehicleId } = await fleet(t);
  await api('Hari', first.path + '/start', 200, startInput);
  const url = 'farmer/requests/' + other.id;
  const { candidates } = await api('Rita', url + '/matches');
  assert.ok(candidates.some((c) => c.vehicleId === b && c.canRequest));
  assert.ok(!candidates.some((c) => c.vehicleId === vehicleId && c.canRequest));
  await api('Rita', url + '/direct', 409, { vehicleId, revision: 1 });
  const { offer } = await api('Rita', url + '/direct', 201, { vehicleId: b, revision: 1 });
  const { plan } = await api('Hari', 'driver/offers/' + offer.id + '/route', 200, {});
  const { trip } = await api('Hari', 'driver/plans/' + plan.planId + '/accept', 200, {});
  const path = 'driver/trips/' + trip.id;
  await api('Hari', path + '/start', 409, startInput);
  const { driverCode } = await api('Maya', 'driver/trips');
  assert.ok(driverCode);
  await api('Hari', path + '/operator', 200, { revision: 1, action: 'invite', code: driverCode });
  const [invite] = (await api('Maya', 'driver/trips')).invitations;
  assert.equal(invite.plate, 'BA 999');
  assert.equal(invite.stops, 1);
  await api('Maya', path, 404);
  await api('Maya', path + '/operator', 409, { revision: 1, action: 'accept' });
  await api('Maya', path + '/operator', 200, { revision: invite.revision, action: 'accept' });
  const { trip: assigned } = await api('Maya', path);
  assert.equal(assigned.canDrive, true);
  assert.equal(assigned.owner, false);
  const start = { ...startInput, revision: assigned.revision };
  await api('Hari', path + '/start', 404, start);
  await api('Maya', path + '/start', 200, start);
  await api('Hari', path + '/operator', 409, { revision: assigned.revision, action: 'release' });
  await api('Hari', path + '/location', 404, { point: point(27.62) });
  await api('Maya', path + '/location', 200, api.fix(point(27.62)));
  const detail = await api('Rita', url);
  assert.equal(detail.progress.driverName, 'Maya');
  assert.deepEqual(detail.progress.location.point, point(27.62));
  const active = (await api('Admin', 'admin/rides')).trips;
  assert.deepEqual(active.map((t) => t.driverName).sort(), ['Hari', 'Maya']);
  const stop = path + '/pickups/' + other.id;
  await api.driveTo('Maya', stop);
  await api('Maya', stop + '/arrive', 200, {});
  await api('Maya', stop + '/confirm', 200, { actualKg: 100 });
  await api.driveTo('Maya', path);
  await api('Maya', path + '/deliver', 200, {});
  assert.equal((await api('Hari', first.path)).trip.status, 'in_transit');
});
test('fleet: one driver can book both trucks on the same day and run the trips consecutively', async (t) => {
  const { api, first, other, b, a } = await fleet(t);
  const second = await chooseAndBook(api, b, other);
  await api('Hari', first.path + '/start', 200, startInput);
  await api('Hari', second.path + '/start', 409, startInput);
  const stop = first.path + '/pickups/' + a.id;
  await api.driveTo('Hari', stop);
  await api('Hari', stop + '/arrive', 200, {});
  await api('Hari', stop + '/confirm', 200, { actualKg: a.quantityKg });
  await api.driveTo('Hari', first.path);
  await api('Hari', first.path + '/deliver', 200, {});
  await api('Hari', second.path + '/start', 200, startInput);
});
test('corridor: a nearby second market is informational only. A detour or an overloaded truck is excluded', async (t) => {
  const { api, url, vehicleId } = await fixture(t, {
    matrixProvider: async (pins) => {
      const d = pins.map((a) => pins.map((b) => Math.round(Math.abs(a.latitude - b.latitude) * 100000)));
      return { distancesMeters: d, durationsSeconds: d.map((row) => row.map((m) => m / 10)) };
    },
  });
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, allDayShift);
  const a = (await api('Sita', url, 200, { ...flexible, revision: 1 }, 'PATCH')).request;
  const { trip, path } = await chooseAndBook(api, vehicleId, a);
  const post = async (lat, quantityKg = 100) =>
    (
      await api('Rita', 'farmer/requests', 201, {
        ...flexible,
        marketName: 'Balkhu',
        quantityKg,
        pickupCoordinates: point(27.66),
        marketCoordinates: point(lat),
      })
    ).request;
  const near = await post(27.67);
  await post(27.8);
  await post(27.68, 210);
  const options = await api('Hari', 'driver/pools', 200, { includeSolo: true });
  assert.equal(options.routes.length, 0);
  assert.deepEqual(
    options.alongRoute.map((s) => [s.requestId, s.tripId, s.extraMeters, s.extraSeconds]),
    [[near.id, trip.id, 0, 600]],
  );
  assert.doesNotMatch(JSON.stringify(options.alongRoute), /latitude|longitude/);
  await api('Hari', 'driver/pools', 409, { vehicleId, selected: selectedRefs(near) });
  assert.equal((await api('Hari', path)).trip.stops.length, 1);
  assert.equal((await api('Rita', 'farmer/requests/' + near.id)).request.status, 'pending');
});

test('fleet: starting cancels a pending invitation and invalidates a reviewed addition', async (t) => {
  const { api, first, other, vehicleId } = await fleet(t);
  const { driverCode } = await api('Maya', 'driver/trips');
  const assign = first.path + '/operator';
  await api('Hari', assign, 200, { revision: 1, action: 'invite', code: driverCode });
  const { plan } = await api(
    'Hari',
    'driver/requests/' + other.id + '/vehicles/' + vehicleId + '/route',
    200,
    { selected: selectedRefs(other) },
  );
  const { trip } = await api('Hari', first.path);
  await api('Hari', first.path + '/start', 200, { ...startInput, revision: trip.revision });
  assert.equal((await api('Maya', 'driver/trips')).invitations.length, 0);
  await api('Maya', assign, 404, { revision: trip.revision, action: 'accept' });
  await api('Hari', 'driver/plans/' + plan.planId + '/accept', 409, {});
  assert.equal((await api('Hari', first.path)).trip.stops.length, 1);
  assert.equal((await api('Rita', 'farmer/requests/' + other.id)).request.status, 'pending');
});

test('fleet: a driver without a vehicle needs approval, can decline, and can return an assignment before departure', async (t) => {
  const options = {};
  const { api, store, vehicleId, rival, restart, url } = await fixture(t, options);
  await store.transaction((db) => {
    db.vehicles = db.vehicles.filter((v) => v.id !== rival);
    return { write: true };
  });
  options.strict = undefined;
  await restart();
  assert.equal((await api('Maya', 'driver/trips')).driverCode, undefined);
  await api('Maya', 'auth/identity/submit', 400, { district: 'Kaski' });
  await api('Maya', 'auth/identity/submit', 200, { district: 'Kaski', driverOnly: true });
  const [review] = (await api('Admin', 'admin/reviews')).reviews;
  assert.deepEqual(review.checklist, ['Photo ID', 'Driving licence']);
  await api('Admin', 'admin/reviews', 200, { id: review.id, checked: true, decision: 'approved' });
  await approveDocuments(api, 'Sita');
  await approveDocuments(api, 'Hari');
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, allDayShift);
  const a = (await api('Sita', url, 200, { ...flexible, revision: 1 }, 'PATCH')).request;
  const { path } = await chooseAndBook(api, vehicleId, a);
  const { driverCode } = await api('Maya', 'driver/trips');
  const assign = path + '/operator';
  await api('Hari', assign, 400, { revision: 1, action: 'invite', code: 'BADCODE' });
  await api('Hari', assign, 200, { revision: 1, action: 'invite', code: driverCode });
  await api('Maya', assign, 200, { revision: 2, action: 'decline' });
  await api('Hari', assign, 200, { revision: 3, action: 'invite', code: driverCode });
  await api('Maya', assign, 200, { revision: 4, action: 'accept' });
  assert.equal((await api('Sita', url)).progress.driverName, 'Maya');
  await api('Maya', assign, 200, { revision: 5, action: 'release' });
  assert.equal((await api('Sita', url)).progress.driverName, 'Hari');
  await api('Maya', path, 404);
  await api('Hari', path + '/start', 200, { ...startInput, revision: 6 });
});

test('live GPS: a current accurate fix is required for each stop, load and market delivery', async (t) => {
  const { api, vehicleId, url, advance, store } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, allDayShift);
  const a = (await api('Sita', url, 200, { ...flexible, revision: 1 }, 'PATCH')).request;
  const { path } = await chooseAndBook(api, vehicleId, a);
  const stop = path + '/pickups/' + a.id,
    send = (position, status = 200) => api('Hari', path + '/location', status, position);
  const preview = await api('Hari', path + '/preview', 200, startInput);
  assert.equal(preview.preview.status, 'preview');
  assert.equal((await api('Hari', path)).trip.status, 'accepted');
  await api('Hari', path + '/start', 400, {
    ...startInput,
    ...api.fix(shift.startCoordinates, { timestamp: null }),
  });
  await api('Hari', path + '/start', 400, {
    ...startInput,
    ...api.fix(shift.startCoordinates, { mocked: true }),
  });
  await api('Hari', path + '/start', 200, { ...startInput, ...api.fix(shift.startCoordinates) });
  await api('Hari', stop + '/arrive', 409, { point: a.pickupCoordinates });
  await send({ point: null });
  await api('Hari', stop + '/arrive', 409, {});
  for (const overrides of [
    { accuracy: null },
    { accuracy: 0 },
    { accuracy: 48 },
    { timestamp: morning - 30001 },
    { timestamp: morning + 6000 },
    { mocked: true },
  ])
    await send(api.fix(a.pickupCoordinates, overrides), 400);
  const edge = await send(api.fix(point(27.6508), { accuracy: 25 }));
  assert.equal(edge.gate.allowed, false);
  const inside = await send(api.fix(a.pickupCoordinates));
  assert.equal(inside.gate.allowed, true);
  await api('Hari', stop + '/arrive', 200, {});
  await send(api.fix(point(27.64)));
  await api('Hari', stop + '/confirm', 409, { actualKg: 300 });
  await send(api.fix(a.pickupCoordinates));
  advance(31000);
  await api('Hari', stop + '/confirm', 409, { actualKg: 300 });
  await send(api.fix(a.pickupCoordinates));
  await api('Hari', stop + '/confirm', 200, { actualKg: 300 });
  await api('Hari', path + '/deliver', 409, {});
  const market = await send(api.fix(a.marketCoordinates));
  assert.equal(market.gate.action, 'deliver');
  await api('Hari', path + '/deliver', 200, {});
  await api('Hari', path + '/deliver', 409, {});
  assert.ok((await store.read()).trips[0].marketArrivedAt);
  await send(api.fix(a.marketCoordinates), 409);
});

test('smart chat: both parties can propose, only the recipient can approve and a conflicting route is rolled back', async (t) => {
  const { api, vehicleId, url, request, store } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  const second = (
    await api('Rita', 'farmer/requests', 201, {
      ...load,
      quantityKg: 100,
      pickupCoordinates: point(27.67),
      pickupMode: 'range',
      pickupTime: '09:00',
      pickupEndTime: '09:14',
    })
  ).request;
  const { path } = await chooseAndBook(api, vehicleId, request, second);
  const chat = 'auth/chats/' + request.id + '/' + vehicleId;
  const ask = (name, from, until, revision = 1, status = 200) =>
    api(name, chat, status, { action: 'propose_time', revision, from, until });
  const approve = (name, proposalId, status = 200) =>
    api(name, chat, status, { action: 'approve_time', proposalId });
  const snapshot = async () => {
    const db = await store.read();
    return [db.trips, db.requests, db.tripAssignments];
  };
  const original = await snapshot();
  await ask('Hari', '12:00', '11:00', 1, 400);
  await api('Sita', chat, 200, { action: 'clarify' });
  const clash = await ask('Hari', '09:00', '09:06');
  assert.equal(clash.proposal.mine, true);
  await api('Rita', chat, 404);
  await approve('Hari', clash.proposal.id, 403);
  await approve('Sita', clash.proposal.id, 409);
  assert.deepEqual(await snapshot(), original);
  await api('Sita', chat, 200, { action: 'decline_time', proposalId: clash.proposal.id });
  const proposal = await ask('Sita', '10:10', '11:10');
  await ask('Hari', '09:30', '11:30', 1, 409);
  assert.deepEqual(await snapshot(), original);
  const changed = await approve('Hari', proposal.proposal.id);
  assert.equal(changed.booking.revision, 2);
  assert.equal(changed.proposal, undefined);
  assert.equal(changed.booking.window, '10:10–11:10');
  const trip = (await api('Hari', path)).trip;
  assert.equal(trip.status, 'accepted');
  assert.equal(trip.stops[0].requestId, second.id);
  assert.ok(Date.parse(trip.stops[0].suggestedAt) <= Date.parse(second.pickupUntil));
  assert.ok(Date.parse(trip.stops[1].suggestedAt) >= Date.parse((await api('Sita', url)).request.pickupAt));
  await approve('Hari', proposal.proposal.id, 409);
  await api('Sita', chat, 200, { action: 'confirm_time', revision: 2 });
  const again = await ask('Hari', '09:30', '10:30', 2);
  await approve('Sita', again.proposal.id);
  assert.equal((await api('Hari', path)).trip.revision, 3);
});

test('parallel bookings: only one verified plan can claim the same pickup', async (t) => {
  const { api, vehicleId, rival, request, store } = await fixture(t);
  const plans = await Promise.all(
    [
      ['Hari', vehicleId],
      ['Maya', rival],
    ].map(async ([name, v]) => {
      await api(name, 'driver/vehicles/' + v + '/availability', 200, allDayShift);
      const { plan } = await api(name, 'driver/requests/' + request.id + '/vehicles/' + v + '/route', 200, {
        selected: selectedRefs(request),
      });
      return { name, path: 'driver/plans/' + plan.planId + '/accept' };
    }),
  );
  const results = await Promise.all(plans.map(({ name, path }) => api(name, path, [200, 409], {})));
  assert.deepEqual(results.map((r) => r.httpStatus).sort(), [200, 409]);
  const db = await store.read();
  assert.equal(db.tripAssignments.filter((a) => a.requestId === request.id).length, 1);
  assert.equal(db.trips.length, 1);
  assert.match(results.find((r) => r.error).error, /book|changed|available|review|load|refresh|expir/i);
});

test('parallel bookings: a running vehicle also rejects a future plan made before departure, other trucks stay open', async (t) => {
  const { api, first, vehicleId, b } = await fleet(t);
  const target = '2030-05-11';
  for (const id of [vehicleId, b])
    await api('Hari', 'driver/vehicles/' + id + '/availability', 200, { ...allDayShift, date: target });
  const { request } = await api('Rita', 'farmer/requests', 201, {
    ...flexible,
    pickupDate: target,
    quantityKg: 150,
  });
  const { plan } = await api(
    'Hari',
    'driver/requests/' + request.id + '/vehicles/' + vehicleId + '/route',
    200,
    { selected: selectedRefs(request) },
  );
  await api('Hari', first.path + '/start', 200, startInput);
  const result = await api('Hari', 'driver/plans/' + plan.planId + '/accept', 409, {});
  assert.match(result.error, /started/);
  const match = await api('Rita', 'farmer/requests/' + request.id + '/matches');
  assert.equal(match.candidates.find((c) => c.vehicleId === vehicleId).canRequest, false);
  assert.equal(match.candidates.find((c) => c.vehicleId === b).canRequest, true);
  const other = await chooseAndBook(api, b, request);
  await api('Hari', other.path + '/preview', 200, startInput);
  const chat = 'auth/chats/' + request.id + '/' + b;
  const { proposal } = await api('Hari', chat, 200, {
    action: 'propose_time',
    revision: 1,
    from: '09:00',
    until: '13:00',
  });
  await api('Rita', chat, 200, { action: 'approve_time', proposalId: proposal.id });
  assert.equal((await api('Hari', first.path)).trip.status, 'in_transit');
});

test('smart chat: road failure, withdrawal and stale acceptance keep the original booking', async (t) => {
  let offline = false;
  const { api, vehicleId, url, store } = await fixture(t, {
    matrixProvider: async (pins) => {
      if (offline) throw new Error('Roads unavailable');
      const matrix = (n) => pins.map((_, i) => pins.map((_, j) => (i === j ? 0 : n)));
      return { distancesMeters: matrix(1000), durationsSeconds: matrix(300) };
    },
  });
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, allDayShift);
  const { request } = await api('Sita', url, 200, { ...flexible, revision: 1 }, 'PATCH');
  const { path } = await chooseAndBook(api, vehicleId, request);
  const chat = 'auth/chats/' + request.id + '/' + vehicleId;
  const propose = async () =>
    (await api('Hari', chat, 200, { action: 'propose_time', revision: 1, from: '09:30', until: '10:30' }))
      .proposal.id;
  const approve = (proposalId, status) => api('Sita', chat, status, { action: 'approve_time', proposalId });
  const original = await store.read();
  const id = await propose();
  offline = true;
  await approve(id, 503);
  assert.deepEqual((await store.read()).tripAssignments, original.tripAssignments);
  assert.deepEqual((await store.read()).requests, original.requests);
  offline = false;
  await api('Hari', chat, 200, { action: 'withdraw_time', proposalId: id });
  await approve(id, 409);
  const next = await propose();
  await api('Hari', path + '/start', 200, startInput);
  await approve(next, 409);
  assert.equal((await api('Sita', chat)).proposal, undefined);
  assert.equal((await api('Sita', url)).request.pickupMode, 'any');
});

test('live GPS: admin sees remaining roads, each farmer sees only their next leg and the final market leg', async (t) => {
  const { api, vehicleId, url, advance, store } = await fixture(t);
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, allDayShift);
  const { request: a } = await api('Sita', url, 200, { ...flexible, revision: 1 }, 'PATCH');
  const { request: b } = await api('Rita', 'farmer/requests', 201, {
    ...flexible,
    quantityKg: 150,
    pickupCoordinates: point(27.67),
  });
  const { trip, path } = await chooseAndBook(api, vehicleId, a, b);
  const road = 'auth/roads/';
  await api('Sita', road + a.id, 404);
  await api('Hari', path + '/start', 200, startInput);
  const { trip: active } = await api('Hari', path);
  const stops = active.stops.map((s) => (s.requestId === a.id ? ['Sita', a] : ['Rita', b]));
  const line = (pins) => pins.map((p) => [p.longitude, p.latitude]);
  const here = shift.startCoordinates;
  assert.deepEqual(
    (await api('Admin', road + trip.id)).line,
    line([here, ...stops.map(([, r]) => r.pickupCoordinates), a.marketCoordinates]),
  );
  await api('Sita', road + b.id, 404);
  await api('Sita', road + trip.id, 404);
  await api('Hari', road + trip.id, 403);
  assert.deepEqual((await api(stops[1][0], road + stops[1][1].id)).line, []);
  let origin = here;
  for (const [name, r] of stops) {
    assert.deepEqual((await api(name, road + r.id)).line, line([origin, r.pickupCoordinates]));
    const stop = path + '/pickups/' + r.id;
    await api.driveTo('Hari', stop);
    await api('Hari', stop + '/arrive', 200, {});
    await api('Hari', stop + '/confirm', 200, { actualKg: r.quantityKg });
    origin = r.pickupCoordinates;
  }
  for (const [name, r] of stops)
    assert.deepEqual((await api(name, road + r.id)).line, line([origin, r.marketCoordinates]));
  await api('Hari', path + '/location', 200, { point: null });
  assert.deepEqual((await api('Admin', road + trip.id)).line, []);
  // A fresh session can finish a delayed trip across midnight with a new GPS fix.
  await store.transaction((data) => {
    for (const session of data.sessions) session.expiresAt = new Date(morning + 24 * 3600000).toISOString();
    return { write: true };
  });
  advance(17 * 3600000);
  await api('Hari', path + '/deliver', 409, {});
  await api.driveTo('Hari', path);
  await api('Hari', path + '/deliver', 200, {});
  await api('Sita', road + a.id, 404);
});

test('smart chat: withdrawing during a road lookup defeats an in-flight approval', async (t) => {
  let pause = false,
    notify,
    release;
  const requested = new Promise((r) => (notify = r)),
    resume = new Promise((r) => (release = r));
  const { api, vehicleId, request, store } = await fixture(t, {
    matrixProvider: async (pins) => {
      if (pause) {
        notify();
        await resume;
      }
      const matrix = (n) => pins.map((_, i) => pins.map((_, j) => (i === j ? 0 : n)));
      return { distancesMeters: matrix(1000), durationsSeconds: matrix(300) };
    },
  });
  await api('Hari', 'driver/vehicles/' + vehicleId + '/availability', 200, shift);
  await chooseAndBook(api, vehicleId, request);
  const url = 'auth/chats/' + request.id + '/' + vehicleId;
  const { proposal } = await api('Sita', url, 200, {
    action: 'propose_time',
    revision: 1,
    from: '10:00',
    until: '11:00',
  });
  const before = await store.read();
  pause = true;
  const pending = api('Hari', url, 409, { action: 'approve_time', proposalId: proposal.id });
  await Promise.race([requested, pending]);
  try {
    await api('Sita', url, 200, { action: 'withdraw_time', proposalId: proposal.id });
  } finally {
    release();
  }
  await pending;
  const after = await store.read();
  assert.deepEqual(after.trips, before.trips);
  assert.deepEqual(after.tripAssignments, before.tripAssignments);
  assert.deepEqual(after.requests, before.requests);
});
