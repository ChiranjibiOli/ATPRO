import { applySchedule, approveTime } from './time-change.js';
import { fixError } from './tracking.js';
import { operator, changeOperator } from './fleet.js';
import { calendarDays, sharedTripAlert } from './community.js';
import { pickupChat, listChats, cleanChats } from './messages.js';
import { joinQuote, fareAgreed } from './fare-preview.js';
import { departureTime } from './pooling.js';
import { nepalPickupAt, openPickup } from './requests.js';
import { randomUUID } from 'node:crypto';
import { tokenDigest, passwordMatches, passwordHash } from './auth.js';
import { setDevice } from './direct.js';
import { tripsFor } from './dispatch.js';
import { proposalTarget, currentBids, storeBid } from './proposals.js';
import { rideContext, launch, arrive, ordered } from './ride.js';

const expired = { status: 401, error: 'Sign in again.' };
const stale = { status: 409, error: 'This request changed. Refresh and try again.' };
const npt = (iso) => new Date(Date.parse(iso) + 345 * 60000).toISOString().slice(11, 16) + ' NPT';

export function createOperations({
  store,
  now,
  planner,
  matrixProvider,
  tracking,
  pushProvider,
  limiter,
  routeLine,
}) {
  async function alert(userId, title, body, data) {
    const db = await store.read();
    const tokens = new Set(
      db.sessions
        .filter((s) => s.userId === userId && s.pushToken && Date.parse(s.expiresAt) > now())
        .map((s) => s.pushToken),
    );
    // Keep names and produce details off lock screens.
    const preview =
      title === 'Ride started'
        ? body
            .split(' · ')
            .filter((part) => part.startsWith('Pickup ') || part.startsWith('Market '))
            .join(' · ')
        : 'Open ATPRO to view details.';
    const messages = [...tokens].map((to) => ({
      to,
      title,
      body: preview,
      data,
      channelId: 'requests',
      sound: 'default',
      ttl: 300,
    }));
    for (let i = 0; i < messages.length; i += 100) await pushProvider(messages.slice(i, i + 100));
  }
  // Inbox entries commit with the state change. A failed push cannot undo a booking.
  function announce(db, userId, title, body, data) {
    const events = (db.notifications ??= []);
    events.unshift({ id: randomUUID(), userId, title, body, data, at: new Date(now()).toISOString() });
    let seen = 0;
    db.notifications = events.filter((e) => e.userId !== userId || ++seen <= 60);
  }
  function routeStats(t) {
    const saved = ((t.savedMeters ?? 0) / 1000).toFixed(1);
    return (
      (t.distanceMeters / 1000).toFixed(1) +
      ' km · ' +
      Math.ceil(t.durationSeconds / 60) +
      ' min' +
      (Number(saved) > 0 ? ' · ' + saved + ' km saved' : '')
    );
  }
  function notifyTrip(db, tripId, event, onlyId) {
    const trip = db.trips.find((t) => t.id === tripId);
    if (trip?.operatorId && ['Booking confirmed', 'Route changed', 'Pickup time updated'].includes(event))
      announce(
        db,
        trip.operatorId,
        'Trip updated',
        trip.marketName + ' · ' + trip.pickupDate + ' · ' + trip.weightKg + ' kg · ' + routeStats(trip),
        { screen: 'trips', id: trip.id },
      );
    if (event === 'Booking confirmed' || event === 'Route changed')
      sharedTripAlert(db, trip, now(), announce);
    for (const a of ordered(db, tripId)) {
      if (onlyId && a.requestId !== onlyId) continue;
      const r = db.requests.find((x) => x.id === a.requestId);
      let message = r.productName + ' · ' + a.weightKg + ' kg';
      if (
        (event === 'Booking confirmed' || event === 'Pickup time updated') &&
        a.estimatedAt &&
        !trip.needsReplan
      ) {
        const local = new Date(Date.parse(a.estimatedAt) + 345 * 60000).toISOString().slice(0, 10);
        message +=
          ' · Suggested pickup ' +
          local +
          ' ' +
          npt(a.estimatedAt) +
          ' · Stop ' +
          a.sequence +
          ' of ' +
          trip.stopCount;
      }
      if (event === 'Booking confirmed' && trip.stopCount > 1)
        message +=
          ' · Shared route ' +
          (trip.distanceMeters / 1000).toFixed(1) +
          ' km · ' +
          Math.ceil(trip.durationSeconds / 60) +
          ' min';
      if (event === 'Ride started' || event === 'Route updated')
        message +=
          (a.status === 'pending_pickup' ? ' · Pickup ' + npt(a.estimatedAt) : '') +
          ' · Market ' +
          npt(trip.estimatedDelivery);
      if (event === 'Loaded') message = r.productName + ' · ' + a.actualKg + ' kg';
      const fare = a.plannedShare ?? a;
      if (trip.fareMode === 'shared' && fare.share != null) {
        message +=
          ' · This pickup NPR ' + fare.share + ' including NPR ' + fare.emptyCost + ' for unused space';
        if (fare.farmerTotal !== fare.share) message += ' · Your total NPR ' + fare.farmerTotal;
        if (trip.status === 'accepted') message += ' · Alone you cover NPR ' + trip.fullLoad + '.';
      }
      announce(db, r.farmerId, event, message, { screen: 'detail', id: r.id });
    }
  }
  async function commit(action, { backup = false } = {}) {
    const result = await store.transaction((db) => {
      const previous = new Set((db.notifications ?? []).map((e) => e.id));
      const value = action(db);
      const write = value.status >= 200 && value.status < 300;
      const messages = [];
      if (write)
        for (const e of db.notifications ?? []) {
          if (!previous.has(e.id)) messages.push(e);
        }
      return { write, backup, value: { value, messages } };
    });
    for (const m of result.messages)
      void alert(m.userId, m.title, m.body, m.data).catch(() =>
        console.warn('Push unavailable. Inbox updated.'),
      );
    return result.value;
  }
  async function handle(req, path, bodyJson) {
    const assignment = /^\/api\/driver\/trips\/([\da-f-]{36})\/operator$/.exec(path);
    const road = /^\/api\/auth\/roads\/([\da-f-]{36})$/.exec(path);
    const calendar = path === '/api/farmer/calendar';
    const inbox = path === '/api/auth/chats';
    const chat = /^\/api\/auth\/chats\/([\da-f-]{36})\/([\da-f-]{36})$/.exec(path);
    const start = /^\/api\/driver\/trips\/([\da-f-]{36})\/start$/.exec(path);
    const preview = /^\/api\/driver\/trips\/([\da-f-]{36})\/(preview|schedule)$/.exec(path);
    const arrival = /^\/api\/driver\/trips\/([\da-f-]{36})\/pickups\/([\da-f-]{36})\/arrive$/.exec(path);
    const propose = /^\/api\/driver\/requests\/([\da-f-]{36})\/propose$/.exec(path);
    const decision = /^\/api\/farmer\/proposals\/([\da-f-]{36})\/(accept|decline)$/.exec(path);
    const admin = path === '/api/admin/rides';
    const notices = path === '/api/auth/notifications';
    const password = path === '/api/auth/password';
    if (
      !road &&
      !assignment &&
      !chat &&
      !inbox &&
      !calendar &&
      !start &&
      !preview &&
      !arrival &&
      !propose &&
      !decision &&
      !admin &&
      !notices &&
      !password
    )
      return;
    if (
      req.method !== (road || admin || calendar || inbox ? 'GET' : 'POST') &&
      !((notices || chat) && req.method === 'GET')
    )
      return { status: 405, error: 'Method not allowed.' };
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) return expired;
    const digest = tokenDigest(token);
    function session(db) {
      return db.sessions.find((s) => s.tokenHash === digest && Date.parse(s.expiresAt) > now());
    }
    const db = await store.read(),
      id = session(db)?.userId;
    const user = id && db.users.find((u) => u.id === id);
    if (!user) return expired;
    if (road) {
      if (!['admin', 'farmer'].includes(user.role))
        return { status: 403, error: 'Use your assigned driver map.' };
      const adminView = user.role === 'admin';
      const own = !adminView && db.tripAssignments?.find((a) => a.requestId === road[1] && a.farmerId === id);
      const tripId = adminView ? road[1] : own?.tripId;
      const trip = db.trips?.find((t) => t.id === tripId && t.status === 'in_transit');
      if (!trip) return { status: 404, error: 'No active route here.' };
      const origin = tracking.current(trip, now())?.point;
      if (!origin) return { status: 200, line: [] };
      const remaining = ordered(db, trip.id).filter((a) => a.status === 'pending_pickup');
      // Never give another farm's pin, or a road trace leading there, to a farmer.
      if (!adminView && remaining.length && remaining[0].requestId !== own.requestId)
        return { status: 200, line: [], waiting: true };
      const pins = remaining.map((a) => db.requests.find((r) => r.id === a.requestId)?.pickupCoordinates);
      const targets = adminView ? [...pins, trip.marketPoint] : [pins[0] ?? trip.marketPoint];
      try {
        return { status: 200, line: await routeLine([origin, ...targets]) };
      } catch {
        return { status: 503, error: 'Road map unavailable. Use the stop pins.' };
      }
    }
    if (calendar)
      return user.role === 'farmer'
        ? { status: 200, days: calendarDays(db, id, now()) }
        : { status: 403, error: 'Farmer access required.' };
    if (chat || inbox) {
      if (!['driver', 'farmer'].includes(user.role)) return { status: 403, error: 'Private conversation.' };
      cleanChats(db, now());
      if (inbox) return { status: 200, chats: listChats(db, user, now()) };
      if (req.method === 'GET') return pickupChat(db, user, chat[1], chat[2], now());
      if (!limiter('message:' + id))
        return { status: 429, error: 'Please wait before sending another message.' };
      const input = await bodyJson(req);
      if (input?.action === 'approve_time')
        return approveTime({
          db,
          user,
          requestId: chat[1],
          vehicleId: chat[2],
          proposalId: input.proposalId,
          now,
          matrixProvider,
          save: (action) => commit((data) => (session(data)?.userId === id ? action(data) : expired)),
          notifyTrip,
          announce,
        });
      return commit((data) => {
        const sender = data.users.find((u) => u.id === session(data)?.userId && u.id === id);
        if (!sender) return expired;
        return pickupChat(data, sender, chat[1], chat[2], now(), input ?? {}, announce);
      });
    }
    if (!password && !notices && user.role !== (admin ? 'admin' : decision ? 'farmer' : 'driver'))
      return { status: 403, error: 'Access denied.' };
    const save = (action) => commit((data) => (session(data)?.userId === id ? action(data) : expired));
    if (admin) {
      const trips = (db.trips ?? [])
        .filter((t) => t.status === 'in_transit')
        .map((t) => {
          const trip = tripsFor(db, t.driverId).find((item) => item.id === t.id);
          return {
            ...trip,
            driverName: db.users.find((u) => u.id === operator(t))?.name,
            location: tracking.current(t, now()),
          };
        });
      return { status: 200, trips };
    }
    if (notices && req.method === 'GET') {
      cleanChats(db, now());
      const own = (db.requests ?? []).filter((r) => r.farmerId === id);
      const archived = new Set(own.filter((r) => r.archivedAt).map((r) => r.id));
      const history =
        user.role === 'farmer'
          ? own
              .filter((r) => !r.archivedAt && ['delivered', 'cancelled'].includes(r.status))
              .map((r) => {
                const a = (db.tripAssignments ?? []).find((a) => a.requestId === r.id) ?? r.historyReceipt;
                return {
                  id: r.id,
                  status: r.status,
                  productName: r.productName,
                  quantityKg: a?.actualKg ?? r.quantityKg,
                  marketName: r.marketName,
                  at: r.updatedAt ?? r.createdAt,
                  fare: r.status === 'delivered' ? a?.share : undefined,
                };
              })
              .sort((a, b) => b.at.localeCompare(a.at))
          : undefined;
      const events = (db.notifications ?? [])
        .filter(
          (e) =>
            e.userId === id &&
            (!e.data?.spaceFor ||
              db.requests.some(
                (r) => r.id === e.data.id && r.revision === e.data.revision && openPickup(r, now()),
              )) &&
            (e.data?.screen !== 'pickup' ||
              db.requests?.some(
                (r) => r.id === e.data.id && r.revision === e.data.revision && openPickup(r, now()),
              )) &&
            !(e.data?.screen === 'detail' && archived.has(e.data.id)),
        )
        .map(({ userId, ...e }) => e);
      if (user.role === 'driver')
        for (const o of db.offers ?? [])
          if (
            o.driverId === id &&
            o.status === 'proposed' &&
            Date.parse(o.expiresAt) > now() &&
            db.requests.some(
              (r) => r.id === o.requestId && openPickup(r, now()) && (r.revision ?? 1) === o.requestRevision,
            )
          )
            events.push({
              id: o.id,
              at: o.createdAt,
              title: 'Pickup request',
              body:
                o.weightKg +
                ' kg · ' +
                o.pickupDate +
                (o.fullLoad != null ? ' · Vehicle NPR ' + o.fullLoad : ''),
              data: { screen: 'invitation', id: o.id },
            });
      return {
        status: 200,
        alertsEnabled: !!session(db).pushToken,
        history,
        events: events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60),
      };
    }
    const input = (await bodyJson(req)) ?? {};
    if (!arrival && !limiter((password ? 'password:' : notices ? 'alerts:' : 'operations:') + id))
      return { status: 429, error: 'Try again in a minute.' };
    if (assignment) return save((data) => changeOperator(data, assignment[1], id, input, announce));
    if (notices) return save((data) => setDevice(data, session(data), input.token));
    if (password) {
      if (
        typeof input.current !== 'string' ||
        input.current.length > 128 ||
        typeof input.next !== 'string' ||
        input.next.trim().length < 12 ||
        input.next.length > 128 ||
        input.next === input.current
      )
        return { status: 400, error: 'Choose a different password of 12–128 characters.' };
      if (!(await passwordMatches(input.current, user.passwordSalt, user.passwordHash)))
        return { status: 400, error: 'Check your current password.' };
      const hashed = await passwordHash(input.next);
      return save((data) => {
        const account = data.users.find((u) => u.id === id);
        if (account.passwordHash !== user.passwordHash) return stale;
        Object.assign(account, { passwordHash: hashed.hash, passwordSalt: hashed.salt });
        data.sessions = data.sessions.filter((s) => s.userId !== id || s.tokenHash === digest);
        return { status: 200, changed: true };
      });
    }
    if (preview) {
      // Simulate a departure on an isolated copy. Never send alerts, start
      // location sharing, modify assignments or reserve extra space.
      if (!limiter('schedule:' + id))
        return { status: 429, error: 'Please wait a minute before checking another schedule.' };
      if (input?.point != null) return { status: 400, error: 'Use the saved start for a scheduled trip.' };
      const copy = structuredClone(db);
      copy.strictVerification = db.strictVerification;
      copy.requirePhone = db.requirePhone;
      const trip = copy.trips?.find((t) => t.id === preview[1] && operator(t) === id);
      if (!trip) return { status: 404, error: 'Trip not found.' };
      const shift = copy.availability.find(
        (s) => s.vehicleId === trip.vehicleId && s.date === trip.pickupDate,
      );
      if (!shift) return { status: 409, error: 'This trip needs a scheduled shift.' };
      const planned = tripsFor(copy, id, now()).find((t) => t.id === trip.id);
      if (!planned?.stops.length || trip.status !== 'accepted') return stale;
      const at = departureTime(
        planned.stops,
        Math.max(
          now(),
          Date.parse(nepalPickupAt(shift.date, shift.startTime)),
          Date.parse(planned.plannedDeparture) || 0,
        ),
      );
      const context = rideContext(copy, id, trip.id, input, at, { planning: true });
      if (context.error) return context;
      let matrix;
      try {
        matrix = await matrixProvider(context.points);
      } catch {
        return { status: 503, error: 'Road data unavailable. Retry the preview.' };
      }
      const simulated = launch(context, input, matrix, at);
      if (simulated.error) return simulated;
      if (preview[2] === 'schedule') {
        // Copy just the proposed schedule, never the rehearsal's live state.
        return save((data) => {
          const fresh = rideContext(data, id, trip.id, input, at, { planning: true });
          if (fresh.error || fresh.key !== context.key) return stale;
          return applySchedule(data, fresh, trip, ordered(copy, trip.id), input, now(), notifyTrip);
        });
      }
      const view = tripsFor(copy, id).find((t) => t.id === trip.id);
      let line = [];
      try {
        line = await routeLine([view.startPoint, ...view.stops.map((s) => s.point), view.marketPoint]);
      } catch {
        /* A practice run can still show stop pins without a road line. */
      }
      return { status: 200, preview: { ...view, status: 'preview', revision: input.revision, line } };
    }
    if (start) {
      const context = rideContext(db, id, start[1], input, now());
      if (context.error) return context;
      const problem = fixError(input, now());
      if (problem) return { status: 400, error: problem };
      let matrix;
      try {
        matrix = await matrixProvider(context.points);
      } catch {
        return { status: 503, error: 'Road data unavailable. Try again.' };
      }
      return save((data) => {
        const at = now(),
          fresh = rideContext(data, id, start[1], input, at);
        if (fresh.error || context.key !== fresh.key) return stale;
        const locationError = fixError(input, at);
        if (locationError) return { status: 409, error: locationError };
        const value = launch(fresh, input, matrix, at);
        if (value.status === 200) {
          delete fresh.trip.invitedDriverId;
          tracking.update(data, id, start[1], input, at);
          notifyTrip(data, start[1], 'Ride started');
          if (fresh.trip.driverId !== id)
            announce(
              data,
              fresh.trip.driverId,
              'Vehicle departed',
              user.name + ' · ' + fresh.trip.marketName,
              { screen: 'trips', id: start[1] },
            );
        }
        return value;
      });
    }
    if (arrival)
      return save((data) => {
        const at = now();
        const blocked = tracking.authorize(data, id, arrival[1], arrival[2], 'arrive', at);
        if (blocked) return blocked;
        const result = arrive(data, arrival[1], id, arrival[2], at);
        if (result.status === 200) {
          notifyTrip(data, arrival[1], 'Driver arrived', arrival[2]);
        }
        return result;
      });
    const bid = decision && db.proposals?.find((b) => b.id === decision[1]);
    const requestId = propose?.[1] ?? bid?.requestId;
    const r = db.requests?.find((r) => r.id === requestId);
    if (!r || (decision && r.farmerId !== id)) return { status: 404, error: 'Pickup not found.' };
    const driverId = propose ? id : bid.driverId,
      vehicleId = propose ? input.vehicleId : bid.vehicleId;
    if (decision && !currentBids(db, r).includes(bid)) return stale;
    const target = proposalTarget(db, driverId, requestId, vehicleId, now());
    if (!target || (decision && target.shift !== bid.shift)) return stale;
    const approved = decision?.[2] === 'accept';
    if (approved && !fareAgreed(r, target.v, input.maxFare))
      return { status: 409, error: 'Confirm the full price if no other farmer joins.' };
    let review;
    if (target.pendingPins && (approved || (propose && input.pendingPins !== true)))
      return { status: 409, error: 'The farmer must confirm the missing map pins before booking.' };
    if ((propose && !target.pendingPins) || approved) {
      review = await planner.review(db, driverId, null, now(), { requestId, vehicleId, proposal: true });
      if (!review.plan) return review;
    }
    return save((data) => {
      const fresh = proposalTarget(data, driverId, requestId, vehicleId, now());
      if (!fresh || target.shift !== fresh.shift || r.revision !== fresh.r.revision) return stale;
      if (propose) {
        const quote = target.pendingPins
          ? joinQuote(data, fresh.v, fresh.r, fresh.trip)
          : review.plan.stops.find((s) => s.id === requestId)?.quote;
        const sent = storeBid(data, id, requestId, input, now(), target.shift, quote);
        if (sent.status === 201)
          announce(
            data,
            r.farmerId,
            target.pendingPins ? 'Offer received · Add map pin' : 'Pickup offer',
            user.name +
              ' · ' +
              r.productName +
              ' · ' +
              r.quantityKg +
              ' kg' +
              (quote?.emptyCost != null
                ? ' · Estimate NPR ' +
                  quote.share +
                  ' · If you are the only farmer, you pay NPR ' +
                  quote.fullLoad +
                  '.'
                : ''),

            {
              screen: 'detail',
              id: r.id,
              offerId: sent.id,
            },
          );
        return sent;
      }
      const pending = currentBids(data, fresh.r).find((b) => b.id === bid.id);
      if (!pending) return stale;
      let tripId;
      if (approved) {
        const booked = planner.accept(data, driverId, review.plan.planId, now());
        if (booked.status !== 200) return booked;
        tripId = booked.trip.id;
        notifyTrip(
          data,
          booked.trip.id,
          booked.trip.status === 'in_transit' ? 'Route updated' : 'Booking confirmed',
        );
      }
      pending.status = approved ? 'accepted' : 'declined';
      announce(
        data,
        driverId,
        approved ? 'Pickup approved' : 'Pickup declined',
        r.productName +
          ' · ' +
          r.quantityKg +
          ' kg' +
          (approved
            ? ' · ' +
              routeStats(review.plan) +
              ' · Truck total NPR ' +
              review.plan.fare.total +
              ' · ' +
              review.plan.farmerCount +
              (review.plan.farmerCount === 1 ? ' farmer' : ' farmers')
            : ''),
        { screen: approved ? 'trips' : 'dashboard', id: tripId, requestId: r.id, offerId: bid.id },
      );
      return { status: 200, decision: pending.status };
    });
  }
  function bookedTrip(db, tripId) {
    const trip = db.trips.find((t) => t.id === tripId);
    const live = trip.status === 'in_transit';
    notifyTrip(db, tripId, live ? 'Route updated' : 'Booking confirmed');
    const farmers = new Set(
      ordered(db, tripId).map((a) => a.farmerId ?? db.requests.find((r) => r.id === a.requestId)?.farmerId),
    ).size;
    announce(
      db,
      trip.driverId,
      live ? 'Route updated' : 'Trip booked',
      trip.marketName +
        ' · ' +
        routeStats(trip) +
        ' · ' +
        farmers +
        (farmers === 1 ? ' farmer' : ' farmers') +
        ' · ' +
        trip.weightKg +
        ' kg · NPR ' +
        (trip.plannedFare?.total ?? trip.cost),
      { screen: 'trips', id: tripId },
    );
  }
  return { handle, commit, notifyTrip, announce, bookedTrip };
}
