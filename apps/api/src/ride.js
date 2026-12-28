import { operator } from './fleet.js';
import { sharedFare, PER_KG, weightShare, vehiclePrice } from './fare-preview.js';
import { verified } from './verification.js';
import { validateCoordinates } from './geo.js';
import { departureTime, routeStop, localDate, sameDestination, grams } from './pooling.js';
import { compatibleHandlingLoad } from './product-compatibility.js';
import { routeFailure } from './route-reasons.js';
import { shiftEnd } from './availability.js';
import { nepalPickupAt, pickupWindowEnd, timeNpt } from './requests.js';
import {
  bestSmallOrder,
  clarkeWrightOpenRoutes,
  evaluatePickupRoute,
  improveFixedEndpointTwoOpt,
} from './optimization.js';

const conflict = (error) => ({ status: 409, error });
const iso = (ms) => new Date(ms).toISOString();
export const speedCap = () => {
  const cap = Number(process.env.ATPRO_MAX_KMH);
  return Number.isFinite(cap) && cap > 0 && cap <= 80 ? cap : 40;
};
// Never speed up a slower road leg. This is a planning ceiling, not a posted speed limit.
export function capMatrix(matrix, kmh) {
  return {
    ...matrix,
    durationsSeconds: matrix.durationsSeconds.map((row, i) =>
      row.map((t, j) => Math.max(t, (matrix.distancesMeters[i][j] * 3.6) / kmh)),
    ),
  };
}
export const ordered = (db, id) =>
  (db.tripAssignments ?? []).filter((a) => a.tripId === id).sort((a, b) => a.sequence - b.sequence);
export function rideContext(db, userId, id, input, now, { planning = false } = {}) {
  const trip = db.trips?.find((t) => t.id === id && operator(t) === userId);
  if (!trip) return { status: 404, error: 'Trip not found.' };
  if (trip.status !== 'accepted' || (trip.revision ?? 1) !== input?.revision)
    return conflict('Trip changed. Refresh and review the stops.');
  if (trip.pickupDate !== localDate(now)) return conflict('Start on the scheduled day in Nepal.');
  if (
    db.trips.some(
      (t) =>
        ((!planning && operator(t) === userId) || t.vehicleId === trip.vehicleId) &&
        t.status === 'in_transit',
    )
  )
    return conflict('Finish your current ride first.');
  const vehicle = db.vehicles.find(
    (v) => v.id === trip.vehicleId && v.driverId === trip.driverId && v.status === 'registered',
  );
  const shift = db.availability?.find(
    (s) => s.vehicleId === vehicle?.id && s.driverId === trip.driverId && s.date === trip.pickupDate,
  );
  if (!vehicle) return conflict('This vehicle is no longer registered.');
  if (!shift) return conflict('No shift for this trip. Check the vehicle and pickup date.');
  const end = shiftEnd(shift);
  if (!end || now >= end || now < Date.parse(nepalPickupAt(shift.date, shift.startTime)))
    return conflict('Start during your shift, ' + shift.startTime + '–' + shift.endTime + ' NPT.');
  const assignments = ordered(db, id);
  const loads = assignments.map((a) => db.requests.find((r) => r.id === a.requestId));
  for (const [i, r] of loads.entries()) {
    if (!r) return conflict('Stop ' + (i + 1) + ' is no longer available. Refresh the trip.');
    if (r.deliverBy && Date.parse(r.deliverBy) <= now)
      return conflict(
        'The delivery deadline for stop ' +
          (i + 1) +
          ' was ' +
          timeNpt(r.deliverBy) +
          ' NPT. Ask the farmer to reschedule.',
      );
    if (pickupWindowEnd(r) <= now)
      return conflict(
        'Pickup ' +
          (i + 1) +
          ' closed at ' +
          timeNpt(pickupWindowEnd(r)) +
          ' NPT. Ask the farmer to reschedule.',
      );
  }
  if (
    !loads.length ||
    assignments.some((a) => a.status !== 'pending_pickup') ||
    loads.some(
      (r) =>
        r?.status !== 'assigned' ||
        localDate(r.pickupAt) !== trip.pickupDate ||
        !sameDestination(r, {
          marketName: trip.marketName,
          marketCoordinates: trip.marketPoint ?? loads[0]?.marketCoordinates,
        }) ||
        (r.handling === 'chilled' && vehicle.bodyType !== 'refrigerated') ||
        (r.handling === 'fragile' && vehicle.bodyType === 'open'),
    ) ||
    !compatibleHandlingLoad(loads)
  )
    return conflict('The booked goods, pickup date or market changed. Refresh the trip.');
  if (
    db.strictVerification &&
    (!verified(
      db,
      db.users.find((u) => u.id === trip.driverId),
      trip.vehicleId,
    ) ||
      !verified(
        db,
        db.users.find((u) => u.id === userId),
      ) ||
      loads.some(
        (r) =>
          !verified(
            db,
            db.users.find((u) => u.id === r.farmerId),
          ),
      ))
  )
    return conflict('Verify all accounts and the vehicle first.');
  if (departureTime(loads, now) > now) return conflict('Start at the first farmer’s pickup time or later.');
  const origin = validateCoordinates(input.point ?? shift.startCoordinates).point;
  if (!origin || !Number.isInteger(input.loadMinutes) || input.loadMinutes < 0 || input.loadMinutes > 120)
    return { status: 400, error: 'Check your start and loading minutes (0–120).' };
  const points = [origin, ...loads.map((r) => r.pickupCoordinates), loads[0].marketCoordinates];
  const key = JSON.stringify([points, shift, vehicle, loads.map((r) => [r.id, r.revision]), trip.revision]);
  return { trip, assignments, vehicle, loads, end, points, key, shift, planning };
}

// Split rounded paisa by load. Cumulative rounding guarantees an exact total.
export function allocate(trip, stops) {
  const weights = stops.map((a) => grams(a.actualKg ?? a.weightKg));
  const total = weights.reduce((a, b) => a + b, 0);
  trip.loadedKg =
    stops.reduce(
      (sum, a) =>
        sum + (a.status === 'picked_up' || a.status === 'delivered' ? grams(a.actualKg ?? a.weightKg) : 0),
      0,
    ) / 1000;
  trip.weightKg = total / 1000;
  trip.remainingKg = (Math.floor(trip.capacityKg * 1000 + 1e-7) - total) / 1000;
  if (trip.fareMode === 'shared') {
    const quote = sharedFare(
      trip.capacityKg,
      stops.map((a, i) => ({ id: a.requestId, farmerId: a.farmerId, quantityKg: weights[i] / 1000 })),
    );
    trip.cost = quote.total;
    stops.forEach((a, i) => {
      const s = quote.shares[i];
      Object.assign(a, {
        share: s.share,
        loadCost: s.loadCost,
        distanceCost: 0,
        emptyCost: s.emptyCost,
        farmerTotal: s.farmerTotal,
      });
    });
    return;
  }
  // Retain the agreed charge only for rides already underway before the tariff changed.
  if (!(trip.status === 'in_transit' && trip.rate && !trip.perKg)) {
    trip.perKg = PER_KG;
    trip.cost = 0;
    let paisa = 0;
    for (const [index, stop] of stops.entries()) {
      const quote = weightShare(weights[index] / 1000);
      stop.share = stop.loadCost = quote.share;
      stop.distanceCost = 0;
      paisa += Math.round(quote.share * 100);
    }
    trip.cost = paisa / 100;
    return;
  }
  // Each paid segment is divided only among the cargo already onboard.
  // The empty approach is excluded. Unused capacity is not billed.
  let basePaid = 0,
    roadPaid = 0,
    weight = 0,
    meters = 0;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    weight += weights[i];
    const cumulative = Math.round((100 * trip.fullLoad * weight) / (trip.capacityKg * 1000));
    stop.loadCost = (cumulative - basePaid) / 100;
    basePaid = cumulative;
    stop.roadPaisa = 0;
    meters += stop.outMeters;
    const roadSubtotal = Math.round((meters * trip.rate) / 10);
    const legCost = roadSubtotal - roadPaid;
    roadPaid = roadSubtotal;
    let used = 0,
      assigned = 0;
    for (let j = 0; j <= i; j++) {
      used += weights[j];
      const subtotal = Math.round(legCost * (used / weight));
      stops[j].roadPaisa += subtotal - assigned;
      assigned = subtotal;
    }
  }
  let distance = 0;
  for (const a of [...stops].reverse()) {
    distance += a.outMeters;
    a.carriedMeters = distance;
    a.distanceCost = a.roadPaisa / 100;
    a.share = (Math.round(a.loadCost * 100) + a.roadPaisa) / 100;
    delete a.roadPaisa;
  }
  trip.cost = (basePaid + roadPaid) / 100;
}
export function launch(context, input, matrix, now) {
  const { trip, vehicle, loads, assignments, end, points, shift } = context;
  const problem = {
    ...matrix,
    flexibleDeparture:
      context.planning && loads.some((r) => r.pickupMode === 'any' || r.pickupMode === 'range'),
    pickups: loads.map((r) => ({ ...routeStop(r, now), serviceSeconds: input.loadMinutes * 60 })),
    vehicleCapacityKg: vehicle.maximumWeightKg,
    maxRouteSeconds: (end - now) / 1000,
  };
  // Rebuild from the actual origin. The previous order is a safe fallback for a fragmented savings result.
  const initial = clarkeWrightOpenRoutes(problem, () => true, 0).routes[0];
  const prior = evaluatePickupRoute(
    problem,
    loads.map((_, i) => i + 1),
  );
  const candidates = [initial, prior].filter((r) => r?.feasible && r.order.length === loads.length);
  const best = candidates
    .map((base) => ({ base, route: improveFixedEndpointTwoOpt(problem, base.order) }))
    .sort(
      (a, b) =>
        a.route.distanceMeters - b.route.distanceMeters || a.route.durationSeconds - b.route.durationSeconds,
    )[0];
  const checked = bestSmallOrder(problem, () => true, best?.route);
  if (!checked)
    return conflict(
      routeFailure(
        problem,
        now,
        loads.map((_, i) => i + 1),
      ),
    );
  const route = checked;
  // Only simulations may move departure to avoid waiting on the road.
  now += (route.departureDelaySeconds ?? 0) * 1000;
  const separate = route.order.reduce(
    (sum, i) => sum + matrix.distancesMeters[0][i] + matrix.distancesMeters[i].at(-1),
    0,
  );
  const order = route.order.map((i) => assignments[i - 1]);
  route.order.forEach((i, j) => {
    const a = order[j];
    Object.assign(a, {
      outMeters: matrix.distancesMeters[i][route.order[j + 1] ?? loads.length + 1],
      sequence: j + 1,
      estimatedAt: iso(now + route.arrivalSeconds[j] * 1000),
      legSeconds: matrix.durationsSeconds[route.order[j - 1] ?? 0][i],
    });
  });
  Object.assign(trip, {
    needsReplan: false,
    status: 'in_transit',
    startedAt: iso(now),
    updatedAt: iso(now),
    revision: (trip.revision ?? 1) + 1,
    startName: input.point ? 'Departure pin' : shift.startAddress,
    startPoint: points[0],
    marketPoint: points.at(-1),
    speedKmh: speedCap(),
    ...vehiclePrice(vehicle),
    loadMinutes: input.loadMinutes,
    capacityKg: vehicle.maximumWeightKg,
    drivingSeconds: route.drivingSeconds,
    durationSeconds: route.durationSeconds,
    distanceMeters: route.distanceMeters,
    twoOptMeters: best ? best.base.distanceMeters - best.route.distanceMeters : 0,
    savedMeters: Math.max(0, separate - route.distanceMeters),
    estimatedDelivery: iso(now + route.durationSeconds * 1000),
    marketSeconds: matrix.durationsSeconds[route.order.at(-1)].at(-1),
  });
  delete trip.plannedFare;
  for (const a of order) delete a.plannedShare;
  allocate(trip, order);
  return { status: 200, tripId: trip.id };
}

export function updateEtas(db, trip, stops, now) {
  if (!trip.startedAt) return;
  let cursor = now;
  for (const a of stops) {
    if (a.status !== 'pending_pickup') continue;
    const pickup = db.requests.find((r) => r.id === a.requestId);
    cursor = Math.max(cursor + (a.arrivedAt ? 0 : a.legSeconds * 1000), Date.parse(pickup.pickupAt));
    a.estimatedAt = iso(cursor);
    cursor += trip.loadMinutes * 60000;
  }
  trip.estimatedDelivery = iso(cursor + trip.marketSeconds * 1000);
}
export function arrive(db, id, userId, requestId, now) {
  const t = db.trips?.find((t) => t.id === id && operator(t) === userId);
  if (!t) return { status: 404, error: 'Trip not found.' };
  const stops = ordered(db, id),
    next = stops.find((s) => s.status === 'pending_pickup');
  if (t.status !== 'in_transit' || next?.requestId !== requestId || next.arrivedAt)
    return conflict('Confirm arrival at the next stop only.');
  t.revision = (t.revision ?? 1) + 1;
  next.arrivedAt = iso(now);
  updateEtas(db, t, stops, now);
  return { status: 200, arrivedAt: next.arrivedAt };
}

export function unstartedBooking(db, r) {
  if (r.status !== 'assigned') return;
  const a = db.tripAssignments?.find((a) => a.requestId === r.id && a.status === 'pending_pickup');
  return a && db.trips.find((t) => t.id === a.tripId && t.status === 'accepted');
}
export function expiredBooking(db, r, now) {
  if (
    r.status !== 'assigned' ||
    (pickupWindowEnd(r) > now && (!r.deliverBy || Date.parse(r.deliverBy) > now))
  )
    return;
  return unstartedBooking(db, r);
}
export function releaseExpired(db, r, trip, reason = 'expired') {
  db.tripAssignments = db.tripAssignments.filter((a) => a.requestId !== r.id);
  const rest = ordered(db, trip.id);
  if (rest.length) {
    rest.forEach((a, i) => {
      a.sequence = i + 1;
      delete a.estimatedAt;
      delete a.plannedShare;
    });
    trip.stopCount = rest.length;
    delete trip.plannedFare;
    delete trip.cost;
    trip.drivingSeconds = 0;
    trip.twoOptMeters = 0;
    trip.capacityKg ??= db.vehicles.find((v) => v.id === trip.vehicleId).maximumWeightKg;
    trip.weightKg = rest.reduce((sum, a) => sum + grams(a.weightKg), 0) / 1000;
    trip.remainingKg = (Math.floor(trip.capacityKg * 1000 + 1e-7) - grams(trip.weightKg)) / 1000;
    trip.loadedKg = 0;
    trip.revision = (trip.revision ?? 1) + 1;
    if (trip.fareMode === 'shared') {
      const { shares, ...fare } = sharedFare(
        trip.capacityKg,
        rest.map((a) => ({ id: a.requestId, farmerId: a.farmerId, quantityKg: a.weightKg })),
      );
      trip.plannedFare = fare;
      rest.forEach((a, i) => (a.plannedShare = shares[i]));
    }
    trip.needsReplan = true;
    delete trip.estimatedDelivery;
    trip.distanceMeters = trip.durationSeconds = trip.savedMeters = 0;
  } else db.trips = db.trips.filter((t) => t.id !== trip.id);
  for (const o of db.offers ?? []) if (o.requestId === r.id && o.status === 'accepted') o.status = reason;
  r.status = 'pending';
}
