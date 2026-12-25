import test from 'node:test';
import assert from 'node:assert/strict';
import { pickupsFor, sharedChoices } from '../driver/discovery.ts';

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
test('merge suggestions never mix dates, markets, vehicles or approvals', () => {
  assert.deepEqual(sharedChoices([item, second, other])[0].ids, ['a', 'b']);
  for (const change of [
    { marketName: 'Other' },
    { quantityKg: 200.001 },
    { openMatching: false, allowProposals: true },
    { matches: [{ vehicleId: 'x', remainingKg: 500 }] },
    { matches: [{ ...item.matches[0], reason: 'No shift' }] },
  ])
    assert.equal(sharedChoices([item, { ...second, ...change }]).length, 0);
  assert.equal(sharedChoices([{ ...item, matches: [{ ...item.matches[0], extending: true }] }]).length, 1);
});
