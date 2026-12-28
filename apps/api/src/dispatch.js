import { operator } from './fleet.js';
import { vehicleSummary } from './transport.js';
import { routeFailure, selectionReason } from './route-reasons.js';
import { shiftEnd } from './availability.js';
import { missingPins } from './geo.js';
import { approvedVehicle, proximity } from './discovery.js';
import { farePreview, vehiclePrice } from './fare-preview.js';
import { verified } from './verification.js';
import { allocate } from './ride.js';
import { bidKey, currentBids, visibleBids } from './proposals.js';
import { activeDirect } from './direct.js';
import { randomUUID } from 'node:crypto';
import { offerPublic, offerReadiness, shiftKey } from './offers.js';
import { optimizePickups, priority } from './optimized-preview.js';
import { runningVehicle, runningReason, departureTime, localDate, sameDestination, routeStop, grams, capacity } from './pooling.js';
import { compatibleHandlingLoad, compatibleHandlingPair } from './product-compatibility.js';
import { nepalPickupAt, openPickup, pickupWindowEnd } from './requests.js';
import { evaluatePickupRoute } from './optimization.js';

function listing(request) {
  const { id, productName, category, quantityKg, handling, pickupAt, marketName, status, maxTransitHours } =
    request;
  return {
    id,
    productName,
    fareMode: request.fareMode,
    category,
    quantityKg,
    handling,
    pickupAt,
    pickupMode: request.pickupMode,
    pickupUntil: request.pickupUntil,
    marketName,
    status,
    maxTransitHours,
    odor: request.odor ?? 'neutral',
    deliverBy: request.deliverBy ?? null,
    revision: request.revision ?? 1,
    missingPins: missingPins(request),
    allowProposals: !!request.allowProposals,
    openMatching: request.openMatching === true,
    windowEndsAt: new Date(
      Math.min(pickupWindowEnd(request), request.deliverBy ? Date.parse(request.deliverBy) : Infinity),
    ).toISOString(),
    pickupName: request.publishPickup ? request.pickupAddress : null,
  };
}

export function board(db, admin, now, driverId, origin) {
  const rows = (db.requests ?? []).filter((r) => admin || openPickup(r, now));
  if (!admin) {
    const inbox = (db.offers ?? [])
      .filter((o) => o.driverId === driverId && o.status === 'proposed')
      .map((o) => offerView(db, o, now))
      .filter((o) => o.status === 'proposed');
    const vehicles = (db.vehicles ?? []).filter((v) => v.driverId === driverId);
    const driver = db.users.find((u) => u.id === driverId);
    const readyForAlerts = vehicles.some((v) => approvedVehicle(db, driver, v));
    const farmers = new Map(db.users.filter((u) => u.role === 'farmer').map((u) => [u.id, u]));
    const visible = db.strictVerification && !readyForAlerts ? [] : rows;
    const requests = visible.sort(priority).map((r) => ({
      ...proximity(db, driver, vehicles, r, origin),
      ...listing(r),
      farmerName:
        r.publishPickup && (r.openMatching || r.allowProposals || inbox.some((o) => o.requestId === r.id))
          ? farmers.get(r.farmerId)?.name
          : undefined,
      farmerVerified: verified(db, farmers.get(r.farmerId)),
      matches: vehicles.map((vehicle) => {
        const { error, ready, offer, declined } = candidate(db, r, vehicle, now);

        const proposal =
          (r.openMatching || r.allowProposals) && r.publishPickup && !declined
            ? offerReadiness(db, r, vehicle.id, now, { provisional: true })
            : null;
        const sent =
          proposal &&
          !proposal.error &&
          currentBids(db, r).some(
            (b) => b.driverId === driverId && b.vehicleId === vehicle.id && b.shift === bidKey(proposal),
          );
        const info = {
          vehicleId: vehicle.id,
          ...vehicleSummary(vehicle),
          fullLoad: r.fareMode === 'shared' ? vehiclePrice(vehicle).fullLoad : undefined,
          invited: !!offer || inbox.some((o) => o.requestId === r.id && o.vehicleId === vehicle.id),
          canPropose: !!proposal && !proposal.error && !offer,
          sent: !!sent,
        };
        if (error)
          return {
            ...info,
            remainingKg: info.canPropose ? proposal.remaining / 1000 : undefined,
            extending: info.canPropose && !!proposal.trip,
            extendingTripId: info.canPropose ? proposal.trip?.id : undefined,
            reason: proposal?.error ?? error,
          };
        return {
          ...info,
          remainingKg: ready.remaining / 1000,
          extending: !!ready.trip,
          extendingTripId: ready.trip?.id,
        };
      }),
    }));
    return {
      requests,
      readyForAlerts,
      needsApproval: db.strictVerification && vehicles.some((v) => !approvedVehicle(db, driver, v)),
      vehicles: vehicles.map(({ id, registrationPlate, vehicleType, bodyType, maximumWeightKg }) => ({
        id,
        registrationPlate,
        vehicleType,
        bodyType,
        maximumWeightKg,
      })),
      vehicleCount: vehicles.length,
      invitationCount: inbox.length,
      latestRequest: inbox.at(-1) ?? null,
    };
  }
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  const assignments = new Map((db.tripAssignments ?? []).map((a) => [a.requestId, a]));
  const trips = new Map((db.trips ?? []).map((t) => [t.id, t]));
  function tripSummary(request) {
    const stop = assignments.get(request.id);
    const trip = stop && trips.get(stop.tripId);
    if (!trip) return null;
    return {
      tripId: trip.id,
      ...vehicleSummary(db.vehicles?.find((v) => v.id === trip.vehicleId)),
      suggestedAt: trip.status === 'accepted' && !trip.needsReplan ? stop.estimatedAt : undefined,
      rideStatus: trip.status,
      arrivedAt: stop.arrivedAt,
      loadedKg: trip.loadedKg,
      cost: trip.cost,
      driverName: names.get(operator(trip)),
      sequence: stop.sequence,
      weightKg: trip.weightKg,
      totalStops: trip.stopCount ?? db.tripAssignments.filter((a) => a.tripId === trip.id).length,
      distanceMeters: trip.distanceMeters,
      savedMeters: trip.savedMeters,
    };
  }
  return {
    summary: {
      farmers: db.users.filter((u) => u.role === 'farmer').length,
      drivers: db.users.filter((u) => u.role === 'driver').length,
      vehicles: (db.vehicles ?? []).length,
      activeTrips: (db.trips ?? []).filter((t) => ['accepted', 'in_transit'].includes(t.status)).length,
    },
    requests: rows
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      .map((r) => ({
        ...listing(r),
        onBoard: openPickup(r, now),
        trip: tripSummary(r),
        pickupName: r.pickupAddress,
        farmerName: names.get(r.farmerId) ?? 'Unknown farmer',
        farmerId: r.farmerId,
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
  const request = db.requests?.find((r) => r.id === offer.requestId && r.farmerId === offer.farmerId);
  const vehicle = db.vehicles?.find((v) => v.id === offer.vehicleId && v.driverId === offer.driverId);
  const current =
    request && (offer.status === 'accepted' || (request.revision ?? 1) === offer.requestRevision);
  let needsShift = false;
  if (offer.status === 'proposed' && !liveInvitation(db, offer, now)) {
    if (Date.parse(offer.expiresAt) <= now) summary.status = 'expired';
    else if (current && vehicle && offer.direct && activeDirect(db, request, now)?.id === offer.id)
      needsShift = true;
    else summary.status = 'unavailable';
  }
  const visible = current && summary.status === 'proposed';
  return {
    ...summary,
    direct: !!offer.direct,
    fullLoad: offer.fullLoad,
    needsShift,
    productName: current ? request.productName : undefined,
    pickupAt: current ? request.pickupAt : undefined,
    pickupMode: current ? request.pickupMode : undefined,
    pickupUntil: current ? request.pickupUntil : undefined,
    farmerVerified: visible
      ? verified(
          db,
          db.users.find((u) => u.id === offer.farmerId),
        )
      : undefined,
    farmerName: visible ? db.users.find((u) => u.id === offer.farmerId)?.name : undefined,
    driverName: db.users.find((u) => u.id === offer.driverId)?.name,
    pickupName: visible && request.publishPickup ? request.pickupAddress : null,
    ...vehicleSummary(vehicle),
    category: current ? request.category : undefined,
    handling: current ? request.handling : undefined,
    reason: needsShift ? offerReadiness(db, request, offer.vehicleId, now).error : undefined,
  };
}

export function tripsFor(db, driverId, now = Date.now()) {
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  const requests = new Map((db.requests ?? []).map((r) => [r.id, r]));
  return (db.trips ?? [])
    .filter((t) => t.driverId === driverId || operator(t) === driverId)
    .sort(
      (a, b) =>
        Number(a.status === 'completed') - Number(b.status === 'completed') ||
        a.pickupDate.localeCompare(b.pickupDate),
    )
    .map((t) => {
      const { id, vehicleId, pickupDate, marketName, status, distanceMeters, durationSeconds } = t;
      const shift = db.availability?.find((a) => a.vehicleId === vehicleId && a.date === pickupDate);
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
            suggestedAt: status === 'accepted' && !t.needsReplan ? a.estimatedAt : undefined,
            estimatedAt: status === 'accepted' ? undefined : a.estimatedAt,
            arrivedAt: a.arrivedAt,
            actualKg: a.actualKg,
            share: a.share,
            loadCost: a.loadCost,
            emptyCost: a.emptyCost,
            distanceCost: a.distanceCost,
            plannedShare: a.plannedShare,
            pickedUpAt: a.pickedUpAt,
            farmerName: status === 'completed' ? undefined : names.get(request?.farmerId),
            category: request?.category,
            productName: request?.productName ?? 'Missing request',
            pickupName: request?.pickupAddress,
            pickupAt: request?.pickupAt,
            pickupMode: request?.pickupMode,
            pickupUntil: request?.pickupUntil,
            deliverBy: request?.deliverBy,
            handling: request?.handling,
            point: status === 'completed' ? null : request?.pickupCoordinates,
          };
        });
      const gate = shift && departureTime(stops, Date.parse(nepalPickupAt(pickupDate, shift.startTime)));
      return {
        id,
        vehicleId,
        pickupDate,
        ...vehicleSummary(db.vehicles?.find((v) => v.id === vehicleId)),
        owner: t.driverId === driverId,
        canDrive: operator(t) === driverId,
        driverName: names.get(operator(t)),
        ownerName: names.get(t.driverId),
        invitationName: t.driverId === driverId ? names.get(t.invitedDriverId) : undefined,
        delegated: !!t.operatorId,
        plannedDeparture: t.needsReplan ? undefined : t.plannedDeparture,
        departAt: Number.isFinite(gate) ? new Date(gate).toISOString() : undefined,
        marketName,
        status,
        distanceMeters,
        durationSeconds,
        shiftStart: shift?.startTime,
        shiftEnd: shift?.endTime,
        departure:
          status !== 'accepted'
            ? undefined
            : !shift
              ? 'missing'
              : now >= shiftEnd(shift) ||
                  stops.some(
                    (s) => pickupWindowEnd(s) <= now || (s.deliverBy && Date.parse(s.deliverBy) <= now),
                  )
                ? 'expired'
                : now < gate
                  ? 'later'
                  : db.trips.some((x) => operator(x) === operator(t) && x.status === 'in_transit')
                    ? 'busy'
                    : 'ready',
        startName: t.startName ?? shift?.startAddress,
        revision: t.revision ?? 1,
        startPoint:
          status === 'completed'
            ? null
            : (t.startPoint ??
              db.availability?.find((a) => a.vehicleId === vehicleId && a.date === pickupDate)
                ?.startCoordinates),
        estimatedDelivery: status === 'accepted' ? undefined : t.estimatedDelivery,
        suggestedDelivery: status === 'accepted' && !t.needsReplan ? t.estimatedDelivery : undefined,
        needsReplan: t.needsReplan,
        replannedAt: t.replannedAt,
        farmerCount: new Set(
          (db.tripAssignments ?? [])
            .filter((a) => a.tripId === id)
            .map((a) => requests.get(a.requestId)?.farmerId),
        ).size,
        plannedFare: t.plannedFare,
        plannedLoadMinutes: t.plannedLoadMinutes,
        startedAt: t.startedAt,
        marketArrivedAt: t.marketArrivedAt,
        capacityKg: t.capacityKg ?? db.vehicles?.find((v) => v.id === vehicleId)?.maximumWeightKg,
        drivingSeconds: t.drivingSeconds,
        loadedKg: t.loadedKg,
        fareMode: t.fareMode,
        perKg: t.perKg,
        fullLoad: t.fullLoad,
        cost: t.cost,
        historyEdited: t.historyEdited,
        loadMinutes: t.loadMinutes,
        speedKmh: t.speedKmh,
        savedMeters: t.savedMeters,
        twoOptMeters: t.twoOptMeters,
        remainingKg: t.remainingKg,
        weightKg: t.weightKg,
        stops,
        marketPoint:
          status === 'completed'
            ? null
            : (t.marketPoint ?? requests.get(stops[0]?.requestId)?.marketCoordinates),
      };
    });
}

// Visibility is independent of booking permission. An old post is invitation-only.
// Do not add an offer the driver declined back into a plan as an automatic match.
function candidate(db, request, vehicle, now, approved = false) {
  if (!request || !openPickup(request, now) || db.tripAssignments?.some((a) => a.requestId === request.id))
    return { error: 'This pickup is no longer available.' };
  const offer = db.offers?.findLast(
    (o) =>
      o.requestId === request.id &&
      o.vehicleId === vehicle.id &&
      o.driverId === vehicle.driverId &&
      o.requestRevision === (request.revision ?? 1),
  );
  const direct = liveInvitation(db, offer, now);
  if (direct) return direct;
  if (offer?.status === 'declined') return { error: 'You declined this invitation.', declined: true };
  const missing = missingPins(request);
  if (missing.length) return { error: 'The farmer needs to pin the ' + missing.join(' and ') + '.' };
  if (offer?.direct && offer.status === 'proposed')
    return { error: offerReadiness(db, request, vehicle.id, now).error ?? 'Review this request in Inbox.' };
  if (
    (request.openMatching !== true && !(approved && request.allowProposals)) ||
    request.publishPickup !== true
  )
    return {
      error: request.allowProposals ? 'Farmer approval required.' : 'Waiting for a farmer invitation.',
    };
  const ready = offerReadiness(db, request, vehicle.id, now);
  return ready.error ? ready : { request, ready };
}

const conflict = {
  status: 409,
  error: 'This route changed or expired. Refresh the board and review it again.',
};

function snapshot(ready) {
  return JSON.stringify([
    shiftKey(ready.declaration),
    ready.vehicle.maximumWeightKg,
    ready.vehicle.bodyType,
    ready.trip?.id,
    ready.trip?.revision,
    ready.anchor?.point,
    ready.anchor?.expires,
    ready.onboard?.map((r) => [r.id, r.revision, r.quantityKg]),
    ready.committed.map((r) => [r.id, r.revision]),
  ]);
}

// Plans live on this process for at most five minutes. All stops, distances and
// revisions are chosen by the server. Reviewing a route never reserves produce.
export function createPlanner(matrixProvider) {
  const plans = new Map();
  async function review(db, driverId, offerId, now, boardSelection, single = false) {
    let first;
    if (boardSelection) {
      const vehicle = db.vehicles?.find((v) => v.id === boardSelection.vehicleId && v.driverId === driverId);
      if (!vehicle) return { status: 404, error: 'Vehicle not found.' };
      const request = db.requests?.find((r) => r.id === boardSelection.requestId);
      first = candidate(db, request, vehicle, now, boardSelection.proposal);
      if (first.error) return { status: 409, error: first.error };
    } else {
      const target = db.offers?.find((o) => o.id === offerId && o.driverId === driverId);
      if (!target) return { status: 404, error: 'Offer not found.' };
      first = liveInvitation(db, target, now);
      if (!first) return conflict;
    }
    const {
      vehicle,
      declaration,
      start,
      end,
      trip,
      committed,
      date,
      destination,
      live,
      origin,
      onboard = [],
      loadedGrams = 0,
      serviceSeconds,
      anchor,
    } = first.ready;
    const seed = first.request;
    const market = destination ?? seed;
    const others =
      single || boardSelection?.proposal
        ? []
        : (db.requests ?? [])
            .filter(
              (r) =>
                r.id !== seed.id &&
                (!boardSelection?.include || boardSelection.include.has(r.id)) &&
                openPickup(r, now) &&
                localDate(r.pickupAt) === date &&
                sameDestination(r, market) &&
                compatibleHandlingPair(r, seed),
            )
            .map((r) => candidate(db, r, vehicle, now))
            .filter((item) => !item.error)
            .sort((a, b) => priority(a.request, b.request));
    const group = [
      ...committed.map((request) => ({ request, booked: true })),
      first,
      ...others
        .filter((item) => grams(item.request.quantityKg) + grams(seed.quantityKg) <= first.ready.remaining)
        .slice(0, 22 - committed.length - onboard.length),
    ];
    // The current apps send revisions for every selected stop. Do not silently
    // shrink a chosen combination or add another public post to a single review.
    const exact = boardSelection?.exact;
    if (exact) {
      const selected = [];
      for (const ref of exact) {
        const r = db.requests.find((r) => r.id === ref.id);
        if (!r || (r.revision ?? 1) !== ref.revision) return conflict;
        const item = candidate(db, r, vehicle, now);
        if (item.error) return { status: 409, error: item.error };
        selected.push(r);
      }
      const reason = selectionReason(selected, first.ready.remaining / 1000);
      if (reason) return { status: 409, error: reason };
    }
    if (
      exact &&
      (group.length !== committed.length + exact.length ||
        exact.some(
          (ref) =>
            !group.some(
              (i) => !i.booked && i.request.id === ref.id && (i.request.revision ?? 1) === ref.revision,
            ),
        ))
    )
      return conflict;
    const points = [origin, ...group.map((i) => i.request.pickupCoordinates), market.marketCoordinates];
    let route, explanation;
    try {
      const matrix = await matrixProvider(points);
      route = optimizePickups(
        group.map((i) => i.request),
        vehicle,
        start,
        end,
        matrix,
        committed.length,
        { ...first.ready, exact: !!exact, explain: (reason) => (explanation = reason) },
      );
    } catch {
      return { status: 503, error: 'Road routing is unavailable. Try again later.' };
    }
    if (!route)
      return {
        status: 409,
        error: explanation ?? 'No route keeps the booked stops. Try checking this pickup separately.',
      };
    const { improved, ownRoute, separateMeters, problem } = route;
    const selected = improved.order.map((i) => group[i - 1]);
    if (exact && selected.length !== group.length)
      return {
        status: 409,
        error: explanation ?? 'These stops no longer fit together. Refresh routes or review one pickup.',
      };
    if (!exact && boardSelection?.include && selected.length < 2)
      return {
        status: 409,
        error: 'No shared route fits these loads and time windows. Review a different pickup.',
      };
    const expires = Math.min(
      now + 300000,
      anchor?.expires ?? Infinity,
      end,
      ...selected.map((i) =>
        Math.min(pickupWindowEnd(i.request), i.offer ? Date.parse(i.offer.expiresAt) : Infinity),
      ),
    );
    for (const [id, p] of plans) if (p.expires <= now) plans.delete(id);
    if (plans.size >= 100) plans.delete(plans.keys().next().value);
    const planId = randomUUID();
    const quote = farePreview(
      vehicle,
      group.map((i) => i.request),
      improved.order,
      onboard,
    );
    const plan = {
      planId,
      plannedDeparture: new Date(route.departure).toISOString(),
      vehicleType: vehicle.vehicleType,
      bodyType: vehicle.bodyType,
      live: !!live,
      loadedKg: loadedGrams / 1000,
      loadedCount: onboard.length,
      farmerCount: new Set([...onboard, ...selected.map((i) => i.request)].map((r) => r.farmerId)).size,
      plannedLoadMinutes: serviceSeconds / 60,
      fare: {
        total: quote.total,
        fareMode: quote.fareMode,
        farmerCount: quote.farmerCount,
        emptyKg: quote.emptyKg,
        ...vehiclePrice(vehicle),
      },
      expiresAt: new Date(expires).toISOString(),
      marketName: market.marketName,
      startName: live ? 'Current position' : declaration.startAddress,
      pickupDate: date,
      vehicleId: vehicle.id,
      plate: vehicle.registrationPlate,
      existingCount: committed.length,
      distanceMeters: improved.distanceMeters,
      durationSeconds: improved.durationSeconds,
      weightKg: (grams(improved.weightKg) + loadedGrams) / 1000,
      capacityKg: vehicle.maximumWeightKg,
      drivingSeconds: improved.drivingSeconds,
      remainingKg: (capacity(vehicle) - loadedGrams - grams(improved.weightKg)) / 1000,
      estimatedDelivery: new Date(route.departure + 1000 * improved.durationSeconds).toISOString(),
      separateMeters,
      mergedMeters: ownRoute.distanceMeters,
      savedMeters: Math.max(0, separateMeters - improved.distanceMeters),
      twoOptMeters: route.twoOptMeters,
      exactFallback: route.exactFallback,
      checkedAll: group.length <= 6 && group.length === selected.length,
      excludedCount: others.length + committed.length + 1 - selected.length,
      marketLegMeters: problem.distancesMeters[improved.order.at(-1)].at(-1),
      stops: selected.map((item, i) => ({
        ...listing(item.request),
        farmerName: db.users.find((u) => u.id === item.request.farmerId)?.name,
        booked: !!item.booked,
        quote: quote?.shares[i],
        legMeters: problem.distancesMeters[improved.order[i - 1] ?? 0][improved.order[i]],
        estimatedAt: new Date(route.departure + 1000 * improved.arrivalSeconds[i]).toISOString(),
      })),
    };
    plans.set(planId, {
      driverId,
      expires,
      plan,
      proposal: !!boardSelection?.proposal,
      state: snapshot(first.ready),
      problem,
      order: improved.order,
      selected: selected.map(({ request, offer, booked }) => ({
        id: request.id,
        revision: request.revision ?? 1,
        offerId: offer?.id,
        booked,
      })),
    });
    return { status: 200, plan };
  }

  function accept(db, driverId, id, now) {
    const saved = plans.get(id);
    if (!saved || saved.driverId !== driverId || saved.expires <= now) return conflict;
    const { plan, problem, order } = saved;
    const vehicle = db.vehicles?.find((v) => v.id === plan.vehicleId && v.driverId === driverId);
    if (!vehicle) return conflict;
    if(runningVehicle(db,vehicle.id))return {status:409,error:runningReason};
    const selected = [];
    for (const ref of saved.selected) {
      const request = db.requests.find((r) => r.id === ref.id);
      if (!request || (request.revision ?? 1) !== ref.revision) return conflict;
      if (ref.booked) {
        selected.push({ request, booked: true });
        continue;
      }
      const item = candidate(db, request, vehicle, now, saved.proposal);
      if (item.error || item.offer?.id !== ref.offerId || snapshot(item.ready) !== saved.state)
        return conflict;
      selected.push(item);
    }
    const {
      start: earliest,
      end,
      trip: existing,
      committed,
      destination,
      live,
      onboard = [],
    } = selected.find((i) => !i.booked).ready;
    const start = departureTime(
      selected.map((i) => i.request),
      Math.max(earliest, Date.parse(plan.plannedDeparture)),
      live,
    );
    if (!(start < end)) return conflict;
    const market = destination ?? db.requests.find((r) => r.id === problem.pickups[0].id);
    if (
      committed.length !== plan.existingCount ||
      !compatibleHandlingLoad([...onboard, ...selected.map((i) => i.request)]) ||
      selected.some(
        (i) =>
          !sameDestination(i.request, market) ||
          pickupWindowEnd(i.request) <= start ||
          (i.request.deliverBy && Date.parse(i.request.deliverBy) <= start),
      )
    )
      return conflict;

    // Recompute absolute deadlines with the time elapsed since the preview.
    // Unselected stops never participate in the final evaluation.
    const pickups = [...problem.pickups];
    selected.forEach(({ request }, i) => {
      pickups[order[i] - 1] = {
        ...routeStop(request, start),
        serviceSeconds: problem.pickups[order[i] - 1].serviceSeconds,
      };
    });
    const finalProblem = {
      ...problem,
      flexibleDeparture: false,
      pickups,
      maxRouteSeconds: (end - start) / 1000,
    };
    const result = evaluatePickupRoute(finalProblem, order);
    if (!result.feasible)
      return {
        status: 409,
        error: routeFailure(finalProblem, start, order, selected.find((i) => !i.booked).ready),
      };

    const stamp = new Date(now).toISOString();
    const trip = existing ?? {
      id: randomUUID(),
      driverId,
      vehicleId: vehicle.id,
      startName: plan.startName,
      marketName: plan.marketName,
      pickupDate: plan.pickupDate,
      status: 'accepted',
      acceptedAt: stamp,
    };
    Object.assign(trip, {
      needsReplan: false,
      fareMode: plan.fare.fareMode,
      capacityKg: vehicle.maximumWeightKg,
      revision: (trip.revision ?? 0) + 1,
      updatedAt: stamp,
      marketPoint: market.marketCoordinates,
      distanceMeters: result.distanceMeters,
      durationSeconds: result.durationSeconds,
      estimatedDelivery: new Date(start + 1000 * result.durationSeconds).toISOString(),
      weightKg: plan.weightKg,
      remainingKg: plan.remainingKg,
      stopCount: onboard.length + selected.length,
      ...vehiclePrice(vehicle),
      drivingSeconds: result.drivingSeconds,
      savedMeters: plan.savedMeters,
      twoOptMeters: plan.twoOptMeters,
    });
    if (!existing) (db.trips ??= []).push(trip);
    if (!live) {
      trip.startPoint = selected.find((i) => !i.booked).ready.origin;
      trip.plannedDeparture = new Date(start).toISOString();
      trip.plannedFare = plan.fare;
      trip.plannedLoadMinutes = plan.plannedLoadMinutes;
    } else {
      // Active metrics describe the remaining legs at the last replan.
      trip.replannedAt = stamp;
      trip.marketSeconds = problem.durationsSeconds[order.at(-1)].at(-1);
    }
    // A loaded stop and its actual weight can never be rewritten by a plan.
    db.tripAssignments = (db.tripAssignments ?? []).filter(
      (a) => a.tripId !== trip.id || a.status === 'picked_up',
    );
    selected.forEach(({ request, offer, booked }, index) => {
      db.tripAssignments.push({
        tripId: trip.id,
        farmerId: request.farmerId,
        requestId: request.id,
        sequence: onboard.length + index + 1,
        estimatedAt: new Date(start + 1000 * result.arrivalSeconds[index]).toISOString(),
        weightKg: request.quantityKg,
        ...(live
          ? {
              legSeconds: problem.durationsSeconds[order[index - 1] ?? 0][order[index]],
              outMeters:
                problem.distancesMeters[order[index]][order[index + 1] ?? problem.pickups.length + 1],
            }
          : { plannedShare: plan.stops[index].quote }),
        status: 'pending_pickup',
      });
      if (booked) return;
      Object.assign(request, { status: 'assigned', revision: (request.revision ?? 1) + 1, updatedAt: stamp });
      if (offer) Object.assign(offer, { status: 'accepted', tripId: trip.id, updatedAt: stamp });
    });
    if (live)
      allocate(
        trip,
        db.tripAssignments.filter((a) => a.tripId === trip.id),
      );
    plans.delete(id);
    return { status: 200, trip: { id: trip.id, status: trip.status } };
  }
  return { review, accept };
}

// Dashboard summaries are owner-scoped and never include a driver's contact or precise location.
export function farmerPickups(db, farmerId, now) {
  const direct = new Map(
    (db.offers ?? []).filter((o) => o.direct && o.farmerId === farmerId).map((o) => [o.requestId, o]),
  );
  const assigned = new Map((db.tripAssignments ?? []).map((a) => [a.requestId, a]));
  const trips = new Map((db.trips ?? []).map((t) => [t.id, t]));
  const names = new Map(db.users.map((u) => [u.id, u.name]));
  return (db.requests ?? [])
    .filter((r) => r.farmerId === farmerId && !r.archivedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => {
      if (['assigned', 'in_transit'].includes(r.status)) {
        const assignment = assigned.get(r.id);
        const trip = trips.get(assignment?.tripId);
        const name = trip && names.get(operator(trip));
        return name
          ? {
              ...r,
              driverUpdate: {
                name,
                status: 'accepted',
                rideStatus: trip.status,
                ...vehicleSummary(db.vehicles?.find((v) => v.id === trip.vehicleId)),
                suggestedAt:
                  trip.status === 'accepted' && !trip.needsReplan ? assignment.estimatedAt : undefined,
              },
            }
          : r;
      }
      const offer = direct.get(r.id);
      if (r.status === 'pending' && currentBids(db, r).length)
        r = { ...r, proposalCount: visibleBids(db, r, now).length };
      if (r.status !== 'pending' || !offer || r.revision !== offer.requestRevision) return r;
      const view = offerView(db, offer, now);
      return {
        ...r,
        driverUpdate: {
          ...vehicleSummary(db.vehicles?.find((v) => v.id === offer.vehicleId)),
          name: view.driverName,
          status: view.needsShift ? 'needs_shift' : view.status,
        },
      };
    });
}
