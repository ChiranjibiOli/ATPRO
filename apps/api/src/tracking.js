import { validateCoordinates } from './geo.js';
import { localDate } from './pooling.js';

// Only the latest sample lives in memory. The driver has to opt in on the active trip.
export function createTracking() {
  const latest = new Map();
  // One parked position for planning. Unlike live sharing this is never sent to
  // farmers or administrators and does not survive a server restart.
  const searches = new Map();
  function routingOrigin(trip, now) {
    const fix = searches.get(trip.id);
    if (!fix || fix.expires <= now || trip.status !== 'in_transit') return null;
    return fix;
  }
  function search(db, userId, id, input, now) {
    const trip = db.trips?.find((t) => t.id === id && t.driverId === userId);
    if (!trip) return { status: 404, error: 'Trip not found.' };
    if (
      trip.status !== 'in_transit' ||
      trip.revision !== input?.revision ||
      trip.pickupDate !== localDate(now)
    )
      return { status: 409, error: 'Open your current trip and try again.' };
    const stops = db.tripAssignments.filter((a) => a.tripId === id).sort((a, b) => a.sequence - b.sequence);
    if (stops.some((a) => a.status === 'pending_pickup' && a.arrivedAt))
      return { status: 409, error: 'Finish loading at this stop first.' };
    const last = stops.findLast((a) => a.status === 'picked_up');
    const pin = last ? db.requests.find((r) => r.id === last.requestId)?.pickupCoordinates : trip.startPoint;
    const point = validateCoordinates(input.atStop === true ? pin : input.point).point;
    if (!point) return { status: 400, error: 'Choose your current position.' };
    const expires = now + 300000;
    clearTimeout(searches.get(id)?.timer);
    searches.set(id, {
      point,
      expires,
      revision: trip.revision,
      timer: setTimeout(() => searches.delete(id), 300000).unref(),
    });
    return { status: 200, expiresAt: new Date(expires).toISOString() };
  }
  function endSearch(id) {
    clearTimeout(searches.get(id)?.timer);
    searches.delete(id);
  }
  function clear(id) {
    clearTimeout(latest.get(id)?.timer);
    latest.delete(id);
  }
  function current(trip, now) {
    if (!trip) return null;
    const row = latest.get(trip.id);
    if (!row) return null;
    if (trip.status === 'completed' || trip.pickupDate !== localDate(now) || now - row.at >= 90000) {
      clear(trip.id);
      return null;
    }
    return { point: row.point, updatedAt: new Date(row.at).toISOString() };
  }
  function update(db, userId, tripId, input, now) {
    const t = db.trips?.find((t) => t.id === tripId && t.driverId === userId);
    if (!t) return { status: 404, error: 'Trip not found.' };
    if (input?.point === null) {
      clear(t.id);
      return { status: 200, location: null };
    }
    if (t.status !== 'in_transit' || t.pickupDate !== localDate(now))
      return { status: 409, error: 'Start the ride before sharing location.' };
    const point = validateCoordinates(input?.point).point;
    if (!point) return { status: 400, error: 'Invalid location.' };
    clear(t.id);
    latest.set(t.id, { point, at: now, timer: setTimeout(() => clear(t.id), 90000).unref() });
    return { status: 200, location: current(t, now) };
  }
  return { clear, current, update, search, routingOrigin, endSearch };
}
