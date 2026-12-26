import { verified } from './verification.js';
import { marketKey, samePoint, validateCoordinates } from './geo.js';
import { compatibleHandlingPair } from './product-compatibility.js';
import { previewVehicleEligibility } from './availability.js';
import { nepalPickupAt, pickupWindowEnd } from './requests.js';

export const localDate = (iso) =>
  new Date((typeof iso === 'number' ? iso : Date.parse(iso)) + 345 * 60000).toISOString().slice(0, 10);
export const grams = (kg) => Math.ceil(kg * 1000 - 1e-7);
export const capacity = (vehicle) => Math.floor(vehicle.maximumWeightKg * 1000 + 1e-7);
export const activeTrip = (db, vehicle, date) =>
  db.trips?.find(
    (t) =>
      (t.vehicleId === vehicle.id || t.driverId === vehicle.driverId) &&
      t.pickupDate === date &&
      ['accepted', 'in_transit'].includes(t.status),
  );

export function sameDestination(request, market) {
  return (
    marketKey(request.marketName) === marketKey(market.marketName) &&
    samePoint(request.marketCoordinates, market.marketCoordinates)
  );
}

// Resolve committed stops from the store. The phone can never supply the existing load.
export function loadFor(db, vehicle, date) {
  const trip = activeTrip(db, vehicle, date);
  if (!trip) return { committed: [], remaining: capacity(vehicle) };
  if (trip.driverId !== vehicle.driverId || trip.vehicleId !== vehicle.id)
    return { error: 'Another vehicle is booked for this driver on this date.' };
  if (trip.status !== 'accepted') return { error: 'Pickup has started. This route is closed.' };
  const assignments = (db.tripAssignments ?? [])
    .filter((a) => a.tripId === trip.id)
    .sort((a, b) => a.sequence - b.sequence);
  const committed = assignments.map((a) => db.requests.find((r) => r.id === a.requestId));
  if (
    !committed.length ||
    committed.some(
      (r, i) =>
        r?.status !== 'assigned' ||
        assignments[i].status !== 'pending_pickup' ||
        assignments[i].sequence !== i + 1,
    )
  )
    return { error: 'The booked stops have changed.' };
  if (committed.length >= 23) return { error: 'This trip has reached the stop limit.' };
  const remaining = capacity(vehicle) - committed.reduce((sum, r) => sum + grams(r.quantityKg), 0);
  const destination = {
    marketName: trip.marketName,
    marketCoordinates: trip.marketPoint ?? committed[0].marketCoordinates,
  };
  return { trip, committed, remaining, destination };
}

// Shared preliminary checks for Farmer, Driver, invitation and booking. Road checks follow at review.
export function vehicleMatch(db, request, vehicle, now, { pendingPins = false } = {}) {
  const date = localDate(request.pickupAt);
  const time = new Date(Date.parse(request.pickupAt) + 345 * 60000).toISOString().slice(11, 16);
  const declaration = db.availability?.find(
    (a) => a.vehicleId === vehicle.id && a.driverId === vehicle.driverId && a.date === date,
  );
  const { reasons: scheduleReasons } = previewVehicleEligibility(
    vehicle,
    declaration,
    { date, time, weightKg: request.quantityKg },
    now,
  );
  const reasons = declaration ? [...scheduleReasons] : [];
  if (
    db.strictVerification &&
    (!verified(
      db.users.find((u) => u.id === vehicle.driverId),
      vehicle.id,
    ) ||
      !verified(db.users.find((u) => u.id === request.farmerId)))
  )
    reasons.push('Both accounts and this vehicle require verification.');
  if (!declaration && (vehicle.status !== 'registered' || grams(request.quantityKg) > capacity(vehicle)))
    reasons.push('Vehicle or payload unavailable.');
  if (request.handling === 'chilled' && vehicle.bodyType !== 'refrigerated')
    reasons.push('Chilled produce requires a refrigerated vehicle.');
  if (request.handling === 'fragile' && vehicle.bodyType === 'open')
    reasons.push('Fragile produce needs a covered or refrigerated vehicle.');
  if (
    !compatibleHandlingPair(request, request) ||
    !['vegetable', 'fruit', 'grain', 'other'].includes(request.category)
  )
    reasons.push('Unsupported product or handling.');
  const load = loadFor(db, vehicle, date);
  if (load.error) reasons.push(load.error);
  else if (load.trip) {
    // A provisional offer can refer to the same named market. A road plan
    // and any actual booking always require a matching destination pin.
    const unresolved =
      pendingPins &&
      !validateCoordinates(request.marketCoordinates).valid &&
      marketKey(request.marketName) === marketKey(load.destination.marketName);
    if (!unresolved && !sameDestination(request, load.destination))
      reasons.push('Different destination from the booked market.');
    if (grams(request.quantityKg) > load.remaining)
      reasons.push('Only ' + load.remaining / 1000 + ' kg left on this trip.');
    if (load.committed.some((r) => !compatibleHandlingPair(request, r)))
      reasons.push('Incompatible with cargo already booked.');
  }
  const start = declaration && Math.max(now, Date.parse(nepalPickupAt(date, declaration.startTime)));
  const end = declaration && Date.parse(nepalPickupAt(date, declaration.endTime));
  if (declaration && (!Number.isFinite(start) || !Number.isFinite(end) || end <= start))
    reasons.push('The shift has ended.');
  if (request.deliverBy && Date.parse(request.deliverBy) <= (start ?? now))
    reasons.push('The market deadline is too early.');
  if (
    load.committed?.some(
      (r) => pickupWindowEnd(r) <= start || (r.deliverBy && Date.parse(r.deliverBy) <= start),
    )
  )
    reasons.push('A booked pickup window has closed.');
  return {
    vehicle,
    declaration,
    date,
    start,
    end,
    ...load,
    blockingReasons: reasons,
    reasons: declaration ? reasons : [...reasons, ...scheduleReasons],
    startPinned: validateCoordinates(declaration?.startCoordinates).valid,
  };
}

export function routeStop(request, start) {
  const ready = (Date.parse(request.pickupAt) - start) / 1000;
  return {
    id: request.id,
    weightKg: request.quantityKg,
    earliestArrivalSeconds: Math.max(0, ready),
    latestArrivalSeconds: ready + 3600,
    maxTransitSeconds: request.maxTransitHours * 3600,
    ...(request.deliverBy ? { deliveryDeadlineSeconds: (Date.parse(request.deliverBy) - start) / 1000 } : {}),
  };
}
