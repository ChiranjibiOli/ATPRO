import { operator, assignmentsFor } from './fleet.js';
import { vehicleSummary } from './transport.js';
import { suggestPools } from './suggestions.js';
import {pendingPrices,fareAgreed} from './fare-preview.js';
import { cleanChats } from './messages.js';
import { pickupOutreach } from './community.js';
import { publishPickup } from './discovery.js';
import { marketKey, validateCoordinates } from './geo.js';
import { createManagement } from './management.js';
import {verified,createVerification,configured,smsProvider} from './verification.js';
import {createOperations} from './operations.js';
import {capMatrix,speedCap,expiredBooking,releaseExpired,unstartedBooking} from './ride.js';
import {completePins,visibleBids} from './proposals.js';
import { directRequest, withdrawDirect, activeDirect, notifyDriver, sendPush, setDevice } from './direct.js';
import { createTracking } from './tracking.js';
import { board, farmerPickups, createPlanner, offerView, tripsFor } from './dispatch.js';
import { transitionTrip } from './trip-lifecycle.js';
import { createServer } from 'node:http';
import { validateVehicle, createVehicle } from './vehicles.js';
import { validateAvailability, validateEligibilityQuery, previewVehicleEligibility } from './availability.js';
import { validateTransportRequest, createRequest, openPickup } from './requests.js';
import { previewRequestMatches } from './matching.js';
import { routeReadiness, summarizeRoadMatrix } from './route-preview.js';
import { createRoadProvider, RoutingUnavailableError, roadShape } from './osrm.js';
import { optimizedFarmerPreview } from './optimized-preview.js';
import { shiftKey, occupied, offerReadiness, proposedOffer, transitionOffer, offerPublic } from './offers.js';
import { newToken, newUser, normalizeEmail, passwordHash, passwordMatches, publicUser, tokenDigest, validateRegistration } from './auth.js';

const respond = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
};
const maxBody = 8192;
async function bodyJson(req,limit=maxBody) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > limit) { const err = new Error('Request too large'); err.status = 413; throw err; }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { const err = new Error('Invalid JSON'); err.status = 400; throw err; }
}
function createLimiter({ limit = 12, windowMs = 60_000 } = {}) {
  const buckets = new Map();
  return (key) => {
    const now = Date.now();
    if (buckets.size > 5000) for (const [k,v] of buckets) if (v.until < now) buckets.delete(k);
    let entry = buckets.get(key);
    if (!entry || entry.until < now) entry = { count: 0, until: now + windowMs };
    entry.count++;
    buckets.set(key, entry);
    return entry.count <= limit;
  };
}
const badCredentials = { error: 'Invalid email or password.' };
export function createApp({
  store: storage,
  sms = smsProvider,
  strict = true,
  requirePhone = strict && (sms !== smsProvider || configured() || process.env.ATPRO_VERIFICATION_MODE === 'strict'),
  now = () => Date.now(),
  limiter = createLimiter(),
  matrixProvider = createRoadProvider(),
  pushProvider = sendPush,
  routeLine = createRoadProvider({ provider: roadShape }),
}) {
  const tracking = createTracking();
  const mark=db=>Object.defineProperties(db,{
    strictVerification:{value:strict,configurable:true},
    requirePhone:{value:requirePhone,configurable:true}
  });
  const store={read:async()=>mark(pendingPrices(await storage.read())),transaction:fn=>storage.transaction(async db=>{
    const result=await fn(mark(pendingPrices(db)));
    if(result?.write)cleanChats(db,now());
    return result;
  })};
  const roads=matrixProvider;
  matrixProvider=async points=>capMatrix(await roads(points),speedCap());
  const planner = createPlanner(matrixProvider);
  const ops=createOperations({store,now,planner,matrixProvider,tracking,pushProvider,limiter,routeLine});
  const identity=createVerification({store,now,sms,limiter,strict,requirePhone,announce:ops.announce,commit:ops.commit});
  const manage=createManagement({store,now,strict,ops,tracking});
  const alertDriver = (id) =>
    void notifyDriver(store, id, now(), pushProvider).catch(() =>
      console.warn('Push unavailable. Request saved in driver inbox.'),
    );
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (path === '/api/health' && req.method === 'GET') return respond(res, 200, { status: 'ok' });
      const management=await manage(req,path,bodyJson);
      if(management){const {status,...payload}=management;return respond(res,status,payload);}
      const identityResult=await identity(req,path,bodyJson);
      if(identityResult){const {status,...payload}=identityResult;return respond(res,status,payload);}
      if(strict&&req.method!=='GET'&&path.startsWith('/api/farmer/')&&!path.endsWith('/cancel')&&!path.endsWith('/withdraw')&&!path.endsWith('/decline')&&!path.endsWith('/archive')){
        const data=await store.read();
        const digest=tokenDigest((req.headers.authorization??'').replace(/^Bearer /,''));
        const session=data.sessions.find(s=>s.tokenHash===digest&&Date.parse(s.expiresAt)>now());
        const actor=data.users.find(u=>u.id===session?.userId);
        if(actor?.role==='farmer'&&!verified(data,actor))return respond(res,403,{error:'Open Profile and get your documents approved before booking.'});
      }
      const operation=await ops.handle(req,path,bodyJson);
      if(operation){const {status,...payload}=operation;return respond(res,status,payload);}
      const direct = /^\/api\/farmer\/requests\/([0-9a-f-]{36})\/direct(\/withdraw)?$/.exec(path);
      const share = /^\/api\/driver\/trips\/([0-9a-f-]{36})\/location$/.exec(path);
      const search = /^\/api\/driver\/trips\/([0-9a-f-]{36})\/search$/.exec(path);
      const shape = /^\/api\/driver\/trips\/([0-9a-f-]{36})\/shape$/.exec(path);
      const device = path === '/api/driver/notifications';
      if ((req.method === 'POST' && (direct || share || device || search)) || (req.method === 'GET' && shape)) {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res, 401, { error: 'Authentication required.' });
        const digest = tokenDigest(token);
        const input = shape ? null : await bodyJson(req);
        const result = await store.transaction((data) => {
          const session = data.sessions.find(
            (s) => s.tokenHash === digest && Date.parse(s.expiresAt) > now(),
          );
          const user = session && data.users.find((u) => u.id === session.userId);
          if (!user) return { value: { status: 401, error: 'Session expired.' } };
          if (user.role !== (direct ? 'farmer' : 'driver'))
            return { value: { status: 403, error: 'Access denied.' } };
          if (shape) {
            const trip = tripsFor(data, user.id).find((t) => t.id === shape[1] && t.status !== 'completed');
            if (!trip) return { value: { status: 404, error: 'Active trip not found.' } };
            const position=tracking.current(trip,now())?.point;
            return { value: { status: 200, trip, position } };
          }
          if (search) return { value:tracking.search(data,user.id,search[1],input,now()) };
          if (share) return { value: tracking.update(data, user.id, share[1], input, now()) };
          if (!limiter((direct ? 'offer-proposal:' : 'device:') + user.id))
            return { value: { status: 429, error: 'Try again in one minute.' } };
          if (device) {
            const value = setDevice(data, session, input?.token);
            return { write: value.status === 200, value };
          }
          if (direct[2]) {
            const value = withdrawDirect(data, user.id, direct[1], input, now());
            return { write: value.status === 200, value };
          }
          const value = directRequest(data, user.id, direct[1], input, now());
          if (value.offer) value.offer = offerView(data, value.offer, now());
          return { write: value.status === 201, value };
        });
        if (result.trip) {
          const t = result.trip;
          try {
            const done=t.stops.filter(s=>s.status==='picked_up');
            const origin=result.position ?? done.at(-1)?.point ?? t.startPoint;
            const line = await routeLine([origin, ...t.stops.slice(done.length).map(s=>s.point),t.marketPoint]);
            return respond(res, 200, { line, origin, offset:done.length, revision: t.revision });
          } catch {
            return respond(res, 503, { error: 'Road map unavailable. Use the stop pins.' });
          }
        }
        if (result.offer) alertDriver(result.offer.id);
        const { status, ...payload } = result;
        return respond(res, status, payload);
      }
      const isAuth = path === '/api/auth/register' || path === '/api/auth/login';
      if (isAuth && req.method === 'POST') {
        if (!limiter(req.socket.remoteAddress + ':' + path)) return respond(res, 429, { error: 'Too many attempts. Try again later.' });
        const data = await bodyJson(req);
        if (path.endsWith('register')) {
          const { errors, clean } = validateRegistration(data);
          if (Object.keys(errors).length) return respond(res, 400, { error: 'Check the form fields.', fields: errors });
          const hashed = await passwordHash(data.password);
          const result = await store.transaction(db => {
            if (db.users.some(u => u.email === clean.email)) return { value: null };
            const user = newUser(clean, hashed);
            db.users.push(user);
            return { write: true, value: publicUser(user) };
          });
          return result ? respond(res, 201, { user: result }) : respond(res, 409, { error: 'This email is already registered.' });
        }
        const email = normalizeEmail(data?.email);
        if (!email || typeof data?.password !== 'string' || !data.password || data.password.length > 128) return respond(res, 400, { error: 'Email and password are required.' });
        const db = await store.read();
        const user = db.users.find(u => u.email === email);
        // Always run password hashing, even for unknown users, to reduce account enumeration via timing.
        const ok = user ? await passwordMatches(data.password, user.passwordSalt, user.passwordHash)
          : await passwordMatches(data.password, '00000000000000000000000000000000', '00'.repeat(64));
        if (!user || !ok || (data.role !== undefined && data.role !== user.role)) return respond(res, 401, badCredentials);
        const token = newToken();
        const expiresAt = new Date(now() + 8 * 60 * 60 * 1000).toISOString();
        const signedIn=await store.transaction(db2 => {
          if(!db2.users.some(u=>u.id===user.id&&u.passwordHash===user.passwordHash))return {value:false};
          db2.sessions = db2.sessions.filter(s => Date.parse(s.expiresAt) > now());
          db2.sessions.push({ tokenHash: tokenDigest(token), userId: user.id, expiresAt, createdAt: new Date(now()).toISOString() });
          return { write: true,value:true };
        });
        if(!signedIn)return respond(res,401,badCredentials);
        return respond(res, 200, { token, expiresAt, user: publicUser(user) });
      }
      if ((path === '/api/auth/me' && req.method === 'GET') || (path === '/api/auth/logout' && req.method === 'POST')) {
        const header = req.headers.authorization ?? '';
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(header)?.[1];
        if (!token) return respond(res, 401, { error: 'Authentication required.' });
        const digest = tokenDigest(token);
        if (path.endsWith('logout')) {
          const found = await store.transaction(db => {
            const count = db.sessions.length;
            db.sessions = db.sessions.filter(s => s.tokenHash !== digest);
            return { write: count !== db.sessions.length, value: count !== db.sessions.length };
          });
          return found ? respond(res, 200, { message: 'Logged out.' }) : respond(res, 401, { error: 'Session expired.' });
        }
        const db = await store.read();
        const session = db.sessions.find(s => s.tokenHash === digest && Date.parse(s.expiresAt) > now());
        const user = session && db.users.find(u => u.id === session.userId);
        return user ? respond(res, 200, { user: publicUser(user) }) : respond(res, 401, { error: 'Session expired.' });
      }
      if (path === '/api/farmer/overview' && req.method === 'GET') {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res, 401, { error: 'Authentication required.' });
        const db = await store.read();
        const session = db.sessions.find(s => s.tokenHash === tokenDigest(token) && Date.parse(s.expiresAt) > now());
        const user = session && db.users.find(u => u.id === session.userId);
        if (!user) return respond(res, 401, { error: 'Session expired.' });
        if (user.role !== 'farmer') return respond(res, 403, { error: 'Farmer access required.' });
        // Only count persisted records belonging to the authenticated farmer.
        // Collections are introduced by the upcoming request/trip implementation.
        const requests = (db.requests ?? []).filter(r => r.farmerId === user.id);
        const trips = (db.trips ?? []).filter(t =>
          (db.tripAssignments ?? []).some(a => a.tripId === t.id &&
            requests.some(r => r.id === a.requestId)));
        return respond(res, 200, {
          user: publicUser(user),
          summary: {
            totalRequests: requests.length,
            pendingRequests: requests.filter(r => r.status === 'pending').length,
            activeTrips: trips.filter(t => ['accepted', 'in_transit'].includes(t.status)).length,
          },
        });
      }
      if (path === '/api/farmer/requests' && ['GET', 'POST'].includes(req.method)) {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res, 401, { error: 'Authentication required.' });
        const db = await store.read();
        const session = db.sessions.find(s => s.tokenHash === tokenDigest(token) && Date.parse(s.expiresAt) > now());
        const user = session && db.users.find(u => u.id === session.userId);
        if (!user) return respond(res, 401, { error: 'Session expired.' });
        if (user.role !== 'farmer') return respond(res, 403, { error: 'Farmer access required.' });
        if (req.method === 'GET') {
          const requests = farmerPickups(db, user.id, now());
          return respond(res, 200, { requests });
        }
        const data = await bodyJson(req);
        const { fields, clean } = validateTransportRequest(data, now());
        if (Object.keys(fields).length) return respond(res, 400, { error: 'Check the request fields.', fields });
        const request = createRequest(clean, user.id, now());
        const result=await ops.commit(data=>{
          const farmer=data.users.find(u=>u.id===user.id&&u.role==='farmer');
          if(!farmer||!data.sessions.some(s=>s.userId===user.id&&s.tokenHash===tokenDigest(token)&&Date.parse(s.expiresAt)>now()))
            return {status:401,error:'Session expired.'};
          if(strict&&!verified(data,farmer))return {status:403,error:'Verify your account first.'};
          (data.requests??=[]).push(request);
          publishPickup(data,request,now(),ops.announce);
          pickupOutreach(data,request,now(),ops.announce);
          return {status:201,request};
        });
        return respond(res,result.status,result.error?{error:result.error}:{request});
      }
      const matchParts = path.split('/');
      const matchRoute = matchParts.length === 6 &&
        matchParts[1] === 'api' && matchParts[2] === 'farmer' &&
        matchParts[3] === 'requests' && matchParts[5] === 'matches' &&
        /^[0-9a-f-]{36}$/.test(matchParts[4]) ? [null, matchParts[4]] : null;
      if (matchRoute && req.method === 'GET') {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res, 401, { error: 'Authentication required.' });
        const db = await store.read();
        const session = db.sessions.find(s => s.tokenHash === tokenDigest(token) && Date.parse(s.expiresAt) > now());
        const user = session && db.users.find(u => u.id === session.userId);
        if (!user) return respond(res, 401, { error: 'Session expired.' });
        if (user.role !== 'farmer') return respond(res, 403, { error: 'Farmer access required.' });
        const request = (db.requests ?? []).find(r => r.id === matchRoute[1] && r.farmerId === user.id);
        if (!request) return respond(res, 404, { error: 'Request not found.' });
        if (request.status !== 'pending') return respond(res, 409, { error: 'Only pending requests can be matched.' });
        return respond(res, 200, previewRequestMatches(db, request, now()));
      }
      // Fixed-endpoint road preview: authenticated Farmer's own pending request only.
      const routeParts = path.split('/');
      const routeId = routeParts.length === 6 && routeParts[1] === 'api' &&
        routeParts[2] === 'farmer' && routeParts[3] === 'requests' &&
        routeParts[5] === 'route-preview' && /^[0-9a-f-]{36}$/.test(routeParts[4])
        ? routeParts[4] : null;
      if (routeId && req.method === 'GET') {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res, 401, { error: 'Authentication required.' });
        const db = await store.read();
        const session = db.sessions.find(s => s.tokenHash === tokenDigest(token) && Date.parse(s.expiresAt) > now());
        const user = session && db.users.find(u => u.id === session.userId);
        if (!user) return respond(res, 401, { error: 'Session expired.' });
        if (user.role !== 'farmer') return respond(res, 403, { error: 'Farmer access required.' });
        const request = (db.requests ?? []).find(r => r.id === routeId && r.farmerId === user.id);
        if (!request) return respond(res, 404, { error: 'Request not found.' });
        if (request.status !== 'pending') return respond(res, 409, { error: 'Only pending requests can be previewed.' });
        const query = new URL(req.url, 'http://localhost').searchParams;
        const vehicleId = query.get('vehicleId');
        if ([...query.keys()].some(key => key !== 'vehicleId') ||
            (vehicleId !== null && !/^[0-9a-f-]{36}$/.test(vehicleId)))
          return respond(res, 400, { error: 'Invalid route preview query.' });
        const readiness = routeReadiness(db, request, { vehicleId, now: now() });
        if (!readiness.ready) return respond(res, 200, { ready: false, reasons: readiness.reasons, vehicleId: readiness.vehicleId });
        if (!limiter('road-preview:' + user.id)) return respond(res, 429, { error: 'Too many road previews. Try again later.' });
        try {
          const matrix = await matrixProvider(readiness.points);
          return respond(res, 200, { ready: true, ...summarizeRoadMatrix(matrix, readiness.vehicleId, readiness.vehicleType) });
        } catch (error) {
          if (!(error instanceof RoutingUnavailableError) && !(error instanceof TypeError)) console.error('Road preview failed:', error);
          return respond(res, 503, { error: 'Road routing is currently unavailable. Try again later.' });
        }
      }
      // Multi-Farmer optimized preview: never return another Farmer's pickup coordinates or IDs.
      const optParts = path.split('/');
      const optId = optParts.length === 6 && optParts[1] === 'api' &&
        optParts[2] === 'farmer' && optParts[3] === 'requests' &&
        optParts[5] === 'optimized-preview' && /^[0-9a-f-]{36}$/.test(optParts[4])
        ? optParts[4] : null;
      if (optId && req.method === 'GET') {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res, 401, { error: 'Authentication required.' });
        const db = await store.read();
        const session = db.sessions.find(s => s.tokenHash === tokenDigest(token) && Date.parse(s.expiresAt) > now());
        const user = session && db.users.find(u => u.id === session.userId);
        if (!user) return respond(res, 401, { error: 'Session expired.' });
        if (user.role !== 'farmer') return respond(res, 403, { error: 'Farmer access required.' });
        const request = (db.requests ?? []).find(r => r.id === optId && r.farmerId === user.id);
        if (!request) return respond(res, 404, { error: 'Request not found.' });
        if (request.status !== 'pending') return respond(res, 409, { error: 'Only pending requests can be previewed.' });
        const query = new URL(req.url, 'http://localhost').searchParams;
        const vehicleId = query.get('vehicleId');
        if ([...query.keys()].some(key => key !== 'vehicleId') ||
            (vehicleId !== null && !/^[0-9a-f-]{36}$/.test(vehicleId)))
          return respond(res, 400, { error: 'Invalid optimized preview query.' });
        if (!limiter('optimized-preview:' + user.id)) return respond(res, 429, { error: 'Too many route previews. Try again later.' });
        try {
          const preview = await optimizedFarmerPreview(db,request,{vehicleId,now:now(),matrixProvider});
          return respond(res, 200, preview);
        } catch (error) {
          if (!(error instanceof RoutingUnavailableError) && !(error instanceof TypeError)) console.error('Optimized preview failed:',error);
          return respond(res, 503, { error: 'Road optimization is currently unavailable. Try again later.' });
        }
      }
      const review = /^\/api\/driver\/offers\/([0-9a-f-]{36})\/route$/.exec(path);
      const pools=path==='/api/driver/pools';
      const nearby=path==='/api/driver/requests/nearby';
      const boardReview = /^\/api\/driver\/requests\/([0-9a-f-]{36})\/vehicles\/([0-9a-f-]{36})\/route$/.exec(path);
      const confirm = /^\/api\/driver\/plans\/([0-9a-f-]{36})\/accept$/.exec(path);
      const trips = /^\/api\/driver\/trips(?:\/([0-9a-f-]{36}))?$/.exec(path);
      const admin = path === '/api/admin/requests';
      if ((req.method === 'GET' && (admin || path === '/api/driver/requests' || trips)) ||
          (req.method === 'POST' && (review || boardReview || confirm || nearby || pools))) {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res,401,{error:'Authentication required.'});
        const currentUser = data => {
          const session = data.sessions.find(s => s.tokenHash === tokenDigest(token) && Date.parse(s.expiresAt) > now());
          return session && data.users.find(u => u.id === session.userId);
        };
        const db = await store.read();
        const user = currentUser(db);
        if (!user) return respond(res,401,{error:'Session expired.'});
        if (user.role !== (admin ? 'admin' : 'driver')) return respond(res,403,{error:'Access denied.'});
        if (trips) {
          const list = tripsFor(db,user.id,now()).map(t=>({...t,location:tracking.current(t,now()),
            gate: t.canDrive && t.status==='in_transit' ? tracking.gate(db,t,now()) : undefined}));
          if (!trips[1]) return respond(res,200,{trips:list,...assignmentsFor(db,user)});
          const trip = list.find(t => t.id === trips[1]);
          return trip ? respond(res,200,{trip}) : respond(res,404,{error:'Trip not found.'});
        }
        if (pools) {
          if (!limiter('pool-board:'+user.id)) return respond(res,429,{error:'Wait a minute before refreshing routes.'});
          const page=Number(new URL(req.url,'http://localhost').searchParams.get('page')??0);
          if(!Number.isSafeInteger(page)||page<0)return respond(res,400,{error:'Invalid route page.'});
          const at = now();
          const { requests } = board(db,false,at,user.id);
          const options=(await bodyJson(req))??{};
          if(options.vehicleType!==undefined&&!['bike','mini_truck','truck'].includes(options.vehicleType))
            return respond(res,400,{error:'Choose a bike, mini truck or truck.'});
          const picks=options.selected;
          if(picks!==undefined){
            if(!Array.isArray(picks)||!picks.length||picks.length>23||
              picks.some(p=>typeof p?.id!=='string'||!Number.isSafeInteger(p.revision))||
              new Set(picks.map(p=>p.id)).size!==picks.length)
              return respond(res,400,{error:'Choose 1 to 23 different pickups.'});
            const truck=db.vehicles?.find(v=>v.id===options.vehicleId&&v.driverId===user.id);
            if(!truck)return respond(res,404,{error:'Choose your own vehicle.'});
            for(const p of picks){
              const row=requests.find(r=>r.id===p.id&&r.revision===p.revision);
              const match=row?.matches.find(m=>m.vehicleId===truck.id);
              if(!match||row.missingPins.length||(match.reason&&!match.canPropose))
                return respond(res,409,{error:match?.reason??'Pickup changed. Choose again.'});
            }
          }
          const choices=await suggestPools(db,user.id,requests,at,matrixProvider,page,options);
          if(picks&&!choices.routes.length)
            return respond(res,choices.unavailable?503:409,{error:choices.unavailable?'Roads unavailable. Retry.':
              choices.reason??'These pickups changed. Refresh before checking them again.'});
          return respond(res,200,choices);
        }
        if(nearby){
          const origin=validateCoordinates((await bodyJson(req))?.origin);
          if(!origin.valid)return respond(res,400,{error:'Select a valid location.'});
          return respond(res,200,board(db,false,now(),user.id,origin.point));
        }
        if (!review && !boardReview && !confirm) return respond(res,200,board(db,admin,now(),user.id));
        if ((review || boardReview) && !limiter('route-review:'+user.id)) return respond(res,429,{error:'Try again in one minute.'});
        const input = boardReview ? await bodyJson(req) : null;
        const exact = input?.selected;
        if (exact!==undefined && (!Array.isArray(exact) || !exact.length || exact.length>23 ||
            exact.some(r=>!Number.isSafeInteger(r?.revision)||r.revision<1||typeof r.id!=='string') ||
            new Set(exact.map(r=>r.id)).size!==exact.length))
          return respond(res,400,{error:'Check the selected pickups.'});
        const selection = exact?.map(r=>r.id) ?? input?.include;
        if(selection!==undefined&&(!Array.isArray(selection)||selection.length>100||!selection.includes(boardReview[1])||
          selection.some(id=>typeof id!=='string'||id.length!==36)))return respond(res,400,{error:'Check the selected pickups.'});
        const outcome = (review || boardReview) ? await planner.review(db,user.id,review?.[1],now(),
          boardReview && {requestId:boardReview[1],vehicleId:boardReview[2],include:selection&&new Set(selection),exact},
          !!review && new URL(req.url,'http://localhost').searchParams.get('single')==='1') :
          await ops.commit(data => {
            const driver = currentUser(data);
            if (driver?.id !== user.id || driver.role !== 'driver')
              return {status:401,error:'Session expired.'};
            const result = planner.accept(data,driver.id,confirm[1],now());
            if(result.trip)ops.bookedTrip(data,result.trip.id);
            return result;
          });
        const {status,...payload} = outcome;
        return respond(res,status,payload);
      }
      const pickupParts = /^\/api\/driver\/trips\/([0-9a-f-]{36})\/pickups\/([0-9a-f-]{36})\/confirm$/.exec(path);
      const deliveryParts = /^\/api\/driver\/trips\/([0-9a-f-]{36})\/deliver$/.exec(path);
      if (req.method === 'POST' && (pickupParts || deliveryParts)) {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res,401,{error:'Authentication required.'});
        const input=await bodyJson(req);
        const result=await ops.commit(data=>{
          const session=data.sessions.find(s=>s.tokenHash===tokenDigest(token)&&Date.parse(s.expiresAt)>now());
          const user=session&&data.users.find(u=>u.id===session.userId);
          if(!user)return {status:401,error:'Session expired.'};
          if(user.role!=='driver')return {status:403,error:'Driver access required.'};
          const id=(pickupParts||deliveryParts)[1];
          const at=now(), requestId=pickupParts?.[2]??null;
          const blocked=tracking.authorize(data,user.id,id,requestId,pickupParts?'load':'deliver',at);
          if(blocked)return blocked;
          const outcome=transitionTrip(data,id,user.id,requestId,at,input?.actualKg);
          if(outcome.status===200){
            ops.notifyTrip(data,id,pickupParts?'Loaded':'Delivered',pickupParts?.[2]);
            const trip=data.trips.find(t=>t.id===id);
            if(pickupParts&&trip?.fareMode==='shared'){
              const loaded=data.tripAssignments.find(a=>a.tripId===id&&a.requestId===pickupParts[2]);
              if(loaded.actualKg!==loaded.weightKg)for(const other of data.tripAssignments)
                if(other.tripId===id&&other.requestId!==loaded.requestId)ops.notifyTrip(data,id,'Fare updated',other.requestId);
            }
          }
          return outcome;
        });
        if(deliveryParts && result.status===200)tracking.clear(deliveryParts[1]);
        const {status,...payload}=result;
        return respond(res,status,payload);
      }
      // Driver offers: proposal creation is Farmer-owned; decisions are Driver-owned.
      const farmerOfferParts = /^\/api\/farmer\/requests\/([0-9a-f-]{36})\/offers$/.exec(path);
      const driverDecisionParts = /^\/api\/driver\/offers\/([0-9a-f-]{36})\/(accept|decline)$/.exec(path);
      if ((farmerOfferParts && req.method === 'POST') ||
          (path === '/api/driver/offers' && req.method === 'GET') ||
          (driverDecisionParts && req.method === 'POST')) {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res,401,{error:'Authentication required.'});
        const db=await store.read();
        const session=(db.sessions??[]).find(s=>s.tokenHash===tokenDigest(token)&&Date.parse(s.expiresAt)>now());
        const user=session&&(db.users??[]).find(u=>u.id===session.userId);
        if(!user)return respond(res,401,{error:'Session expired.'});
        const expected=farmerOfferParts?'farmer':'driver';
        if(user.role!==expected)return respond(res,403,{error:expected==='farmer'?'Farmer access required.':'Driver access required.'});
        if(path==='/api/driver/offers') {
          const offers=(db.offers??[]).filter(o=>o.driverId===user.id).map(o=>offerView(db,o,now()))
            .sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
          return respond(res,200,{offers,alertsEnabled:!!session.pushToken});
        }
        // Legacy clients can accept a single invitation, but cannot silently skip a
        // shared itinerary or book from a stale solo estimate.
        if(driverDecisionParts?.[2] === 'accept') {
          if (!limiter('route-review:'+user.id)) return respond(res,429,{error:'Try again in one minute.'});
          const review = await planner.review(db,user.id,driverDecisionParts[1],now());
          if (!review.plan) return respond(res,review.status,{error:review.error});
          if (review.plan.stops.length !== 1)
            return respond(res,409,{error:'Review the shared route in the Driver app before accepting.'});
          const result = await ops.commit(data=>{
            const session = data.sessions.find(s=>s.tokenHash===tokenDigest(token) && Date.parse(s.expiresAt)>now());
            if (session?.userId !== user.id || !data.users.some(u=>u.id===user.id && u.role==='driver'))
              return {status:401,error:'Session expired.'};
            const result = planner.accept(data,user.id,review.plan.planId,now());
            if (result.status !== 200) return result;
            ops.bookedTrip(data,result.trip.id);
            const offer = data.offers.find(o=>o.id===driverDecisionParts[1]);
            return {...result,offer:offerPublic(offer)};
          });
          const {status,...payload}=result;
          return respond(res,status,payload);
        }
        if(driverDecisionParts) {
          const result=await ops.commit(data=>{
            const outcome=transitionOffer(data,driverDecisionParts[1],user.id,driverDecisionParts[2],now());
            const invitation=data.offers?.find(o=>o.id===driverDecisionParts[1]);
            const request=data.requests?.find(r=>r.id===invitation?.requestId);
            if(outcome.status===200&&request?.revision===invitation.requestRevision)
              ops.announce(data,request.farmerId,'Driver declined',user.name+' · '+request.productName,{screen:'detail',id:request.id,offerId:invitation.id});
            return outcome;
          });
          return respond(res,result.status,result.status===200?{offer:result.offer,...(result.trip?{trip:result.trip}:{})}:{error:result.error});
        }
        const request=(db.requests??[]).find(r=>r.id===farmerOfferParts[1]&&r.farmerId===user.id);
        if(!request)return respond(res,404,{error:'Request not found.'});
        const input=await bodyJson(req);
        if(!input||typeof input!=='object'||Array.isArray(input)||
          Object.keys(input).some(k=>!['vehicleId','maxFare'].includes(k))||!/^[0-9a-f-]{36}$/.test(input.vehicleId??''))
          return respond(res,400,{error:'A valid vehicleId is required.'});
        if(activeDirect(db,request,now()))return respond(res,409,{error:'A direct request is pending.'});
        const ready=offerReadiness(db,request,input.vehicleId,now());
        if(ready.error)return respond(res,409,{error:ready.error});
        if(!fareAgreed(request,ready.vehicle,input.maxFare))return respond(res,409,{error:'Confirm the full vehicle price.'});
        if(!limiter('offer-proposal:'+user.id))return respond(res,429,{error:'Too many proposals. Try again later.'});
        let proposal;
        try {proposal=proposedOffer(db,request,ready,await matrixProvider(ready.points),now());}
        catch(error){return respond(res,503,{error:'Road routing is unavailable. Try again later.'});}
        if(proposal.error)return respond(res,409,{error:proposal.error});
        const outcome=await store.transaction(data=>{
          const current=(data.requests??[]).find(r=>r.id===request.id&&r.farmerId===user.id);
          const valid=current&&offerReadiness(data,current,input.vehicleId,now());
          if(!current||current.status!=='pending'||activeDirect(data,current,now())||(current.revision??1)!==proposal.offer.requestRevision||
            valid.error||shiftKey(valid.declaration)!==proposal.offer.shift||current.quantityKg!==proposal.offer.weightKg||
            current.marketName!==proposal.offer.marketName||
            (data.offers??[]).some(o=>o.requestId===current.id&&o.vehicleId===input.vehicleId&&
              o.status==='proposed'&&o.requestRevision===(current.revision??1)&&(!o.shift||o.shift===proposal.offer.shift)&&Date.parse(o.expiresAt)>now()))
            return {value:null};
          data.offers??=[];
          // A superseded direct invite must not come back if capacity later changes.
          for(const old of data.offers)if(old.direct && old.requestId===current.id &&
            old.requestRevision===(current.revision??1) && old.status==='proposed')old.status='unavailable';
          data.offers.push(proposal.offer);
          return {write:true,value:offerPublic(proposal.offer)};
        });
        if(outcome)alertDriver(outcome.id);
        return outcome?respond(res,201,{offer:outcome}):respond(res,409,{error:'Request or offer changed. Reload and retry.'});
      }
      // Farmer-owned request lifecycle: do not reveal the existence of another farmer's ID.
      const parts = path.split('/');
      const detailMatch = parts.length >= 5 && parts.length <= 6 &&
        parts[1] === 'api' && parts[2] === 'farmer' && parts[3] === 'requests' &&
        /^[0-9a-f-]{36}/.test(parts[4]) && parts[4].length === 36 &&
        (parts.length === 5 || ['cancel','archive','pins'].includes(parts[5]))
        ? [null, parts[4], parts.length === 6 ? '/'+parts[5] : undefined] : null;
      if (detailMatch && ((req.method === 'GET' && !detailMatch[2]) ||
          (req.method === 'PATCH' && !detailMatch[2]) ||
          (req.method === 'POST' && detailMatch[2]))) {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res, 401, { error: 'Authentication required.' });
        const db = await store.read();
        const session = db.sessions.find(s => s.tokenHash === tokenDigest(token) && Date.parse(s.expiresAt) > now());
        const user = session && db.users.find(u => u.id === session.userId);
        if (!user) return respond(res, 401, { error: 'Session expired.' });
        if (user.role !== 'farmer') return respond(res, 403, { error: 'Farmer access required.' });
        const own = (db.requests ?? []).find(r => r.id === detailMatch[1] && r.farmerId === user.id);
        if (!own) return respond(res, 404, { error: 'Request not found.' });
        if (req.method === 'GET') {
          const offers = (db.offers ?? []).filter(o => o.requestId === own.id && o.farmerId === user.id)
            .map(o => offerView(db,o,now())).reverse();
          const assignment = (db.tripAssignments ?? []).find(a => a.requestId === own.id);
          const trip = assignment && (db.trips ?? []).find(t => t.id === assignment.tripId);
          const progress = trip ? { ...vehicleSummary(db.vehicles?.find(v=>v.id===trip.vehicleId)), vehicleId:trip.vehicleId,emptyCost:assignment.emptyCost,farmerTotal:assignment.farmerTotal,location:tracking.current(trip,now()), sequence:assignment.sequence, status:assignment.status,
            driverName:db.users.find(u => u.id === operator(trip))?.name,
            totalStops:db.tripAssignments.filter(a => a.tripId === trip.id).length,
            rideStatus:trip.status,plannedShare:trip.status==='accepted'?assignment.plannedShare:undefined,needsReplan:trip.needsReplan,startedAt:trip.startedAt,arrivedAt:assignment.arrivedAt,actualKg:assignment.actualKg,
            loadedKg:trip.loadedKg,capacityKg:trip.capacityKg,share:assignment.share,cost:trip.cost,perKg:trip.perKg,fullLoad:trip.fullLoad,loadCost:assignment.loadCost,distanceCost:assignment.distanceCost,carriedMeters:assignment.carriedMeters,
            suggestedAt:trip.status==='accepted'&&!trip.needsReplan?assignment.estimatedAt:undefined,
            suggestedDelivery:trip.status==='accepted'&&!trip.needsReplan?trip.estimatedDelivery:undefined,
            estimatedAt:trip.status==='accepted'?undefined:assignment.estimatedAt, estimatedDelivery:trip.status==='accepted'?undefined:trip.estimatedDelivery, weightKg:trip.weightKg,
            distanceMeters:trip.distanceMeters, savedMeters:trip.savedMeters } : (own.historyReceipt??null);
          // Only suggest a point this same farmer has already used. The farmer must confirm it.
          const pickupCoordinates = validateCoordinates(own.pickupCoordinates).point;
          const marketCoordinates = validateCoordinates(own.marketCoordinates).point;
          const savedMarketPin = !marketCoordinates && openPickup(own, now())
            ? db.requests.findLast(r => r.farmerId === user.id && !r.archivedAt && r.status !== 'cancelled' &&
                marketKey(r.marketName) === marketKey(own.marketName) &&
                validateCoordinates(r.marketCoordinates).valid)?.marketCoordinates
            : undefined;
          return respond(res, 200, {
            savedMarketPin,
            request: {
              ...own, pickupCoordinates, marketCoordinates,
              canReschedule: !!expiredBooking(db, own, now()),
              canCancel: own.status === 'pending' || !!unstartedBooking(db, own),
              revision: own.revision ?? 1,
              onBoard: openPickup(own, now()),
            },
            offers, progress, proposals: visibleBids(db, own, now()),
          });
        }
        const input = await bodyJson(req);
        if (!Number.isSafeInteger(input?.revision) || input.revision < 1)
          return respond(res, 400, { error: 'A valid request revision is required.', fields: { revision: 'Revision must be a positive integer.' } });
        let clean;
        if (req.method === 'PATCH') {
          const validation = validateTransportRequest(input, now());
          if (Object.keys(validation.fields).length)
            return respond(res, 400, { error: 'Check the request fields.', fields: validation.fields });
          clean = validation.clean;
        }
        const outcome = await ops.commit(data => {
          if (!data.sessions.some(s=>s.tokenHash===tokenDigest(token)&&s.userId===user.id&&Date.parse(s.expiresAt)>now()))
            return {status:401,error:'Session expired.'};
          const current = (data.requests ?? []).find(r => r.id === detailMatch[1] && r.farmerId === user.id);
          if (!current) return { status:404,error:'Request not found.' };
          if ((current.revision??1)!==input.revision || current.archivedAt)
            return {status:409,error:'Request changed. Refresh details.'};
          const stamp=new Date(now()).toISOString();
          if(detailMatch[2]==='/pins'){
            if(strict && !verified(data,data.users.find(u=>u.id===user.id)))return {status:403,error:'Verify your account first.'};
            const problem=completePins(data,current,input,now());
            if(problem)return problem;
          }else if(detailMatch[2]==='/archive'){
            if(!['cancelled','delivered'].includes(current.status))
              return {status:409,error:'Only cancelled or delivered requests can be removed from history.'};
            current.archivedAt=stamp;
          }else if (req.method==='PATCH'){
            const expired=expiredBooking(data,current,now());
            if(expired){
              releaseExpired(data,current,expired);
              if(data.trips.some(t=>t.id===expired.id))ops.notifyTrip(data,expired.id,'Route changed');
              for(const recipient of new Set([expired.driverId,operator(expired)])) ops.announce(data,recipient,'Pickup rescheduled',current.productName+' · '+current.quantityKg+' kg',{screen:'trips',requestId:current.id});
            }
            if(current.status!=='pending')
              return {status:409,error:'Only pending or expired unstarted bookings can be edited.'};
            Object.assign(current,clean);
          }else{
            const trip=unstartedBooking(data,current);
            if(current.status!=='pending'&&!trip)
              return {status:409,error:'The ride has already started or the pickup is closed.'};
            const notify=new Set();
            if(trip){notify.add(operator(trip));notify.add(trip.driverId);releaseExpired(data,current,trip,'withdrawn');}
            for(const o of data.offers??[]){
              if(o.requestId===current.id&&o.status==='proposed'){
                if(o.requestRevision===current.revision)notify.add(o.driverId);
                o.status='withdrawn';o.updatedAt=stamp;
              }
            }
            for(const b of data.proposals??[])if(b.requestId===current.id&&b.status==='pending'){
              if(b.revision===current.revision)notify.add(b.driverId);
              b.status='withdrawn';
            }
            current.status='cancelled';
            for(const driverId of notify)ops.announce(data,driverId,'Pickup cancelled',current.productName+' · '+current.quantityKg+' kg',{screen:'trips',requestId:current.id});
            if(trip&&data.trips.some(t=>t.id===trip.id))ops.notifyTrip(data,trip.id,'Route changed');
          }
          current.revision = (current.revision ?? 1) + 1;
          current.updatedAt = stamp;
          const repaired=detailMatch[2]==='/pins';
          if(req.method==='PATCH'||repaired||current.status==='cancelled')
            publishPickup(data,current,now(),ops.announce,repaired);
          return { status:200,request:current };
        });
        return outcome.status === 200 ? respond(res, 200, { request: outcome.request })
          : respond(res, outcome.status, { error: outcome.error });
      }
      if ((path === '/api/driver/overview' && req.method === 'GET') ||
          (path === '/api/driver/vehicles' && ['GET','POST'].includes(req.method))) {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res,401,{error:'Authentication required.'});
        const db = await store.read();
        const session = db.sessions.find(s=>s.tokenHash===tokenDigest(token)&&Date.parse(s.expiresAt)>now());
        const user = session && db.users.find(u=>u.id===session.userId);
        if (!user) return respond(res,401,{error:'Session expired.'});
        if (user.role !== 'driver') return respond(res,403,{error:'Driver access required.'});
        if (req.method === 'GET') {
          const vehicles=(db.vehicles??[]).filter(v=>v.driverId===user.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
          if (path.endsWith('overview')) return respond(res,200,{
            user:publicUser(user),summary:{totalVehicles:vehicles.length},
            vehicles:vehicles.map(v=>({...v,approved:verified(db,user,v.id)}))
          });
          return respond(res,200,{vehicles});
        }
        const data=await bodyJson(req);
        const {fields,clean}=validateVehicle(data);
        if (Object.keys(fields).length) return respond(res,400,{error:'Check the vehicle fields.',fields});
        const result=await store.transaction(db2=>{
          if(!db2.users.some(u=>u.id===user.id&&u.role==='driver')||!db2.sessions.some(s=>s.userId===user.id&&s.tokenHash===tokenDigest(token)&&Date.parse(s.expiresAt)>now()))return {value: false};
          db2.vehicles??=[];
          if(db2.vehicles.some(v=>v.registrationPlate===clean.registrationPlate)) return {value:null};
          const vehicle=createVehicle(clean,user.id,now());
          db2.vehicles.push(vehicle);
          return {write:true,value:vehicle};
        });
        if(result===false)return respond(res,401,{error:'Session expired.'});
        return result ? respond(res,201,{vehicle:result}) : respond(res,409,{error:'Vehicle registration plate already exists.'});
      }

      const driverVehicleRoute = /^\/api\/driver\/vehicles\/([0-9a-f-]{36})\/(availability|eligibility)$/.exec(path);
      if ((path === '/api/driver/availability' && req.method === 'GET') ||
          (driverVehicleRoute && ((driverVehicleRoute[2] === 'availability' && req.method === 'POST') ||
            (driverVehicleRoute[2] === 'eligibility' && req.method === 'GET')))) {
        const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
        if (!token) return respond(res,401,{error:'Authentication required.'});
        const db = await store.read();
        const session=db.sessions.find(s=>s.tokenHash===tokenDigest(token)&&Date.parse(s.expiresAt)>now());
        const user=session&&db.users.find(u=>u.id===session.userId);
        if (!user) return respond(res,401,{error:'Session expired.'});
        if (user.role!=='driver') return respond(res,403,{error:'Driver access required.'});
        if (!driverVehicleRoute) {
          return respond(res,200,{availability:(db.availability??[]).filter(a=>a.driverId===user.id)});
        }
        const vehicle=(db.vehicles??[]).find(v=>v.id===driverVehicleRoute[1]&&v.driverId===user.id);
        if (!vehicle) return respond(res,404,{error:'Vehicle not found.'});
        if (driverVehicleRoute[2]==='eligibility') {
          const {fields,clean}=validateEligibilityQuery(new URL(req.url,'http://localhost').searchParams);
          if (Object.keys(fields).length) return respond(res,400,{error:'Check eligibility fields.',fields});
          const declaration=(db.availability??[]).find(a=>a.vehicleId===vehicle.id&&a.date===clean.date);
          return respond(res,200,{vehicleId:vehicle.id,...previewVehicleEligibility(vehicle,declaration,clean,now())});
        }
        const input=await bodyJson(req);
        const {fields,clean}=validateAvailability(input,now());
        if (Object.keys(fields).length) return respond(res,400,{error:'Check availability fields.',fields});
        const saved=await store.transaction(data=>{
          if(!data.sessions.some(s=>s.userId===user.id&&s.tokenHash===tokenDigest(token)&&Date.parse(s.expiresAt)>now()))return {value:'expired'};
          const owned=(data.vehicles??[]).some(v=>v.id===vehicle.id&&v.driverId===user.id);
          if (!owned) return {value:null};
          if (occupied(data, vehicle, clean.date)) return {value:'booked'};
          data.availability??=[];
          const existing=data.availability.find(a=>a.vehicleId===vehicle.id&&a.date===clean.date);
          const declaration={vehicleId:vehicle.id,driverId:user.id,...clean,updatedAt:new Date(now()).toISOString()};
          if (existing) Object.assign(existing,declaration);
          else data.availability.push(declaration);
          return {write:true,value:declaration};
        });
        if(saved==='expired')return respond(res,401,{error:'Session expired.'});
        if (saved === 'booked') return respond(res,409,{error:'Finish the booked trip before changing this shift.'});
        return saved ? respond(res,200,{availability:saved}) : respond(res,404,{error:'Vehicle not found.'});
      }
      return respond(res, 404, { error: 'Not found.' });
    } catch (error) {
      if (error.status === 400 || error.status === 413) return respond(res, error.status, { error: error.message });
      console.error('API failure:', error);
      return respond(res, 503, { error: 'Service temporarily unavailable.' });
    }
  });
}
