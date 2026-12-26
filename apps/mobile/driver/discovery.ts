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

// Keep a stale or filtered stop out of a suggestion. Booked stops are mandatory
// and no longer appear on the public board.
export function visibleRoutes(routes: import('./api.ts').RouteOption[], rows: Listing[]) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return routes.filter((route) =>
    route.stops.every((stop) => {
      if (stop.action === 'booked') return true;
      const row = byId.get(stop.id);
      const match = row?.matches?.find((m) => m.vehicleId === route.vehicleId);
      if (!row || (row.revision ?? 1) !== stop.revision || !match) return false;
      return stop.action === 'review'
        ? !match.reason && !!(row.openMatching || match.invited)
        : !!match.canPropose && !!match.sent === (stop.action === 'sent');
    }),
  );
}

export const refreshMs = 20_000;

// Board and suggestions refresh independently. Wait for matching revisions and
// vehicle permissions before showing a capacity estimate with incomplete pins.
export function visiblePendingLoads(
  loads: import('./api.ts').PendingLoad[],
  rows: Listing[],
  tripId?: string,
) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return loads.flatMap((load) => {
    if (tripId && load.tripId !== tripId) return [];
    const items: Listing[] = [];
    for (const ref of load.items) {
      const row = byId.get(ref.id);
      const m = row?.matches?.find((m) => m.vehicleId === load.vehicleId);
      if (
        !row ||
        (row.revision ?? 1) !== ref.revision ||
        !m ||
        (m.reason && !m.canPropose) ||
        (m.extendingTripId ?? undefined) !== load.tripId
      )
        return [];
      items.push(row);
    }
    if (!items.some((r) => r.missingPins?.length)) return [];
    return [{ ...load, items }];
  });
}
