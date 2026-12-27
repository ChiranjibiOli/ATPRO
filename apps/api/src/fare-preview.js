import { grams } from './pooling.js';

// The shared truck has one tariff. At NPR 10/kg one gram costs one paisa.
// Dates, detours and pickup order are inputs to the route only.
export const PER_KG = 10;
const paisaFor = (kg) => Math.round((grams(kg) * PER_KG) / 10);
export const weightShare = (kg) => ({
  weightKg: grams(kg) / 1000,
  perKg: PER_KG,
  share: paisaFor(kg) / 100,
  loadCost: paisaFor(kg) / 100,
  distanceCost: 0,
});
export const vehiclePrice = (v) => ({
  perKg: PER_KG,
  fullLoad: Math.floor(v.maximumWeightKg * 1000 + 1e-7) / 100,
});

// With the current tariff, one gram costs one paisa. Split empty capacity
// once per farmer. Use stable IDs so reordering stops cannot move a paisa.
export function sharedFare(capacityKg, loads) {
  const capacity = Math.floor(capacityKg * 1000 + 1e-7);
  const owners = new Map();
  const shares = loads.map((r) => weightShare(r.quantityKg));
  let unused = capacity;
  loads.forEach((r, i) => {
    if (!r.farmerId || !Number.isFinite(r.quantityKg) || r.quantityKg <= 0)
      throw new TypeError('Missing load owner or weight.');
    if (!owners.has(r.farmerId)) owners.set(r.farmerId, []);
    owners.get(r.farmerId).push(i);
    unused -= grams(r.quantityKg);
  });
  if (!owners.size || unused < 0 || !Number.isSafeInteger(capacity))
    throw new RangeError('Invalid vehicle load.');
  const farmers = owners.size;
  const base = Math.floor(unused / farmers);
  [...owners.keys()].sort().forEach((owner, k) => {
    const portion = base + Number(k < unused % farmers);
    const indices = owners.get(owner).sort((a, b) => loads[a].id.localeCompare(loads[b].id));
    const total = indices.reduce((sum, i) => sum + grams(loads[i].quantityKg), 0);
    let allocated = 0,
      weight = 0;
    for (const i of indices) {
      const kg = grams(loads[i].quantityKg);
      weight += kg;
      const accrued = Math.round((portion * weight) / total);
      const extra = accrued - allocated;
      allocated = accrued;
      Object.assign(shares[i], {
        share: (kg + extra) / 100,
        emptyCost: extra / 100,
        farmerCount: farmers,
        fullLoad: capacity / 100,
        emptyKg: unused / 1000,
        farmerTotal: (total + portion) / 100,
      });
    }
  });
  return {
    fareMode: 'shared',
    total: capacity / 100,
    perKg: PER_KG,
    fullLoad: capacity / 100,
    farmerCount: farmers,
    emptyKg: unused / 1000,
    shares,
  };
}

export function farePreview(vehicle, requests, order, onboard = []) {
  const loads = [...order.map((i) => requests[i - 1]), ...onboard];
  if (loads[0]?.fareMode === 'shared') return sharedFare(vehicle.maximumWeightKg, loads);
  const shares = loads.map((r) => weightShare(r.quantityKg));
  const total = shares.reduce((sum, share) => sum + paisaFor(share.weightKg), 0) / 100;
  return { total, ...vehiclePrice(vehicle), shares };
}

// Price for this farmer if they join the booked loads now. Pending offers
// do not count, and actual weights replace estimates after collection.
export function joinQuote(db, vehicle, r, trip) {
  if (r.fareMode !== 'shared') return weightShare(r.quantityKg);
  const loads = [r];
  if (trip)
    for (const a of db.tripAssignments ?? []) {
      if (a.tripId !== trip.id || a.requestId === r.id) continue;
      const saved = db.requests.find((x) => x.id === a.requestId);
      if (saved) loads.push({ ...saved, quantityKg: a.actualKg ?? a.weightKg });
    }
  return sharedFare(vehicle.maximumWeightKg, loads).shares[0];
}

export function fareAgreed(request, vehicle, maximum) {
  if (request.fareMode !== 'shared') return true;
  if (!vehicle) return false;
  if (maximum != null) return maximum === vehiclePrice(vehicle).fullLoad;
  return request.maxTruckKg != null && vehicle.maximumWeightKg <= request.maxTruckKg;
}

// Project the new tariff over pre-upgrade, unstarted bookings without editing
// the saved file on read. Started rides and historical receipts keep their terms.
export function pendingPrices(db) {
  for (const v of db.vehicles ?? []) {
    delete v.rate;
    Object.assign(v, vehiclePrice(v));
  }
  const vehicles = new Map((db.vehicles ?? []).map((v) => [v.id, v]));
  const pending = new Map();
  for (const t of db.trips ?? []) {
    const v = vehicles.get(t.vehicleId);
    if (t.status !== 'accepted' || !v) continue;
    t.perKg = PER_KG;
    t.fullLoad = v.fullLoad;
    if (!t.needsReplan && t.plannedFare?.perKg !== PER_KG) {
      t.plannedFare = { total: 0, ...vehiclePrice(v) };
      pending.set(t.id, t.plannedFare);
    }
  }
  for (const a of db.tripAssignments ?? []) {
    const fare = pending.get(a.tripId);
    if (!fare) continue;
    a.plannedShare = weightShare(a.weightKg);
    fare.total = (Math.round(fare.total * 100) + paisaFor(a.weightKg)) / 100;
  }
  return db;
}
