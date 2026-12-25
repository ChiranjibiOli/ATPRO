import test from 'node:test';
import assert from 'node:assert/strict';
import { displayDate, monthGrid, parts, shiftDay } from '../src/domain/calendar.ts';

test('one selected day survives AD and BS month boundaries in different device time zones', () => {
  const previous = process.env.TZ;
  try {
    for (const zone of ['Asia/Kathmandu', 'Pacific/Kiritimati', 'America/Los_Angeles', 'UTC']) {
      process.env.TZ = zone;
      assert.equal(displayDate('2026-04-14', 'BS'), '1 Baisakh 2083 BS');
      assert.equal(displayDate('2026-12-25', 'BS'), '10 Poush 2083 BS');
      assert.equal(displayDate('2026-12-25', 'AD'), '25 December 2026 AD');
      assert.equal(parts('2026-04-13', 'BS').year, 2082);
      assert.equal(monthGrid('2026-04-14', 'BS').offset, 2);
      assert.equal(monthGrid('2028-02-10', 'AD').days.length, 29);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
test('month navigation has no gaps, including long BS months and leap day', () => {
  for (const era of ['AD', 'BS']) {
    let day = '2026-04-14';
    for (let i = 0; i < 36; i++) {
      const { days, prev, next, offset } = monthGrid(day, era);
      assert.ok(days.includes(day));
      assert.equal(monthGrid(prev, era).next, days[0]);
      assert.equal(monthGrid(next, era).prev, days.at(-1));
      assert.equal(shiftDay(days.at(-1), 1), next);
      days.forEach((d, index) => {
        const current = parts(d, era);
        assert.equal(current.number, index + 1);
        assert.equal(current.weekday, (offset + index) % 7);
      });
      day = next;
    }
  }
});
