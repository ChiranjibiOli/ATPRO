import { operator } from './fleet.js';
import { allocate, updateEtas } from './ride.js';
import { grams } from './pooling.js';
export function transitionTrip(db, tripId, driverId, requestId, now, actualKg) {
  const trip = (db.trips ?? []).find((t) => t.id === tripId && operator(t) === driverId);
  if (!trip) return { status: 404, error: 'Trip not found.' };
  const assignments = (db.tripAssignments ?? [])
    .filter((a) => a.tripId === tripId)
    .sort((a, b) => a.sequence - b.sequence);
  const fail = () => ({ status: 409, error: 'Trip state changed or transition is not allowed.' });
  if (
    !assignments.length ||
    new Set(assignments.map((a) => a.requestId)).size !== assignments.length ||
    assignments.some((a, i) => a.sequence !== i + 1)
  )
    return fail();
  const requests = assignments.map((a) => (db.requests ?? []).find((r) => r.id === a.requestId));
  if (requests.some((r) => !r)) return fail();
  const stamp = new Date(now).toISOString();
  if (requestId !== null) {
    const index = assignments.findIndex((a) => a.requestId === requestId);
    if (index < 0) return { status: 404, error: 'Assignment not found.' };
    if (
      trip.status !== 'in_transit' ||
      !assignments[index].arrivedAt ||
      assignments[index].status !== 'pending_pickup' ||
      requests[index].status !== 'assigned' ||
      assignments.slice(0, index).some((a) => a.status !== 'picked_up')
    )
      return fail();
    if (Date.parse(requests[index].pickupAt) > now)
      return { status: 409, error: 'Wait until the farmer’s scheduled pickup time to load.' };
    const weight = actualKg === undefined ? assignments[index].weightKg : actualKg;
    const cap = trip.capacityKg ?? db.vehicles?.find((v) => v.id === trip.vehicleId)?.maximumWeightKg;
    const rest = assignments.reduce(
      (sum, a, i) => sum + (i === index ? 0 : grams(a.actualKg ?? a.weightKg)),
      0,
    );
    if (
      !Number.isFinite(weight) ||
      weight <= 0 ||
      grams(weight) <= 0 ||
      !Number.isFinite(cap) ||
      rest + grams(weight) > Math.floor(cap * 1000 + 1e-7)
    )
      return { status: 409, error: 'Check loaded weight and space reserved for later stops.' };
    trip.capacityKg = cap;
    assignments[index].actualKg = grams(weight) / 1000;
    assignments[index].status = 'picked_up';
    assignments[index].pickedUpAt = stamp;
    requests[index].status = 'in_transit';
    requests[index].revision = (requests[index].revision ?? 1) + 1;
    requests[index].updatedAt = stamp;
    trip.revision = (trip.revision ?? 1) + 1;
    allocate(trip, assignments);
    updateEtas(db, trip, assignments, now);
    trip.updatedAt = stamp;
  } else {
    if (
      trip.status !== 'in_transit' ||
      assignments.some((a) => a.status !== 'picked_up') ||
      requests.some((r) => r.status !== 'in_transit')
    )
      return fail();
    for (let i = 0; i < assignments.length; i++) {
      assignments[i].status = 'delivered';
      assignments[i].deliveredAt = stamp;
      requests[i].status = 'delivered';
      requests[i].revision = (requests[i].revision ?? 1) + 1;
      requests[i].updatedAt = stamp;
    }
    trip.status = 'completed';
    trip.marketArrivedAt = stamp;
    trip.completedAt = stamp;
    trip.updatedAt = stamp;
  }
  return {
    status: 200,
    trip: {
      id: trip.id,
      status: trip.status,
      updatedAt: trip.updatedAt,
      ...(trip.completedAt ? { completedAt: trip.completedAt } : {}),
    },
    assignments: assignments.map((a) => ({
      requestId: a.requestId,
      sequence: a.sequence,
      status: a.status,
      ...(a.pickedUpAt ? { pickedUpAt: a.pickedUpAt } : {}),
      ...(a.deliveredAt ? { deliveredAt: a.deliveredAt } : {}),
    })),
  };
}
