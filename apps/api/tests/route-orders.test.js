import test from 'node:test';
import assert from 'node:assert/strict';
import { bestSmallOrder, evaluatePickupRoute } from '../src/optimization.js';
import { optimizePickups } from '../src/optimized-preview.js';

function example(size, seed) {
  const table = (k) =>
    Array.from({ length: size + 2 }, (_, i) =>
      Array.from({ length: size + 2 }, (_, j) =>
        i === j ? 0 : 10 + ((i * 31 + j * 17 + i * j * seed + seed * 13) % k),
      ),
    );
  return {
    pickups: Array.from({ length: size }, (_, index) => ({
      id: String(index + 1),
      weightKg: 50,
      serviceSeconds: 5,
      earliestArrivalSeconds: index * 12,
      latestArrivalSeconds: index === 0 ? 105 : 310,
      maxTransitSeconds: index === 1 ? 205 : 360,
      deliveryDeadlineSeconds: 350,
    })),
    distancesMeters: table(73),
    durationsSeconds: table(33),
    vehicleCapacityKg: 300,
    maxRouteSeconds: 300,
  };
}

// Independent reference: insert one stop in each possible slot, then simulate
// every arrival and the market leg without using the production evaluator.
function reference(p) {
  let orders = [[]];
  for (let i = 1; i <= p.pickups.length; i++)
    orders = orders.flatMap((order) =>
      Array.from({ length: i }, (_, j) => [...order.slice(0, j), i, ...order.slice(j)]),
    );
  let best;
  for (const order of orders) {
    let previous = 0,
      elapsed = 0,
      distance = 0,
      end = p.maxRouteSeconds;
    for (const target of order) {
      const stop = p.pickups[target - 1];
      distance += p.distancesMeters[previous][target];
      elapsed = Math.max(stop.earliestArrivalSeconds, elapsed + p.durationsSeconds[previous][target]);
      if (elapsed > stop.latestArrivalSeconds) end = -1;
      end = Math.min(end, elapsed + stop.maxTransitSeconds, stop.deliveryDeadlineSeconds);
      elapsed += stop.serviceSeconds;
      previous = target;
    }
    elapsed += p.durationsSeconds[previous].at(-1);
    distance += p.distancesMeters[previous].at(-1);
    if (elapsed <= end && (!best || distance < best[0] || (distance === best[0] && elapsed < best[1])))
      best = [distance, elapsed];
  }
  return best;
}

test('shortest feasible order agrees with independent enumeration on 1 to 6 directed pickup sets', () => {
  for (let n = 1; n <= 6; n++) {
    for (let seed = 1; seed <= 10; seed++) {
      const p = example(n, seed),
        expected = reference(p);
      const best = bestSmallOrder(p);
      assert.deepEqual(best ? [best.distanceMeters, best.durationSeconds] : undefined, expected);
      if (best) assert.equal(evaluatePickupRoute(p, best.order).feasible, true);
    }
  }
});
test('shorter roads cannot override waiting, perishability, payload or delivery deadlines', () => {
  const p = example(2, 1);
  p.distancesMeters = [
    [0, 1, 9, 10],
    [4, 0, 1, 11],
    [5, 8, 0, 1],
    [3, 9, 5, 0],
  ];
  p.durationsSeconds = p.distancesMeters;
  p.pickups[1].earliestArrivalSeconds = 60;
  p.pickups[0].maxTransitSeconds = 30;
  assert.equal(evaluatePickupRoute(p, [1, 2]).reason, 'perishability');
  assert.deepEqual(bestSmallOrder(p).order, [2, 1]);
  p.pickups[0].deliveryDeadlineSeconds = 85;
  assert.equal(bestSmallOrder(p), null);
  p.pickups[0].deliveryDeadlineSeconds = 120;
  p.vehicleCapacityKg = 99;
  assert.equal(bestSmallOrder(p), null);
});
test('a complete small order can survive a failed savings merge and keeps the requested day', () => {
  const start = Date.parse('2030-05-10T02:15Z');
  const stops = [0, 1].map((i) => ({
    id: String(i),
    handling: 'standard',
    quantityKg: 50,
    maxTransitHours: 4,
    pickupAt: '2030-05-10T03:15Z',
  }));
  const table = [
    [0, 10, 10, 0],
    [10, 0, 20, 10],
    [10, 20, 0, 10],
    [10, 10, 10, 0],
  ];
  const r = optimizePickups(
    stops,
    { maximumWeightKg: 100 },
    start,
    start + 7200000,
    { distancesMeters: table, durationsSeconds: table },
    0,
    { exact: true },
  );
  assert.equal(r.improved.order.length, 2);
  assert.equal(r.departure, start + 3600000);
  assert.equal(r.improved.distanceMeters, r.separateMeters);
  const large = example(7, 1);
  assert.equal(bestSmallOrder(large), null);
});
