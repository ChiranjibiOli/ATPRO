import { randomUUID } from 'node:crypto';
import { offerPublic, offerReadiness, shiftKey } from './offers.js';
import { marketKey, optimizePickups, samePoint } from './optimized-preview.js';
import { evaluatePickupRoute } from './optimization.js';

function listing(request) {
  const { id, productName, category, quantityKg, handling, pickupAt, marketName, status, maxTransitHours } =
    request;
  return {
    id,
    productName,
    category,
    quantityKg,
    handling,
    pickupAt,
    marketName,
    status,
    maxTransitHours,
    pickupName: request.publishPickup ? request.pickupAddress : null,
  };
}

export function board(db, admin, now) {
  const rows = (db.requests ?? []).filter(
    (r) => admin || (r.status === 'pending' && Date.parse(r.pickupAt) > now),
  );
  if (!admin) return { requests: rows.sort((a, b) => a.pickupAt.localeCompare(b.pickupAt)).map(listing) };
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  return {
    summary: {
      farmers: db.users.filter((u) => u.role === 'farmer').length,
      drivers: db.users.filter((u) => u.role === 'driver').length,
      vehicles: (db.vehicles ?? []).length,
      activeTrips: (db.trips ?? []).filter((t) => ['accepted', 'in_transit'].includes(t.status)).length,
    },
    requests: rows
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({
        ...listing(r),
        pickupName: r.pickupAddress,
        farmerName: names.get(r.farmerId) ?? 'Unknown farmer',
      })),
  };
}

function liveInvitation(db, offer, now) {
  if (!offer || offer.status !== 'proposed' || Date.parse(offer.expiresAt) <= now) return null;
  const request = db.requests?.find((r) => r.id === offer.requestId && r.farmerId === offer.farmerId);
  if (
    !request ||
    (request.revision ?? 1) !== offer.requestRevision ||
    db.tripAssignments?.some((a) => a.requestId === request.id)
  )
    return null;
  const ready = offerReadiness(db, request, offer.vehicleId, now);
  if (
    ready.error ||
    ready.vehicle.driverId !== offer.driverId ||
    (offer.shift && offer.shift !== shiftKey(ready.declaration))
  )
    return null;
  return { offer, request, ready };
}

export function offerView(db, offer, now) {
  const summary = offerPublic(offer);
  if (offer.status === 'proposed' && !liveInvitation(db, offer, now))
    summary.status = Date.parse(offer.expiresAt) <= now ? 'expired' : 'unavailable';
  const request = db.requests?.find((r) => r.id === offer.requestId);
  const vehicle = db.vehicles?.find((v) => v.id === offer.vehicleId);
  return {
    ...summary,
    productName: request?.productName,
    pickupAt: request?.pickupAt,
    pickupName: request?.publishPickup && summary.status === 'proposed' ? request.pickupAddress : null,
    vehicleType: vehicle?.vehicleType,
  };
}

export function tripsFor(db, driverId) {
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  const requests = new Map((db.requests ?? []).map((r) => [r.id, r]));
  return (db.trips ?? [])
    .filter((t) => t.driverId === driverId)
    .sort(
      (a, b) =>
        Number(a.status === 'completed') - Number(b.status === 'completed') ||
        a.pickupDate.localeCompare(b.pickupDate),
    )
    .map((t) => {
      const { id, vehicleId, pickupDate, marketName, status, distanceMeters, durationSeconds } = t;
      const stops = (db.tripAssignments ?? [])
        .filter((a) => a.tripId === id)
        .sort((a, b) => a.sequence - b.sequence)
        .map((a) => {
          const request = requests.get(a.requestId);
          return {
            requestId: a.requestId,
            sequence: a.sequence,
            status: a.status,
            weightKg: a.weightKg,
            estimatedAt: a.estimatedAt,
            farmerName: status === 'completed' ? undefined : names.get(request?.farmerId),
            productName: request?.productName ?? 'Missing request',
            pickupName: request?.pickupAddress,
            pickupAt: request?.pickupAt,
            handling: request?.handling,
            point: status === 'completed' ? null : request?.pickupCoordinates,
          };
        });
      return {
        id,
        vehicleId,
        pickupDate,
        marketName,
        status,
        distanceMeters,
        durationSeconds,
        startName: t.startName,
        estimatedDelivery: t.estimatedDelivery,
        savedMeters: t.savedMeters,
        stops,
        marketPoint: status === 'completed' ? null : requests.get(stops[0]?.requestId)?.marketCoordinates,
      };
    });
}

const conflict = {
  status: 409,
  error: 'This route changed or expired. Refresh offers and review the route again.',
};

// Plans live on this API process for five minutes at most. The phone never supplies a
// matrix, price, sequence or assignment. Restarting the API invalidates unbooked plans.
export function createPlanner(matrixProvider) {
  const plans = new Map();
  async function review(db, driverId, offerId, now) {
    const target = db.offers?.find((o) => o.id === offerId && o.driverId === driverId);
    if (!target) return { status: 404, error: 'Offer not found.' };
    const first = liveInvitation(db, target, now);
    if (!first) return conflict;
    const { vehicle, declaration, start, end } = first.ready;
    const seed = first.request;
    const group = [first];
    const seen = new Set([seed.id]);
    const others = db.offers
      .filter(
        (o) =>
          o.driverId === driverId &&
          o.vehicleId === vehicle.id &&
          o.pickupDate === target.pickupDate &&
          marketKey(o.marketName) === marketKey(target.marketName),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    for (const o of others) {
      if (group.length === 23) break;
      if (seen.has(o.requestId)) continue;
      const item = liveInvitation(db, o, now);
      if (
        !item ||
        item.request.handling !== seed.handling ||
        !samePoint(item.request.marketCoordinates, seed.marketCoordinates)
      )
        continue;
      group.push(item);
      seen.add(o.requestId);
    }
    const points = [
      declaration.startCoordinates,
      ...group.map((i) => i.request.pickupCoordinates),
      seed.marketCoordinates,
    ];
    let route;
    try {
      const matrix = await matrixProvider(points);
      route = optimizePickups(
        group.map((i) => i.request),
        vehicle,
        start,
        end,
        matrix,
      );
    } catch {
      return { status: 503, error: 'Road routing is unavailable. Try again later.' };
    }
    if (!route) return { status: 409, error: 'No feasible route for this offer and shift.' };
    const { improved, ownRoute, separateMeters, problem } = route;
    const selected = improved.order.map((i) => group[i - 1]);
    const expires = Math.min(now + 300000, ...selected.map((i) => Date.parse(i.offer.expiresAt)));
    for (const [id, p] of plans) if (p.expires <= now) plans.delete(id);
    if (plans.size >= 100) plans.delete(plans.keys().next().value);
    const planId = randomUUID();
    const plan = {
      planId,
      expiresAt: new Date(expires).toISOString(),
      marketName: seed.marketName,
      startName: declaration.startAddress,
      pickupDate: target.pickupDate,
      vehicleId: vehicle.id,
      distanceMeters: improved.distanceMeters,
      durationSeconds: improved.durationSeconds,
      weightKg: improved.weightKg,
      capacityKg: vehicle.maximumWeightKg,
      drivingSeconds: improved.drivingSeconds,
      estimatedDelivery: new Date(start + 1000 * improved.durationSeconds).toISOString(),
      savedMeters: Math.max(0, separateMeters - improved.distanceMeters),
      twoOptMeters: Math.max(0, ownRoute.distanceMeters - improved.distanceMeters),
      excludedCount: group.length - selected.length,
      stops: selected.map((item, i) => ({
        ...listing(item.request),
        estimatedAt: new Date(start + 1000 * improved.arrivalSeconds[i]).toISOString(),
      })),
    };
    plans.set(planId, {
      driverId,
      expires,
      plan,
      shift: shiftKey(declaration),
      start,
      problem,
      order: improved.order,
      ids: selected.map((i) => i.offer.id),
    });
    return { status: 200, plan };
  }

  function accept(db, driverId, id, now) {
    const saved = plans.get(id);
    if (!saved || saved.driverId !== driverId || saved.expires <= now) return conflict;
    const { plan, problem, order } = saved;
    const selected = saved.ids.map((offerId) =>
      liveInvitation(
        db,
        db.offers?.find((o) => o.id === offerId && o.driverId === driverId),
        now,
      ),
    );
    if (
      selected.some(
        (i) =>
          !i ||
          shiftKey(i.ready.declaration) !== saved.shift ||
          i.ready.vehicle.maximumWeightKg !== plan.capacityKg,
      )
    )
      return conflict;
    // If the shift has started since review, include elapsed time in each window.
    const elapsed = (selected[0].ready.start - saved.start) / 1000;
    const result = evaluatePickupRoute(
      {
        ...problem,
        maxRouteSeconds: problem.maxRouteSeconds - elapsed,
        pickups: problem.pickups.map((p) => ({
          ...p,
          earliestArrivalSeconds: Math.max(0, p.earliestArrivalSeconds - elapsed),
          latestArrivalSeconds: Math.max(0, p.latestArrivalSeconds - elapsed),
        })),
      },
      order,
    );
    if (!result.feasible) return conflict;
    const stamp = new Date(now).toISOString();
    const trip = {
      id: randomUUID(),
      driverId,
      vehicleId: plan.vehicleId,
      startName: plan.startName,
      marketName: plan.marketName,
      pickupDate: plan.pickupDate,
      status: 'accepted',
      acceptedAt: stamp,
      distanceMeters: result.distanceMeters,
      durationSeconds: result.durationSeconds,
      estimatedDelivery: new Date(selected[0].ready.start + 1000 * result.durationSeconds).toISOString(),
      savedMeters: plan.savedMeters,
    };
    (db.trips ??= []).push(trip);
    db.tripAssignments ??= [];
    selected.forEach(({ request, offer }, index) => {
      db.tripAssignments.push({
        tripId: trip.id,
        requestId: request.id,
        sequence: index + 1,
        estimatedAt: new Date(selected[0].ready.start + 1000 * result.arrivalSeconds[index]).toISOString(),
        weightKg: request.quantityKg,
        status: 'pending_pickup',
      });
      Object.assign(request, { status: 'assigned', revision: (request.revision ?? 1) + 1, updatedAt: stamp });
      Object.assign(offer, { status: 'accepted', tripId: trip.id, updatedAt: stamp });
    });
    plans.delete(id);
    return { status: 200, trip: { id: trip.id, status: trip.status } };
  }
  return { review, accept };
}
