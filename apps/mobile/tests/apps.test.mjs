import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAdmin } from '../../api/src/admin.js';
import { createApp } from '../../api/src/app.js';
import { JsonStore } from '../../api/src/store.js';
import { login, me, logout } from '../src/auth/client.ts';
import { register } from '../src/auth/register.ts';
import { matchesApp, sessionStore } from '../src/auth/session.ts';
import * as farmer from '../farmer/api.ts';
import * as driver from '../driver/api.ts';
import * as admin from '../admin/api.ts';
import { dateAhead } from '../src/domain/forms.ts';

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
  const api = createApp({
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
  const date = dateAhead(1);
  const point = (latitude) => ({ latitude, longitude: 85.32 });
  const { vehicle } = await driver.registerVehicle(d, {
    registrationPlate: 'TEST 101',
    vehicleType: 'truck',
    bodyType: 'covered',
    maximumWeightKg: 500,
  });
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
  const { offer } = await farmer.createFarmerOffer(f, request.id, vehicle.id);
  const { plan } = await driver.reviewRoute(d, offer.id);
  const { trip } = await driver.acceptRoute(d, plan.planId);
  assert.equal((await farmer.farmerRequestDetail(f, request.id)).request.status, 'assigned');
  assert.equal((await admin.requestBoard(a)).summary.activeTrips, 1);
  await driver.confirmStop(d, trip.id, request.id);
  assert.equal((await admin.requestBoard(a)).requests[0].status, 'in_transit');
  await driver.confirmStop(d, trip.id);
  await logout(d);
  await assert.rejects(me(d), { status: 401 });
  assert.equal((await farmer.farmerRequests(f)).requests[0].status, 'delivered');
  assert.equal((await admin.requestBoard(a)).requests[0].status, 'delivered');
});
