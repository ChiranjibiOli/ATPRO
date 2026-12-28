import { vehiclePrice, joinQuote } from './fare-preview.js';
import { verified } from './verification.js';
import { randomUUID } from 'node:crypto';
import { missingPins, validateCoordinates } from './geo.js';
import { openPickup } from './requests.js';
import { offerReadiness, shiftKey } from './offers.js';

// A pending offer from before departure never silently authorizes a live detour.
export const bidKey = (ready) =>
  shiftKey(ready.declaration) + (ready.live ? '@' + ready.trip.id + '@' + ready.anchor.expires : '');
export function proposalTarget(db, driverId, requestId, vehicleId, now) {
  const r = db.requests?.find((r) => r.id === requestId);
  const v = db.vehicles?.find((v) => v.id === vehicleId && v.driverId === driverId);
  if (!v || !r || !openPickup(r, now) || !r.publishPickup || (!r.openMatching && !r.allowProposals)) return;
  const invitation = db.offers?.findLast(
    (o) =>
      o.requestId === r.id &&
      o.vehicleId === v.id &&
      o.driverId === driverId &&
      o.requestRevision === (r.revision ?? 1),
  );
  if (invitation?.status === 'declined' || db.tripAssignments?.some((a) => a.requestId === r.id)) return;
  const ready = offerReadiness(db, r, vehicleId, now, { provisional: true });
  if (ready.error) return;
  return { r, v, trip: ready.trip, pendingPins: !!ready.pendingPins, shift: bidKey(ready) };
}
export const currentBids = (db, r) =>
  (db.proposals ?? []).filter(
    (b) => b.requestId === r.id && b.revision === (r.revision ?? 1) && b.status === 'pending',
  );
export function visibleBids(db, r, now) {
  if (!openPickup(r, now)) return [];
  return currentBids(db, r).flatMap((b) => {
    const target = proposalTarget(db, b.driverId, r.id, b.vehicleId, now);
    if (!target || target.shift !== b.shift) return [];
    const v = target.v;
    return [
      {
        id: b.id,
        pendingPins: target.pendingPins,
        vehicleId: v.id,
        plate: v.registrationPlate,
        verified: verified(
          db,
          db.users.find((u) => u.id === v.driverId),
          v.id,
        ),
        driverName: db.users.find((u) => u.id === (target.trip?.operatorId ?? v.driverId))?.name,
        ...vehiclePrice(v),
        vehicleType: v.vehicleType,
        bodyType: v.bodyType,
        capacityKg: v.maximumWeightKg,
        quote: joinQuote(db, v, r, target.trip),
      },
    ];
  });
}
export function storeBid(db, userId, requestId, input, now, shift, quote) {
  const target = proposalTarget(db, userId, requestId, input.vehicleId, now);
  if (!target || target.shift !== shift || (target.r.revision ?? 1) !== input.revision)
    return { status: 409, error: 'Pickup changed. Refresh the board.' };
  if (
    currentBids(db, target.r).some(
      (b) => b.driverId === userId && b.vehicleId === input.vehicleId && b.shift === shift,
    )
  )
    return { status: 409, error: 'Pickup offer already sent.' };
  const bid = {
    id: randomUUID(),
    driverId: userId,
    requestId,
    vehicleId: input.vehicleId,
    shift,
    pendingPins: target.pendingPins,
    revision: input.revision,
    status: 'pending',
    quote,
    createdAt: new Date(now).toISOString(),
  };
  (db.proposals ??= []).push(bid);
  return { status: 201, id: bid.id };
}

// Fill only missing points. Normal edits still invalidate all old offers.
// Saving map pins never reserves payload or accepts a bid.
export function completePins(db, request, input, now) {
  const missing = missingPins(request);
  if (!openPickup(request, now) || !request.publishPickup || !missing.length)
    return { status: 409, error: 'Refresh this pickup or reschedule it if the window closed.' };
  const keys = missing.map((name) => name + 'Coordinates');
  if (Object.keys(input).some((key) => key !== 'revision' && !keys.includes(key)))
    return { status: 400, error: 'Only missing map pins can be added here.' };
  const points = {};
  for (const key of keys) {
    const result = validateCoordinates(input[key]);
    if (!result.valid) return { status: 400, error: 'Confirm every missing location on the map.' };
    points[key] = result.point;
  }
  for (const bid of currentBids(db, request)) {
    if (!bid.pendingPins) continue;
    bid.revision = (request.revision ?? 1) + 1;
    bid.pendingPins = false;
  }
  Object.assign(request, points);
}
