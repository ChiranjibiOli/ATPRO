import type { Listing } from '../src/auth/client.ts';
import { findListings, nepal } from '../src/domain/forms.ts';

type Filter = {
  date: string;
  radius: number;
  query: string;
  matched: boolean;
  sort: 'nearest' | 'soonest' | 'product';
};
export function pickupsFor(items: Listing[], f: Filter) {
  return findListings(items, f.query)
    .filter(
      (r) =>
        (!f.date || nepal(r.pickupAt).slice(0, 10) === f.date) &&
        (!f.matched || r.matches?.some((m) => !m.reason || m.canPropose)) &&
        (!f.radius || (r.distanceToPickup != null && r.distanceToPickup <= f.radius * 1000)),
    )
    .sort((a, b) => {
      const byTime = a.pickupAt.localeCompare(b.pickupAt);
      if (f.sort === 'product') return a.productName.localeCompare(b.productName) || byTime;
      if (f.sort === 'nearest')
        return (a.distanceToPickup ?? Infinity) - (b.distanceToPickup ?? Infinity) || byTime;
      return byTime;
    });
}

// Group only bookable loads visible after filtering. The API rechecks pins, time,
// payload, cargo and consent before previewing, then checks again at acceptance.
export function sharedChoices(rows: Listing[]) {
  type Group = {
    date: string;
    market: string;
    plate: string;
    vehicleId: string;
    free: number;
    items: Listing[];
    extending: boolean;
  };
  const groups = new Map<string, Group>();
  for (const row of rows) {
    for (const m of row.matches ?? []) {
      if (m.reason || (!row.openMatching && !m.invited) || m.remainingKg == null) continue;
      const date = nepal(row.pickupAt).slice(0, 10);
      const key = JSON.stringify([
        date,
        row.marketName.toLowerCase().trim().replace(/\s+/g, ' '),
        m.vehicleId,
      ]);
      const g = groups.get(key) ?? {
        date,
        market: row.marketName,
        plate: m.plate,
        vehicleId: m.vehicleId,
        free: m.remainingKg,
        items: [] as Listing[],
        extending: !!m.extending,
      };
      g.items.push(row);
      groups.set(key, g);
    }
  }
  return [...groups.values()].flatMap((g) => {
    const first = g.items.find(
      (a) =>
        g.extending ||
        g.items.some(
          (b) =>
            a.id !== b.id &&
            Math.round(a.quantityKg * 1000) + Math.round(b.quantityKg * 1000) <= Math.round(g.free * 1000),
        ),
    );
    if (!first) return [];
    const ids = [first.id, ...g.items.filter((i) => i.id !== first.id).map((i) => i.id)].slice(0, 100);
    return [{ ...g, first, ids }];
  });
}
