import NepaliDate from 'nepali-date-converter';
export type Era = 'AD' | 'BS';
const months = 'January February March April May June July August September October November December'.split(
  ' ',
);
export const pad = (n: number) => String(n).padStart(2, '0');
export function shiftDay(day: string, n: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
// The converter reads civil year/month/day from a local Date. Always pass the
// Nepal calendar fields explicitly, regardless of the handset time zone.
export function parts(day: string, era: Era) {
  const [y, m, d] = day.split('-').map(Number);
  if (era === 'BS') {
    try {
      const bs = new NepaliDate(new Date(y, m - 1, d, 12));
      const { year, date, day: weekday } = bs.getBS();
      return { year, number: date, weekday: weekday!, month: bs.format('MMMM') };
    } catch {
      return null;
    }
  }
  return { year: y, number: d, weekday: new Date(day + 'T00:00:00Z').getUTCDay(), month: months[m - 1] };
}
export function displayDate(day: string, era: Era) {
  const p = parts(day, era);
  return p ? p.number + ' ' + p.month + ' ' + p.year + ' ' + era : '';
}
export function monthGrid(day: string, era: Era) {
  const cursor = parts(day, era);
  if (!cursor) return null;
  const first = shiftDay(day, 1 - cursor.number);
  const days: string[] = [];
  for (let i = 0; i < 32; i++) {
    const value = shiftDay(first, i),
      p = parts(value, era);
    if (!p || p.month !== cursor.month || p.year !== cursor.year) break;
    days.push(value);
  }
  return {
    label: cursor.month + ' ' + cursor.year,
    offset: parts(first, era)!.weekday,
    days,
    prev: shiftDay(first, -1),
    next: shiftDay(first, days.length),
  };
}
