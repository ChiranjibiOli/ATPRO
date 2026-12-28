import { operator } from './fleet.js';
import { validateCoordinates } from './geo.js';
import { localDate } from './pooling.js';

export const radiusMeters = 100;
const maxAccuracy = 35;
const maxAge = 30_000;

export function fixError(fix, now) {
  if (!validateCoordinates(fix?.point).valid) return 'Invalid location.';
  if (fix.mocked === true || fix.mode === 'practice') return 'Simulated GPS is only available in practice.';
  if (!Number.isFinite(fix.accuracy) || fix.accuracy <= 0 || fix.accuracy > maxAccuracy)
    return 'GPS accuracy must be within ' + maxAccuracy + ' m. Move outdoors and retry.';
  if (!Number.isSafeInteger(fix.timestamp) || now - fix.timestamp >= maxAge || fix.timestamp > now + 5000)
    return 'Use a current GPS fix and check your phone clock.';
}
function distance(a, b) {
  const radians = Math.PI / 180;
  const hav = (x) => Math.sin((x * radians) / 2) ** 2;
  return (
    12742000 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          hav(a.latitude - b.latitude) +
            Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * hav(a.longitude - b.longitude),
        ),
      ),
    )
  );
}

// Delays across midnight still need GPS to close a trip that started on its service day.
function activeDay(t, now) {
  const date = localDate(now);
  return (
    t.pickupDate === date ||
    (t.pickupDate < date &&
      Number.isFinite(Date.parse(t.startedAt)) &&
      localDate(t.startedAt) === t.pickupDate)
  );
}

// Only the latest sample lives in memory. The driver has to opt in on the active trip.
export function createTracking() {
  const latest = new Map();
  // Older apps may still send this endpoint. It cannot reopen a started truck.
  function search(db, userId, id) {
    if (!db.trips?.some((t) => t.id === id && operator(t) === userId))
      return { status: 404, error: 'Trip not found.' };
    return { status: 409, error: 'Add pickups before departure. This route is closed to new bookings.' };
  }
  function clear(id) {
    clearTimeout(latest.get(id)?.timer);
    latest.delete(id);
  }
  function current(trip, now) {
    if (!trip) return null;
    const row = latest.get(trip.id);
    if (!row) return null;
    if (trip.status === 'completed' || !activeDay(trip, now) || now - row.at >= 90000) {
      clear(trip.id);
      return null;
    }
    return { point: row.point, updatedAt: new Date(row.at).toISOString() };
  }
  function update(db, userId, tripId, input, now) {
    const t = db.trips?.find((t) => t.id === tripId && operator(t) === userId);
    if (!t) return { status: 404, error: 'Trip not found.' };
    if (input?.point === null) {
      clear(t.id);
      return { status: 200, location: null };
    }
    if (t.status !== 'in_transit' || !activeDay(t, now))
      return { status: 409, error: 'Start the ride before sharing location.' };
    const error = fixError(input, now);
    const previous = latest.get(t.id);
    if (error) {
      clear(t.id);
      return { status: 400, error };
    }
    if (previous && input.timestamp < previous.timestamp)
      return { status: 409, error: 'A newer GPS fix is already available.' };
    const point = validateCoordinates(input.point).point;
    clear(t.id);
    latest.set(t.id, {
      point,
      accuracy: input.accuracy,
      timestamp: input.timestamp,
      at: now,
      timer: setTimeout(() => clear(t.id), 90000).unref(),
    });
    return { status: 200, location: current(t, now), gate: gate(db, t, now) };
  }

  // The stop is always resolved from server records and the next uncollected assignment.
  function gate(db, t, now) {
    const blocked = (reason) => ({ allowed: false, reason, radiusMeters });
    if (t?.status !== 'in_transit' || !activeDay(t, now))
      return blocked('Start the trip on its scheduled date.');
    const row = latest.get(t.id);
    if (!row || now - row.timestamp >= maxAge || now - row.at >= maxAge)
      return blocked('Share a fresh GPS location to confirm this stop.');
    const stops = (db.tripAssignments ?? [])
      .filter((a) => a.tripId === t.id)
      .sort((a, b) => a.sequence - b.sequence);
    const next = stops.find((a) => a.status === 'pending_pickup');
    const pickup = next && db.requests.find((r) => r.id === next.requestId);
    const target = next ? pickup?.pickupCoordinates : t.marketPoint;
    if (!stops.length || !validateCoordinates(target).valid) return blocked('The next stop needs a map pin.');
    const meters = distance(row.point, target);
    // Count uncertainty against the radius. A poor fix cannot enlarge the fence.
    const inside = meters + row.accuracy <= radiusMeters;
    const tooEarly = next?.arrivedAt && Date.parse(pickup.pickupAt) > now;
    const reason = !inside
      ? 'Move within ' + radiusMeters + ' m of ' + (next ? 'the pickup' : 'the market') + '.'
      : tooEarly
        ? 'Wait until the scheduled pickup time to load.'
        : undefined;
    return {
      allowed: !reason,
      reason,
      requestId: next?.requestId ?? null,
      action: next ? (next.arrivedAt ? 'load' : 'arrive') : 'deliver',
      distanceMeters: Math.ceil(meters),
      accuracy: Math.ceil(row.accuracy),
      radiusMeters,
      expiresAt: Math.min(row.timestamp, row.at) + maxAge,
    };
  }
  function authorize(db, userId, tripId, requestId, action, now) {
    const t = db.trips?.find((t) => t.id === tripId && operator(t) === userId);
    if (!t) return { status: 404, error: 'Trip not found.' };
    const check = gate(db, t, now);
    if (!check.allowed) return { status: 409, error: check.reason };
    if (requestId !== check.requestId || action !== check.action)
      return { status: 409, error: 'Complete the current stop in order. Refresh your trip.' };
  }
  return { clear, current, update, search, gate, authorize };
}
