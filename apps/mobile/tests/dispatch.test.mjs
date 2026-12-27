import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pickupWindow,
  vehicleLabel,
  editPlace,
  findListings,
  formErrors,
  mapUrl,
  nepal,
  when,
} from '../src/domain/forms.ts';
import { login, ApiError } from '../src/auth/client.ts';
import { register } from '../src/auth/register.ts';
import { requestBoard as adminBoard } from '../admin/api.ts';
import { requestBoard as driverBoard, reviewRoute, acceptRoute, confirmStop } from '../driver/api.ts';
test('credentials validate identity, password confirmation and length', () => {
  assert.deepEqual(
    formErrors('test@example.org', 'long passphrase', { name: 'Ram', confirm: 'long passphrase' }),
    {},
  );
  const fields = formErrors('bad', 'short', { name: ' ', confirm: 'other' });
  assert.deepEqual(Object.keys(fields).sort(), ['confirmPassword', 'email', 'name', 'password']);
});
test('changing a name invalidates its old pin and board search includes places and crops', () => {
  const point = { latitude: 27.66, longitude: 85.32 },
    place = { name: 'Thimi', point };
  assert.equal(editPlace(place, 'Thimi'), place);
  assert.equal(editPlace(place, 'Kalimati').point, null);
  assert.equal(mapUrl(point), 'https://www.openstreetmap.org/?mlat=27.66&mlon=85.32#map=17/27.66/85.32');
  const rows = [
    { productName: 'Tomatoes', pickupName: 'Thimi', marketName: 'Kalimati', status: 'pending' },
    { productName: 'Maize', pickupName: null, status: 'in_transit' },
  ];
  for (const q of ['tom', ' THIMI ', 'Kalimati']) assert.deepEqual(findListings(rows, q), [rows[0]]);
  assert.deepEqual(findListings(rows, 'in transit'), [rows[1]]);
});
test('Nepal dates roll over independent of device timezone', () => {
  assert.equal(nepal('2026-12-24T18:15:00Z').slice(0, 10), '2026-12-25');
  assert.equal(when('2026-12-24T18:15:00Z'), '25 Dec · 00:00');
});
test('authenticated screens send server IDs and bearer session to their own endpoints', async (t) => {
  process.env.EXPO_PUBLIC_API_URL = 'http://localhost:4100/';
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([
      url.split('/api/')[1],
      options.method,
      options.headers.Authorization,
      options.body && JSON.parse(options.body),
    ]);
    return Response.json({});
  });
  await login({ email: 'user@example.org', password: 'sample', role: 'driver' });
  await register({
    role: 'farmer',
    name: 'Ram',
    email: 'ram@example.org',
    password: 'sample',
    confirmPassword: 'sample',
  });
  await adminBoard('t');
  await driverBoard('t');
  await reviewRoute('t', 'offer');
  await acceptRoute('t', 'plan');
  await confirmStop('t', 'trip', 'request');
  await confirmStop('t', 'trip');
  assert.deepEqual(
    calls.map((c) => c[0]),
    [
      'auth/login',
      'auth/register',
      'admin/requests',
      'driver/requests',
      'driver/offers/offer/route?single=1',
      'driver/plans/plan/accept',
      'driver/trips/trip/pickups/request/confirm',
      'driver/trips/trip/deliver',
    ],
  );
  assert.equal(calls[0][3].role, 'driver');
  assert.equal(calls[1][3].confirmPassword, 'sample');
  assert.ok(calls.slice(2).every((c) => c[2] === 'Bearer t'));
  assert.deepEqual(calls[5][3], {});
});
test('an expired session and network loss are distinguishable', async (t) => {
  process.env.EXPO_PUBLIC_API_URL = 'http://localhost:4100';
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'Session expired.' }, { status: 401 }),
  );
  await assert.rejects(adminBoard('expired'), (e) => e instanceof ApiError && e.status === 401);
  globalThis.fetch.mock.mockImplementation(async () => {
    throw new Error();
  });
  await assert.rejects(driverBoard('test'), (e) => e instanceof ApiError && e.status === 0);
});

test('booking labels use Nepal dates, hide all-day midnight and show operational vehicle details', () => {
  const pickupAt = '2030-05-09T18:15:00Z';
  assert.equal(pickupWindow({ pickupAt, pickupMode: 'any' }), '10 May · Any time');
  assert.equal(pickupWindow({ pickupAt: '2030-05-10T03:15:00Z' }), '10 May · 09:00 – 10:00');
  assert.equal(
    pickupWindow({ pickupAt, pickupMode: 'range', pickupUntil: '2030-05-10T10:15:00Z' }),
    '10 May · 00:00 – 16:00',
  );
  assert.equal(
    vehicleLabel({ plate: 'BA 123', vehicleType: 'mini_truck', bodyType: 'covered', capacityKg: 500 }),
    'BA 123 · Mini truck · Covered · 500 kg',
  );
});
