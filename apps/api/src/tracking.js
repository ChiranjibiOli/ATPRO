import { operator } from './fleet.js';
import { validateCoordinates } from './geo.js';
import { localDate } from './pooling.js';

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
    if (trip.status === 'completed' || trip.pickupDate !== localDate(now) || now - row.at >= 90000) {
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
    if (t.status !== 'in_transit' || t.pickupDate !== localDate(now))
      return { status: 409, error: 'Start the ride before sharing location.' };
    const point = validateCoordinates(input?.point).point;
    if (!point) return { status: 400, error: 'Invalid location.' };
    clear(t.id);
    latest.set(t.id, { point, at: now, timer: setTimeout(() => clear(t.id), 90000).unref() });
    return { status: 200, location: current(t, now) };
  }
  return { clear, current, update, search };
}
