import { optimizePickups } from './optimized-preview.js';
import { marketKey } from './geo.js';
import { localDate, sameDestination, grams, loadFor, capacity } from './pooling.js';
import { compatibleHandlingLoad } from './product-compatibility.js';
import { offerReadiness } from './offers.js';
import { farePreview } from './fare-preview.js';

// Work on board matches so an invitation, a declined pickup and an offer never
// acquire different permissions merely because they appear in a suggested route.
function eligibleGroups(db, driverId, listings, now) {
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
          sameDestination(r, x.market),
      );
      if (!g) {
        const ready = offerReadiness(db, r, vehicle.id, now);
        if (ready.error) continue;
        g = { ...ready, market: ready.destination ?? r, handling: r.handling, items: [] };
        groups.push(g);
      }
      g.items.push({ r, action: match.reason ? (match.sent ? 'sent' : 'offer') : 'review' });
    }
  }
  // Partition before calculating pairs, keeping the existing 25-point matrix limit.
  // Adjacent batches overlap by one candidate to allow a cross-batch match.
  const batches = [];
  for (const g of groups) {
    const size = 23 - g.committed.length;
    for (let i = 0; i < g.items.length; i += Math.max(1, size - (g.committed.length ? 0 : 1))) {
      const items = g.items.slice(i, i + size);
      if (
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

function alternatives(g, matrix, items) {
  const { vehicle, market, declaration, committed, date, start, end } = g;
  const locked = committed.map((r) => ({ r, action: 'booked' }));
  const offset = locked.length;
  const prefix = Array.from({ length: offset + 1 }, (_, i) => i);
  const results = new Map();
  for (const selection of selections(items.length, offset)) {
    const pool = [...locked, ...selection.map((i) => items[i])];
    const requests = pool.map((x) => x.r);
    if (requests.length < 2) continue;
    if (
      items.length + offset <= 6 &&
      (selection.reduce((s, i) => s + grams(items[i].r.quantityKg), 0) > g.remaining ||
        !compatibleHandlingLoad(requests))
    )
      continue;
    const indices = [...prefix, ...selection.map((i) => i + offset + 1), items.length + offset + 1];
    const roads = project(matrix, indices);
    const route = optimizePickups(requests, vehicle, start, end, roads, offset);
    if (!route) continue;
    const { improved, separateMeters } = route;
    const stops = improved.order.map((i, j) => {
      const { r, action } = pool[i - 1];
      return {
        id: r.id,
        revision: r.revision ?? 1,
        action,
        productName: r.productName,
        category: r.category,
        quantityKg: r.quantityKg,
        pickupName: r.publishPickup ? r.pickupAddress : null,
        legMeters: roads.distancesMeters[improved.order[j - 1] ?? 0][i],
      };
    });
    const farmers = new Set(improved.order.map((i) => requests[i - 1].farmerId)).size;
    if (stops.length < 2 || improved.distanceMeters >= separateMeters) continue;
    const key = stops
      .map((s) => s.id)
      .sort()
      .join('/');
    if (results.has(key) && results.get(key).distanceMeters <= improved.distanceMeters) continue;
    results.set(key, {
      vehicleId: vehicle.id,
      plate: vehicle.registrationPlate,
      tripId: g.trip?.id,
      pickupDate: date,
      startName: declaration.startAddress,
      marketName: market.marketName,
      handling: g.handling,
      farmerCount: farmers,
      weightKg: improved.weightKg,
      capacityKg: vehicle.maximumWeightKg,
      distanceMeters: improved.distanceMeters,
      durationSeconds: improved.durationSeconds,
      savedMeters: separateMeters - improved.distanceMeters,
      marketLegMeters: roads.distancesMeters[improved.order.at(-1)].at(-1),
      total: farePreview(vehicle, requests, improved.order).total,
      // Preserve the selected savings seed for a reproducible review.
      seed: requests[offset].id,
      stops,
    });
  }
  return [...results.values()];
}

// A weight check is useful before every stop is pinned, but never invent a
// road leg, an arrival time or a confirmed stop for an incomplete request.
function pendingLoads(db, driverId, listings) {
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
      const load = loadFor(db, vehicle, date);
      if (load.error) continue;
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
      const all = [...load.committed, ...candidates];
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
export async function suggestPools(db, driverId, listings, now, matrixProvider, page = 0) {
  const groups = eligibleGroups(db, driverId, listings, now);
  const pages = Math.max(1, Math.ceil(groups.length / 4));
  const current = Math.min(page, pages - 1);
  const result = {
    pendingLoads: pendingLoads(db, driverId, listings),
    routes: [],
    unavailable: 0,
    limited: false,
    page: current,
    pages,
  };
  const batches = await Promise.all(
    groups.slice(current * 4, current * 4 + 4).map(async (g) => {
      const { items } = g;
      if (items.length + g.committed.length > 6) result.limited = true;
      const points = [
        g.declaration.startCoordinates,
        ...g.committed.map((r) => r.pickupCoordinates),
        ...items.map((i) => i.r.pickupCoordinates),
        g.market.marketCoordinates,
      ];
      let matrix;
      try {
        matrix = await matrixProvider(points);
      } catch {
        result.unavailable++;
        return [];
      }
      return alternatives(g, matrix, items);
    }),
  );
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
  return result;
}
