import { openPickup, pickupWindowEnd } from './requests.js';
import { marketKey, samePoint, validateCoordinates } from './geo.js';
import { localDate, grams, sameDestination } from './pooling.js';
import { directoryEntry } from './direct.js';
import { verified } from './verification.js';

// A day is always a Nepal calendar day. Return only aggregate public work.
// A meeting point, farmer identity, phone, request ID or driver ID is never a calendar field.
export function calendarDays(db, userId, now) {
  const days = new Map();
  const assignments = new Map((db.tripAssignments ?? []).map((a) => [a.requestId, a.tripId]));
  const trips = new Map((db.trips ?? []).map((t) => [t.id, t]));
  const users = new Map(db.users.map((u) => [u.id, u]));
  for (const r of db.requests ?? []) {
    if (
      r.farmerId === userId ||
      r.archivedAt ||
      !r.publishPickup ||
      (!r.openMatching && !r.allowProposals) ||
      r.fareMode !== 'shared'
    )
      continue;
    if (db.strictVerification && !verified(users.get(r.farmerId))) continue;
    const trip = trips.get(assignments.get(r.id));
    const booked =
      r.status === 'assigned' &&
      trip?.status === 'accepted' &&
      trip.stopCount < 23 &&
      trip.remainingKg > 0 &&
      pickupWindowEnd(r) > now &&
      (!r.deliverBy || Date.parse(r.deliverBy) > now);
    if (!openPickup(r, now) && !booked) continue;
    const date = localDate(r.pickupAt);
    const time = new Date(Date.parse(r.pickupAt) + 345 * 60000).toISOString().slice(11, 16);
    if (!days.has(date)) days.set(date, []);
    const day = days.get(date);
    // Only a market explicitly offered for reuse can be copied by another farmer.
    const pin = r.shareDate ? validateCoordinates(r.marketCoordinates).point : null;
    let group = day.find(
      (g) =>
        marketKey(g.market) === marketKey(r.marketName) &&
        g.handling === r.handling &&
        g.odor === (r.odor ?? 'neutral') &&
        g.trip === trip &&
        ((!g.pin && !pin) || samePoint(g.pin, pin)),
    );
    if (!group) {
      group = {
        market: r.marketName,
        handling: r.handling,
        odor: r.odor ?? 'neutral',
        pin,
        trip,
        remainingKg: booked ? trip.remainingKg : undefined,
        capacityKg: booked ? trip.capacityKg : undefined,
        categories: new Set(),
        times: new Set(),
        farmers: new Set(),
        weight: 0,
        count: 0,
      };
      day.push(group);
    }
    group.categories.add(r.category);
    group.times.add(time);
    group.farmers.add(r.farmerId);
    group.count++;
    group.weight += grams(r.quantityKg);
  }
  return Object.fromEntries(
    [...days]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, day]) => [
        date,
        day
          .map(({ trip, farmers, weight, categories, times, ...publicFields }) => ({
            ...publicFields,
            farmers: farmers.size,
            weightKg: weight / 1000,
            categories: [...categories].sort(),
            times: [...times].sort(),
          }))
          .sort(
            (a, b) =>
              Number(!!b.remainingKg) - Number(!!a.remainingKg) ||
              b.farmers - a.farmers ||
              a.times[0].localeCompare(b.times[0]),
          ),
      ]),
  );
}

export function pickupOutreach(db, r, now, announce) {
  if (!openPickup(r, now)) return;
  const available = new Set(),
    pooling = new Set();
  let best;
  for (const v of db.vehicles ?? []) {
    const entry = directoryEntry(db, r, v, now);
    if (!entry.canRequest) continue;
    available.add(v.driverId);
    if (entry.joiningTrip) {
      pooling.add(v.driverId);
      if (!best || entry.quote.share < best.quote.share) best = entry;
    }
  }
  const n = available.size;
  const text =
    r.marketName +
    ' · ' +
    r.quantityKg +
    ' kg · ' +
    (n ? n + (n === 1 ? ' driver matches' : ' drivers match') : 'No matching drivers yet') +
    (pooling.size ? ' · ' + pooling.size + ' with bookings. ' + spaceText(best) : '');
  announce(db, r.farmerId, 'Pickup posted', text, { screen: 'detail', id: r.id });
}

function spaceText(entry) {
  return (
    entry.driverName +
    ' · ' +
    entry.bookedFarmers +
    (entry.bookedFarmers === 1 ? ' farmer' : ' farmers') +
    ' · ' +
    entry.bookedPickups +
    (entry.bookedPickups === 1 ? ' pickup' : ' pickups') +
    ' · ' +
    entry.remainingWeightKg +
    ' kg free. Open to check the current fare.'
  );
}

// Let farmers with an existing public post know when a matching truck gets
// its first bookings. A pickup can receive this alert once per vehicle.
export function sharedTripAlert(db, trip, now, announce) {
  if (trip?.fareMode !== 'shared' || trip.status !== 'accepted' || trip.remainingKg <= 0) return;
  const vehicle = db.vehicles.find((v) => v.id === trip.vehicleId);
  if (!vehicle) return;
  const market = { marketName: trip.marketName, marketCoordinates: trip.marketPoint };
  const owners = new Set(
    (db.tripAssignments ?? []).filter((a) => a.tripId === trip.id).map((a) => a.farmerId),
  );
  for (const r of db.requests ?? []) {
    if (
      !openPickup(r, now) ||
      !r.publishPickup ||
      (!r.allowProposals && !r.openMatching) ||
      owners.has(r.farmerId) ||
      localDate(r.pickupAt) !== trip.pickupDate ||
      !sameDestination(r, market)
    )
      continue;
    if (
      db.notifications?.some(
        (n) => n.data?.spaceFor === vehicle.id && n.data.id === r.id && n.data.revision === r.revision,
      )
    )
      continue;
    const entry = directoryEntry(db, r, vehicle, now);
    if (!entry.canRequest || !entry.joiningTrip) continue;
    announce(db, r.farmerId, 'Space on a shared trip', r.marketName + ' · ' + spaceText(entry), {
      screen: 'detail',
      id: r.id,
      spaceFor: vehicle.id,
      revision: r.revision,
    });
  }
}
