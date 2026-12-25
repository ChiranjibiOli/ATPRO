import test from 'node:test';
import assert from 'node:assert/strict';
import { allocate, capMatrix, launch } from '../src/ride.js';

test('the speed ceiling slows a fast leg and preserves a slower road estimate', () => {
  const input = {
    distancesMeters: [
      [0, 1000],
      [1000, 0],
    ],
    durationsSeconds: [
      [0, 10],
      [130, 0],
    ],
  };
  assert.deepEqual(capMatrix(input, 40).durationsSeconds, [
    [0, 90],
    [130, 0],
  ]);
  assert.equal(input.durationsSeconds[0][1], 10);
});
test('a new origin at departure reverses the pickup order and includes loading at each stop', () => {
  const now = Date.parse('2030-05-10T03:15:00Z');
  const trip = { revision: 3, status: 'accepted' };
  const loads = ['a', 'b'].map((id) => ({
    id,
    pickupAt: new Date(now).toISOString(),
    quantityKg: 100,
    maxTransitHours: 1,
  }));
  const assignments = loads.map((r) => ({
    requestId: r.id,
    weightKg: r.quantityKg,
    status: 'pending_pickup',
  }));
  const points = [0, 1, 2, 3].map((i) => ({ latitude: 27 + i / 100, longitude: 85 }));
  const context = {
    trip,
    loads,
    assignments,
    vehicle: { maximumWeightKg: 500 },
    end: now + 3600000,
    points,
    shift: {},
  };
  const matrix = {
    distancesMeters: [
      [0, 3000, 1000, 4000],
      [3000, 0, 2000, 1000],
      [1000, 2000, 0, 3000],
      [4000, 1000, 3000, 0],
    ],
  };
  matrix.durationsSeconds = matrix.distancesMeters.map((row) => row.map((m) => m / 10));
  const input = { rate: 30, fullLoad: 1000, point: points[0], loadMinutes: 5 };
  assert.equal(launch(context, { ...input, loadMinutes: 60 }, matrix, now).status, 409);
  assert.equal(trip.status, 'accepted');
  assert.equal(launch(context, input, matrix, now).status, 200);
  assert.equal(assignments[1].sequence, 1);
  assert.equal(trip.distanceMeters, 4000);
  assert.equal(trip.drivingSeconds, 400);
  assert.equal(trip.durationSeconds, 1000);
  assert.equal(Date.parse(assignments[0].estimatedAt) - now, 600000);
  assert.equal(trip.cost, 490);
  assert.equal(assignments[1].share, 275);
  assert.equal(assignments[0].share, 215);
});
test('rounded shares reconcile to the paisa and actual weights change who pays each leg', () => {
  const trip = { capacityKg: 800, rate: 31.22, fullLoad: 1200.23 };
  const stops = [1, 2, 3].map((n) => ({
    weightKg: 90.33 * n,
    outMeters: 1701.3 * n,
    status: 'pending_pickup',
  }));
  allocate(trip, stops);
  const estimate = trip.cost;
  stops[0].actualKg = 70.55;
  stops[0].status = 'picked_up';
  allocate(trip, stops);
  assert.ok(trip.cost < estimate);
  assert.equal(trip.loadedKg, 70.55);
  assert.equal(
    stops.reduce((n, a) => n + Math.round(a.share * 100), 0),
    Math.round(trip.cost * 100),
  );
  assert.ok(stops[0].carriedMeters > stops[1].carriedMeters);
});

test('shared estimates use the same paid legs, weight split, and exact rounding as an active ride', async () => {
  const { farePreview } = await import('../src/fare-preview.js');
  const v = { maximumWeightKg: 500, rate: 30, fullLoad: 1000 };
  const requests = [{id:'a', quantityKg:300},{id:'b', quantityKg:200}];
  // Empty approach 7 km, A to B 4 km, B to market 10 km. A direct 14 km.
  const distances = [[0,7000,11000,21000],[7000,0,4000,14000],[11000,4000,0,10000],[21000,14000,10000,0]];
  const p = farePreview(v, requests, [1,2], distances);
  assert.equal(p.total,1420);
  assert.equal(p.solo,1720);
  assert.equal(p.savings,300);
  assert.deepEqual(p.shares, [
    {share:900, loadCost:600, distanceCost:300, carriedMeters:14000, solo:1020, savings:120},
    {share:520, loadCost:400, distanceCost:120, carriedMeters:10000, solo:700, savings:180},
  ]);
  assert.equal(farePreview({...v,rate:undefined},requests,[1,2],distances),undefined);
});
