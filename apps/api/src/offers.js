import { routeFailure } from './route-reasons.js';
import { vehiclePrice } from './fare-preview.js';
import { randomUUID } from 'node:crypto';
import { departureTime, activeTrip, localDate, routeStop, vehicleMatch } from './pooling.js';
import { missingPins } from './geo.js';
import { evaluatePickupRoute } from './optimization.js';
export const occupied = (db, vehicle, date) => !!activeTrip(db, vehicle, date);

export const shiftKey = (a) =>
  JSON.stringify([
    a.date,
    a.startTime,
    a.endTime,
    ...(a.allDay ? ['allDay'] : []),
    a.startAddress,
    a.startCoordinates?.latitude,
    a.startCoordinates?.longitude,
  ]);

const sameMarket = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const offerPublic = (offer) => ({
  id: offer.id,
  requestId: offer.requestId,
  vehicleId: offer.vehicleId,
  status: offer.status,
  marketName: offer.marketName,
  pickupDate: offer.pickupDate,
  weightKg: offer.weightKg,
  distanceMeters: offer.distanceMeters,
  durationSeconds: offer.durationSeconds,
  expiresAt: offer.expiresAt,
  createdAt: offer.createdAt,
});

export function offerReadiness(db, request, vehicleId, now, { provisional = false } = {}) {
  if (request?.status !== 'pending') return { error: 'Request is no longer pending.' };
  const vehicle = (db.vehicles ?? []).find((v) => v.id === vehicleId);
  if (!vehicle) return { error: 'Vehicle is unavailable.' };
  const missing = missingPins(request);
  const pendingPins = provisional && missing.length > 0;
  const context = vehicleMatch(db, request, vehicle, now, { pendingPins });
  if (context.reasons.length) return { error: context.reasons[0] };

  if (missing.length && !pendingPins)
    return { error: 'The farmer needs to pin the ' + missing.join(' and ') + '.' };
  if (!context.startPinned) return { error: 'Pin the starting place in Schedule.' };
  if (pendingPins && context.live) return { error: 'A pickup needs both map pins to join a moving trip.' };
  if (pendingPins) return { ...context, pendingPins: true };
  return {
    ...context,
    points: [context.origin, request.pickupCoordinates, request.marketCoordinates],
  };
}
export function proposedOffer(db, request, ready, matrix, now) {
  const { vehicle, declaration, date, start: earliest, end } = ready;
  const start = departureTime([...ready.committed, request], earliest, ready.live);
  if (start >= end) return { error: 'The pickup time falls outside the shift.' };
  const problem = {
    pickups: [{ ...routeStop(request, start), serviceSeconds: ready.serviceSeconds ?? 300 }],
    vehicleCapacityKg: vehicle.maximumWeightKg,
    maxRouteSeconds: (end - start) / 1000,
    distancesMeters: matrix.distancesMeters,
    durationsSeconds: matrix.durationsSeconds,
  };
  const result = evaluatePickupRoute(problem, [1]);
  if (!result.feasible) return { error: routeFailure(problem, start, [1], ready) };
  return {
    offer: {
      id: randomUUID(),
      farmerId: request.farmerId,
      fullLoad: request.fareMode === 'shared' ? vehiclePrice(vehicle).fullLoad : undefined,
      driverId: vehicle.driverId,
      shift: shiftKey(declaration),
      vehicleId: vehicle.id,
      requestId: request.id,
      requestRevision: request.revision ?? 1,
      status: 'proposed',
      marketName: request.marketName,
      pickupDate: date,
      weightKg: request.quantityKg,
      distanceMeters: result.distanceMeters,
      durationSeconds: result.durationSeconds,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 30 * 60_000).toISOString(),
    },
  };
}
export function transitionOffer(db, offerId, driverId, decision, now) {
  const offer = (db.offers ?? []).find((o) => o.id === offerId && o.driverId === driverId);
  if (!offer) return { status: 404, error: 'Offer not found.' };
  if (offer.status !== 'proposed') return { status: 409, error: 'Offer already resolved.' };
  if (Date.parse(offer.expiresAt) <= now) return { status: 409, error: 'Offer expired.' };
  if (decision === 'decline') {
    offer.status = 'declined';
    offer.updatedAt = new Date(now).toISOString();
    return { status: 200, offer: offerPublic(offer) };
  }
  const request = (db.requests ?? []).find((r) => r.id === offer.requestId && r.farmerId === offer.farmerId);
  const ready = request && offerReadiness(db, request, offer.vehicleId, now);
  if (
    !request ||
    request.status !== 'pending' ||
    (request.revision ?? 1) !== offer.requestRevision ||
    ready.error ||
    ready.vehicle.driverId !== driverId ||
    (offer.shift && offer.shift !== shiftKey(ready.declaration)) ||
    !sameMarket(request.marketName, offer.marketName) ||
    localDate(request.pickupAt) !== offer.pickupDate ||
    request.quantityKg !== offer.weightKg
  )
    return { status: 409, error: 'Request or vehicle availability changed.' };
  if (
    (db.trips ?? []).some(
      (t) =>
        t.vehicleId === offer.vehicleId &&
        t.pickupDate === offer.pickupDate &&
        ['accepted', 'in_transit'].includes(t.status),
    ) ||
    (db.tripAssignments ?? []).some((a) => a.requestId === offer.requestId)
  )
    return { status: 409, error: 'Vehicle or request already booked.' };
  const trip = {
    id: randomUUID(),
    driverId,
    vehicleId: offer.vehicleId,
    marketName: offer.marketName,
    pickupDate: offer.pickupDate,
    status: 'accepted',
    distanceMeters: offer.distanceMeters,
    durationSeconds: offer.durationSeconds,
    acceptedAt: new Date(now).toISOString(),
  };
  db.trips ??= [];
  db.tripAssignments ??= [];
  db.trips.push(trip);
  db.tripAssignments.push({
    tripId: trip.id,
    requestId: request.id,
    sequence: 1,
    weightKg: request.quantityKg,
    status: 'pending_pickup',
  });
  request.status = 'assigned';
  request.revision = (request.revision ?? 1) + 1;
  request.updatedAt = new Date(now).toISOString();
  offer.status = 'accepted';
  offer.tripId = trip.id;
  offer.updatedAt = new Date(now).toISOString();
  return { status: 200, offer: offerPublic(offer), trip };
}
