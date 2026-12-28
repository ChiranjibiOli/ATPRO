import test from 'node:test';
import assert from 'node:assert/strict';
import { poolOptions } from '../farmer/suggestions.ts';

const day = '2030-05-10',
  next = '2030-05-11',
  now = Date.parse(day + 'T01:15:00Z');
const pin = { latitude: 27.69, longitude: 85.32 };
const group = {
  market: 'Kalimati',
  pin,
  weightKg: 600,
  remainingKg: 400,
  capacityKg: 1000,
  perKg: 10,
  farmers: 1,
  count: 1,
  handling: 'standard',
  odor: 'neutral',
  windows: [{ from: '09:00', until: '11:00', estimate: '09:30', category: 'vegetable' }],
};
const query = {
  day,
  pickupMode: 'hour',
  time: '09:15',
  kg: 300,
  handling: 'standard',
  odor: 'strong_odor',
  market: { name: '  KALIMATI ', point: pin },
};
test('selected market, odor, handling, weight and max truck limit narrow highlighted dates', () => {
  const incompatible = [
    { market: 'Balkhu' },
    { pin: { ...pin, latitude: 27.6 } },
    { odor: 'odor_sensitive' },
    { handling: 'chilled' },
    { remainingKg: 299 },
  ].map((p) => ({ ...group, ...p }));
  const result = poolOptions({ [day]: [...incompatible, group], [next]: incompatible }, query, now);
  assert.deepEqual(result.highlighted, [day]);
  assert.equal(result.selected.length, 1);
  const [match] = result.selected;
  assert.equal(match.at, '09:15–10:15');
  assert.equal(match.estimate, '09:30');
  assert.equal(match.cost, 3500);
  assert.equal(poolOptions({ [day]: [group] }, { ...query, maxTruckKg: 900 }, now).selected.length, 0);
});
test('other times and dates favor lower shared fare, hide partial cost estimates and clamp market deadlines', () => {
  const full = { ...group, weightKg: 700, remainingKg: 300 };
  const later = '2030-05-12';
  const result = poolOptions(
    { [day]: [group], [next]: [full], [later]: [{ ...group, weightKg: 400 }] },
    { ...query, time: '07:30', deadline: '09:45' },
    now,
  );
  assert.equal(result.selected.length, 0);
  assert.deepEqual(
    result.alternatives.map((x) => x.day),
    [next, day, later],
  );
  assert.equal(result.alternatives[0].at, '09:00–09:45');
  assert.equal(result.alternatives[0].cost, 3000);
  assert.equal(result.alternatives[2].cost, undefined);
});
test('any time keeps open requests without inventing capacity, fares or stop estimates', () => {
  const pending = {
    ...group,
    remainingKg: undefined,
    capacityKg: undefined,
    windows: [{ from: '00:00', until: '24:00', category: 'grain' }],
  };
  const [x] = poolOptions({ [day]: [pending] }, { ...query, pickupMode: 'any' }, now).selected;
  assert.equal(x.category, 'grain');
  assert.equal(x.at, '07:01–23:59');
  assert.equal(x.cost, undefined);
  assert.equal(x.estimate, undefined);
  assert.deepEqual(poolOptions({ [day]: [group] }, query, now + 5 * 3600000).highlighted, []);
});
