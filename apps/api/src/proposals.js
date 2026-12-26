import { vehiclePrice, weightShare } from './fare-preview.js';
import { verified } from './verification.js';
import { randomUUID } from 'node:crypto';
import { openPickup } from './requests.js';
import { offerReadiness, shiftKey } from './offers.js';

export function proposalTarget(db, driverId, requestId, vehicleId, now) {
  const r = db.requests?.find((r) => r.id === requestId);
  const v = db.vehicles?.find((v) => v.id === vehicleId && v.driverId === driverId);
  if (!v || !r || !openPickup(r, now) || !r.publishPickup || (!r.openMatching && !r.allowProposals)) return;
  const ready = offerReadiness(db, r, vehicleId, now);
  if (ready.error) return;
  return { r, v, shift: shiftKey(ready.declaration) };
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
        vehicleId: v.id,
        verified: verified(
          db.users.find((u) => u.id === v.driverId),
          v.id,
        ),
        driverName: db.users.find((u) => u.id === v.driverId)?.name,
        ...vehiclePrice(v),
        vehicleType: v.vehicleType,
        bodyType: v.bodyType,
        capacityKg: v.maximumWeightKg,
        quote: weightShare(r.quantityKg),
      },
    ];
  });
}
export function storeBid(db, userId, requestId, input, now, shift, quote) {
  const target = proposalTarget(db, userId, requestId, input.vehicleId, now);
  if (!target || target.shift !== shift || (target.r.revision ?? 1) !== input.revision)
    return { status: 409, error: 'Pickup changed. Refresh the board.' };
  if (currentBids(db, target.r).some((b) => b.driverId === userId && b.vehicleId === input.vehicleId && b.shift === shift))
    return { status: 409, error: 'Pickup offer already sent.' };
  const bid = {
    id: randomUUID(),
    driverId: userId,
    requestId,
    vehicleId: input.vehicleId,
    shift,
    revision: input.revision,
    status: 'pending',
    quote,
    createdAt: new Date(now).toISOString(),
  };
  (db.proposals ??= []).push(bid);
  return { status: 201, id: bid.id };
}
