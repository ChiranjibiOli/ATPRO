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
  assert.equal(trip.cost, 2000);
  assert.equal(assignments[1].share, 1000);
  assert.equal(assignments[0].share, 1000);
});
test('on legacy bookings, actual kg change only that farmer’s fare and totals reconcile in paisa', () => {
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
  assert.equal(stops[0].share, 705.5);
  assert.equal(stops[1].share, 1806.6);
});

test('a 700 kg truck earns NPR 7000 at capacity regardless of mileage or stop order', async () => {
  const { farePreview } = await import('../src/fare-preview.js');
  const v = { maximumWeightKg: 700, rate: 99, fullLoad: 500 };
  const requests = [{ quantityKg: 100 }, { quantityKg: 200 }, { quantityKg: 400 }];
  for (const order of [
    [1, 2, 3],
    [3, 2, 1],
    [2, 1, 3],
  ]) {
    const quote = farePreview(v, requests, order);
    assert.equal(quote.total, 7000);
    assert.equal(quote.perKg, 10);
    assert.equal(quote.fullLoad, 7000);
    for (const [i, n] of order.entries()) {
      assert.equal(quote.shares[i].share, requests[n - 1].quantityKg * 10);
      assert.equal(quote.shares[i].distanceCost, 0);
    }
  }
  assert.equal(farePreview(v, requests, [1]).total, 1000);
  const trip = { capacityKg: 700, perKg: 10 };
  const stops = [
    { weightKg: 100, outMeters: 90000 },
    { weightKg: 100, outMeters: 1000 },
  ];
  allocate(trip, stops);
  assert.deepEqual(
    stops.map((a) => a.share),
    [1000, 1000],
  );
  stops[1].actualKg = 99.999;
  allocate(trip, stops);
  assert.equal(trip.cost, 1999.99);
  assert.equal(stops[0].share, 1000);
});

test('a ride already on the road before the pricing change can finish on its original terms', () => {
  const trip = { status: 'in_transit', capacityKg: 500, rate: 30, fullLoad: 1000 };
  const stops = [
    { weightKg: 300, outMeters: 4000 },
    { weightKg: 200, outMeters: 10000 },
  ];
  allocate(trip, stops);
  assert.equal(trip.cost, 1420);
  assert.deepEqual(
    stops.map((s) => s.share),
    [900, 520],
  );
});

test('unused truck cost is equal per distinct farmer down to the paisa', async () => {
  const { sharedFare } = await import('../src/fare-preview.js');
  const cases = [
    [[500], [10000]],
    [
      [600, 300],
      [6500, 3500],
    ],
    [
      [300, 200, 100],
      [4333.34, 3333.33, 2333.33],
    ],
    [
      [600, 400],
      [6000, 4000],
    ],
    [
      [0.001, 999.999],
      [0.01, 9999.99],
    ],
  ];
  for (const [weights, expected] of cases) {
    const loads = weights.map((quantityKg, i) => ({ quantityKg, id: 'request' + i, farmerId: 'farmer' + i }));
    const { total, shares } = sharedFare(1000, loads);
    assert.equal(total, 10000);
    assert.equal(
      shares.reduce((sum, x) => sum + Math.round(x.share * 100), 0),
      1000000,
    );
    assert.deepEqual(
      shares.map((x) => x.share),
      expected,
    );
    assert.deepEqual(sharedFare(1000, loads.reverse()).shares.reverse(), shares);
  }
  const repeat = [
    { id: 'p1', farmerId: 'A', quantityKg: 450 },
    { id: 'p2', farmerId: 'A', quantityKg: 150 },
    { id: 'p3', farmerId: 'B', quantityKg: 300 },
  ];
  const { shares, farmerCount } = sharedFare(1000, repeat);
  assert.equal(farmerCount, 2);
  assert.equal(shares[0].share + shares[1].share, 6500);
  assert.equal(shares[0].farmerTotal, 6500);
  assert.equal(shares[2].share, 3500);
  assert.throws(() => sharedFare(899.999, repeat), RangeError);
});
