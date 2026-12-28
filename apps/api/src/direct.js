import { vehiclePrice, joinQuote, fareAgreed } from './fare-preview.js';
import { verified } from './verification.js';
import { randomUUID } from 'node:crypto';
import { validateCoordinates } from './geo.js';
import { pickupLabel, openPickup, pickupWindowEnd } from './requests.js';
import { vehicleMatch } from './pooling.js';

// A request for an unscheduled date is allowed. A booking always needs a real shift.
export function directoryEntry(db, request, vehicle, now) {
  const match = vehicleMatch(db, request, vehicle, now);
  const { declaration, startPinned, trip, reasons, remaining } = match;
  const driver = db.users?.find((u) => u.id === vehicle.driverId && u.role === 'driver');
  const canRequest =
    !!driver &&
    openPickup(request, now) &&
    !match.blockingReasons.length &&
    (!declaration || reasons.length === 0);
  return {
    verified: verified(db, driver, vehicle.id),
    driverName: canRequest
      ? (db.users.find((u) => u.id === trip?.operatorId)?.name ?? driver.name)
      : undefined,
    plate: canRequest ? vehicle.registrationPlate : undefined,
    canRequest,
    startPinned,
    joiningTrip: !!trip,
    quote: canRequest ? joinQuote(db, vehicle, request, trip) : undefined,
    bookedPickups: canRequest && trip ? trip.stopCount : 0,
    bookedFarmers:
      canRequest && trip
        ? new Set(
            (db.tripAssignments ?? [])
              .filter((a) => a.tripId === trip.id)
              .map((a) => db.requests.find((x) => x.id === a.requestId)?.farmerId),
          ).size
        : 0,
    bookedKg: canRequest && trip ? trip.weightKg : 0,
    remainingWeightKg: (remaining ?? 0) / 1000,
    eligible: reasons.length === 0,
    reasons,
    shift: canRequest && declaration ? { from: declaration.startTime, until: declaration.endTime } : null,
    vehicleId: vehicle.id,
    ...vehiclePrice(vehicle),
    vehicleType: vehicle.vehicleType,
    bodyType: vehicle.bodyType,
    maximumWeightKg: vehicle.maximumWeightKg,
  };
}
export function activeDirect(db, request, now) {
  const active = db.offers?.find(
    (o) =>
      o.direct &&
      o.requestId === request.id &&
      o.requestRevision === (request.revision ?? 1) &&
      o.status === 'proposed' &&
      Date.parse(o.expiresAt) > now &&
      openPickup(request, now),
  );
  const vehicle =
    active && db.vehicles?.find((v) => v.id === active.vehicleId && v.driverId === active.driverId);
  if (!vehicle) return;
  if (directoryEntry(db, request, vehicle, now).canRequest) return active;
  // A driver who set the wrong hours can fix the shift without losing the invitation.
  if (
    !vehicleMatch(db, request, vehicle, now).trip &&
    directoryEntry(
      { ...db, strictVerification: db.strictVerification, requirePhone: db.requirePhone, availability: [] },
      request,
      vehicle,
      now,
    ).canRequest
  )
    return active;
}
export function directRequest(db, farmerId, id, input, now) {
  const request = db.requests?.find((r) => r.id === id && r.farmerId === farmerId);
  if (!request) return { status: 404, error: 'Pickup not found.' };
  const vehicle = db.vehicles?.find((v) => v.id === input?.vehicleId);
  if (!vehicle || !Number.isSafeInteger(input?.revision))
    return { status: 400, error: 'Choose a vehicle and refresh the pickup.' };
  if (
    !openPickup(request, now) ||
    (request.revision ?? 1) !== input.revision ||
    activeDirect(db, request, now)
  )
    return { status: 409, error: 'Pickup changed or already requested. Refresh the pickup.' };
  if (
    !request.publishPickup ||
    ![request.pickupCoordinates, request.marketCoordinates].every((p) => validateCoordinates(p).valid)
  )
    return { status: 409, error: 'Pin both public places first.' };
  const entry = directoryEntry(db, request, vehicle, now);
  if (!entry.canRequest)
    return {
      status: 409,
      error: entry.reasons[0] ?? 'Refresh the driver list. This pickup or vehicle is unavailable.',
    };
  if (!fareAgreed(request, vehicle, input.maxFare))
    return { status: 409, error: 'Review and confirm the full vehicle price.' };
  const stamp = new Date(now).toISOString();
  // A direct request supersedes older invitations and any open-match plan.
  Object.assign(request, {
    shareDate: false,
    allowProposals: false,
    openMatching: false,
    revision: input.revision + 1,
    updatedAt: stamp,
  });
  const offer = {
    id: randomUUID(),
    direct: true,
    fullLoad: request.fareMode === 'shared' ? entry.fullLoad : undefined,
    driverId: vehicle.driverId,
    vehicleId: vehicle.id,
    farmerId,
    requestId: id,
    requestRevision: request.revision,
    status: 'proposed',
    weightKg: request.quantityKg,
    marketName: request.marketName,
    pickupDate: new Date(Date.parse(request.pickupAt) + 345 * 60000).toISOString().slice(0, 10),
    expiresAt: new Date(
      Math.min(pickupWindowEnd(request), request.deliverBy ? Date.parse(request.deliverBy) : Infinity),
    ).toISOString(),
    createdAt: stamp,
  };
  (db.offers ??= []).push(offer);
  return { status: 201, offer };
}

export function setDevice(db, session, token) {
  if (
    token !== null &&
    (typeof token !== 'string' || !/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{8,160}\]$/.test(token))
  )
    return { status: 400, error: 'Invalid push registration.' };
  for (const s of db.sessions) if (s.pushToken === token || s === session) delete s.pushToken;
  if (token) session.pushToken = token;
  return { status: 200, enabled: !!token };
}

// Keep sensitive locations and names out of OS previews. The authenticated inbox holds details.
export async function sendPush(messages, fetchImpl = fetch) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = 'Bearer ' + process.env.EXPO_ACCESS_TOKEN;
  const response = await fetchImpl('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(6500),
    body: JSON.stringify(messages),
  });
  if (!response.ok) throw new Error('Push service unavailable.');
  const result = await response.json();
  if (!Array.isArray(result.data) || result.data.some((t) => t.status !== 'ok'))
    throw new Error('Notification rejected.');
}
export async function notifyDriver(store, offerId, now, send) {
  const db = await store.read();
  const offer = db.offers?.find((o) => o.id === offerId && o.status === 'proposed');
  const r =
    offer &&
    db.requests?.find((r) => r.id === offer.requestId && (r.revision ?? 1) === offer.requestRevision);
  if (!r || !openPickup(r, now) || Date.parse(offer.expiresAt) <= now) return;
  const tokens = db.sessions
    .filter((s) => s.userId === offer.driverId && s.pushToken && Date.parse(s.expiresAt) > now)
    .map((s) => s.pushToken);
  if (!tokens.length) return;
  const time = pickupLabel(r);
  const messages = [...new Set(tokens)].map((to) => ({
    to,
    title: 'New pickup request',
    body:
      r.quantityKg +
      ' kg · ' +
      offer.pickupDate +
      ' · ' +
      time +
      ' NPT.' +
      (offer.fullLoad != null ? ' Vehicle NPR ' + offer.fullLoad + '.' : '') +
      ' Open to review.',
    sound: 'default',
    channelId: 'requests',
    data: { screen: 'invitation', id: offer.id },
    // Long-range bookings should not queue a stale phone alert for months.
    ttl: Math.max(1, Math.min(3600, Math.floor((Date.parse(offer.expiresAt) - now) / 1000))),
  }));
  for (let i = 0; i < messages.length; i += 100) await send(messages.slice(i, i + 100));
}

// A pending invitation can be withdrawn without changing the pickup window or making it public.
export function withdrawDirect(db, farmerId, id, input, now) {
  const request = db.requests?.find((r) => r.id === id && r.farmerId === farmerId);
  if (!request) return { status: 404, error: 'Pickup not found.' };
  if (!Number.isSafeInteger(input?.revision) || typeof input?.offerId !== 'string')
    return { status: 400, error: 'Choose a pending invitation.' };
  const offer = activeDirect(db, request, now);
  if (
    !offer ||
    offer.id !== input.offerId ||
    offer.farmerId !== farmerId ||
    request.revision !== input.revision ||
    db.tripAssignments?.some((a) => a.requestId === id)
  )
    return { status: 409, error: 'This invitation changed. Refresh the pickup.' };
  const updatedAt = new Date(now).toISOString();
  Object.assign(offer, { status: 'withdrawn', updatedAt });
  Object.assign(request, { openMatching: false, revision: request.revision + 1, updatedAt });
  return { status: 200, request };
}
