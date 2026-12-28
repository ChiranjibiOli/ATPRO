import { operator } from './fleet.js';
import { pair, pendingTime, recordMessage, pickupChat } from './messages.js';
import { departureTime } from './pooling.js';
import { rideContext, launch } from './ride.js';
import { timeNpt, nepalPickupAt } from './requests.js';

// Copy only timing fields from the simulated drive. Keep the booking and its fare intact.
export function applySchedule(data, fresh, trip, plannedStops, input, now, notifyTrip) {
  const times = new Map(plannedStops.map((a) => [a.requestId, a]));
  const changed = [];
  for (const a of fresh.assignments) {
    const { sequence, estimatedAt } = times.get(a.requestId);
    if (
      fresh.trip.needsReplan ||
      a.sequence !== sequence ||
      a.estimatedAt?.slice(0, 16) !== estimatedAt.slice(0, 16)
    )
      changed.push(a.requestId);
    Object.assign(a, { sequence, estimatedAt });
  }
  for (const field of [
    'startPoint',
    'startName',
    'marketPoint',
    'estimatedDelivery',
    'distanceMeters',
    'drivingSeconds',
    'durationSeconds',
    'twoOptMeters',
    'savedMeters',
    'revision',
    'perKg',
    'fullLoad',
  ])
    fresh.trip[field] = trip[field];
  Object.assign(fresh.trip, {
    updatedAt: new Date(now).toISOString(),
    plannedDeparture: trip.startedAt,
    plannedLoadMinutes: input.loadMinutes,
    plannedFare: {
      ...fresh.trip.plannedFare,
      total: trip.cost,
      perKg: trip.perKg,
      fullLoad: trip.fullLoad,
    },
    needsReplan: false,
  });
  for (const requestId of changed) notifyTrip(data, trip.id, 'Pickup time updated', requestId);
  return { status: 200, updated: changed.length };
}
const stale = { status: 409, error: 'The booking changed. Refresh and request a new time.' };
function prepare(db, user, requestId, vehicleId, proposalId, now) {
  const resolved = pair(db, user, requestId, vehicleId, now);
  if (!resolved) return { status: 404, error: 'Conversation closed.' };
  const { trip, driver, r } = resolved;
  const chat = db.chats?.find(
    (c) => c.requestId === requestId && c.driverId === driver.id && c.vehicleId === vehicleId,
  );
  const p = pendingTime(chat, resolved, now);
  if (!p || p.id !== proposalId || chat.state === 'declined') return stale;
  if (p.sender === user.id) return { status: 403, error: 'Only the other person can approve.' };
  const shift = db.availability.find((s) => s.vehicleId === vehicleId && s.date === trip.pickupDate);
  if (!shift) return stale;
  const input = { revision: trip.revision, loadMinutes: trip.plannedLoadMinutes ?? 5 };
  const changed = { ...r, pickupAt: p.from, pickupUntil: p.until, pickupMode: 'range' };
  const fresh = { trip, assignments: db.tripAssignments.filter((a) => a.tripId === trip.id) };
  const loads = fresh.assignments.map((a) =>
    a.requestId === requestId ? changed : db.requests.find((x) => x.id === a.requestId),
  );
  if (loads.some((r) => !r)) return stale;
  const earliest = departureTime(
    loads,
    Math.max(now, Date.parse(nepalPickupAt(trip.pickupDate, shift.startTime))),
  );
  // Isolate simulation from the store, including when a road lookup fails.
  const copy = {
    ...db,
    strictVerification: db.strictVerification,
    requirePhone: db.requirePhone,
    requests: db.requests.map((x) => (x.id === r.id ? changed : x)),
    trips: db.trips.map((t) => (t === trip ? structuredClone(t) : t)),
    tripAssignments: structuredClone(fresh.assignments),
  };
  const context = rideContext(copy, operator(trip), trip.id, input, earliest, { planning: true });
  if (context.error) return context;
  return { context, fresh, input, earliest, p, chat, resolved };
}

export async function approveTime({
  db,
  user,
  requestId,
  vehicleId,
  proposalId,
  now,
  matrixProvider,
  save,
  notifyTrip,
  announce,
}) {
  const proposed = prepare(db, user, requestId, vehicleId, proposalId, now());
  if (proposed.error) return proposed;
  let matrix;
  try {
    matrix = await matrixProvider(proposed.context.points);
  } catch {
    return { status: 503, error: 'Road times are unavailable. The original schedule is unchanged.' };
  }
  return save((data) => {
    const current = data.users.find((u) => u.id === user.id);
    if (!current) return stale;
    const at = now();
    const check = prepare(data, current, requestId, vehicleId, proposalId, at);
    if (check.error) return check;
    const { context, fresh, input, earliest, p, chat, resolved } = check;
    if (context.key !== proposed.context.key) return stale;
    const { r, peer } = resolved;
    const result = launch(context, input, matrix, earliest);
    if (result.error) return { status: 409, error: 'Original times kept. ' + result.error };
    Object.assign(r, {
      pickupMode: 'range',
      pickupAt: p.from,
      pickupUntil: p.until,
      updatedAt: new Date(at).toISOString(),
      revision: (r.revision ?? 1) + 1,
    });
    applySchedule(data, fresh, context.trip, context.assignments, input, at, notifyTrip);
    delete chat.proposal;
    recordMessage(
      data,
      chat,
      current,
      peer,
      r,
      'Approved ' +
        timeNpt(p.from) +
        '–' +
        timeNpt(p.until) +
        ' NPT. Suggested pickup ' +
        timeNpt(resolved.assignment.estimatedAt) +
        ' NPT.',
      'Pickup time approved',
      at,
      announce,
    );
    return pickupChat(data, current, requestId, vehicleId, at);
  });
}
