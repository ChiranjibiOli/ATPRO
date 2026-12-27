import { nepalPickupAt, timeNpt } from './requests.js';
import { optionalCoordinates } from './geo.js';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const validDate = (value) =>
  typeof value === 'string' && datePattern.test(value) && nepalPickupAt(value, '12:00') !== null;
const validTime = (value) => typeof value === 'string' && timePattern.test(value);
const minutes = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

export function shiftEnd(shift) {
  return shift.allDay
    ? Date.parse(nepalPickupAt(shift.date, '00:00')) + 86400000 - 1
    : Date.parse(nepalPickupAt(shift.date, shift.endTime));
}

export function validateAvailability(data, now = Date.now()) {
  if (data?.allDay === true) data = { ...data, startTime: '00:00', endTime: '23:59' };
  const fields = {};
  if (data?.allDay !== undefined && typeof data.allDay !== 'boolean')
    fields.allDay = 'Select all day or set hours.';
  if (!validDate(data?.date)) fields.date = 'Enter a valid date (YYYY-MM-DD).';
  if (!validTime(data?.startTime)) fields.startTime = 'Enter a valid start time (HH:mm).';
  if (!validTime(data?.endTime)) fields.endTime = 'Enter a valid end time (HH:mm).';
  if (
    validTime(data?.startTime) &&
    validTime(data?.endTime) &&
    minutes(data.startTime) >= minutes(data.endTime)
  )
    fields.endTime = 'End time must be later than start time on the same date.';
  const address = typeof data?.startAddress === 'string' ? data.startAddress.trim() : '';
  if (address.length < 5 || address.length > 200)
    fields.startAddress = 'Enter a starting address of 5–200 characters.';
  if (validDate(data?.date) && validTime(data?.endTime)) {
    const end = shiftEnd(data);
    if (end <= now || Date.parse(nepalPickupAt(data.date, '00:00')) > now + 365 * 86400000)
      fields.date = 'Availability must end in the future and within 365 days.';
  }
  const start = optionalCoordinates(data?.startCoordinates, 'startCoordinates');
  Object.assign(fields, start.fields);
  return {
    fields,
    clean: {
      date: data?.date,
      allDay: data?.allDay === true,
      startTime: data?.startTime,
      endTime: data?.endTime,
      startAddress: address,
      startCoordinates: start.point,
    },
  };
}

export function validateEligibilityQuery(params) {
  const fields = {};
  const date = params.get('date'),
    time = params.get('time'),
    weightText = params.get('weightKg');
  if (!validDate(date)) fields.date = 'Enter a valid date.';
  if (!validTime(time)) fields.time = 'Enter a valid time.';
  const weight = weightText !== null && weightText.trim() !== '' ? Number(weightText) : NaN;
  if (!Number.isFinite(weight) || weight <= 0 || weight > 50000)
    fields.weightKg = 'Weight must be above 0 and at most 50,000 kg.';
  return { fields, clean: { date, time, weightKg: weight } };
}

/** Preliminary feasibility only: does NOT evaluate product handling, transit time, volume or routes. */
export function previewVehicleEligibility(vehicle, availability, input, now = Date.now()) {
  const reasons = [];
  if (vehicle.status !== 'registered') reasons.push('Vehicle is not in registered status.');
  if (input.weightKg > vehicle.maximumWeightKg)
    reasons.push(
      input.weightKg + ' kg exceeds this vehicle’s ' + vehicle.maximumWeightKg + ' kg payload limit.',
    );
  const instant = nepalPickupAt(input.date, input.time);
  const until = input.windowEnd ?? Date.parse(instant) + 3600000;
  if (!instant || until <= now) reasons.push('The pickup window has closed.');
  const overlaps =
    !!availability &&
    availability.date === input.date &&
    Date.parse(nepalPickupAt(input.date, availability.startTime)) < until &&
    shiftEnd(availability) > Math.max(Date.parse(instant), now);
  if (!overlaps && instant && until > now) {
    const label = input.anyTime ? 'any time' : input.time + '–' + timeNpt(until);
    if (!availability || availability.date !== input.date)
      reasons.push('No shift on ' + input.date + '. Set your hours and start pin.');
    else if (shiftEnd(availability) <= now)
      reasons.push(
        'Shift ended at ' + availability.endTime + ' NPT. Update your hours for ' + input.date + '.',
      );
    else
      reasons.push(
        'Shift ' +
          availability.startTime +
          '–' +
          availability.endTime +
          ' misses pickup ' +
          label +
          ' NPT. Change your hours for ' +
          input.date +
          '.',
      );
  }
  return {
    eligible: reasons.length === 0,
    reasons,
    checks: {
      weightWithinLimit: input.weightKg <= vehicle.maximumWeightKg,
      availabilityCoversTime: overlaps,
    },
    note: 'Preliminary only. Product compatibility, perishability, volume, road travel, approval and driver acceptance are not checked.',
  };
}
