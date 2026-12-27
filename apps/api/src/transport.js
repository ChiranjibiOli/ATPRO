// Explicit allowlist for both participants. Never spread an account, its
// review documents or a vehicle owner's identifiers into a booking summary.
export function vehicleSummary(vehicle) {
  if (!vehicle) return {};
  return {
    plate: vehicle.registrationPlate,
    vehicleType: vehicle.vehicleType,
    bodyType: vehicle.bodyType,
    capacityKg: vehicle.maximumWeightKg,
  };
}
