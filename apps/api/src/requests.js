import { randomUUID } from 'node:crypto';
import { odorClasses } from './product-compatibility.js';
import { optionalCoordinates } from './geo.js';

const categories = new Set(['vegetable', 'fruit', 'grain', 'other']);
const handlingTypes = new Set(['standard', 'fragile', 'chilled']);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const textField = (value, min, max) =>
  typeof value === 'string' ? value.trim().length >= min && value.trim().length <= max : false;

/** Parse Nepal civil time without relying on the server's operating-system timezone. */
export function nepalPickupAt(date, time) {
  if (
    typeof date !== 'string' ||
    !datePattern.test(date) ||
    typeof time !== 'string' ||
    !timePattern.test(time)
  )
    return null;
  const [y, m, d] = date.split('-').map(Number);
  if (y < 2026 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  const [hour, minute] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour, minute) - 345 * 60_000).toISOString();
}
// Existing time-only posts keep their one-hour windows. Never trust a
// client-supplied ISO deadline. Build both boundaries from the same Nepal date.
export const pickupWindowEnd = (request) =>
  request.pickupUntil ? Date.parse(request.pickupUntil) : Date.parse(request.pickupAt) + 3600000;
export const timeNpt = (instant) =>
  new Date(new Date(instant).getTime() + 345 * 60000).toISOString().slice(11, 16);
export function pickupLabel(r) {
  if (r.pickupMode === 'any') return 'Any time';
  const start = timeNpt(r.pickupAt);
  return r.pickupMode === 'range' ? start + '–' + timeNpt(r.pickupUntil) : start;
}
export const openPickup = (request, now) =>
  request.status === 'pending' &&
  pickupWindowEnd(request) > now &&
  (!request.deliverBy || Date.parse(request.deliverBy) > now);

export function validateTransportRequest(data, now = Date.now()) {
  const fields = {};
  if (!textField(data?.productName, 2, 80)) fields.productName = 'Product name must contain 2–80 characters.';
  if (!categories.has(data?.category)) fields.category = 'Select a supported product category.';
  if (!handlingTypes.has(data?.handling)) fields.handling = 'Select a handling requirement.';
  if (
    typeof data?.quantityKg !== 'number' ||
    !Number.isFinite(data.quantityKg) ||
    data.quantityKg < 0.001 ||
    data.quantityKg > 50000
  )
    fields.quantityKg = 'Weight must be between 0.001 and 50,000 kg.';
  if (!textField(data?.pickupAddress, 5, 200))
    fields.pickupAddress = 'Pickup address must contain 5–200 characters.';
  if (!textField(data?.marketName, 3, 120)) fields.marketName = 'Market must contain 3–120 characters.';
  if (!Number.isInteger(data?.maxTransitHours) || data.maxTransitHours < 1 || data.maxTransitHours > 168)
    fields.maxTransitHours = 'Maximum transit time must be 1–168 whole hours.';
  const pickupMode = data?.pickupMode ?? 'hour';
  if (!['hour', 'range', 'any'].includes(pickupMode))
    fields.pickupMode = 'Choose any time, a range or a one-hour pickup.';
  const pickupAt = nepalPickupAt(data?.pickupDate, pickupMode === 'any' ? '00:00' : data?.pickupTime);
  const start = Date.parse(pickupAt);
  let pickupUntil = null;
  if (!pickupAt) fields.pickupDate = 'Enter a real date and time in Nepal time.';
  else if (pickupMode === 'hour') {
    if (start <= now + 10 * 60000 || start > now + 365 * 86400000)
      fields.pickupDate = 'Pickup must be more than 10 minutes ahead and within 365 days.';
  } else {
    pickupUntil =
      pickupMode === 'any'
        ? new Date(start + 86400000).toISOString()
        : nepalPickupAt(data.pickupDate, data.pickupEndTime);
    if (!pickupUntil || Date.parse(pickupUntil) <= start)
      fields.pickupEndTime = 'Choose an end time after the start on the same day.';
    else if (Date.parse(pickupUntil) <= now || start > now + 365 * 86400000)
      fields.pickupDate = 'Choose a day with pickup time remaining within the next year.';
  }
  const odor = data?.odor ?? 'neutral';
  if (!odorClasses.has(odor)) fields.odor = 'Choose a valid odor requirement.';
  const deliverBy = data?.deliveryTime ? nepalPickupAt(data.pickupDate, data.deliveryTime) : null;
  if (data?.deliveryTime && (!deliverBy || Date.parse(deliverBy) <= Math.max(start, now)))
    fields.deliveryTime = 'Choose a future market deadline after the pickup opens on the same day.';
  if (data?.openMatching === true && data?.publishPickup !== true)
    fields.openMatching = 'Use a public meeting place to allow matching.';
  const limit = data?.maxTruckKg;
  if (
    (data?.openMatching === true || limit != null) &&
    (!Number.isFinite(limit) || limit < data?.quantityKg || limit <= 0 || limit > 50000)
  )
    fields.maxTruckKg = 'Choose the largest vehicle you agree to pay for. It must fit this load.';
  const pickup = optionalCoordinates(data?.pickupCoordinates, 'pickupCoordinates');
  const market = optionalCoordinates(data?.marketCoordinates, 'marketCoordinates');
  Object.assign(fields, pickup.fields, market.fields);
  return {
    fields,
    clean: {
      productName: typeof data?.productName === 'string' ? data.productName.trim() : '',
      category: data?.category,
      handling: data?.handling,
      odor,
      deliverBy,
      allowProposals: data?.allowProposals === true && data?.publishPickup === true && !data?.openMatching,
      openMatching: data?.openMatching === true,
      quantityKg: data?.quantityKg,
      // Existing private addresses stay private until explicitly published.
      publishPickup: data?.publishPickup === true,
      fareMode: 'shared',
      maxTruckKg: limit ?? null,
      shareDate: data?.publishPickup === true && data?.shareDate === true,
      pickupCoordinates: pickup.point,
      marketCoordinates: market.point,
      pickupAddress: typeof data?.pickupAddress === 'string' ? data.pickupAddress.trim() : '',
      marketName: typeof data?.marketName === 'string' ? data.marketName.trim() : '',
      pickupAt,
      pickupMode,
      pickupUntil,
      maxTransitHours: data?.maxTransitHours,
    },
  };
}
export function createRequest(clean, farmerId, now = Date.now()) {
  return {
    id: randomUUID(),
    farmerId,
    ...clean,
    status: 'pending',
    revision: 1,
    createdAt: new Date(now).toISOString(),
  };
}
