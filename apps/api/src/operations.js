import { randomUUID } from 'node:crypto';
import { tokenDigest, passwordMatches, passwordHash } from './auth.js';
import { validRates } from './vehicles.js';
import { setDevice } from './direct.js';
import { tripsFor } from './dispatch.js';
import { proposalTarget, currentBids, storeBid } from './proposals.js';
import { rideContext, launch, arrive, ordered } from './ride.js';

const expired = { status: 401, error: 'Sign in again.' };
const stale = { status: 409, error: 'This request changed. Refresh and try again.' };
const npt = (iso) => new Date(Date.parse(iso) + 345 * 60000).toISOString().slice(11, 16) + ' NPT';

export function createOperations({ store, now, planner, matrixProvider, tracking, pushProvider, limiter }) {
  async function alert(userId, title, body, data) {
    const db = await store.read();
    const tokens = new Set(
      db.sessions
        .filter((s) => s.userId === userId && s.pushToken && Date.parse(s.expiresAt) > now())
        .map((s) => s.pushToken),
    );
    // Keep names and produce details off lock screens.
    const preview =
      title === 'Ride started' ? body.split(' · ').slice(-2).join(' · ') : 'Open ATPRO to view details.';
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
  function notifyTrip(db, tripId, event, onlyId) {
    const trip = db.trips.find((t) => t.id === tripId);
    for (const a of ordered(db, tripId)) {
      if (onlyId && a.requestId !== onlyId) continue;
      const r = db.requests.find((x) => x.id === a.requestId);
      let message = r.productName + ' · ' + a.weightKg + ' kg';
      if (event === 'Ride started')
        message += ' · Pickup ' + npt(a.estimatedAt) + ' · Market ' + npt(trip.estimatedDelivery);
      if (event === 'Loaded') message = r.productName + ' · ' + a.actualKg + ' kg';
      announce(db, r.farmerId, event, message, { screen: 'detail', id: r.id });
    }
  }
  async function commit(action, {backup=false}={}) {
    const result = await store.transaction((db) => {
      const previous = new Set((db.notifications??[]).map(e=>e.id));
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
    const pricing = /^\/api\/driver\/vehicles\/([\da-f-]{36})\/prices$/.exec(path);
    const start = /^\/api\/driver\/trips\/([\da-f-]{36})\/start$/.exec(path);
    const arrival = /^\/api\/driver\/trips\/([\da-f-]{36})\/pickups\/([\da-f-]{36})\/arrive$/.exec(path);
    const propose = /^\/api\/driver\/requests\/([\da-f-]{36})\/propose$/.exec(path);
    const decision = /^\/api\/farmer\/proposals\/([\da-f-]{36})\/(accept|decline)$/.exec(path);
    const admin = path === '/api/admin/rides';
    const notices = path === '/api/auth/notifications';
    const password = path === '/api/auth/password';
    if (!pricing && !start && !arrival && !propose && !decision && !admin && !notices && !password) return;
    if (req.method !== (admin ? 'GET' : 'POST') && !(notices && req.method === 'GET'))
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
            driverName: db.users.find((u) => u.id === t.driverId)?.name,
            location: tracking.current(t, now()),
          };
        });
      return { status: 200, trips };
    }
    if (notices && req.method === 'GET') {
      const own = (db.requests??[]).filter(r=>r.farmerId===id);
      const archived=new Set(own.filter(r=>r.archivedAt).map(r=>r.id));
      const history=user.role==='farmer'?own.filter(r=>!r.archivedAt&&['delivered','cancelled'].includes(r.status)).map(r=>{
        const a=(db.tripAssignments??[]).find(a=>a.requestId===r.id)??r.historyReceipt;
        return {id:r.id,status:r.status,productName:r.productName,quantityKg:a?.actualKg??r.quantityKg,
          marketName:r.marketName,at:r.updatedAt??r.createdAt,fare:r.status==='delivered'?a?.share:undefined};
      }).sort((a,b)=>b.at.localeCompare(a.at)):undefined;
      const events = (db.notifications ?? []).filter((e) => e.userId === id && !(e.data?.screen==='detail'&&archived.has(e.data.id))).map(({ userId, ...e }) => e);
      if (user.role === 'driver')
        for (const o of db.offers ?? [])
          if (o.driverId === id)
            events.push({
              id: o.id,
              at: o.createdAt,
              title: 'Pickup request',
              body: o.weightKg + ' kg · ' + o.pickupDate,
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
    if (notices) return save((data) => setDevice(data, session(data), input.token));
    if (pricing)
      return save((data) => {
        const vehicle = data.vehicles?.find((v) => v.id === pricing[1] && v.driverId === id);
        if (!vehicle) return { status: 404, error: 'Vehicle not found.' };
        if (!validRates(input))
          return { status: 400, error: 'Enter a full-load amount and a positive price per km.' };
        if (vehicle.rate != null) return { status: 409, error: 'Prices have already been published.' };
        vehicle.fullLoad = input.fullLoad;
        vehicle.rate = input.rate;
        return { status: 200, vehicle };
      });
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
    if (start) {
      const context = rideContext(db, id, start[1], input, now());
      if (context.error) return context;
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
        const value = launch(fresh, input, matrix, at);
        if (value.status === 200) notifyTrip(data, start[1], 'Ride started');
        return value;
      });
    }
    if (arrival)
      return save((data) => {
        const result = arrive(data, arrival[1], id, arrival[2], now());
        if (result.status === 200) notifyTrip(data, arrival[1], 'Driver arrived', arrival[2]);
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
    let review;
    if (propose || approved) {
      review = await planner.review(db, driverId, null, now(), { requestId, vehicleId, proposal: true });
      if (!review.plan) return review;
    }
    return save((data) => {
      const fresh = proposalTarget(data, driverId, requestId, vehicleId, now());
      if (!fresh || target.shift !== fresh.shift || r.revision !== fresh.r.revision) return stale;
      if (propose) {
        const sent = storeBid(data, id, requestId, input, now(), target.shift, review.plan.stops.find(s=>s.id===requestId)?.quote);
        if (sent.status === 201)
          announce(data, r.farmerId, 'Pickup offer', user.name + ' · ' + r.productName, {
            screen: 'detail',
            id: r.id, offerId:sent.id,
          });
        return sent;
      }
      const pending = currentBids(data, fresh.r).find((b) => b.id === bid.id);
      if (!pending) return stale;
      if (approved) {
        const booked = planner.accept(data, driverId, review.plan.planId, now());
        if (booked.status !== 200) return booked;
        notifyTrip(data,booked.trip.id,'Booking confirmed');
      }
      pending.status = approved ? 'accepted' : 'declined';
      announce(
        data,
        driverId,
        approved ? 'Pickup approved' : 'Pickup declined',
        r.productName + ' · ' + r.quantityKg + ' kg',
        { screen: approved ? 'trips' : 'dashboard', requestId:r.id, offerId:bid.id },
      );
      return { status: 200, decision: pending.status };
    });
  }
  return { handle, commit, notifyTrip, announce };
}
