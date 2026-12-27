import { farePreview } from './fare-preview.js';
import { validateCoordinates, samePoint, marketKey } from './geo.js';
import { compatibleHandlingLoad, compatibleHandlingPair } from './product-compatibility.js';
import { departureTime, routeStop, vehicleMatch, grams } from './pooling.js';
import { openPickup, pickupWindowEnd, nepalPickupAt } from './requests.js';
import { routeFailure } from './route-reasons.js';
import { previewRequestMatches } from './matching.js';
import { bestSmallOrder, clarkeWrightOpenRoutes, improveFixedEndpointTwoOpt } from './optimization.js';

const nepalDate = (iso) => new Date(Date.parse(iso) + 345 * 60000).toISOString().slice(0, 10);
export function priority(a, b) {
  const deadline = (r) => Math.min(pickupWindowEnd(r), r.deliverBy ? Date.parse(r.deliverBy) : Infinity);
  return (
    deadline(a) - deadline(b) ||
    a.maxTransitHours - b.maxTransitHours ||
    (a.createdAt ?? '').localeCompare(b.createdAt ?? '') ||
    a.id.localeCompare(b.id)
  );
}
/** Read-only multi-pickup plan, always scoped to one Farmer's own request. */
export async function optimizedFarmerPreview(
  db,
  request,
  { vehicleId = null, now = Date.now(), matrixProvider },
) {
  const matches = previewRequestMatches(db, request, now);
  const reasons = [];
  if (!validateCoordinates(request.pickupCoordinates).valid) reasons.push('missing_pickup_coordinates');
  if (!validateCoordinates(request.marketCoordinates).valid) reasons.push('missing_market_coordinates');
  const candidates = matches.candidates
    .filter((c) => c.eligible && (!vehicleId || c.vehicleId === vehicleId))
    .sort((a, b) => a.vehicleId.localeCompare(b.vehicleId));
  const selected = candidates.find((c) => {
    const a = (db.availability ?? []).find(
      (v) => v.vehicleId === c.vehicleId && v.date === matches.group.pickupDate,
    );
    return validateCoordinates(a?.startCoordinates).valid;
  });
  if (!selected)
    reasons.push(
      candidates.length
        ? 'missing_driver_start_coordinates'
        : vehicleId
          ? 'vehicle_not_eligible'
          : 'no_eligible_vehicle',
    );
  if (reasons.length) {
    const explanation = matches.candidates.find((c) => c.vehicleId === vehicleId)?.reasons[0];
    return {
      ready: false,
      reasons,
      ...(explanation ? { explanation } : {}),
      vehicleId: selected?.vehicleId ?? null,
    };
  }
  const vehicle = db.vehicles.find((v) => v.id === selected.vehicleId);
  const match = vehicleMatch(db, request, vehicle, now);
  const { origin, start, end, committed, destination, remaining } = match;
  const market = destination ?? request;
  const group = (db.requests ?? [])
    .filter(
      (r) =>
        r.id !== request.id &&
        openPickup(r, now) &&
        (r.fareMode !== 'shared' || (r.publishPickup && (r.allowProposals || r.openMatching))) &&
        marketKey(r.marketName) === marketKey(market.marketName) &&
        nepalDate(r.pickupAt) === matches.group.pickupDate &&
        grams(r.quantityKg) + grams(request.quantityKg) <= remaining &&
        compatibleHandlingPair(r, request) &&
        samePoint(r.marketCoordinates, market.marketCoordinates) &&
        validateCoordinates(r.pickupCoordinates).valid &&
        !vehicleMatch(db, r, vehicle, now).reasons.length,
    )
    .sort(priority);
  const selectedRequests = [...committed, request, ...group].slice(0, 23 - (match.onboard?.length ?? 0));
  const points = [origin, ...selectedRequests.map((r) => r.pickupCoordinates), market.marketCoordinates];
  const matrix = await matrixProvider(points);
  let explanation;
  const route = optimizePickups(selectedRequests, vehicle, start, end, matrix, committed.length, {
    ...match,
    explain: (reason) => (explanation = reason),
  });
  if (!route) return { ready: false, reasons: ['no_feasible_route'], explanation, vehicleId: vehicle.id };
  const { improved, ownRoute } = route;
  const ownIndex = committed.length + 1;
  const ownPosition = improved.order.indexOf(ownIndex) + 1;
  const fare = farePreview(vehicle, selectedRequests, improved.order, match.onboard);
  return {
    ready: true,
    vehicleId: vehicle.id,
    vehicleType: vehicle.vehicleType,
    fare: fare?.shares[ownPosition - 1],
    pickupCount: improved.order.length,
    ownPickupPosition: ownPosition,
    excludedRequestCount: Math.max(
      0,
      matches.group.pendingRequestCount + committed.length - improved.order.length,
    ),
    totalWeightKg: (grams(improved.weightKg) + (match.loadedGrams ?? 0)) / 1000,
    totalDistanceMeters: improved.distanceMeters,
    totalDurationSeconds: improved.durationSeconds,
    distanceSavedMeters: Math.max(0, ownRoute.distanceMeters - improved.distanceMeters),
    note:
      'Estimate only. Includes ' +
      match.serviceSeconds / 60 +
      ' minutes of loading per stop. Other pickups may change. Traffic, volume and driver acceptance are unverified.',
  };
}

// Input order is existing bookings, required new request, optional candidates.
export function optimizePickups(
  selectedRequests,
  vehicle,
  start,
  end,
  matrix,
  committedCount = 0,
  context = {},
) {
  const departure = departureTime(selectedRequests, start, context.live);
  if (!(departure < end)) {
    context.explain?.(
      'The pickup opens after this trip must finish. Choose a different shift or pickup window.',
    );
    return null;
  }
  const problem = {
    flexibleDeparture:
      !context.live && selectedRequests.some((r) => r.pickupMode === 'any' || r.pickupMode === 'range'),
    // Prefer a daytime start when both parties left the whole day open.
    // The route evaluator moves this earlier for a short delivery deadline.
    preferredDelaySeconds:
      context.declaration?.allDay && selectedRequests.every((r) => r.pickupMode === 'any')
        ? Math.max(0, (Date.parse(nepalPickupAt(context.date, '08:00')) - departure) / 1000)
        : 0,
    pickups: selectedRequests.map((r) => ({
      ...routeStop(r, departure),
      serviceSeconds: context.serviceSeconds ?? 300,
    })),
    distancesMeters: matrix.distancesMeters,
    durationsSeconds: matrix.durationsSeconds,
    vehicleCapacityKg:
      (Math.floor(vehicle.maximumWeightKg * 1000 + 1e-7) - (context.loadedGrams ?? 0)) / 1000,
    maxRouteSeconds: (end - departure) / 1000,
  };
  // A candidate omitted from a previous pass may already be closed by the
  // true departure. Exclude it without passing a negative window to the solver.
  for (const stop of problem.pickups) {
    if (stop.latestArrivalSeconds < 0 || stop.deliveryDeadlineSeconds < 0) {
      stop.latestArrivalSeconds = Math.max(0, stop.latestArrivalSeconds);
      stop.deliveryDeadlineSeconds = 0;
    }
  }
  const byId = new Map(selectedRequests.map((r) => [r.id, r]));
  const compatible = (pickups) => compatibleHandlingLoad(pickups.map((p) => byId.get(p.id)));
  const initial = clarkeWrightOpenRoutes(problem, compatible, committedCount);
  let ownRoute = initial.routes[0];
  const local = ownRoute?.order.includes(committedCount + 1)
    ? improveFixedEndpointTwoOpt(problem, ownRoute.order, compatible)
    : null;
  const allSelected = local?.order.length === selectedRequests.length;
  let improved = local,
    exactFallback = false;
  if (selectedRequests.length <= 6 && compatibleHandlingLoad(selectedRequests)) {
    const checked = bestSmallOrder(problem, compatible, allSelected ? local : null);
    if (checked) {
      const solo = checked.order.reduce(
        (total, i) => total + matrix.distancesMeters[0][i] + matrix.distancesMeters[i].at(-1),
        0,
      );
      if (allSelected || context.exact || checked.order.length === 1 || checked.distanceMeters < solo) {
        improved = checked;
        if (!allSelected) {
          ownRoute = checked;
          exactFallback = true;
        }
      }
    }
  }
  if (
    context.explain &&
    (!improved || (context.exact && improved.order.length !== selectedRequests.length))
  ) {
    const required = context.exact ? selectedRequests.length : committedCount + 1;
    context.explain(
      routeFailure(
        problem,
        departure,
        Array.from({ length: required }, (_, i) => i + 1),
        context,
      ),
    );
  }
  if (!improved) return null;
  const twoOptMeters = allSelected ? ownRoute.distanceMeters - local.distanceMeters : 0;
  const market = selectedRequests.length + 1;
  const separateMeters = improved.order.reduce(
    (sum, i) => sum + matrix.distancesMeters[0][i] + matrix.distancesMeters[i][market],
    0,
  );
  const selectedTime = departureTime(
    improved.order.map((i) => selectedRequests[i - 1]),
    start,
    context.live,
  );
  // An earlier unselected candidate must not advance a trip's departure.
  if (selectedTime > departure)
    return optimizePickups(selectedRequests, vehicle, selectedTime, end, matrix, committedCount, context);
  return {
    problem,
    ownRoute,
    improved,
    separateMeters,
    departure: departure + (improved.departureDelaySeconds ?? 0) * 1000,
    twoOptMeters,
    exactFallback,
  };
}
