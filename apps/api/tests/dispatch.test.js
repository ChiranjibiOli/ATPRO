import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { JsonStore } from '../src/store.js';
import { createAdmin } from '../src/admin.js';
import { clarkeWrightOpenRoutes } from '../src/optimization.js';

test('directed savings tries the reverse merge even with single-stop routes', () => {
  const m = [
    [0, 10, 10, 0],
    [10, 0, 50, 10],
    [10, 1, 0, 10],
    [10, 10, 10, 0],
  ];
  const result = clarkeWrightOpenRoutes({
    pickups: [
      { id: 'a', weightKg: 1 },
      { id: 'b', weightKg: 1 },
    ],
    vehicleCapacityKg: 2,
    distancesMeters: m,
    durationsSeconds: m,
  });
  assert.deepEqual(
    result.routes.map((r) => r.order),
    [[2, 1]],
  );
});

test('public registration, operator admin, boards, invitations, atomic shared trip and delivery', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atpro-'));
  const store = new JsonStore(join(dir, 'auth.json'));
  let now = Date.parse('2029-06-02T01:15:00Z');
  let offline = false;
  const server = createApp({
    strict: false,
    store,
    now: () => now,
    matrixProvider: async (points) => {
      if (offline) throw new Error('private service error');
      const matrix = (value) => points.map((_, i) => points.map((_, j) => (i === j ? 0 : value)));
      return { distancesMeters: matrix(1000), durationsSeconds: matrix(300) };
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  async function call(token, path, status = 200, body, method = body ? 'POST' : 'GET') {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method,
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json();
    assert.equal(response.status, status, path + ' ' + JSON.stringify(payload));
    return payload;
  }
  const input = (role, name) => ({
    name,
    email: name + '@example.org',
    role,
    password: 'test passphrase 123',
  });
  const adminInput = input('admin', 'Office');
  await call(null, 'auth/register', 400, adminInput);
  await call(null, 'auth/register', 400, { ...input('driver', 'Invalid'), confirmPassword: 'wrong' });
  await createAdmin(store, adminInput);
  await assert.rejects(createAdmin(store, adminInput), /already/);
  const admin = (await call(null, 'auth/login', 200, adminInput)).token;
  await call(null, 'auth/login', 401, { ...adminInput, role: 'driver' });
  async function user(role, name) {
    const data = input(role, name);
    await call(null, 'auth/register', 201, data);
    return (await call(null, 'auth/login', 200, data)).token;
  }
  const farmer = await user('farmer', 'Kiran'),
    neighbor = await user('farmer', 'Rita');
  const driver = await user('driver', 'Mohan'),
    other = await user('driver', 'Bina');
  const board = 'driver/requests',
    office = 'admin/requests';
  await call(null, board, 401);
  await call(farmer, board, 403);
  await call(driver, office, 403);
  await call(admin, board, 403);
  const point = (latitude) => ({ latitude, longitude: 85.32 });
  const date = '2029-06-02',
    requests = 'farmer/requests';
  const crop = {
    category: 'vegetable',
    handling: 'standard',
    quantityKg: 300,
    productName: 'Tomatoes',
    pickupAddress: 'Bhaktapur',
    publishPickup: true,
    marketName: 'Kalimati',
    pickupDate: date,
    pickupTime: '09:30',
    maxTransitHours: 4,
    pickupCoordinates: point(27.65),
    marketCoordinates: point(27.69),
  };
  const first = (await call(farmer, requests, 201, crop)).request;
  const second = (
    await call(neighbor, requests, 201, {
      ...crop,
      pickupAddress: 'Thimi',
      productName: 'Carrots',
      quantityKg: 200,
      pickupCoordinates: point(27.67),
    })
  ).request;
  const extra = (await call(farmer, requests, 201, { ...crop, productName: 'Potatoes', quantityKg: 450 }))
    .request;
  const legacy = (
    await call(farmer, requests, 201, {
      ...crop,
      publishPickup: false,
      pickupAddress: 'Private home',
      pickupCoordinates: null,
    })
  ).request;
  const feed = await call(driver, board);
  assert.equal(feed.requests.length, 4);
  assert.equal(feed.requests.find((r) => r.id === first.id).pickupName, 'Bhaktapur');
  assert.doesNotMatch(JSON.stringify(feed), /latitude|longitude|Private home|farmerId|email|Kiran|password/i);
  const dashboard = await call(admin, office);
  assert.equal(dashboard.summary.farmers, 2);
  assert.equal(dashboard.requests.find((r) => r.id === first.id).farmerName, 'Kiran');
  assert.doesNotMatch(JSON.stringify(dashboard), /password|token|latitude|email/i);
  await call(farmer, requests + '/' + legacy.id + '/cancel', 200, { revision: 1 });
  const vehicle = (
    await call(driver, 'driver/vehicles', 201, {
      registrationPlate: 'BA 012',
      vehicleType: 'truck',
      bodyType: 'covered',
      maximumWeightKg: 500,
    })
  ).vehicle;
  const shift = 'driver/vehicles/' + vehicle.id + '/availability';
  await call(driver, shift, 200, {
    date,
    startTime: '08:00',
    endTime: '15:00',
    startAddress: 'Banepa',
    startCoordinates: point(27.61),
  });
  const invite = async (token, r) =>
    (await call(token, requests + '/' + r.id + '/offers', 201, { vehicleId: vehicle.id, maxFare: 5000 }))
      .offer;
  const a = await invite(farmer, first);
  await invite(neighbor, second);
  await invite(farmer, extra);
  const route = 'driver/offers/' + a.id + '/route',
    accept = (p) => 'driver/plans/' + p.planId + '/accept';
  await call(farmer, route, 403, {});
  await call(other, route, 404, {});
  offline = true;
  const failure = await call(driver, route, 503, {});
  assert.doesNotMatch(failure.error, /private/);
  offline = false;
  const review = async () => (await call(driver, route, 200, {})).plan;
  const expired = await review();
  now += 301000;
  await call(driver, accept(expired), 409, {});
  const stale = await review();
  await call(
    neighbor,
    requests + '/' + second.id,
    200,
    { ...crop, quantityKg: 200, productName: 'Radish', revision: 1 },
    'PATCH',
  );
  await call(driver, accept(stale), 409, {});
  assert.equal((await call(driver, 'driver/trips')).trips.length, 0);
  await invite(neighbor, second);
  const plan = await review();
  assert.equal(plan.weightKg, 500);
  assert.equal(plan.distanceMeters, 3000);
  assert.equal(plan.drivingSeconds, 900);
  assert.equal(plan.stops[0].estimatedAt, '2029-06-02T03:50:00.000Z');
  assert.equal(plan.estimatedDelivery, '2029-06-02T04:10:00.000Z');
  assert.equal(plan.savedMeters, 1000);
  assert.equal(plan.excludedCount, 1);
  assert.doesNotMatch(JSON.stringify(plan), /latitude|farmerId/);
  await call(other, accept(plan), 409, {});
  const rival = await review();
  const [ok] = await Promise.all([call(driver, accept(plan), 200, {}), call(driver, accept(rival), 409, {})]);
  const path = 'driver/trips/' + ok.trip.id;
  await call(driver, accept(plan), 409, {});
  await call(other, path, 404);
  await call(farmer, path, 403);
  assert.equal((await call(other, 'driver/trips')).trips.length, 0);
  const { trip } = await call(driver, path);
  assert.equal(trip.stops.length, 2);
  assert.equal((await call(driver, board)).requests[0].id, extra.id);
  assert.equal((await call(admin, office)).summary.activeTrips, 1);
  now = Date.parse('2029-06-02T03:45:00Z');
  await call(driver, path + '/start', 200, { revision: 1, fullLoad: 2000, rate: 25, loadMinutes: 5,point:trip.startPoint,accuracy:5,timestamp:now });
  assert.equal((await call(admin, 'admin/rides')).trips.length, 1);
  await call(farmer, 'admin/rides', 403);
  const gps = point=>call(driver,path+'/location',200,{point,accuracy:5,timestamp:now});
  await gps(point(27.66));
  assert.equal((await call(admin, 'admin/rides')).trips[0].location.point.latitude, 27.66);
  const pickup = (i) => path + '/pickups/' + trip.stops[i].requestId + '/confirm';
  await call(other, pickup(0), 404, {});
  await call(driver, pickup(1), 409, {});
  await gps(trip.stops[0].point);
  await call(driver, pickup(0).replace('/confirm', '/arrive'), 200, {});
  await call(driver, pickup(0), 200, {});
  await call(driver, path + '/deliver', 409, {});
  await gps(trip.stops[1].point);
  await call(driver, pickup(1).replace('/confirm', '/arrive'), 200, {});
  await call(driver, pickup(1), 200, {});
  await gps(trip.marketPoint);
  await call(driver, path + '/deliver', 200, {});
  assert.equal((await call(farmer, requests + '/' + first.id)).progress.status, 'delivered');
  assert.equal((await call(neighbor, requests + '/' + second.id)).request.status, 'delivered');
  assert.equal((await call(admin, office)).requests.filter((r) => r.status === 'delivered').length, 2);
  assert.equal((await call(driver, path)).trip.stops[0].point, null);
});

test('repeated road estimates reuse a single ordered matrix', async () => {
  const { createRoadProvider } = await import('../src/osrm.js');
  let calls = 0;
  const provider = createRoadProvider({
    fetchImpl: async () => {
      calls++;
      return Response.json({
        code: 'Ok',
        distances: [
          [0, 20],
          [21, 0],
        ],
        durations: [
          [0, 2],
          [3, 0],
        ],
      });
    },
  });
  const points = [
    { latitude: 27, longitude: 85 },
    { latitude: 27.01, longitude: 85 },
  ];
  const matrices = await Promise.all([provider(points), provider([...points])]);
  assert.equal(calls, 1);
  assert.deepEqual(matrices[0], matrices[1]);
});
