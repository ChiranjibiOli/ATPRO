import test from 'node:test';
import assert from 'node:assert/strict';
import { pickupsFor, visibleRoutes, visiblePendingLoads, refreshMs } from '../driver/discovery.ts';

const item = {
  id: 'a',
  marketName: 'Kalimati',
  productName: 'Tomato',
  category: 'vegetable',
  status: 'pending',
  quantityKg: 300,
  openMatching: true,
  pickupAt: '2027-01-01T03:15:00Z',
  distanceToPickup: 8300,
  matches: [{ vehicleId: 'v', plate: 'BA 123', remainingKg: 500 }],
};
const second = {
  ...item,
  id: 'b',
  productName: 'Apple',
  quantityKg: 200,
  category: 'fruit',
  distanceToPickup: 2100,
};
const other = { ...item, id: 'c', distanceToPickup: undefined, pickupAt: '2027-01-02T01:15:00Z' };
const config = { date: '', radius: 0, sort: 'nearest', matched: false, query: '' };
test('nearest, product, term, Nepal dates and distance filters handle missing pins', () => {
  const ids = (f) => pickupsFor([item, other, second], { ...config, ...f }).map((r) => r.id);
  assert.deepEqual(ids({}), ['b', 'a', 'c']);
  assert.deepEqual(ids({ radius: 5 }), ['b']);
  assert.deepEqual(ids({ query: 'vegetable' }), ['a', 'c']);
  assert.deepEqual(ids({ query: 'APP' }), ['b']);
  assert.deepEqual(ids({ date: '2027-01-02' }), ['c']);
  assert.deepEqual(ids({ sort: 'soonest' }), ['a', 'b', 'c']);
  assert.deepEqual(ids({ sort: 'product' }), ['b', 'a', 'c']);
});
test('server combinations stay intact across filters, edits, lost consent and different vehicles', () => {
  const routes = [
    {
      vehicleId: 'v',
      stops: [
        { id: 'a', revision: 1, action: 'review' },
        { id: 'b', revision: 1, action: 'offer' },
        { id: 'past', action: 'booked' },
      ],
    },
  ];
  const b = {
    ...second,
    openMatching: false,
    matches: [{ vehicleId: 'v', canPropose: true, reason: 'Farmer approval required.' }],
  };
  assert.deepEqual(visibleRoutes(routes, [item, b]), routes);
  assert.deepEqual(visibleRoutes(routes, [item]), []);
  for (const change of [{ revision: 2 }, { openMatching: false }, { matches: [{ vehicleId: 'other' }] }])
    assert.deepEqual(visibleRoutes(routes, [{ ...item, ...change }, b]), []);
  assert.deepEqual(visibleRoutes(routes, [item, { ...b, matches: [{ ...b.matches[0], sent: true }] }]), []);
  assert.equal(60000 / refreshMs, 3);
});

test('incomplete loads stay visible at any distance until booked, filtered or edited', () => {
  const missing = {
    ...second,
    distanceToPickup: undefined,
    missingPins: ['pickup'],
    matches: [{ vehicleId: 'v', canPropose: true, reason: 'Pin needed' }],
  };
  const estimate = {
    vehicleId: 'v',
    items: [
      { id: 'a', revision: 1 },
      { id: 'b', revision: 1 },
    ],
  };
  const rows = pickupsFor([{ ...item, distanceToPickup: 95000 }, missing], { ...config, matched: true });
  assert.deepEqual(visiblePendingLoads([estimate], rows)[0].items, rows);
  assert.deepEqual(visiblePendingLoads([estimate], rows, 'another-trip'), []);
  assert.deepEqual(visiblePendingLoads([estimate], [item]), []);
  for (const change of [
    { revision: 2 },
    { missingPins: [] },
    { matches: [] },
    { matches: [{ vehicleId: 'v', reason: 'Full' }] },
  ])
    assert.deepEqual(visiblePendingLoads([estimate], [item, { ...missing, ...change }]), []);
});
