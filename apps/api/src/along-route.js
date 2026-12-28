// Compare a separate pickup and delivery with a booked route. No booking,
// stop, price or dispatch permission is created by this comparison.
import { marketKey, validateCoordinates } from './geo.js';
import { localDate, vehicleMatch, differentMarket } from './pooling.js';
import { pickupWindowEnd } from './requests.js';

const within = (r, arrival) => !r.deliverBy || arrival <= Date.parse(r.deliverBy);

// Point 0 is the start. The original market is last. The two extra
// points are a pickup and its own drop-off, always in that order.
export function compareDetour(committed, extra, match, matrix) {
  const n = committed.length,
    finish = n + 3,
    pick = n + 1,
    drop = n + 2;
  const { durationsSeconds: seconds, distancesMeters: meters } = matrix;
  const departure = Math.max(match.start, Date.parse(match.trip.plannedDeparture) || 0);
  const service = match.serviceSeconds * 1000;
  function measure(order) {
    let at = departure,
      distance = 0,
      previous = 0;
    const loaded = new Map();
    for (const i of order) {
      distance += meters[previous][i];
      at += 1000 * seconds[previous][i];
      previous = i;
      if (at > match.end) return;
      if (i === finish || i === drop) {
        for (const [r, ready] of loaded) {
          if (i === drop && r !== extra) continue;
          if (!within(r, at) || at - ready > r.maxTransitHours * 3600000) return;
        }
        if (i === drop) {
          if (!loaded.delete(extra)) return;
          at += service;
        }
      } else {
        const r = i === pick ? extra : committed[i - 1];
        at = Math.max(at, Date.parse(r.pickupAt));
        if (at > pickupWindowEnd(r)) return;
        loaded.set(r, at);
        at += service;
      }
    }
    if (!Number.isFinite(at + distance)) return;
    return { at, distance };
  }
  const order = committed.map((_, i) => i + 1).concat(finish);
  const base = measure(order);
  if (!base || base.distance <= 0) return;
  let best;
  for (let a = 0; a <= n; a++)
    for (let b = a + 1; b <= n + 1; b++) {
      const trial = [...order];
      trial.splice(a, 0, pick);
      trial.splice(b, 0, drop);
      const result = measure(trial);
      if (!result) continue;
      const extraMeters = Math.max(0, Math.ceil(result.distance - base.distance));
      const extraSeconds = Math.max(0, Math.ceil((result.at - base.at) / 1000));
      if (extraMeters > Math.min(3000, base.distance * 0.1) || extraSeconds > 900) continue;
      if (
        !best ||
        extraMeters < best.extraMeters ||
        (extraMeters === best.extraMeters && extraSeconds < best.extraSeconds)
      )
        best = { extraMeters, extraSeconds };
    }
  return best;
}

export function corridorChecks(db, driverId, rows, now) {
  const checks = [];
  const byId = new Map(db.requests.map((r) => [r.id, r]));
  for (const row of rows) {
    if (!(row.openMatching || row.allowProposals) || row.missingPins?.length) continue;
    const r = byId.get(row.id);
    if (!r?.publishPickup) continue;
    for (const m of row.matches) {
      if (m.reason !== differentMarket) continue;
      const v = db.vehicles.find((v) => v.id === m.vehicleId && v.driverId === driverId);
      if (!v) continue;
      const ctx = vehicleMatch(db, r, v, now);
      const t = ctx.trip;
      if (
        !t ||
        t.status !== 'accepted' ||
        t.needsReplan ||
        !ctx.startPinned ||
        ctx.reasons.length !== 1 ||
        ctx.reasons[0] !== differentMarket ||
        ctx.committed.length > 21 ||
        !validateCoordinates(t.marketPoint).valid ||
        marketKey(r.marketName) === marketKey(t.marketName)
      )
        continue;
      checks.push(async (matrixFor) => {
        const matrix = await matrixFor([
          ctx.origin,
          ...ctx.committed.map((c) => c.pickupCoordinates),
          r.pickupCoordinates,
          r.marketCoordinates,
          t.marketPoint,
        ]);
        const detour = compareDetour(ctx.committed, r, ctx, matrix);
        if (!detour) return;
        return {
          ...detour,
          requestId: r.id,
          revision: r.revision ?? 1,
          vehicleId: v.id,
          tripId: t.id,
          plate: v.registrationPlate,
          destination: t.marketName,
          date: localDate(r.pickupAt),
        };
      });
    }
  }
  return checks;
}
