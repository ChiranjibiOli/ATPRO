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

export function farePreview(vehicle, requests, order) {
  const shares = order.map((index) => weightShare(requests[index - 1].quantityKg));
  const total = shares.reduce((sum, share) => sum + paisaFor(share.weightKg), 0) / 100;
  return { total, ...vehiclePrice(vehicle), shares };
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
