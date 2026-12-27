import { verified } from './verification.js';
import { marketKey, samePoint, validateCoordinates } from './geo.js';
import { compatibleHandlingPair } from './product-compatibility.js';
import { previewVehicleEligibility, shiftEnd } from './availability.js';
import { nepalPickupAt, pickupWindowEnd, timeNpt } from './requests.js';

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
export function loadFor(db, vehicle, date, now) {
  const trip = activeTrip(db, vehicle, date);
  if (!trip) return { committed: [], remaining: capacity(vehicle) };
  if (trip.driverId !== vehicle.driverId || trip.vehicleId !== vehicle.id)
    return { error: 'Another vehicle is booked for this driver on this date.' };
  const live = trip.status === 'in_transit';
  const anchor = live ? db.routingOrigin?.(trip, now) : null;
  if (live && (!anchor || localDate(now) !== date || !trip.startedAt || trip.perKg !== 10))
    return { error: 'Open the active trip and choose Add pickups while parked.' };
  const assignments = (db.tripAssignments ?? [])
    .filter((a) => a.tripId === trip.id)
    .sort((a, b) => a.sequence - b.sequence);
  const stops = assignments.map((a) => db.requests.find((r) => r.id === a.requestId));
  const onboard = [],
    committed = [];
  let remaining = capacity(vehicle),
    deadline = Infinity;
  if (!stops.length) return { error: 'No booked stops.' };
  if (stops.length >= 23) return { error: 'This trip has reached the stop limit.' };
  for (const [i, a] of assignments.entries()) {
    const r = stops[i];
    if (!r || a.sequence !== i + 1) return { error: 'The booked stops have changed.' };
    if (live && a.status === 'picked_up' && r.status === 'in_transit' && !committed.length) {
      const quantityKg = a.actualKg ?? a.weightKg;
      onboard.push({ ...r, quantityKg });
      remaining -= grams(quantityKg);
      deadline = Math.min(
        deadline,
        Math.max(Date.parse(a.arrivedAt ?? a.pickedUpAt), Date.parse(r.pickupAt)) +
          r.maxTransitHours * 3600000,
        r.deliverBy ? Date.parse(r.deliverBy) : Infinity,
      );
    } else if (a.status === 'pending_pickup' && r.status === 'assigned' && !a.arrivedAt) {
      committed.push(r);
      remaining -= grams(r.quantityKg);
    } else return { error: 'Finish loading at the current stop before adding a pickup.' };
  }
  if (live && (!(deadline > now) || remaining <= 0))
    return { error: 'No time or capacity for additional pickups.' };
  const destination = {
    marketName: trip.marketName,
    marketCoordinates: trip.marketPoint ?? stops[0].marketCoordinates,
  };
  return {
    trip,
    committed,
    remaining,
    destination,
    onboard,
    deadline,
    anchor,
    live,
    loadedGrams: onboard.reduce((s, r) => s + grams(r.quantityKg), 0),
  };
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
    {
      date,
      time,
      weightKg: request.quantityKg,
      anyTime: request.pickupMode === 'any',
      windowEnd: pickupWindowEnd(request),
    },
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
  if (
    (!declaration && vehicle.status !== 'registered') ||
    (grams(request.quantityKg) > capacity(vehicle) &&
      (!declaration || request.quantityKg <= vehicle.maximumWeightKg))
  )
    reasons.push(
      vehicle.status !== 'registered'
        ? 'This vehicle is not registered.'
        : request.quantityKg + ' kg exceeds this vehicle’s ' + vehicle.maximumWeightKg + ' kg payload limit.',
    );
  if (request.handling === 'chilled' && vehicle.bodyType !== 'refrigerated')
    reasons.push('Chilled produce requires a refrigerated vehicle.');
  if (request.handling === 'fragile' && vehicle.bodyType === 'open')
    reasons.push('Fragile produce needs a covered or refrigerated vehicle.');
  if (
    !compatibleHandlingPair(request, request) ||
    !['vegetable', 'fruit', 'grain', 'other'].includes(request.category)
  )
    reasons.push('Unsupported product or handling.');
  if (
    request.fareMode === 'shared' &&
    request.maxTruckKg != null &&
    vehicle.maximumWeightKg > request.maxTruckKg
  )
    reasons.push(
      'This vehicle exceeds the farmer’s ' + request.maxTruckKg + ' kg limit. Select a smaller vehicle.',
    );
  const load = loadFor(db, vehicle, date, now);
  if (load.trip && (load.trip.fareMode === 'shared') !== (request.fareMode === 'shared'))
    reasons.push('This trip has different fare terms. Finish it first.');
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
    if (
      db.strictVerification &&
      [...load.onboard, ...load.committed].some((r) => !verified(db.users.find((u) => u.id === r.farmerId)))
    )
      reasons.push('A booked account requires verification.');
    if ([...load.onboard, ...load.committed].some((r) => !compatibleHandlingPair(request, r)))
      reasons.push('Incompatible with cargo already booked.');
  }
  const start = declaration && Math.max(now, Date.parse(nepalPickupAt(date, declaration.startTime)));
  const end = declaration && Math.min(shiftEnd(declaration), load.deadline ?? Infinity);
  if (
    declaration &&
    !scheduleReasons.length &&
    (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
  )
    reasons.push('The shift has ended.');
  if (request.deliverBy && Date.parse(request.deliverBy) <= (start ?? now))
    reasons.push(
      'Delivery is due by ' +
        timeNpt(request.deliverBy) +
        ' NPT. The earliest start is ' +
        timeNpt(start ?? now) +
        '. Choose a later deadline or an earlier shift.',
    );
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
    origin: load.anchor?.point ?? declaration?.startCoordinates,
    serviceSeconds: (load.live ? load.trip.loadMinutes : (load.trip?.plannedLoadMinutes ?? 5)) * 60,
    blockingReasons: reasons,
    reasons: declaration ? reasons : [...reasons, ...scheduleReasons],
    startPinned: validateCoordinates(declaration?.startCoordinates).valid,
  };
}

// A new trip can leave when the earliest booked farmer is ready and the
// vehicle is on shift. An active vehicle replans from the current time.
export function departureTime(loads, start, live = false) {
  return live ? start : Math.max(start, Math.min(...loads.map((r) => Date.parse(r.pickupAt))));
}

export function routeStop(request, start) {
  const ready = (Date.parse(request.pickupAt) - start) / 1000;
  return {
    id: request.id,
    weightKg: request.quantityKg,
    earliestArrivalSeconds: Math.max(0, ready),
    latestArrivalSeconds: (pickupWindowEnd(request) - start) / 1000,
    maxTransitSeconds: request.maxTransitHours * 3600,
    ...(request.deliverBy ? { deliveryDeadlineSeconds: (Date.parse(request.deliverBy) - start) / 1000 } : {}),
  };
}
