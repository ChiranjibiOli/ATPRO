/** Coordinates are always {latitude, longitude}; OSRM expects longitude,latitude. */
export function validateCoordinates(value) {
  const fields = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {
      valid: false,
      fields: { latitude: 'Latitude is required.', longitude: 'Longitude is required.' },
      point: null,
    };
  }
  if (
    typeof value.latitude !== 'number' ||
    !Number.isFinite(value.latitude) ||
    value.latitude < -90 ||
    value.latitude > 90
  )
    fields.latitude = 'Latitude must be a finite number between -90 and 90.';
  if (
    typeof value.longitude !== 'number' ||
    !Number.isFinite(value.longitude) ||
    value.longitude < -180 ||
    value.longitude > 180
  )
    fields.longitude = 'Longitude must be a finite number between -180 and 180.';
  return {
    valid: Object.keys(fields).length === 0,
    fields,
    point: Object.keys(fields).length ? null : { latitude: value.latitude, longitude: value.longitude },
  };
}

export function osrmCoordinate(value) {
  const checked = validateCoordinates(value);
  if (!checked.valid) throw new TypeError('Invalid geographic coordinates.');
  return `${checked.point.longitude},${checked.point.latitude}`;
}

export function optionalCoordinates(value, fieldName) {
  if (value == null) return { fields: {}, point: null };
  const result = validateCoordinates(value);
  return result.valid
    ? { fields: {}, point: result.point }
    : {
        fields: { [fieldName]: 'Enter both valid numeric latitude (-90 to 90) and longitude (-180 to 180).' },
        point: null,
      };
}

export const marketKey = (value) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '';
export const samePoint = (a, b) =>
  validateCoordinates(a).valid &&
  validateCoordinates(b).valid &&
  Math.abs(a.latitude - b.latitude) <= 0.0001 &&
  Math.abs(a.longitude - b.longitude) <= 0.0001;

export function missingPins(request) {
  return ['pickup', 'market'].filter((name) => !validateCoordinates(request[name + 'Coordinates']).valid);
}
