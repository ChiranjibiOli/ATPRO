import { corridorChecks } from './along-route.js';
import { differentMarket } from './pooling.js';
import { selectionReason } from './route-reasons.js';
import { optimizePickups } from './optimized-preview.js';
import { marketKey } from './geo.js';
import { localDate, sameDestination, grams, loadFor, capacity } from './pooling.js';
import { compatibleHandlingLoad } from './product-compatibility.js';
import { offerReadiness } from './offers.js';
import { farePreview } from './fare-preview.js';

// Work on board matches so an invitation, a declined pickup and an offer never
// acquire different permissions merely because they appear in a suggested route.
function eligibleGroups(db, driverId, listings, now, allowSolo) {
  const vehicles = new Map((db.vehicles ?? []).filter((v) => v.driverId === driverId).map((v) => [v.id, v]));
  const byId = new Map((db.requests ?? []).map((r) => [r.id, r]));
  const groups = [];
  for (const row of listings) {
    const r = byId.get(row.id);
    for (const match of row.matches) {
      if (row.missingPins?.length || (match.reason && !match.canPropose)) continue;
      const vehicle = vehicles.get(match.vehicleId);
      if (!vehicle || !r.publishPickup) continue;
      const date = localDate(r.pickupAt);
      let g = groups.find(
        (x) =>
          x.vehicle === vehicle &&
          x.date === date &&
          x.handling === r.handling &&
          x.fareMode === r.fareMode &&
          sameDestination(r, x.market),
      );
      if (!g) {
        const ready = offerReadiness(db, r, vehicle.id, now);
        if (ready.error) continue;
        g = {
          ...ready,
          market: ready.destination ?? r,
          fareMode: r.fareMode,
          handling: r.handling,
          items: [],
        };
        groups.push(g);
      }
      g.items.push({ r, action: match.reason ? (match.sent ? 'sent' : 'offer') : 'review' });
    }
  }
  // Partition before calculating pairs, keeping the existing 25-point matrix limit.
  // Adjacent batches overlap by one candidate to allow a cross-batch match.
  const batches = [];
  for (const g of groups) {
    const size = 23 - g.committed.length - (g.onboard?.length ?? 0);
    for (let i = 0; i < g.items.length; i += Math.max(1, size - (g.committed.length ? 0 : 1))) {
      const items = g.items.slice(i, i + size);
      if (
        allowSolo ||
        g.committed.length ||
        items.some((a, j) =>
          items
            .slice(j + 1)
            .some(
              (b) =>
                grams(a.r.quantityKg) + grams(b.r.quantityKg) <= g.remaining &&
                compatibleHandlingLoad([a.r, b.r]),
            ),
        )
      )
        batches.push({ ...g, items });
      if (i + size >= g.items.length) break;
    }
  }
  return batches;
}

function* selections(n, booked) {
  // Small groups: every subset, in the same priority order as route review.
  if (n + booked <= 6) {
    for (let mask = 1; mask < 2 ** n; mask++)
      yield Array.from({ length: n }, (_, i) => i).filter((i) => mask & (1 << i));
    return;
  }
  // Large boards: grow one savings route per seed, retaining every booking.
  for (let i = 0; i < n; i++) yield [i, ...Array.from({ length: n }, (_, j) => j).filter((j) => j !== i)];
}
function project(matrix, indices) {
  const slice = (m) => indices.map((i) => indices.map((j) => m[i][j]));
  return { distancesMeters: slice(matrix.distancesMeters), durationsSeconds: slice(matrix.durationsSeconds) };
}

function alternatives(g, matrix, items, allowSolo, exact, explain, names) {
  const { vehicle, market, declaration, committed, date, start, end } = g;
  const locked = committed.map((r) => ({ r, action: 'booked' }));
  const offset = locked.length;
  const prefix = Array.from({ length: offset + 1 }, (_, i) => i);
  const results = new Map();
  const choices = exact ? [items.map((_, i) => i)] : selections(items.length, offset);
  for (const selection of choices) {
    const pool = [...locked, ...selection.map((i) => items[i])];
    const requests = pool.map((x) => x.r);
    if (!allowSolo && requests.length < 2) continue;
    if (
      (exact || items.length + offset <= 6) &&
      (selection.reduce((s, i) => s + grams(items[i].r.quantityKg), 0) > g.remaining ||
        !compatibleHandlingLoad(requests))
    )
      continue;
    const indices = [...prefix, ...selection.map((i) => i + offset + 1), items.length + offset + 1];
    const roads = project(matrix, indices);
    const route = optimizePickups(requests, vehicle, start, end, roads, offset, {
      ...g,
      exact,
      explain:
        exact || selection.length === 1 || items.length + offset > 6
          ? (reason) => explain(pool[offset].r, vehicle, reason)
          : undefined,
    });
    if (!route) continue;
    const { improved, separateMeters } = route;
    const stops = improved.order.map((i, j) => {
      const { r, action } = pool[i - 1];
      return {
        id: r.id,
        revision: r.revision ?? 1,
        action,
        farmerName: names.get(r.farmerId),
        productName: r.productName,
        category: r.category,
        quantityKg: r.quantityKg,
        pickupName: r.publishPickup ? r.pickupAddress : null,
        suggestedAt: new Date(route.departure + improved.arrivalSeconds[j] * 1000).toISOString(),
        legMeters: roads.distancesMeters[improved.order[j - 1] ?? 0][i],
      };
    });
    const farmers = new Set(
      [...(g.onboard ?? []), ...improved.order.map((i) => requests[i - 1])].map((r) => r.farmerId),
    ).size;
    if (exact && stops.length !== pool.length) continue;
    if (stops.length === 1 ? !allowSolo : improved.distanceMeters >= separateMeters && !exact) continue;
    const key = stops
      .map((s) => s.id)
      .sort()
      .join('/');
    if (results.has(key) && results.get(key).distanceMeters <= improved.distanceMeters) continue;
    results.set(key, {
      vehicleId: vehicle.id,
      plate: vehicle.registrationPlate,
      vehicleType: vehicle.vehicleType,
      bodyType: vehicle.bodyType,
      checkedAll: requests.length <= 6 && requests.length === stops.length,
      loadMinutes: g.serviceSeconds / 60,
      tripId: g.trip?.id,
      pickupDate: date,
      plannedDeparture: new Date(route.departure).toISOString(),
      startName: g.live ? 'Current position' : declaration.startAddress,
      loadedCount: g.onboard?.length ?? 0,
      live: !!g.live,
      marketName: market.marketName,
      handling: g.handling,
      farmerCount: farmers,
      weightKg: (grams(improved.weightKg) + (g.loadedGrams ?? 0)) / 1000,
      capacityKg: vehicle.maximumWeightKg,
      distanceMeters: improved.distanceMeters,
      durationSeconds: improved.durationSeconds,
      savedMeters: Math.max(0, separateMeters - improved.distanceMeters),
      marketLegMeters: roads.distancesMeters[improved.order.at(-1)].at(-1),
      total: farePreview(vehicle, requests, improved.order, g.onboard).total,
      // Preserve the selected savings seed for a reproducible review.
      seed: requests[offset].id,
      stops,
    });
  }
  return [...results.values()];
}

// A weight check is useful before every stop is pinned, but never invent a
// road leg, an arrival time or a confirmed stop for an incomplete request.
function pendingLoads(db, driverId, listings, now) {
  const options = new Map();
  const byId = new Map((db.requests ?? []).map((r) => [r.id, r]));
  const vehicles = (db.vehicles ?? []).filter((v) => v.driverId === driverId);
  for (const row of listings) {
    if (!row.missingPins?.length) continue;
    for (const m of row.matches) {
      if (!m.canPropose) continue;
      const vehicle = vehicles.find((v) => v.id === m.vehicleId);
      if (!vehicle) continue;
      const date = localDate(row.pickupAt);
      const load = loadFor(db, vehicle, date, now);
      if (load.error || load.live) continue;
      const candidates = [row];
      let weight = grams(row.quantityKg);
      let market = load.destination ?? (row.missingPins.includes('market') ? null : byId.get(row.id));
      // Fill a provisional load in board priority order. Recompute real
      // alternatives from scratch with the road matrix once points are known.
      for (const other of listings) {
        if (candidates.length + load.committed.length >= 23) break;
        if (
          other.id === row.id ||
          !other.pickupName ||
          localDate(other.pickupAt) !== date ||
          marketKey(row.marketName) !== marketKey(other.marketName) ||
          weight + grams(other.quantityKg) > load.remaining ||
          !other.matches.some((x) => x.vehicleId === vehicle.id && (!x.reason || x.canPropose))
        )
          continue;
        const dest = other.missingPins?.includes('market') ? null : byId.get(other.id);
        if (market && dest && !sameDestination(market, dest)) continue;
        if (!compatibleHandlingLoad([...candidates, other])) continue;
        market ??= dest;
        weight += grams(other.quantityKg);
        candidates.push(other);
      }
      if (candidates.length + load.committed.length < 2) continue;
      const key = JSON.stringify([vehicle.id, ...candidates.map((r) => r.id).sort()]);
      if (options.has(key)) continue;
      const all = [...load.committed, ...candidates.map((row) => byId.get(row.id))];
      weight += capacity(vehicle) - load.remaining;
      if (weight > capacity(vehicle) || !compatibleHandlingLoad(all)) continue;
      options.set(key, {
        vehicleId: vehicle.id,
        plate: vehicle.registrationPlate,
        tripId: load.trip?.id,
        marketName: row.marketName,
        date,
        weightKg: weight / 1000,
        capacityKg: vehicle.maximumWeightKg,
        remainingKg: (capacity(vehicle) - weight) / 1000,
        total: farePreview(
          vehicle,
          all,
          all.map((_, i) => i + 1),
        ).total,
        bookedCount: load.committed.length,
        items: candidates.map((r) => ({ id: r.id, revision: r.revision })),
      });
    }
  }
  return [...options.values()];
}

// Suggestions have no plan IDs, never reserve payload and never evict an active
// review. Only the explicit review/accept flow can write an assignment.
export async function suggestPools(db, driverId, listings, now, matrixProvider, page = 0, options = {}) {
  const exact = !!options.selected;
  const allowSolo = exact || options.includeSolo === true;
  if (exact) {
    const ids = new Map(options.selected.map((ref) => [ref.id, ref.revision]));
    listings = listings
      .filter((row) => row.revision === ids.get(row.id))
      .map((row) => ({
        ...row,
        matches: row.matches.filter((m) => m.vehicleId === options.vehicleId),
      }));
  }
  if (!exact && options.vehicleType) {
    const ids = new Set(
      (db.vehicles ?? [])
        .filter((v) => v.driverId === driverId && v.vehicleType === options.vehicleType)
        .map((v) => v.id),
    );
    listings = listings.map((row) => ({ ...row, matches: row.matches.filter((m) => ids.has(m.vehicleId)) }));
  }
  const issues = new Map();
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  const explain = (r, v, reason) => {
    if (reason)
      issues.set(v.id + r.id, { requestId: r.id, revision: r.revision ?? 1, vehicleId: v.id, reason });
  };
  if (allowSolo)
    for (const row of listings)
      for (const m of row.matches) {
        if (row.missingPins?.length && m.canPropose)
          explain(
            row,
            { id: m.vehicleId },
            'Ask the farmer to pin the ' + row.missingPins.join(' and ') + '. You can still send an offer.',
          );
        else if (
          m.reason &&
          m.reason !== differentMarket &&
          !m.canPropose &&
          (row.allowProposals || row.openMatching || m.invited)
        )
          explain(row, { id: m.vehicleId }, m.reason);
      }
  const incompatible =
    exact &&
    selectionReason(
      listings.map((row) => db.requests.find((r) => r.id === row.id)),
      listings[0]?.matches[0]?.remainingKg ?? Infinity,
    );
  let groups = eligibleGroups(db, driverId, listings, now, allowSolo);
  if (exact) groups = groups.filter((g) => g.items.length === options.selected.length);
  const comparisons = allowSolo && !exact ? corridorChecks(db, driverId, listings, now) : [];
  const pages = Math.max(1, Math.ceil(groups.length / 4), Math.ceil(comparisons.length / 4));
  const current = Math.min(page, pages - 1);
  const result = {
    pendingLoads: exact ? [] : pendingLoads(db, driverId, listings, now),
    routes: [],
    issues: [],
    unavailable: 0,
    limited: false,
    page: current,
    pages,
  };
  if (incompatible) return { ...result, reason: incompatible };
  const batches = await Promise.all(
    groups.slice(current * 4, current * 4 + 4).map(async (g) => {
      const { items } = g;
      if (items.length + g.committed.length > 6) result.limited = true;
      const points = [
        g.origin,
        ...g.committed.map((r) => r.pickupCoordinates),
        ...items.map((i) => i.r.pickupCoordinates),
        g.market.marketCoordinates,
      ];
      try {
        const matrix = await matrixProvider(points);
        return alternatives(g, matrix, items, allowSolo, exact, explain, names);
      } catch {
        for (const { r } of items)
          explain(
            r,
            g.vehicle,
            'Road data unavailable. Check the start, pickup and market pins or try again.',
          );
        result.unavailable++;
        return [];
      }
    }),
  );
  if (comparisons.length) {
    const checks = await Promise.allSettled(
      comparisons.slice(current * 4, current * 4 + 4).map((compare) => compare(matrixProvider)),
    );
    result.alongRoute = checks
      .filter((c) => c.status === 'fulfilled' && c.value)
      .map((c) => c.value)
      .sort((a, b) => a.extraMeters - b.extraMeters || a.extraSeconds - b.extraSeconds);
    result.unavailable += checks.filter((c) => c.status === 'rejected').length;
  }
  result.routes = batches
    .flat()
    .sort(
      (a, b) =>
        b.savedMeters - a.savedMeters ||
        a.distanceMeters - b.distanceMeters ||
        a.durationSeconds - b.durationSeconds ||
        b.weightKg - a.weightKg ||
        a.seed.localeCompare(b.seed),
    );
  if (!exact && allowSolo) {
    // Keep a direct route for a post only if there is no shared match for it
    // on this vehicle. Individual review remains available in Pickups.
    const covered = new Set();
    for (const route of result.routes)
      if (route.stops.length > 1) for (const s of route.stops) covered.add(route.vehicleId + s.id);
    for (const p of result.pendingLoads) for (const item of p.items) covered.add(p.vehicleId + item.id);
    result.routes = result.routes.filter(
      (r) => r.stops.length > 1 || !covered.has(r.vehicleId + r.stops[0].id),
    );
  }
  for (const route of result.routes) for (const stop of route.stops) issues.delete(route.vehicleId + stop.id);
  result.issues = [...issues.values()];
  if (exact && !result.routes.length)
    result.reason = result.issues[0]?.reason ?? 'These stops exceed the route limit. Choose fewer pickups.';
  return result;
}
