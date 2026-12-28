import { operator } from './fleet.js';
import { pickupLabel } from './requests.js';
import { vehiclePrice, weightShare } from './fare-preview.js';
import { tokenDigest, publicUser } from './auth.js';
import { releaseExpired } from './ride.js';
import { verified } from './verification.js';
import { offerView } from './dispatch.js';

const rows = (db, key) => db[key] ?? [];
const remove = (db, key, matches) => {
  db[key] = rows(db, key).filter((r) => !matches(r));
};
const person = (u) => u && ['farmer', 'driver'].includes(u.role);
const find = (db, key, id) => rows(db, key).find((r) => r.id === id);
const active = (t) => t?.status === 'in_transit';
const locked = { status: 409, error: 'An active ride is involved. Complete the ride first.' };
const missing = { status: 404, error: 'Record not found. Refresh this page.' };
const denied = { status: 403, error: 'Admin access required.' };
const signedOut = { status: 401, error: 'Sign in again.' };
const invalid = { status: 400, error: 'Confirm the requested deletion.' };
const ownRequests = (db, id) => rows(db, 'requests').filter((r) => r.farmerId === id);
const ownTrips = (db, id) => rows(db, 'trips').filter((r) => r.driverId === id);
const relatedTrips = (db, id) => rows(db, 'trips').filter((t) => t.driverId === id || t.operatorId === id);
const assignments = (db, id) => rows(db, 'tripAssignments').filter((r) => r.tripId === id);
const tripFor = (db, id) =>
  find(db, 'trips', rows(db, 'tripAssignments').find((a) => a.requestId === id)?.tripId);
const rideLocked = (db, u) =>
  u.role === 'driver'
    ? relatedTrips(db, u.id).some(active)
    : ownRequests(db, u.id).some((r) => active(tripFor(db, r.id)) || r.status === 'in_transit');
const name = (db, id) => find(db, 'users', id)?.name ?? 'Account removed';
const plate = (db, id) => find(db, 'vehicles', id)?.registrationPlate ?? 'Vehicle removed';
const revision = (value) => tokenDigest(JSON.stringify(value));
const stale = { status: 409, error: 'The records changed. Refresh and check the details again.' };
const dateTime = (value) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(Date.parse(value) + 345 * 60000).toISOString().slice(0, 16).replace('T', ' ') + ' NPT'
    : undefined;
const money = (value) => (Number.isFinite(value) ? 'NPR ' + value.toFixed(2) : undefined);
const kg = (value) => (Number.isFinite(value) ? value + ' kg' : undefined);
const distance = (value) => (Number.isFinite(value) ? (value / 1000).toFixed(1) + ' km' : undefined);
const pretty = (value) => (typeof value === 'string' ? value.replaceAll('_', ' ') : undefined);
const fields = (pairs) =>
  Object.entries(pairs)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([label, value]) => ({ label, value: String(value) }));
const record = (id, title, status, details, canDelete = true, note) => ({
  id,
  title,
  status,
  details: fields(details),
  canDelete,
  note,
});
const scheduleId = (a) => a.vehicleId + ':' + a.date;

function account(db, u) {
  const work = u.role === 'farmer' ? ownRequests(db, u.id) : relatedTrips(db, u.id);
  return {
    ...publicUser(u),
    createdAt: dateTime(u.createdAt),
    verified: verified(db, u),
    review: u.review?.status,
    district: u.review?.district,
    phone: u.phoneVerifiedAt && u.phone ? '•••• ' + u.phone.slice(-4) : undefined,
    records: work.length,
    active: rideLocked(db, u),
    vehicles: rows(db, 'vehicles').filter((v) => v.driverId === u.id).length,
  };
}
function accountDetails(db, u, now) {
  const requests = ownRequests(db, u.id);
  const owned = new Set(requests.map((r) => r.id));
  const belongs = (r) => (u.role === 'farmer' ? owned.has(r.requestId) : r.driverId === u.id);
  const vehicles = rows(db, 'vehicles').filter((v) => v.driverId === u.id);
  const groups = {
    requests: requests.map((r) => {
      const t = tripFor(db, r.id);
      const a = rows(db, 'tripAssignments').find((x) => x.requestId === r.id);
      return record(
        r.id,
        r.productName,
        r.status,
        {
          Weight: kg(r.quantityKg),
          Product: pretty(r.category),
          Handling: pretty(r.handling),
          Odor: pretty(r.odor),
          Pickup: r.pickupAddress,
          Market: r.marketName,
          'Pickup window': dateTime(r.pickupAt)?.slice(0, 10) + ' · ' + pickupLabel(r) + ' NPT',
          'Deliver by': dateTime(r.deliverBy),
          'Maximum transit': r.maxTransitHours ? r.maxTransitHours + ' h' : undefined,
          Booking: r.openMatching
            ? 'Open matching'
            : r.allowProposals
              ? 'Review offers'
              : 'Driver invitation',
          Driver: t ? name(db, operator(t)) : undefined,
          'Ride status': pretty(t?.status),
          Vehicle: t ? plate(db, t.vehicleId) : undefined,
          Type: t ? pretty(find(db, 'vehicles', t.vehicleId)?.vehicleType) : undefined,
          Body: t ? pretty(find(db, 'vehicles', t.vehicleId)?.bodyType) : undefined,
          Capacity: kg(t?.capacityKg),
          'Suggested pickup':
            t?.status === 'accepted' && !t.needsReplan ? dateTime(a?.estimatedAt) : undefined,
          'Pickup order': a ? a.sequence + ' of ' + (t?.stopCount ?? 1) : undefined,
          'Driver arrived': dateTime(a?.arrivedAt),
          Loaded: dateTime(a?.pickedUpAt),
          Delivered: dateTime(a?.deliveredAt),
          'Rate per kg': money(t?.perKg ?? a?.plannedShare?.perKg ?? r.historyReceipt?.perKg),
          'Unused space': money(a?.emptyCost ?? a?.plannedShare?.emptyCost ?? r.historyReceipt?.emptyCost),
          Fare: money(a?.share ?? a?.plannedShare?.share ?? r.historyReceipt?.share),
          'Actual loaded weight': kg(a?.actualKg ?? r.historyReceipt?.actualKg),
          Created: dateTime(r.createdAt),
          Updated: dateTime(r.updatedAt),
          'Removed from farmer history': r.archivedAt ? dateTime(r.archivedAt) : undefined,
        },
        !active(t) && r.status !== 'in_transit',
        'Deletes the request and its offers. Other farmers’ bookings are preserved.',
      );
    }),
    trips: relatedTrips(db, u.id).map((t) =>
      record(
        t.id,
        t.marketName,
        t.status,
        {
          History: t.historyEdited
            ? 'Some records were deleted. Totals reflect remaining pickups.'
            : undefined,
          Date: t.pickupDate,
          Vehicle: plate(db, t.vehicleId),
          Driver: name(db, operator(t)),
          Owner: name(db, t.driverId),
          Type: pretty(find(db, 'vehicles', t.vehicleId)?.vehicleType),
          Body: pretty(find(db, 'vehicles', t.vehicleId)?.bodyType),
          Start: t.startName,
          Weight: kg(t.weightKg),
          Capacity: kg(t.capacityKg),
          Loaded: kg(t.loadedKg),
          Distance: distance(t.distanceMeters),
          Duration: Number.isFinite(t.durationSeconds)
            ? Math.ceil(t.durationSeconds / 60) + ' min'
            : undefined,
          'Distance saved': distance(t.savedMeters),
          Fare: money(t.cost ?? t.plannedFare?.total),
          Started: dateTime(t.startedAt),
          Delivered: dateTime(t.completedAt),
          ...Object.fromEntries(
            assignments(db, t.id)
              .sort((a, b) => a.sequence - b.sequence)
              .map((a, i) => {
                const r = find(db, 'requests', a.requestId);
                return [
                  'Pickup ' + (i + 1),
                  [
                    name(db, r?.farmerId),
                    r?.pickupAddress,
                    [r?.productName, pretty(r?.category), kg(a.actualKg ?? a.weightKg)]
                      .filter(Boolean)
                      .join(' · '),
                    [pretty(a.status), money(a.share ?? a.plannedShare?.share)].filter(Boolean).join(' · '),
                  ]
                    .filter(Boolean)
                    .join('\n'),
                ];
              }),
          ),
        },
        !active(t) && t.driverId === u.id,
        t.driverId !== u.id
          ? 'Manage this trip under the vehicle owner.'
          : 'Removes the trip. Unstarted pickups return to Pending, and delivered farmers keep their own receipts.',
      ),
    ),
    vehicles: vehicles.map((v) =>
      record(
        v.id,
        v.registrationPlate,
        v.status,
        {
          Type: pretty(v.vehicleType),
          Body: pretty(v.bodyType),
          Approval: verified(db, u, v.id) ? 'Approved' : 'Approval required',
          Payload: kg(v.maximumWeightKg),
          Volume: v.maximumVolumeM3 == null ? undefined : v.maximumVolumeM3 + ' m³',
          'Rate per kg': money(vehiclePrice(v).perKg),
          'Full load price': money(vehiclePrice(v).fullLoad),
          Registered: dateTime(v.createdAt),
        },
        !ownTrips(db, u.id).some((t) => t.vehicleId === v.id && active(t)),
        'Removes the vehicle, its shifts, offers and trip records. Unstarted pickups return to Pending.',
      ),
    ),
    schedules: rows(db, 'availability')
      .filter((a) => a.driverId === u.id)
      .map((a) =>
        record(
          scheduleId(a),
          a.date,
          undefined,
          {
            Vehicle: plate(db, a.vehicleId),
            Hours: a.startTime + '–' + a.endTime + ' NPT',
            Start: a.startAddress,
          },
          !ownTrips(db, u.id).some(
            (t) => t.vehicleId === a.vehicleId && t.pickupDate === a.date && t.status !== 'completed',
          ),
          'Remove the associated booking first if the shift is reserved.',
        ),
      ),
    offers: rows(db, 'offers')
      .filter(belongs)
      .map((o) => {
        const r = find(db, 'requests', o.requestId);
        return record(
          o.id,
          r?.productName ?? o.marketName,
          offerView(db, o, now).status,
          {
            Farmer: name(db, r?.farmerId ?? o.farmerId),
            Driver: name(db, o.driverId),
            Vehicle: plate(db, o.vehicleId),
            Weight: kg(o.weightKg),
            Market: o.marketName,
            Date: o.pickupDate,
            Created: dateTime(o.createdAt),
          },
          true,
          'Removes this offer entry. An existing ride is managed separately.',
        );
      }),
    proposals: rows(db, 'proposals')
      .filter(belongs)
      .map((o) => {
        const r = find(db, 'requests', o.requestId);
        return record(
          o.id,
          r?.productName ?? 'Pickup proposal',
          o.status,
          {
            Farmer: name(db, r?.farmerId),
            Driver: name(db, o.driverId),
            Vehicle: plate(db, o.vehicleId),
            'Estimated fare': money(
              o.status === 'pending' && r && r.fareMode !== 'shared'
                ? weightShare(r.quantityKg).share
                : o.quote?.share,
            ),
            Created: dateTime(o.createdAt),
          },
          true,
          'Removes this proposal entry. An existing ride is managed separately.',
        );
      }),
    notifications: rows(db, 'notifications')
      .filter((e) => e.userId === u.id)
      .map((e) => record(e.id, e.title, undefined, { Message: e.body, Received: dateTime(e.at) })),
  };
  for (const [key, entries] of Object.entries(groups)) if (key !== 'notifications') entries.reverse();
  const details = { account: account(db, u), groups };
  return { ...details, version: revision(details) };
}

function purgeOffers(db, predicate) {
  const ids = new Set([...rows(db, 'offers'), ...rows(db, 'proposals')].filter(predicate).map((o) => o.id));
  remove(db, 'offers', predicate);
  remove(db, 'proposals', predicate);
  remove(db, 'notifications', (e) => ids.has(e.data?.id) || ids.has(e.data?.offerId));
}
function purgePickupAlerts(db, ids) {
  remove(db, 'notifications', (e) => ids.has(e.data?.id) || ids.has(e.data?.requestId));
}
// Keep a farmer's own historical fare when a driver removes a completed trip.
function retainReceipt(r, a, t) {
  r.historyReceipt = {
    rideStatus: 'completed',
    status: 'delivered',
    sequence: a.sequence,
    totalStops: t.stopCount ?? 1,
    actualKg: a.actualKg ?? a.weightKg,
    share: a.share,
    loadCost: a.loadCost,
    emptyCost: a.emptyCost,
    farmerTotal: a.farmerTotal,
    distanceCost: a.distanceCost,
    carriedMeters: a.carriedMeters,
    perKg: t.perKg,
    fullLoad: t.fullLoad,
    capacityKg: t.capacityKg,
    weightKg: t.weightKg,
    distanceMeters: t.distanceMeters,
    savedMeters: t.savedMeters,
  };
}
function deleteTrip(db, t, stamp, notify, cleared) {
  const ids = new Set(assignments(db, t.id).map((a) => a.requestId));
  purgePickupAlerts(db, ids);
  purgeOffers(db, (o) => ids.has(o.requestId) && o.driverId === t.driverId);
  for (const a of assignments(db, t.id)) {
    const r = find(db, 'requests', a.requestId);
    if (!r) continue;
    if (t.status === 'completed') retainReceipt(r, a, t);
    else {
      purgeOffers(db, (o) => o.requestId === r.id);
      r.status = 'pending';
      r.revision = (r.revision ?? 1) + 1;
      r.updatedAt = stamp;
      notify(r.farmerId, 'Booking removed', 'Your pickup is available for another driver.', {
        screen: 'detail',
        id: r.id,
      });
    }
  }
  remove(db, 'tripAssignments', (a) => a.tripId === t.id);
  remove(db, 'trips', (x) => x.id === t.id);
  cleared.add(t.id);
}
function deleteRequest(db, r, stamp, notify, cleared) {
  const t = tripFor(db, r.id);
  purgePickupAlerts(db, new Set([r.id]));
  if (t?.status === 'accepted') {
    releaseExpired(db, r, t, 'withdrawn');
    const rest = assignments(db, t.id);
    if (!rest.length) cleared.add(t.id);
    else
      for (const a of rest) {
        const other = find(db, 'requests', a.requestId);
        if (other)
          notify(
            other.farmerId,
            'Route changed',
            'A pickup was removed. The driver will review the route again.' +
              (a.plannedShare ? ' Your new estimate is NPR ' + a.plannedShare.share + '.' : ''),
            { screen: 'detail', id: other.id },
          );
      }
    notify(t.driverId, 'Pickup removed', 'The administrator removed a pickup from your booking.', {
      screen: 'trips',
    });
  } else if (t?.status === 'completed') {
    remove(db, 'tripAssignments', (a) => a.requestId === r.id);
    const rest = assignments(db, t.id).sort((a, b) => a.sequence - b.sequence);
    if (!rest.length) {
      remove(db, 'trips', (x) => x.id === t.id);
      cleared.add(t.id);
    } else {
      rest.forEach((a, i) => {
        a.sequence = i + 1;
      });
      t.stopCount = rest.length;
      t.weightKg = t.loadedKg =
        Math.round(rest.reduce((n, a) => n + (a.actualKg ?? a.weightKg), 0) * 1000) / 1000;
      if (Number.isFinite(t.capacityKg))
        t.remainingKg = Math.round((t.capacityKg - t.weightKg) * 1000) / 1000;
      if (rest.every((a) => Number.isFinite(a.share)))
        t.cost = rest.reduce((n, a) => n + Math.round(a.share * 100), 0) / 100;
      t.historyEdited = true;
    }
  }
  purgeOffers(db, (o) => o.requestId === r.id);
  remove(db, 'requests', (x) => x.id === r.id);
}
const keys = ['requests', 'trips', 'tripAssignments', 'offers', 'proposals', 'availability', 'notifications'];
function preview(db) {
  const accounts = rows(db, 'users').filter(person);
  const counts = {
    farmers: accounts.filter((u) => u.role === 'farmer').length,
    drivers: accounts.filter((u) => u.role === 'driver').length,
    active: rows(db, 'trips').filter(active).length,
    ...Object.fromEntries(['vehicles', ...keys].map((k) => [k, rows(db, k).length])),
  };
  const version = revision([
    accounts.map((u) => u.id),
    rows(db, 'vehicles'),
    ...keys.map((k) => rows(db, k)),
  ]);
  return { counts, version };
}

export function createManagement({ store, now, strict, ops, tracking }) {
  return async function management(req, path, bodyJson) {
    const match = /^\/api\/admin\/users(?:\/([\da-f-]{36})(?:\/(remove|clear|records\/remove))?)?$/.exec(
      path,
    );
    const reset = path === '/api/admin/test-data/reset';
    if (!match && !reset) return;
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) return signedOut;
    const digest = tokenDigest(token);
    const actor = (db) =>
      find(
        db,
        'users',
        rows(db, 'sessions').find((s) => s.tokenHash === digest && Date.parse(s.expiresAt) > now())?.userId,
      );
    const db = await store.read();
    const admin = actor(db);
    if (!admin) return signedOut;
    if (admin.role !== 'admin') return denied;
    if (req.method === 'GET' && !match?.[2]) {
      if (reset) return { status: 200, allowed: !strict, ...preview(db) };
      if (!match[1])
        return {
          status: 200,
          users: rows(db, 'users')
            .filter(person)
            .map((u) => account(db, u)),
        };
      const u = find(db, 'users', match[1]);
      return person(u) ? { status: 200, ...accountDetails(db, u, now()) } : missing;
    }
    if (req.method !== 'POST' || (!reset && !match[2])) return { status: 405, error: 'Method not allowed.' };
    const input = await bodyJson(req);
    if (reset ? !['activity', 'accounts'].includes(input?.mode) : input?.confirm !== match[1]) return invalid;
    if (reset && strict) return { status: 403, error: 'Reset is available only in demo mode.' };
    const cleared = new Set();
    const done = await ops.commit(
      (data) => {
        const fresh = actor(data);
        if (fresh?.id !== admin.id || fresh.role !== 'admin') return denied;
        const stamp = new Date(now()).toISOString();
        const notify = (...args) => ops.announce(data, ...args);
        if (reset) {
          const before = preview(data);
          if (input.version !== before.version) return stale;
          if (input.confirm !== (before.counts.active ? 'RESET RIDES' : 'RESET')) return invalid;
          const targets = input.mode === 'accounts' ? [...keys, 'farmers', 'drivers', 'vehicles'] : keys;
          if (!targets.some((k) => before.counts[k]))
            return { status: 409, error: 'Nothing to clear for this option.' };
          for (const t of rows(data, 'trips')) cleared.add(t.id);
          for (const k of keys) data[k] = [];
          const admins = new Set(
            rows(data, 'users')
              .filter((u) => u.role === 'admin')
              .map((u) => u.id),
          );
          if (input.mode === 'accounts') {
            remove(data, 'users', (u) => !admins.has(u.id));
            data.vehicles = [];
          }
          remove(data, 'sessions', (s) => !admins.has(s.userId));
          return { status: 200, message: 'Test data cleared.', ...preview(data) };
        }
        const u = find(data, 'users', match[1]);
        if (!person(u)) return missing;
        if (input.version !== accountDetails(data, u, now()).version) return stale;
        const mode = match[2];
        if (mode === 'remove' || mode === 'clear') {
          if (rideLocked(data, u)) return locked;
          if (data.trips?.some((t) => t.operatorId === u.id && t.status !== 'completed'))
            return {
              status: 409,
              error: 'This driver is assigned to another vehicle. Release or complete that trip first.',
            };
          for (const trip of data.trips ?? []) if (trip.invitedDriverId === u.id) delete trip.invitedDriverId;
          if (u.role === 'farmer')
            for (const r of ownRequests(data, u.id)) deleteRequest(data, r, stamp, notify, cleared);
          else {
            for (const t of ownTrips(data, u.id)) deleteTrip(data, t, stamp, notify, cleared);
            purgeOffers(data, (o) => o.driverId === u.id);
            remove(data, 'availability', (a) => a.driverId === u.id);
            if (mode === 'remove') remove(data, 'vehicles', (v) => v.driverId === u.id);
          }
          remove(data, 'notifications', (e) => e.userId === u.id);
          remove(data, 'sessions', (s) => s.userId === u.id);
          if (mode === 'remove') remove(data, 'users', (x) => x.id === u.id);
          return { status: 200, message: mode === 'remove' ? 'Account deleted.' : 'Activity cleared.' };
        }
        const { kind, id } = input;
        if (
          typeof id !== 'string' ||
          !['requests', 'trips', 'vehicles', 'schedules', 'offers', 'proposals', 'notifications'].includes(
            kind,
          )
        )
          return invalid;
        if (kind === 'requests') {
          const r = ownRequests(data, u.id).find((x) => x.id === id);
          if (!r) return missing;
          if (active(tripFor(data, id)) || r.status === 'in_transit') return locked;
          deleteRequest(data, r, stamp, notify, cleared);
        } else if (kind === 'trips') {
          const t = ownTrips(data, u.id).find((x) => x.id === id);
          if (!t) return missing;
          if (active(t)) return locked;
          deleteTrip(data, t, stamp, notify, cleared);
        } else if (kind === 'vehicles') {
          const v = rows(data, 'vehicles').find((x) => x.id === id && x.driverId === u.id);
          if (!v) return missing;
          const trips = ownTrips(data, u.id).filter((t) => t.vehicleId === id);
          if (trips.some(active)) return locked;
          for (const t of trips) deleteTrip(data, t, stamp, notify, cleared);
          purgeOffers(data, (o) => o.vehicleId === id);
          remove(data, 'availability', (a) => a.vehicleId === id);
          remove(data, 'vehicles', (x) => x.id === id);
          if (u.review?.prior?.vehicleIds)
            u.review.prior.vehicleIds = u.review.prior.vehicleIds.filter((x) => x !== id);
          if (u.review?.photos) delete u.review.photos[id];
          if (u.review?.vehicleIds) u.review.vehicleIds = u.review.vehicleIds.filter((x) => x !== id);
        } else if (kind === 'schedules') {
          const a = rows(data, 'availability').find((x) => scheduleId(x) === id && x.driverId === u.id);
          if (!a) return missing;
          if (
            ownTrips(data, u.id).some(
              (t) => t.vehicleId === a.vehicleId && t.pickupDate === a.date && t.status !== 'completed',
            )
          )
            return { status: 409, error: 'Remove the booked trip before deleting its shift.' };
          remove(data, 'availability', (x) => x === a);
        } else if (kind === 'notifications') {
          const e = rows(data, kind).find((x) => x.id === id && x.userId === u.id);
          if (!e) return missing;
          remove(data, kind, (x) => x === e);
        } else {
          const o = rows(data, kind).find(
            (x) =>
              x.id === id &&
              (u.role === 'farmer'
                ? find(data, 'requests', x.requestId)?.farmerId === u.id
                : x.driverId === u.id),
          );
          if (!o) return missing;
          remove(data, kind, (x) => x === o);
          remove(data, 'notifications', (e) => e.data?.id === id || e.data?.offerId === id);
        }
        return { status: 200, message: 'Record deleted.' };
      },
      { backup: reset },
    );
    if (done.status === 200) for (const id of cleared) tracking.clear(id);
    return done;
  };
}
