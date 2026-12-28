import { verified } from './verification.js';
import { vehicleSummary } from './transport.js';

// The owner manages bookings and vehicles. Exactly one accepted driver runs each trip.
export const operator = (trip) => trip.operatorId ?? trip.driverId;
const code = (id) => id.replaceAll('-', '').slice(0, 10).toUpperCase();
const person = (db, id) => db.users.find((u) => u.id === id && u.role === 'driver');
const name = (db, id) => person(db, id)?.name;

export function assignmentsFor(db, driver) {
  return {
    driverCode: verified(db, driver) ? code(driver.id) : undefined,
    invitations: (db.trips ?? [])
      .filter((t) => t.status === 'accepted' && t.invitedDriverId === driver.id)
      .map((t) => ({
        id: t.id,
        revision: t.revision ?? 1,
        ownerName: name(db, t.driverId),
        marketName: t.marketName,
        pickupDate: t.pickupDate,
        plannedDeparture: t.plannedDeparture,
        weightKg: t.weightKg,
        stops: t.stopCount,
        ...vehicleSummary(db.vehicles.find((v) => v.id === t.vehicleId)),
      })),
  };
}

export function changeOperator(db, id, actor, input, announce) {
  const t = db.trips?.find((t) => t.id === id);
  const missing = { status: 404, error: 'Assignment not found.' };
  if (!t || ![t.driverId, t.invitedDriverId, t.operatorId].includes(actor)) return missing;
  if (t.status !== 'accepted' || (t.revision ?? 1) !== input?.revision)
    return { status: 409, error: 'Trip changed or started. Refresh Trips.' };
  const owner = actor === t.driverId;
  const vehicle = db.vehicles.find((v) => v.id === t.vehicleId && v.driverId === t.driverId);
  if (!vehicle || !verified(db, person(db, t.driverId), vehicle.id))
    return { status: 403, error: 'Get the vehicle approved before assigning a driver.' };
  const summary = vehicle.registrationPlate + ' · ' + t.pickupDate + ' · ' + t.marketName;
  const previous = operator(t);
  const link = { screen: 'trips', id };
  if (owner && input.action === 'invite' && !t.operatorId && !t.invitedDriverId) {
    const candidates = db.users.filter(
      (u) =>
        u.role === 'driver' &&
        u.id !== actor &&
        verified(db, u) &&
        code(u.id) === String(input.code).trim().toUpperCase(),
    );
    if (candidates.length !== 1)
      return { status: 400, error: 'Enter the other approved driver’s code from Trips.' };
    t.invitedDriverId = candidates[0].id;
    announce(db, t.invitedDriverId, 'Driving invitation', summary, { screen: 'trips' });
  } else if (t.invitedDriverId === actor && ['accept', 'decline'].includes(input.action)) {
    if (input.action === 'accept') {
      if (!verified(db, person(db, actor))) return { status: 403, error: 'Driver approval required.' };
      t.operatorId = actor;
    }
    delete t.invitedDriverId;
    announce(
      db,
      t.driverId,
      input.action === 'accept' ? 'Driver confirmed' : 'Invitation declined',
      name(db, actor) + ' · ' + summary,
      link,
    );
  } else if (
    input.action === 'release' &&
    (t.operatorId === actor || (owner && (t.invitedDriverId || t.operatorId)))
  ) {
    const target = owner ? (t.invitedDriverId ?? t.operatorId) : t.driverId;
    delete t.invitedDriverId;
    delete t.operatorId;
    announce(db, target, 'Driving assignment cancelled', summary, { screen: 'trips' });
  } else return missing;
  t.revision = (t.revision ?? 1) + 1;
  if (previous !== operator(t)) {
    for (const a of db.tripAssignments.filter((a) => a.tripId === t.id)) {
      const r = db.requests.find((r) => r.id === a.requestId);
      if (r)
        announce(db, r.farmerId, 'Driver updated', name(db, operator(t)) + ' · ' + summary, {
          screen: 'detail',
          id: r.id,
        });
    }
  }
  return { status: 200, changed: true };
}
