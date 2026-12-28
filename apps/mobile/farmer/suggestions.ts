import type { Coordinates } from '../src/auth/client';
import type { Place } from '../src/domain/forms';

export type Group = {
  market: string;
  pin?: Coordinates | null;
  times: string[];
  windows?: { from: string; until: string; estimate?: string; category: string }[];
  categories: string[];
  handling: string;
  odor: string;
  weightKg: number;
  farmers: number;
  count: number;
  remainingKg?: number;
  capacityKg?: number;
  perKg?: number;
};
export type Groups = Record<string, Group[]>;
type Selection = {
  day: string;
  pickupMode: 'any' | 'range' | 'hour';
  time: string;
  until: string;
  deadline: string;
  kg: number;
  handling: string;
  odor: string;
  market: Place;
  maxTruckKg?: number;
};
export type Option = {
  group: Group;
  day: string;
  at: string;
  category: string;
  estimate?: string;
  matches: boolean;
  cost?: number;
  delay: number;
  daysAway: number;
};
const key = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');

// Compare local civil minutes. The server remains responsible for route and availability checks.
export function poolOptions(days: Groups, q: Selection, now = Date.now()) {
  const today = new Date(now + 345 * 60000).toISOString();
  const options: Option[] = [];
  const from = q.pickupMode === 'any' ? 0 : minutes(q.time);
  const until = q.pickupMode === 'any' ? 1440 : q.pickupMode === 'range' ? minutes(q.until) : from + 60;
  const latest = q.deadline ? minutes(q.deadline) : 1440;
  for (const [day, groups] of Object.entries(days)) {
    if (day < today.slice(0, 10)) continue;
    const earliest = day === today.slice(0, 10) ? minutes(today.slice(11, 16)) + 1 : 0;
    for (const group of groups) {
      const { remainingKg, capacityKg, pin } = group;
      if (
        (key(q.market.name) && key(q.market.name) !== key(group.market)) ||
        (q.market.point &&
          pin &&
          (Math.abs(q.market.point.latitude - pin.latitude) > 0.0001 ||
            Math.abs(q.market.point.longitude - pin.longitude) > 0.0001)) ||
        group.handling !== q.handling ||
        (q.odor !== 'neutral' && group.odor !== 'neutral' && q.odor !== group.odor) ||
        (remainingKg != null && q.kg > remainingKg) ||
        (capacityKg && q.maxTruckKg && capacityKg > q.maxTruckKg)
      )
        continue;
      // Omit the estimated cost when some occupants are private or already include this farmer.
      const cost =
        remainingKg != null &&
        capacityKg &&
        group.perKg &&
        q.kg > 0 &&
        Math.abs(capacityKg - remainingKg - group.weightKg) < 0.0001
          ? Math.round(group.perKg * (q.kg + (remainingKg - q.kg) / (group.farmers + 1)) * 100) / 100
          : undefined;
      for (const w of group.windows ?? []) {
        const first = Math.max(earliest, minutes(w.from)),
          last = Math.min(1439, minutes(w.until), latest);
        if (first >= last) continue;
        const overlaps = first < until && last > from && from < until;
        const start = overlaps ? Math.max(first, from) : first;
        const end = overlaps ? Math.min(last, until) : last;
        if (start >= end) continue;
        const estimate =
          w.estimate && minutes(w.estimate) >= first && minutes(w.estimate) < last ? w.estimate : undefined;
        const at =
          start === 0 && end === 1439 && w.until === '24:00' && !q.deadline
            ? 'Any time'
            : clock(start) + '–' + clock(end);
        const daysAway = Math.abs(Date.parse(day) - Date.parse(q.day)) / 86400000;
        const delay = Math.abs(
          (estimate ? minutes(estimate) : start) - (q.pickupMode === 'any' ? start : from),
        );
        options.push({
          day,
          group,
          at,
          estimate,
          category: w.category,
          cost,
          daysAway,
          delay,
          matches: day === q.day && overlaps,
        });
      }
    }
  }
  // Booked trucks have known space. Prefer a lower share, then a nearer day and pickup time.
  options.sort(
    (a, b) =>
      Number(b.group.remainingKg != null) - Number(a.group.remainingKg != null) ||
      (a.cost ?? Infinity) - (b.cost ?? Infinity) ||
      a.daysAway - b.daysAway ||
      a.delay - b.delay ||
      b.group.farmers - a.group.farmers ||
      a.day.localeCompare(b.day) ||
      a.at.localeCompare(b.at),
  );
  const selected: Option[] = [],
    alternatives: Option[] = [];
  const seen = new Set<string>(),
    otherDays = new Set<string>();
  for (const x of options) {
    const id = [x.day, groupsIndex(x), x.category, x.at, x.estimate].join('/');
    if (seen.has(id)) continue;
    seen.add(id);
    if (x.matches) selected.push(x);
    else if (!otherDays.has(x.day) && alternatives.length < 3) {
      alternatives.push(x);
      otherDays.add(x.day);
    }
  }
  function groupsIndex(x: Option) {
    return days[x.day].indexOf(x.group);
  }
  return { selected, alternatives, highlighted: [...new Set(options.map((o) => o.day))] };
}
