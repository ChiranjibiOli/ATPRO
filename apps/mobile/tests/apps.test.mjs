import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAdmin } from '../../api/src/admin.js';
import { createApp } from '../../api/src/app.js';
import { JsonStore } from '../../api/src/store.js';
import { apiRequest, login, me, logout } from '../src/auth/client.ts';
import { register } from '../src/auth/register.ts';
import { matchesApp, sessionStore } from '../src/auth/session.ts';
import * as farmer from '../farmer/api.ts';
import * as driver from '../driver/api.ts';
import * as admin from '../admin/api.ts';

async function approve(token, adminToken) {
  await apiRequest('/api/auth/identity/submit', 'POST', { district: 'Kathmandu' }, token);
  const { reviews } = await admin.reviews(adminToken);
  assert.equal(reviews.length, 1);
  await admin.decide(adminToken, reviews[0].id, 'approved');
  const identity = await apiRequest('/api/auth/identity', 'GET', undefined, token);
  assert.equal(identity.verified, true);
}

const roles = ['farmer', 'driver', 'admin'];

test('each app has an independent entry, native identity, icon and Metro port', async () => {
  const seen = new Set();
  for (const role of roles) {
    const read = (path) => readFile(new URL('../' + role + '/' + path, import.meta.url), 'utf8');
    const { expo } = JSON.parse(await read('app.json'));
    const pkg = JSON.parse(await read('package.json'));
    assert.equal(expo.extra.accountType, role);
    assert.equal(expo.android.package, 'com.chiranjibioli.atpro.' + role);
    assert.equal(expo.ios.bundleIdentifier, expo.android.package);
    assert.ok((await read(pkg.main)).includes('registerRootComponent(App)'));
    assert.ok((await read('App.tsx')).includes('app="' + role + '"'));
    const icon = await readFile(new URL('../' + role + '/' + expo.icon, import.meta.url));
    assert.ok(icon.length > 0);
    assert.equal(Boolean(pkg.dependencies['expo-location']), role !== 'admin');
    for (const value of [
      expo.name,
      expo.slug,
      expo.scheme + '://',
      expo.android.package,
      pkg.name,
      pkg.scripts.start.match(/--port (\d+)/)[1],
      icon.toString('base64'),
    ]) {
      assert.ok(value && !seen.has(value), 'Duplicate or missing app identity in ' + role);
      seen.add(value);
    }
  }
});

test('session keys cannot collide even if all three projects use the same storage', async () => {
  const map = new Map([['atpro.auth.token.v1', 'old-combined-session']]);
  const storage = {
    getItemAsync: async (k) => map.get(k) ?? null,
    setItemAsync: async (k, v) => map.set(k, v),
    deleteItemAsync: async (k) => map.delete(k),
  };
  for (const role of roles) {
    const store = sessionStore(storage, role);
    assert.equal(await store.get(), null);
    await store.save(role + '-token');
    for (const app of roles) assert.equal(matchesApp({ role }, app), role === app);
  }
  await sessionStore(storage, 'driver').clear();
  assert.equal(await sessionStore(storage, 'driver').get(), null);
  assert.equal(await sessionStore(storage, 'farmer').get(), 'farmer-token');
  assert.equal(await sessionStore(storage, 'admin').get(), 'admin-token');
});

test('three app clients share requests and delivery state while keeping sessions and actions separate', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atpro-apps-'));
  const store = new JsonStore(join(dir, 'data.json'));
  let clock=Date.parse('2030-05-10T02:25:00Z');
  const api = createApp({
    now: () => clock,
    store,
    matrixProvider: async (points) => {
      const create = (value) => points.map((_, i) => points.map((_, j) => (i === j ? 0 : value)));
      return { distancesMeters: create(2500), durationsSeconds: create(300) };
    },
  });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => api.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:' + api.address().port;
  const tokens = {};
  for (const role of roles) {
    const data = { role, name: 'Test ' + role, email: role + '@example.org', password: 'example-only-2026' };
    if (role === 'admin') await createAdmin(store, data);
    else await register({ ...data, confirmPassword: data.password });
    for (const app of roles) {
      if (role !== app) await assert.rejects(login({ ...data, role: app }), { status: 401 });
    }
    const { user, token } = await login(data);
    assert.equal(user.role, role);
    tokens[role] = token;
  }
  const { farmer: f, driver: d, admin: a } = tokens;
  await assert.rejects(admin.requestBoard(f), { status: 403 });
  await assert.rejects(driver.requestBoard(a), { status: 403 });
  await assert.rejects(farmer.farmerRequests(d), { status: 403 });
  const date = '2030-05-10';
  const point = (latitude) => ({ latitude, longitude: 85.32 });
  const { vehicle } = await driver.registerVehicle(d, {
    registrationPlate: 'TEST 101',
    vehicleType: 'truck',
    bodyType: 'covered',
    maximumWeightKg: 500,
  });
  await approve(f,a);
  await approve(d,a);
  await driver.saveDriverAvailability(d, vehicle.id, {
    date,
    startTime: '07:00',
    endTime: '15:00',
    startAddress: 'Banepa',
    startCoordinates: point(27.63),
  });
  const { request } = await farmer.createFarmerRequest(f, {
    productName: 'Tomatoes',
    quantityKg: 300,
    category: 'vegetable',
    handling: 'standard',
    maxTransitHours: 6,
    pickupAddress: 'Thimi',
    publishPickup: true,
    pickupDate: date,
    pickupTime: '09:00',
    marketName: 'Kalimati',
    pickupCoordinates: point(27.65),
    marketCoordinates: point(27.7),
  });
  const listing = (await driver.requestBoard(d)).requests[0];
  assert.equal(listing.pickupName, 'Thimi');
  assert.equal(listing.pickupCoordinates, undefined);
  assert.equal(listing.id, request.id);
  assert.equal((await admin.requestBoard(a)).requests[0].id, request.id);
  assert.equal((await driver.driverOffers(d)).offers.length, 0);
  const { offer } = await farmer.createFarmerOffer(f, request.id, vehicle.id,5000);
  const { plan } = await driver.reviewRoute(d, offer.id);
  const { trip } = await driver.acceptRoute(d, plan.planId);
  assert.equal((await farmer.farmerRequestDetail(f, request.id)).request.status, 'assigned');
  assert.equal((await admin.requestBoard(a)).summary.activeTrips, 1);
  clock=Date.parse('2030-05-10T03:15:00Z');
  await driver.startRide(d, trip.id, { revision: 1, loadMinutes: 5,point:point(27.63),accuracy:5,timestamp:clock });
  await assert.rejects(driver.arriveAt(d,trip.id,request.id),{status:409});
  await driver.sharePosition(d,trip.id,{point:point(27.65),accuracy:7,timestamp:clock});
  await driver.arriveAt(d, trip.id, request.id);
  await driver.confirmStop(d, trip.id, request.id);
  assert.equal((await admin.requestBoard(a)).requests[0].status, 'in_transit');
  await driver.sharePosition(d,trip.id,{point:point(27.7),accuracy:7,timestamp:clock});
  await driver.confirmStop(d, trip.id);
  await logout(d);
  await assert.rejects(me(d), { status: 401 });
  assert.equal((await farmer.farmerRequests(f)).requests[0].status, 'delivered');
  assert.equal((await admin.requestBoard(a)).requests[0].status, 'delivered');
});

test('board booking and later re-optimization update both farmers and admin with one shared trip', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atpro-pool-'));
  const store = new JsonStore(join(dir, 'data.json'));
  let clock=Date.parse('2030-05-10T02:25:00Z');
  const api = createApp({
    now: () => clock,
    store,
    matrixProvider: async (points) => {
      const matrix = (n) => points.map((_, i) => points.map((_, j) => (i === j ? 0 : n)));
      return { distancesMeters: matrix(1000), durationsSeconds: matrix(300) };
    },
  });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => api.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:' + api.address().port;
  async function session(role, name) {
    const data = { role, name, email: name + '@example.org', password: 'local-test-password' };
    if (role === 'admin') await createAdmin(store, data);
    else await register({ ...data, confirmPassword: data.password });
    return (await login(data)).token;
  }
  const f1 = await session('farmer', 'Farmer1'),
    f2 = await session('farmer', 'Farmer2');
  const d = await session('driver', 'Driver1'),
    rival = await session('driver', 'Driver2');
  const a = await session('admin', 'Office');
  const point = (latitude) => ({ latitude, longitude: 85.32 });
  const date = '2030-05-10';
  const crop = {
    productName: 'Tomatoes',
    quantityKg: 300,
    category: 'vegetable',
    handling: 'standard',
    maxTransitHours: 4,
    pickupAddress: 'Thimi',
    publishPickup: true,
    openMatching: true,
    maxTruckKg:500,
    pickupDate: date,
    pickupTime: '09:00',
    marketName: 'Kalimati',
    pickupCoordinates: point(27.65),
    marketCoordinates: point(27.69),
    deliveryTime: '12:00',
  };
  await assert.rejects(farmer.createFarmerRequest(f1,crop),{status:403});
  await approve(f1,a);
  await approve(f2,a);
  const first = (await farmer.createFarmerRequest(f1, crop)).request;
  assert.equal((await driver.requestBoard(d)).requests.length, 0);
  const { vehicle } = await driver.registerVehicle(d, {
    registrationPlate: 'BA 222',
    vehicleType: 'mini_truck',
    bodyType: 'covered',
    maximumWeightKg: 500,
  });
  await approve(d,a);
  assert.equal((await driver.requestBoard(d)).requests[0].id, first.id);
  assert.match((await driver.requestBoard(d)).requests[0].matches[0].reason, /No shift on 2030-05-10/);
  await driver.saveDriverAvailability(d, vehicle.id, {
    date,
    startTime: '08:00',
    endTime: '17:00',
    startAddress: 'Banepa',
    startCoordinates: point(27.61),
  });
  const [solo]=(await driver.routeOptions(d)).routes;
  assert.equal(solo.vehicleType,'mini_truck');
  assert.equal(solo.stops.length,1);
  assert.equal(solo.stops[0].id,first.id);
  const chosen=await driver.routeOptions(d,0,{vehicleId:vehicle.id,selected:[{id:first.id,revision:first.revision}]});
  assert.deepEqual(chosen.routes,[solo]);
  await assert.rejects(driver.reviewPickup(f1, first.id, vehicle.id), { status: 403 });
  await assert.rejects(driver.reviewPickup(rival, first.id, vehicle.id), { status: 404 });
  const { plan } = await driver.reviewPickup(d, first.id, vehicle.id);
  assert.equal(plan.remainingKg, 200);
  const { trip } = await driver.acceptRoute(d, plan.planId);
  const second = (
    await farmer.createFarmerRequest(f2, {
      ...crop,
      productName: 'Carrots',
      quantityKg: 200,
      pickupAddress: 'Bhaktapur',
      pickupCoordinates: point(27.67),
    })
  ).request;
  const match = (await driver.requestBoard(d)).requests[0].matches[0];
  assert.equal(match.extending, true);
  assert.equal(match.remainingKg, 200);
  assert.equal((await farmer.farmerRequestMatches(f2, second.id)).candidates[0].remainingWeightKg, 200);
  const [suggested] = (await driver.routeOptions(d)).routes;
  assert.equal(suggested.tripId,trip.id);
  assert.equal(suggested.total,5000);
  assert.equal(suggested.stops.find(s=>s.id===first.id).action,'booked');
  const revised = (await driver.reviewPickup(d, second.id, vehicle.id, [{id:second.id, revision:second.revision}])).plan;
  assert.equal(revised.weightKg, 500);
  assert.equal(revised.savedMeters, 1000);
  assert.equal((await driver.acceptRoute(d, revised.planId)).trip.id, trip.id);
  assert.equal((await driver.requestBoard(d)).requests.length, 0);
  const trips = (await driver.driverTrips(d)).trips;
  assert.equal(trips.length, 1);
  assert.equal(trips[0].remainingKg, 0);
  for (const [token, request] of [
    [f1, first],
    [f2, second],
  ]) {
    const { progress } = await farmer.farmerRequestDetail(token, request.id);
    assert.equal(progress.totalStops, 2);
    assert.equal(progress.weightKg, 500);
    assert.equal(progress.sequence, trips[0].stops.find((stop) => stop.requestId === request.id).sequence);
  }
  clock=Date.parse('2030-05-10T03:15:00Z');
  await driver.startRide(d, trip.id, {
    revision: trips[0].revision,
    loadMinutes: 5,point:trips[0].startPoint,accuracy:5,timestamp:clock,
  });
  for (const stop of (await driver.ownTrip(d, trip.id)).trip.stops) {
    await driver.sharePosition(d,trip.id,{point:stop.point,accuracy:5,timestamp:clock});
    await driver.arriveAt(d, trip.id, stop.requestId);
    await driver.confirmStop(d, trip.id, stop.requestId);
  }
  await driver.sharePosition(d,trip.id,{point:crop.marketCoordinates,accuracy:5,timestamp:clock});
  await driver.confirmStop(d, trip.id);
  const after = await admin.requestBoard(a);
  assert.equal(after.summary.activeTrips, 0);
  assert.equal(after.requests.length, 2);
  assert.ok(
    after.requests.every(
      (r) => r.status === 'delivered' && r.trip.totalStops === 2 && r.trip.weightKg === 500,
    ),
  );
});
