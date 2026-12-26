import assert from 'node:assert/strict';
import test from 'node:test';
import { board, createPlanner } from '../src/dispatch.js';
import { transitionTrip } from '../src/trip-lifecycle.js';
import { optimizedFarmerPreview } from '../src/optimized-preview.js';
import { previewRequestMatches } from '../src/matching.js';
import { validateTransportRequest } from '../src/requests.js';
import { offerReadiness, proposedOffer, transitionOffer } from '../src/offers.js';

const date = '2030-05-10';
const pickupAt = date + 'T03:15:00.000Z'; // Nepal 09:00
const now = Date.parse(pickupAt);
const point = (latitude) => ({ latitude, longitude: 85.33 });
const load = (id, quantityKg, extra = {}) => ({
  id,
  farmerId: 'farmer-' + id,
  status: 'pending',
  revision: 1,
  pickupAt,
  quantityKg,
  pickupAddress: 'Village ' + id,
  marketName: 'Kalimati',
  productName: 'Tomatoes',
  category: 'vegetable',
  handling: 'standard',
  maxTransitHours: 3,
  publishPickup: true,
  openMatching: true,
  pickupCoordinates: point(27.66),
  marketCoordinates: point(27.69),
  ...extra,
});
function fixture(...requests) {
  const vehicles = ['driver', 'other'].map((driverId) => ({
    id: 'truck-' + driverId,
    driverId,
    maximumWeightKg: 500,
    vehicleType: 'truck',
    bodyType: 'covered',
    registrationPlate: 'BA ' + driverId,
    status: 'registered',
  }));
  const availability = vehicles.map((v) => ({
    driverId: v.driverId,
    vehicleId: v.id,
    date,
    startTime: '08:00',
    endTime: '15:00',
    startCoordinates: point(27.61),
    startAddress: 'Banepa',
  }));
  return { requests, vehicles, availability, users: [], offers: [] };
}
const matrix = (points) => {
  const m = (n) => points.map((_, i) => points.map((_, j) => (i === j ? 0 : n)));
  return { distancesMeters: m(1000), durationsSeconds: m(300) };
};
const review = (planner, db, requestId, driverId = 'driver', at = now) =>
  planner.review(db, driverId, null, at, { requestId, vehicleId: 'truck-' + driverId });

test('board remains searchable through ready time, closes after one hour and never exposes pins', async () => {
  const db = fixture(
    load('a', 200),
    load('b', 30, { pickupCoordinates: null }),
    load('c', 50, { openMatching: undefined }),
  );
  const p = createPlanner(matrix);
  const feed = board(db, false, now + 1800000, 'driver');
  assert.equal(feed.requests.length, 3);
  assert.equal(feed.requests[0].matches[0].remainingKg, 500);
  assert.match(feed.requests[1].matches[0].reason, /pin/);
  assert.match(feed.requests[2].matches[0].reason, /invitation/);
  assert.doesNotMatch(JSON.stringify(feed), /latitude|longitude|farmerId|truck-other/);
  assert.equal((await review(p, db, 'b')).status, 409);
  assert.equal((await review(p, db, 'c')).status, 409);
  assert.equal(board(db, false, now + 3600000, 'driver').requests.length, 0);
  assert.equal(board(db, true, now + 3600000).requests[0].onBoard, false);
  assert.equal((await review(p, db, 'a', 'driver', now + 56 * 60000)).status, 409);
  const last = await review(p, db, 'a', 'driver', now + 54 * 60000);
  assert.equal(last.status, 200);
  assert.equal(p.accept(db, 'driver', last.plan.planId, now + 56 * 60000).status, 409);
  assert.equal(db.trips, undefined);
});

test('two drivers can review the same public pool, only one books and overflow remains open', async () => {
  const db = fixture(load('a', 300), load('b', 200), load('c', 100), load('d', 50, { openMatching: false }));
  const p = createPlanner(matrix);
  const first = await review(p, db, 'a'),
    rival = await review(p, db, 'a', 'other');
  assert.equal(first.plan.weightKg, 500);
  assert.equal(first.plan.excludedCount, 1);
  assert.deepEqual(
    first.plan.stops.map((s) => s.id),
    ['a', 'b'],
  );
  assert.equal(p.accept(db, 'other', first.plan.planId, now).status, 409);
  assert.equal(p.accept(db, 'driver', first.plan.planId, now).status, 200);
  assert.equal(p.accept(db, 'other', rival.plan.planId, now).status, 409);
  assert.equal(db.trips.length, 1);
  assert.equal(db.tripAssignments.length, 2);
  const overflow = await review(p, db, 'c', 'other');
  assert.equal(overflow.plan.weightKg, 100);
  assert.equal((await review(p, db, 'c')).status, 409);
  assert.equal(db.requests[3].status, 'pending');
});

test('first acceptance fixes the market, keeps bookings, and reoptimizes until the first collection', async () => {
  const db = fixture(load('a', 300));
  const p = createPlanner(matrix);
  const first = await review(p, db, 'a');
  const booked = p.accept(db, 'driver', first.plan.planId, now).trip;
  const next = load('b', 150, { marketName: '  KALIMATI ' });
  db.requests.push(
    next,
    load('c', 201),
    load('d', 10, { marketName: 'Patan' }),
    load('e', 50, { marketCoordinates: point(27.75) }),
  );
  for (const id of ['c', 'd', 'e']) assert.equal((await review(p, db, id)).status, 409);
  const initial = previewRequestMatches(db, next, now).candidates[0];
  assert.equal(initial.remainingWeightKg, 200);
  assert.equal(initial.joiningTrip, true);
  const preview = await optimizedFarmerPreview(db, next, {
    now,
    vehicleId: 'truck-driver',
    matrixProvider: matrix,
  });
  assert.equal(preview.totalWeightKg, 450);
  const { plan } = await review(p, db, 'b');
  assert.equal(plan.existingCount, 1);
  assert.equal(plan.remainingKg, 50);
  assert.equal(plan.stops.find((s) => s.id === 'a').booked, true);
  const rival = await review(p, db, 'b');
  assert.equal(p.accept(db, 'driver', plan.planId, now).trip.id, booked.id);
  assert.equal(p.accept(db, 'driver', rival.plan.planId, now).status, 409);
  assert.equal(db.trips.length, 1);
  assert.equal(db.trips[0].marketName, 'Kalimati');
  assert.deepEqual(
    db.tripAssignments.map((a) => a.sequence),
    [1, 2],
  );
  db.requests.push(load('f', 50));
  const beforePickup = await review(p, db, 'f');
  assert.equal(beforePickup.plan.weightKg, 500);
  assert.equal(transitionTrip(db, booked.id, 'driver', db.tripAssignments[0].requestId, now).status,409);
  const {rideContext,launch,arrive}=await import('../src/ride.js');
  const options={revision:2,rate:25,fullLoad:1500,loadMinutes:3};
  const ctx=rideContext(db,'driver',booked.id,options,now);
  assert.equal(launch(ctx,options,await matrix(ctx.points),now).status,200);
  assert.equal(p.accept(db,'driver',beforePickup.plan.planId,now).status,409);
  const firstId=db.tripAssignments.find(a=>a.sequence===1).requestId;
  assert.equal(arrive(db,booked.id,'driver',firstId,now).status,200);
  assert.equal(transitionTrip(db,booked.id,'driver',firstId,now).status,200);
  assert.equal(p.accept(db, 'driver', beforePickup.plan.planId, now).status, 409);
  assert.equal((await review(p, db, 'f')).status, 409);
  assert.equal(db.tripAssignments.length, 2);
});

test('reject incompatible handling, mixed odor, changed consent, pin, day, deadline and stale shifts', async () => {
  const db = fixture(
    load('a', 200, { odor: 'odor_sensitive' }),
    load('b', 20, { odor: 'strong_odor' }),
    load('c', 20, { handling: 'chilled' }),
    load('d', 20, { handling: 'fragile' }),
    load('e', 20, { deliverBy: new Date(now + 11 * 60000).toISOString() }),
    load('f', 20, { pickupAt: '2030-05-11T03:15:00Z' }),
    load('g', 20, { marketCoordinates: point(27.73) }),
    load('h', 20, { marketName: 'Balaju' }),
  );
  const p = createPlanner(matrix);
  const { plan } = await review(p, db, 'a');
  assert.deepEqual(
    plan.stops.map((s) => s.id),
    ['a'],
  );
  db.requests[0].openMatching = false;
  assert.equal(p.accept(db, 'driver', plan.planId, now).status, 409);
  db.requests[0].openMatching = true;
  db.availability[0].startCoordinates = point(27.6);
  assert.equal(p.accept(db, 'driver', plan.planId, now).status, 409);
  assert.equal(db.trips, undefined);
  const { fields } = validateTransportRequest(
    { ...db.requests[0], pickupDate: date, pickupTime: '09:00', deliveryTime: '08:55', odor: 'invalid' },
    now - 3600000,
  );
  assert.ok(fields.odor && fields.deliveryTime);
});

test('a declined invitation stays out of auto matching and an explicit invitation can join an open pool', async () => {
  const db = fixture(load('a', 200), load('b', 100, { openMatching: false }), load('c', 50));
  const p = createPlanner(matrix);
  for (const r of db.requests.slice(1)) {
    const ready = offerReadiness(db, r, 'truck-driver', now);
    db.offers.push(proposedOffer(db, r, ready, matrix(ready.points), now).offer);
  }
  transitionOffer(db, db.offers[1].id, 'driver', 'decline', now);
  const { plan } = await review(p, db, 'a');
  assert.deepEqual(
    plan.stops.map((s) => s.id),
    ['a', 'b'],
  );
  assert.equal(p.accept(db, 'driver', plan.planId, now).status, 200);
  assert.deepEqual(
    db.offers.map((o) => o.status),
    ['accepted', 'declined'],
  );
});

test('four pickups give measurable savings at both stages and persist the final stop order', async () => {
  // Reproducible synthetic matrix in metres, not a live road measurement.
  const d = [
    [0, 6403, 4000, 6325, 2828, 1000],
    [6403, 0, 4123, 6083, 6708, 5831],
    [4000, 4123, 0, 2828, 2828, 4123],
    [6325, 6083, 2828, 0, 4000, 6708],
    [2828, 6708, 2828, 4000, 0, 3606],
    [1000, 5831, 4123, 6708, 3606, 0],
  ];
  const db = fixture(...['1', '2', '3', '4'].map((id) => load(id, 100)));
  const p = createPlanner(() => ({
    distancesMeters: d,
    durationsSeconds: d.map((row) => row.map((v) => v / 12)),
  }));
  const { plan } = await review(p, db, '1');
  assert.deepEqual([plan.separateMeters, plan.mergedMeters, plan.distanceMeters], [39824, 20398, 19610]);
  assert.equal(plan.savedMeters, 20214);
  assert.equal(plan.twoOptMeters, 788);
  assert.equal(p.accept(db, 'driver', plan.planId, now).status, 200);
  assert.deepEqual(
    db.tripAssignments.map((a) => a.requestId),
    ['4', '3', '2', '1'],
  );
});

test('pool search ranks all small subsets on directed roads, checks constraints and isolates road failures', async()=>{
 const {suggestPools}=await import('../src/suggestions.js');
 const db=fixture(load('a',150),load('b',150),load('c',200),load('d',400),
   load('e',10,{handling:'chilled'}),load('f',20,{marketCoordinates:point(27.74)}),
   load('g',10,{marketName:'Patan'}),load('h',20,{marketName:'Patan'}));
 const listed=board(db,false,now,'driver').requests;
 let calls=0;
 const result=await suggestPools(db,'driver',listed,now,points=>{
   calls++;
   if(points.length===4) throw Error('unreachable');
   const m=matrix(points);
   m.distancesMeters[2][1]=500;
   m.distancesMeters[2][3]=2000;
   return m;
 });
 assert.equal(calls,2);
 assert.equal(result.unavailable,1);
 assert.equal(result.routes.length,4);
 const [best]=result.routes;
 assert.equal(best.weightKg,500);
 assert.equal(best.savedMeters,2500);
 assert.equal(best.distanceMeters,3500);
 assert.ok(best.stops.map(s=>s.id).join('').includes('ba'));
 assert.deepEqual(result.routes.map(r=>r.savedMeters),[2500,1500,1000,1000]);
 assert.equal(new Set(result.routes.map(r=>r.stops.map(s=>s.id).sort().join())).size,4);
});

test('pools exclude incompatible smells, unrelated invitations, expiry and an in-progress trip',async()=>{
 const {suggestPools}=await import('../src/suggestions.js');
 const db=fixture(load('a',50,{odor:'strong_odor'}),load('b',50,{odor:'odor_sensitive'}),
   load('c',100,{openMatching:false}),load('d',80,{deliverBy:new Date(now+300000).toISOString()}));
 const run=()=>suggestPools(db,'driver',board(db,false,now,'driver').requests,now,matrix);
 assert.equal((await run()).routes.length,0);
 db.requests.push(load('e',100));
 assert.equal((await run()).routes.length,2);
 db.trips=[{id:'t',driverId:'driver',vehicleId:'truck-driver',status:'in_transit',pickupDate:date}];
 assert.deepEqual((await run()).routes,[]);
});

test('later market groups remain reachable and one large group stays within the road table limit', async()=>{
  const {suggestPools}=await import('../src/suggestions.js');
  const db=fixture(...Array.from({length:10},(_,i)=>load('a'+i,40,{marketName:'Market '+Math.floor(i/2)})));
  const run=page=>suggestPools(db,'driver',board(db,false,now,'driver').requests,now,points=>{
    assert.ok(points.length<=25);
    return matrix(points);
  },page);
  const first=await run(0),next=await run(1);
  assert.equal(first.pages,2);
  assert.equal(first.routes.length,4);
  assert.equal(next.routes.length,1);
  assert.equal(new Set([...first.routes,...next.routes].map(r=>r.marketName)).size,5);
  db.requests=Array.from({length:24},(_,i)=>load('b'+i.toString().padStart(2,'0'),220));
  const result=await run(0);
  assert.equal(result.limited,true);
  assert.ok(result.routes.some(r=>r.stops.some(s=>s.id==='b23')));
  assert.ok(result.routes.every(r=>r.weightKg===440));
});
