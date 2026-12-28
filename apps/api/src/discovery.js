import { weightShare, vehiclePrice } from './fare-preview.js';
import { missingPins, validateCoordinates } from './geo.js';
import { pickupLabel, openPickup } from './requests.js';
import { localDate, vehicleMatch } from './pooling.js';
import { approval, verified } from './verification.js';

// A straight-line discovery estimate only. All quotes still use the road matrix.
function distance(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, h))));
}
export function approvedVehicle(db, user, v) {
  return (
    !!user &&
    v.driverId === user.id &&
    v.status === 'registered' &&
    approval(user)?.vehicleIds?.includes(v.id) &&
    (!db.strictVerification || verified(db, user, v.id))
  );
}
export function proximity(db, driver, vehicles, r, origin) {
  if (
    !r.publishPickup ||
    !(r.openMatching || r.allowProposals) ||
    !validateCoordinates(r.pickupCoordinates).valid
  )
    return {};
  const approved = vehicles.filter((v) => approvedVehicle(db, driver, v));
  if (!approved.length) return {};
  const starts = origin
    ? [origin]
    : (db.availability ?? [])
        .filter(
          (a) =>
            a.driverId === driver.id &&
            a.date === localDate(r.pickupAt) &&
            approved.some((v) => v.id === a.vehicleId) &&
            validateCoordinates(a.startCoordinates).valid,
        )
        .map((a) => a.startCoordinates);
  if (!starts.length) return {};
  const meters = Math.min(...starts.map((p) => distance(p, r.pickupCoordinates)));
  return { distanceToPickup: Math.round(meters / 100) * 100, distanceSource: origin ? 'gps' : 'shift' };
}
export function publishPickup(db, r, now, announce, repaired = false) {
  // Reposts supersede alerts for the old place, time or visibility.
  db.notifications = (db.notifications ?? []).filter(
    (n) => n.data?.screen !== 'pickup' || n.data.id !== r.id,
  );
  if (!openPickup(r, now) || !r.publishPickup || !(r.openMatching || r.allowProposals)) return;
  const missing = missingPins(r);
  const drivers = new Map(db.users.filter((u) => u.role === 'driver').map((u) => [u.id, u]));
  const sent = new Set();
  // Prefer the truck already going to this market when a driver owns several.
  const booked = new Set(
    (db.trips ?? [])
      .filter((t) => t.status === 'accepted' && t.pickupDate === localDate(r.pickupAt))
      .map((t) => t.vehicleId),
  );
  for (const v of [...(db.vehicles ?? [])].sort(
    (a, b) => Number(booked.has(b.id)) - Number(booked.has(a.id)),
  )) {
    const u = drivers.get(v.driverId);
    if (sent.has(v.driverId) || !approvedVehicle(db, u, v)) continue;
    // A driver can set a shift after seeing an alert, even from another district.
    const match = vehicleMatch(db, r, v, now, { pendingPins: missing.length > 0 });
    if (match.blockingReasons.length) continue;
    sent.add(u.id);
    const { distanceToPickup } = proximity(db, u, [v], r);
    const ready = pickupLabel(r);
    const parts = [
      r.productName +
        ' · ' +
        r.quantityKg +
        ' kg · ' +
        (r.fareMode === 'shared'
          ? 'Full vehicle NPR ' + vehiclePrice(v).fullLoad
          : 'NPR ' + weightShare(r.quantityKg).share),
      r.pickupAddress + ' → ' + r.marketName,
      localDate(r.pickupAt) + ' · ' + ready + ' NPT',
    ];
    if (distanceToPickup != null) parts.push('≈ ' + distanceToPickup / 1000 + ' km from shift start');
    if (match.trip)
      parts.push(
        v.registrationPlate + ' · ' + match.remaining / 1000 + ' kg free · Check the combined route in Auto.',
      );
    if (missing.length) parts.push('Waiting for ' + missing.join(' and ') + ' location.');
    announce(
      db,
      u.id,
      repaired ? 'Map pins added' : match.trip ? 'Possible shared pickup' : 'New pickup',
      parts.join('\n'),
      {
        screen: 'pickup',
        id: r.id,
        revision: r.revision,
      },
    );
  }
}
