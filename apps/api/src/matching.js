import { vehicleMatch, capacity, grams } from './pooling.js';
import { directoryEntry } from './direct.js';
import { openPickup } from './requests.js';
import { compatibleHandlingPair } from './product-compatibility.js';

import { marketKey as normalizeMarket, samePoint } from './geo.js';

const nepalDateTime = (iso) => {
  const instant = Date.parse(iso);
  if (!Number.isFinite(instant)) return null;
  const local = new Date(instant + 345 * 60000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
};

/** Read-only candidate pool. Does not reserve a vehicle, approve it, or create a trip. */
export function previewRequestMatches(db, request, now = Date.now()) {
  const pickup = nepalDateTime(request.pickupAt);
  if (!pickup) throw new Error('Stored pickup instant is invalid');
  const marketKey = normalizeMarket(request.marketName);
  const groupRequests = (db.requests ?? []).filter(
    (r) =>
      openPickup(r, now) &&
      (r.id === request.id ||
        r.fareMode !== 'shared' ||
        (r.publishPickup && (r.allowProposals || r.openMatching))) &&
      normalizeMarket(r.marketName) === marketKey &&
      (!request.marketCoordinates ||
        !r.marketCoordinates ||
        samePoint(r.marketCoordinates, request.marketCoordinates)) &&
      nepalDateTime(r.pickupAt)?.date === pickup.date,
  );
  const candidates = (db.vehicles ?? [])
    .map((vehicle) => directoryEntry(db, request, vehicle, now))
    .sort(
      (a, b) =>
        Number(b.eligible && b.startPinned) - Number(a.eligible && a.startPinned) ||
        Number(b.canRequest) - Number(a.canRequest) ||
        Number(b.joiningTrip) - Number(a.joiningTrip) ||
        a.remainingWeightKg - b.remainingWeightKg,
    );
  return {
    requestId: request.id,
    group: {
      marketName: request.marketName,
      pickupDate: pickup.date,
      pendingRequestCount: groupRequests.length,
      totalWeightKg: Number(groupRequests.reduce((sum, r) => sum + r.quantityKg, 0).toFixed(3)),
    },
    candidates,
    allocation: previewGroupAllocation(db, groupRequests, db.vehicles ?? [], now),
    note: 'Read-only preliminary preview. No approval, reservation, route, volume, perishability, driver acceptance or booking is verified. Grouped requests may not all fit together.',
  };
}

/** Deterministic, read-only, first-fit-decreasing capacity proposal.
 * Each request is indivisible. Vehicle/time/product checks apply per request.
 * Integer grams prevent floating-point capacity oversubscription.
 */
export function previewGroupAllocation(db, requests, vehicles, now = Date.now()) {
  const ordered = [...requests]
    .filter((r) => Number.isFinite(r.quantityKg) && r.quantityKg > 0)
    .sort((a, b) => b.quantityKg - a.quantityKg || a.id.localeCompare(b.id));
  const bins = [...vehicles]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((vehicle) => ({
      vehicle,
      capacityGrams: capacity(vehicle),
      usedGrams: 0,
      count: 0,
      cargo: [],
    }));
  const bookedDrivers = new Set();
  let assignedGrams = 0;
  let assignedRequestCount = 0;
  for (const request of ordered) {
    const pickup = nepalDateTime(request.pickupAt);
    if (!pickup) continue;
    const weight = grams(request.quantityKg);
    if (!Number.isSafeInteger(weight) || weight <= 0) continue;
    for (const bin of bins) {
      if (weight > bin.capacityGrams - bin.usedGrams) continue;
      if (!bin.count && bookedDrivers.has(bin.vehicle.driverId)) continue;
      if (bin.cargo.some((r) => !compatibleHandlingPair(r, request))) continue;
      const load = vehicleMatch(db, request, bin.vehicle, now);
      if (
        load.reasons.length ||
        weight > load.remaining - bin.usedGrams ||
        load.committed.length + bin.count >= 23
      )
        continue;
      bin.capacityGrams = load.remaining;
      bookedDrivers.add(bin.vehicle.driverId);
      bin.cargo.push(request);
      bin.usedGrams += weight;
      bin.count++;
      assignedGrams += weight;
      assignedRequestCount++;
      break;
    }
  }
  const totalGrams = ordered.reduce((sum, r) => sum + grams(r.quantityKg), 0);
  return {
    assignedRequestCount,
    unassignedRequestCount: requests.length - assignedRequestCount,
    assignedWeightKg: assignedGrams / 1000,
    unassignedWeightKg: Math.max(0, totalGrams - assignedGrams) / 1000,
    vehicles: bins
      .filter((b) => b.count > 0)
      .map((b) => ({
        vehicleId: b.vehicle.id,
        allocatedRequestCount: b.count,
        allocatedWeightKg: b.usedGrams / 1000,
        remainingWeightKg: (b.capacityGrams - b.usedGrams) / 1000,
      })),
    note: 'Provisional first-fit weight allocation with handling and odor checks. No capacity is reserved. Road travel, time windows along a route, perishability, volume, driver approval/acceptance and bookings are not verified.',
  };
}
