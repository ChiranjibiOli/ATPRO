import { allocate } from './ride.js';
import { validRates } from './vehicles.js';

// Use the same fare calculation as departure and loading. Route nodes are
// driver (0), pickups (1..n), and market (last). No client-supplied prices.
export function farePreview(vehicle, requests, order, distances) {
  if (!validRates(vehicle)) return undefined;
  const market = distances.length - 1;
  const trip = { rate: vehicle.rate, fullLoad: vehicle.fullLoad, capacityKg: vehicle.maximumWeightKg };
  const stops = order.map((index, i) => ({
    requestId: requests[index - 1].id,
    weightKg: requests[index - 1].quantityKg,
    outMeters: distances[index][order[i + 1] ?? market],
  }));
  allocate(trip, stops);
  const shares = stops.map((stop, i) => {
    const { share, loadCost, distanceCost, carriedMeters } = stop;
    const solo = Math.round(loadCost * 100 + distances[order[i]][market] * vehicle.rate / 10) / 100;
    return { share, loadCost, distanceCost, carriedMeters, solo, savings: Math.round((solo - share) * 100) / 100 };
  });
  const solo = shares.reduce((sum, s) => sum + Math.round(s.solo * 100), 0) / 100;
  return {
    total: trip.cost,
    solo,
    savings: Math.round((solo - trip.cost) * 100) / 100,
    rate: vehicle.rate,
    fullLoad: vehicle.fullLoad,
    shares,
  };
}
