import type { Coordinates, Listing } from '../auth/client';

export const nepal = (instant: string | number) =>
  new Date(new Date(instant).getTime() + 345 * 60000).toISOString();
export const dateAhead = (days: number) => nepal(Date.now() + days * 86400000).slice(0, 10);
export const when = (instant: string) => {
  const local = nepal(instant);
  const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(local.slice(5, 7)) - 1];
  return Number(local.slice(8, 10)) + ' ' + month + ' · ' + local.slice(11, 16);
};
export const needsSchedule = (reason?: string) =>
  /shift|start(ing)? (place|pin)|declared availability/i.test(reason ?? '');
export function pickupWindow(row: {
  pickupAt: string;
  pickupMode?: string;
  pickupUntil?: string | null;
  windowEndsAt?: string;
}) {
  const label = when(row.pickupAt);
  if (row.pickupMode === 'any') return label.split(' · ')[0] + ' · Any time';
  const end = row.pickupUntil ?? row.windowEndsAt ?? Date.parse(row.pickupAt) + 3600000;
  return label + ' – ' + nepal(end).slice(11, 16);
}
export const words = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, ' ');
export function vehicleLabel(v: import('../auth/client').VehicleSummary) {
  return [
    v.plate,
    v.vehicleType && words(v.vehicleType),
    v.bodyType && words(v.bodyType),
    v.capacityKg && v.capacityKg + ' kg',
  ]
    .filter(Boolean)
    .join(' · ');
}
export const km = (meters: number) => (meters / 1000).toFixed(1) + ' km';
export function formErrors(email: string, password: string, profile?: { name: string; confirm: string }) {
  const errors: Record<string, string> = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254)
    errors.email = 'Enter a valid email address.';
  if (!password || password.length > 128) errors.password = 'Enter your password.';
  if (profile) {
    if (profile.name.trim().length < 2) errors.name = 'Enter your full name.';
    if (password.trim().length < 12 || password.length > 128) errors.password = 'Use 12–128 characters.';
    if (profile.confirm !== password) errors.confirmPassword = 'Passwords do not match.';
  }
  return errors;
}
export type Place = { name: string; point?: Coordinates | null };
export const editPlace = (place: Place, name: string): Place =>
  name === place.name ? place : { name, point: null };
export const mapUrl = ({ latitude, longitude }: Coordinates) =>
  'https://www.openstreetmap.org/?mlat=' +
  latitude +
  '&mlon=' +
  longitude +
  '#map=17/' +
  latitude +
  '/' +
  longitude;
export function findListings(items: Listing[], query: string) {
  const term = query.trim().toLowerCase();
  return items.filter((r) =>
    [
      r.productName,
      r.pickupName,
      r.marketName,
      r.farmerName,
      r.trip?.driverName,
      r.trip?.plate,
      words(r.status),
      r.category,
    ].some((v) => v?.toLowerCase().includes(term)),
  );
}
