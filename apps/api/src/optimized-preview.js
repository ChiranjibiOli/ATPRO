import { farePreview } from './fare-preview.js';
import { validateCoordinates, samePoint, marketKey } from './geo.js';
import { compatibleHandlingLoad, compatibleHandlingPair } from './product-compatibility.js';
import { routeStop, vehicleMatch, grams } from './pooling.js';
import { openPickup } from './requests.js';
import { previewRequestMatches } from './matching.js';
import { clarkeWrightOpenRoutes, improveFixedEndpointTwoOpt } from './optimization.js';

const nepalDate = (iso) => new Date(Date.parse(iso) + 345 * 60000).toISOString().slice(0, 10);
export function priority(a, b) {
  const deadline = (r) =>
    Math.min(Date.parse(r.pickupAt) + 3600000, r.deliverBy ? Date.parse(r.deliverBy) : Infinity);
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
  if (reasons.length) return { ready: false, reasons, vehicleId: selected?.vehicleId ?? null };
  const vehicle = db.vehicles.find((v) => v.id === selected.vehicleId);
  const { declaration, start, end, committed, destination, remaining } = vehicleMatch(
    db,
    request,
    vehicle,
    now,
  );
  const market = destination ?? request;
  const group = (db.requests ?? [])
    .filter(
      (r) =>
        r.id !== request.id &&
        openPickup(r, now) &&
        marketKey(r.marketName) === marketKey(market.marketName) &&
        nepalDate(r.pickupAt) === matches.group.pickupDate &&
        grams(r.quantityKg) + grams(request.quantityKg) <= remaining &&
        compatibleHandlingPair(r, request) &&
        samePoint(r.marketCoordinates, market.marketCoordinates) &&
        validateCoordinates(r.pickupCoordinates).valid &&
        !vehicleMatch(db, r, vehicle, now).reasons.length,
    )
    .sort(priority);
  const selectedRequests = [...committed, request, ...group].slice(0, 23);
  const points = [
    declaration.startCoordinates,
    ...selectedRequests.map((r) => r.pickupCoordinates),
    market.marketCoordinates,
  ];
  const matrix = await matrixProvider(points);
  const route = optimizePickups(selectedRequests, vehicle, start, end, matrix, committed.length);
  if (!route) return { ready: false, reasons: ['no_feasible_route'], vehicleId: vehicle.id };
  const { improved, ownRoute } = route;
  const ownIndex = committed.length + 1;
  const ownPosition = improved.order.indexOf(ownIndex) + 1;
  const fare = farePreview(vehicle, selectedRequests, improved.order, matrix.distancesMeters);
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
    totalWeightKg: improved.weightKg,
    totalDistanceMeters: improved.distanceMeters,
    totalDurationSeconds: improved.durationSeconds,
    distanceSavedMeters: Math.max(0, ownRoute.distanceMeters - improved.distanceMeters),
    note: 'Read-only heuristic estimate. No route, capacity or pickup is reserved. Includes five minutes of loading per stop. Other pickups may not be booked. Actual traffic, volume and driver acceptance are not verified.',
  };
}

// Input order is existing bookings, required new request, optional candidates.
export function optimizePickups(selectedRequests, vehicle, start, end, matrix, committedCount = 0) {
  const problem = {
    pickups: selectedRequests.map((r) => ({ ...routeStop(r, start), serviceSeconds: 300 })),
    distancesMeters: matrix.distancesMeters,
    durationsSeconds: matrix.durationsSeconds,
    vehicleCapacityKg: vehicle.maximumWeightKg,
    maxRouteSeconds: (end - start) / 1000,
  };
  const byId = new Map(selectedRequests.map((r) => [r.id, r]));
  const compatible = (pickups) => compatibleHandlingLoad(pickups.map((p) => byId.get(p.id)));
  const initial = clarkeWrightOpenRoutes(problem, compatible, committedCount);
  const ownRoute = initial.routes[0];
  if (!ownRoute?.order.includes(committedCount + 1)) return null;
  const improved = improveFixedEndpointTwoOpt(problem, ownRoute.order, compatible);
  const market = selectedRequests.length + 1;
  const separateMeters = improved.order.reduce(
    (sum, i) => sum + matrix.distancesMeters[0][i] + matrix.distancesMeters[i][market],
    0,
  );
  return { problem, ownRoute, improved, separateMeters };
}
