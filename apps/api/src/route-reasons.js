import { evaluatePickupRoute } from './optimization.js';
import { timeNpt } from './requests.js';
import { localDate, sameDestination, grams } from './pooling.js';
import { compatibleHandlingLoad } from './product-compatibility.js';

export function selectionReason(rows, freeKg) {
  if (!rows.length) return 'This pickup is no longer available. Refresh the board.';
  const first = rows[0];
  if (rows.some((r) => localDate(r.pickupAt) !== localDate(first.pickupAt)))
    return 'Different pickup dates. Book one route per day or ask the farmers to select the same day.';
  if (rows.some((r) => !sameDestination(r, first)))
    return 'Different markets or drop-off pins. The same route needs one market and delivery pin.';
  if (rows.some((r) => (r.fareMode === 'shared') !== (first.fareMode === 'shared')))
    return 'These pickups have different fare agreements. Review them separately.';
  if (rows.some((r) => r.handling !== first.handling))
    return 'Different handling requirements. Select goods with the same handling.';
  if (!compatibleHandlingLoad(rows)) return 'Strong-smelling goods cannot travel with odor-sensitive goods.';
  const kg = rows.reduce((s, r) => s + grams(r.quantityKg), 0) / 1000;
  if (kg > freeKg)
    return (
      'Selected ' +
      kg +
      ' kg, but only ' +
      freeKg +
      ' kg is free. Remove a pickup or choose a larger vehicle.'
    );
}

// Explain an actual failed order without exposing another farmer's information.
// Paths rejected by the savings rule can still have a valid timetable.
export function routeFailure(problem, departure, order, context = {}) {
  const failed = evaluatePickupRoute(problem, order);
  const time = (seconds) => {
    const instant = departure + Math.round(seconds * 1000);
    return timeNpt(instant) + (localDate(instant) !== localDate(departure) ? ' next day' : '');
  };
  const minutes = (s) => Math.ceil(s / 60);
  const prefix = order.length > 1 ? 'For this order, ' : '';
  const stop = order.length > 1 ? 'stop ' + (order.indexOf(failed.stop) + 1) : 'pickup';
  const sentence = (value) => value.charAt(0).toUpperCase() + value.slice(1);
  switch (failed.reason) {
    case 'pickup_window':
      return sentence(
        prefix +
          'arrival at ' +
          stop +
          ' is ' +
          time(failed.actual) +
          ' NPT. The window closes at ' +
          time(failed.limit) +
          '. Choose a later window or a closer start.',
      );
    case 'driver_availability': {
      const onBoard = context.live && context.deadline <= context.end;
      const overnight = localDate(departure + failed.actual * 1000) !== localDate(departure);
      const advice = overnight
        ? 'Start earlier or choose another date.'
        : context.trip
          ? 'Try fewer stops.'
          : 'Allow ' + minutes(failed.actual - failed.limit) + ' more min or use a closer start.';
      return sentence(
        prefix +
          'market arrival is ' +
          time(failed.actual) +
          ' NPT. ' +
          (onBoard ? 'The onboard load must arrive by ' : 'The shift ends at ') +
          time(failed.limit) +
          '. ' +
          (onBoard ? 'Keep the existing route.' : advice),
      );
    }
    case 'market_deadline':
      return sentence(
        prefix +
          'market arrival is ' +
          time(failed.actual) +
          ' NPT, after the ' +
          time(failed.limit) +
          ' delivery deadline. Ask for a later deadline or start earlier.',
      );
    case 'perishability':
      return sentence(
        prefix +
          stop +
          ' needs ' +
          minutes(failed.actual) +
          ' min from collection to market. The product limit is ' +
          minutes(failed.limit) +
          ' min. Try a shorter route.',
      );
    case 'capacity':
      return 'The selected load exceeds the vehicle’s remaining capacity. Remove a pickup.';
    default:
      return 'This combination does not shorten the route. Check a smaller group or choose pickups manually.';
  }
}
