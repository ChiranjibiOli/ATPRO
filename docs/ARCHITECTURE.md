# ATPRO Architecture and Technical Feasibility

> **Current structure** · See the [three app projects and run commands](../README.md) and [dispatch workflow](DISPATCH.md). The combined mobile prototype and role selector described in earlier entries have been retired.


## Modules and data flow

Mobile app (Expo React Native; public screens BUILT)
  → future authenticated Node.js JSON APIs
  → future PostgreSQL transactions + audit log
  → vehicle matching/booking service
  → OSRM routing using OpenStreetMap road data
  → Clarke-Wright initial pickup order
  → constrained 2-opt improvement
  → trip proposal, explicit driver acceptance and delivery confirmation.

Only the first mobile public screens and preference store are in the current repository. No server, PostgreSQL connection or routing implementation is claimed.

## Core future database entities

- Users: id, role (Farmer/Driver/Admin), verified identifier, name, hashed password, status.
- Vehicles: driver owner, registration plate, type, body/cooling capability, maximum kg and volume, status.
- Products: category, handling requirements, perishable maximum transit constraints, compatibility flags.
- TransportRequests: farmer, product, kg, volume, origin, market, pickup/delivery time windows, state, version.
- Trips: assigned driver and vehicle, market, start location, proposed/accepted route, cost and delivery state.
- TripAssignments: trip, request, allocated quantity, pickup sequence, pickup/delivery confirmations.
- Supporting Markets, Availability, Sessions, AuditEvents, and reservation/version records.

## System invariants

1. Exactly three authenticated roles. Cooperative operators may assist farmers as a workflow, not as another privileged role.
2. A trip has exactly one destination market for the initial project version.
3. Drivers may start far from pickups, including another city. Final route objective includes real driver-to-first-farmer travel.
4. Transport requests are compatible by product type, fragility, odor, refrigeration/cover and handling.
5. Vehicle payload allocations cannot exceed available weight or volume; concurrent bookings must use database transactions.
6. Driver time window, requested market delivery time and perishability are hard constraints.
7. Driver acceptance cannot be simulated or silently assumed.
8. Pickup and delivery state transitions are explicit, authorized and audited.

## Algorithms

Priority and product classification → group same market/date → compatible vehicle eligibility → capacity allocation heuristic → road distance/time matrix → initial pickup order → hard-constraint filtering → 2-opt → driver acceptance → tracking and cost sharing.

Classic Clarke-Wright savings uses S(i,j) = d(M,i) + d(M,j) - d(i,j), for a single-depot cycle at M. ATPRO uses an open D-to-M route, so the classical savings rule needs a documented adaptation or a route insertion approach that evaluates the driver start D and end M. Never apply a depot-cycle result blindly as optimal for a different start/end.

For a fixed-endpoint route D → A → B → C → M, 2-opt selects pairs of non-adjacent edges, reverses the intermediate pickup subsequence, and accepts a strictly shorter route only if capacity, time and perishability still satisfy all constraints. D and M remain in place.

Road distance is not straight-line distance. OSRM and OSM are open source but public demos and map tiles are usage-limited. Cache matrices and handle service failure; production-scale hosting is not guaranteed free.

## Security design

Client role preference stored in AsyncStorage is public browsing state only, NOT a session or authorization. Future server validates sessions, role permissions, resource ownership, vehicle eligibility, quantity, and status transitions for every API request. Password hashing uses a reputable salt-and-work-factor scheme (Argon2id or scrypt); store mobile credentials only in platform-protected secure storage, never in the public preference key. Audit booking, approval and delivery mutations.

## Feasibility

- Technical: React Native + Expo enables Android client prototyping on an ordinary laptop with Expo Go. Backend Node.js, PostgreSQL and routing algorithms can be developed with free/open-source software.
- Financial: Development tools cost no software license fee; always-on server, hosting, bulk SMS/OTP, OSM tile usage and traffic may incur future expenses.
- Operational: Support mobile users, optional cooperative assistance for farmers unfamiliar with apps, and manual declared locations to avoid requiring live GPS. Network failures must be visible.
- Testing: create algorithm fixtures with multiple drivers, farmers, compatible/incompatible products, 500kg allocation with remaining 100kg and time-sensitive tomatoes. Compare baseline vs optimized distance and reject infeasible routes.
- Scope: single market per route, fixed-endpoint pickup sequence, no paid services for local proof of concept. Multiple destination markets and live GPS can remain future scope.

## 2026-11-06 authentication implementation plan

Add apps/api as a Node.js 22 built-in HTTP API with no paid services or framework dependency. Endpoints POST /api/auth/register, POST /api/auth/login, GET /api/auth/me, POST /api/auth/logout. Store users and SHA-256 token digests in a private JSON file for single-process local development. Use scrypt password hashing with random salts, fixed-work-factor comparisons, cryptographically random bearer tokens, generic login errors, request-size limits and basic IP rate limiting. Serialize writes and atomically replace storage file; avoid concurrent-process deployment. Use secure-store for device tokens and EXPO_PUBLIC_API_URL for backend location. Never trust local role preference as an authenticated role. Production requires PostgreSQL, HTTPS, rate limiting across instances, email verification and admin provisioning.

## 2026-11-07 RBAC and Farmer overview implementation

A new protected GET /api/farmer/overview endpoint validates an 8-hour server-issued bearer session and checks the stored user's role before reading any farmer data. It returns 401 for missing/invalid/expired sessions and 403 for a valid non-Farmer. Counts derive from persisted request records filtered by farmerId, and active trips derive from assignments to those requests; absent collections are empty. This is an early vertical slice, not a complete generic authorization framework. The React Native FarmerDashboardScreen uses the token from Expo SecureStore, loads the API on entry, shows loading/error/retry/empty/populated states, and routes expired sessions to login. Driver and Admin still see AccountScreen. Request creation and persistence are NOT implemented.

## 2026-11-08 request submission design (planned before implementation)
New Farmer requests are written into db.requests using JsonStore.transaction, keyed by authenticated farmerId, with immutable pending status and server-generated IDs/timestamps. Pickup date/time is interpreted as Asia/Kathmandu local civil time (+05:45) and stored as UTC ISO pickupAt. Each request has exactly one marketName; product category, handling and maxTransitHours are stored for later compatibility and perishability checks, not yet evaluated by a routing engine. GET /api/farmer/requests scopes by owner. The dashboard continues to use persisted request counts; mobile request form posts to API and reloads counts and list. JSON file persistence is not production multi-process safe and does not provide DB transactions across services. PostgreSQL migration remains necessary.

## 2026-11-08 implemented request API + mobile flow
POST /api/farmer/requests and GET /api/farmer/requests require server-authenticated Farmer identity, use session digest and expiry checks, and derive farmerId from stored user. Request validation is isolated in apps/api/src/requests.js. Date/time input uses Nepal UTC+05:45 to avoid server timezone dependence. Request IDs/status/createdAt are server-issued, and a JsonStore serialized transaction atomically appends the pending record. GET filters requests by farmerId; Farmer overview reads the same persisted collection. Mobile CreateRequestScreen submits the request with secure bearer session and returns to FarmerDashboardScreen, which reloads real overview and saved request records. No matching, booking, vehicle allocation or route optimization has been implemented. A submitted pending request is NOT a confirmed transport booking.

## 2026-11-09 request lifecycle extension
Request records now carry a revision counter (legacy records read as revision 1), updatedAt on edits/cancellation, and statuses pending/cancelled. Mutations run inside the JSON store's serialized transaction and require authenticated Farmer ownership, pending status and matching revision. A cancellation is a retained status transition, not a delete. These constraints must later extend to vehicle matching/assignment so assigned requests cannot be modified by racing operations. JSON persistence remains single-process development-only; PostgreSQL migration and transactional locking are required before multi-instance production.

## 2026-11-10 Driver vertical slices
The driver module now stores registered vehicles in db.vehicles (development-only JsonStore), with server-derived driverId, normalized unique registrationPlate, vehicleType, bodyType, maximumWeightKg, optional maximumVolumeM3, status 'registered', and server-generated id/createdAt. A registration does not imply eligibility, approval, matching, or a booking. GET /api/driver/overview and GET/POST /api/driver/vehicles require authenticated Driver role and return owner-scoped records. Atomic JSON transactions prevent duplicate plate registrations within one API process. Vehicle payload limits and body types are recorded for later matching; refrigeration, time windows, product compatibility, availability and route constraints are not yet enforced. DriverDashboardScreen and RegisterVehicleScreen use these APIs; no live GPS or fake trips. Important audit limitation: the repository contents API returned an older Farmer implementation despite recent commits claiming request detail/edit; this discrepancy needs reconciliation before relying on edit/cancel behavior. JSON store remains development-only.

## 2026-11-11 lifecycle restoration plan
Current HEAD lacks the Farmer request lifecycle APIs and mobile detail screen described in Nov 9 progress. Restore owner-scoped detail/edit with optimistic integer revision, then pending-only cancellation in the same JSON transaction. Legacy requests without revision are interpreted as revision 1. Editing replaces only validated input fields, retains id/farmerId/createdAt and increments revision. Cancellation changes status to cancelled and keeps audit history. Route matching must later re-check request status and revision transactionally. JSON storage remains single-process local development only; no PostgreSQL or bookings in this slice.

### 2026-11-11 lifecycle restoration implementation
Farmer request details are owner-scoped at GET /api/farmer/requests/:id. PATCH uses full validated request input and optimistic revision, while POST /api/farmer/requests/:id/cancel performs a pending-to-cancelled transition. Both mutations re-check ownership, pending status and revision inside JsonStore.transaction. The mobile details screen displays persisted values; editing reuses the existing validated request form and cancellation uses a destructive confirmation dialog. Driver registration and other modules remain unchanged. This is still a single-process JSON prototype.


## 2026-11-12 Driver availability and preliminary eligibility

The local JSON database adds availability[] records {vehicleId,driverId,date,startTime,endTime,startAddress,updatedAt}. A declaration is keyed by vehicle/date and replaced transactionally in one API process. Date and clock fields are Nepal local; validation uses explicit Nepal offset and rejects impossible dates, past end times, overnight windows and excessively distant dates. Starting address is declared text, not verified GPS or coordinates. Multiple dates can be stored per vehicle; only one window per vehicle/date in this iteration.

GET /api/driver/availability and POST /api/driver/vehicles/:id/availability are Driver-only with session and vehicle ownership checks. The preview GET /api/driver/vehicles/:id/eligibility uses vehicle maximumWeightKg, status and declared window. It is a nonbinding read-only check; no capacity reservation, approval, time-window conflict locking, market grouping, product/handling/perishability/volume, OSRM route, or trip is created. Future matching must enforce all those constraints in a transactional allocation pipeline and revalidate at driver acceptance. Existing three roles unchanged. Single-process JsonStore is not safe for production multi-instance concurrency.

## 2026-11-13 preliminary matching boundary

Matching preview is a read-only Farmer-owned query over pending requests, registered vehicles and Driver availability. It applies product handling/vehicle body compatibility, requested kg and a declared pickup time. Same-market/date grouping is a candidate-pool summary only. It does not reserve payload, allocate multi-request trips, guarantee driver presence, validate real road travel/perishability, approve a vehicle, or constitute a booking. No other Farmer's private request details or Driver personal details may be returned. Single market per eventual trip remains invariant; route starts at the Driver's actual starting location and ends at that market. All later routing and 2-opt must preserve endpoints.

### 2026-11-13 implementation notes
Read-only Farmer-owned GET /api/farmer/requests/:id/matches uses existing requests, vehicles and availability. Only registered vehicle public descriptors, eligibility flags and reasons are returned, without driver contacts or other farmers' request IDs, pickup addresses or identity. Aggregates group pending requests by normalized market and Nepal-local pickup date. Matching is intentionally not capacity allocation: the vehicle's full capacity is only compared against the individual request, not all grouped requests; perishable transit constraints, road distances, approval and driver acceptance remain unimplemented. The mobile request detail screen can refresh the result and handles empty, loading and API failure. No new DB collection.

## 2026-11-14 capacity preview architecture

Read-only first-fit-decreasing group allocator lives in apps/api/src/matching.js as previewGroupAllocation. It filters the existing same-market/Nepal-date pending group, orders indivisible requests by descending kg then ID, iterates vehicles in stable ID order and checks each request's product handling, category, registered status, declared pickup-time availability and remaining kg. Payload calculations use integer grams to avoid floating-point overfill. GET /api/farmer/requests/:id/matches now includes allocation aggregates without identities or pickup addresses. No database schema change, mutation, driver acceptance, confirmed vehicle reservation, trip or payment occurs. Multiple concurrent Farmer previews may show the same unreserved capacity: a later transactional allocation/booking must revalidate all constraints. This greedy heuristic is not optimal bin packing, and it does NOT validate pickup sequence, OSRM travel time, volume, perishability along route, vehicle approval, route feasibility or driver starting coordinates. Keep one market per trip and D → pickups → M endpoints when routing is added.


## Routing foundation added 2026-11-15
- `apps/api/src/geo.js` validates explicit numeric WGS84 latitude/longitude and formats the OSRM-required longitude,latitude order. It does **not** geocode text addresses.
- `apps/api/src/osrm.js` is a backend-only, dependency-free OSRM Table adapter: 2–25 points, HTTPS-only configured origin, 8-second default timeout, strict complete nonnegative meters/seconds matrices, failure for unreachable legs. An injectable fetch enables deterministic offline tests.
- The default OSRM public demo service is not a production guarantee or a deployed dependency; request limits, caching and an approved free endpoint must be resolved before live use.
- No existing database records contain validated coordinates yet; do not invoke the adapter with addresses or claim road distances in the Farmer allocation preview. A future authenticated coordinate persistence flow must keep Farmer pickup points private and protect Driver starting coordinates.
- Route engine must later fix the Driver starting point and destination market as distinct endpoints and evaluate travel/time/perishability constraints before Clarke-Wright and 2-opt.

## 2026-11-16 — stored routing coordinates
Optional WGS84 decimal-degree coordinate objects are captured on Farmer requests (pickupCoordinates, marketCoordinates) and Driver availability declarations (startCoordinates), always {latitude,longitude}. Existing text addresses remain required; missing coordinates are null and make requests ineligible for a future road matrix until supplied. No inference/geocoding from address strings. Authenticated Farmer/Driver ownership controls existing GET/POST/PATCH flows. The existing OSRM helper expects longitude,latitude only when constructing its request. These records are sensitive location data and must not be exposed in anonymized matching summaries. No live GPS, OSRM integration, route optimization or public sharing is implied.

### 2026-11-16 implementation update
The API now persists optional Farmer request pickupCoordinates/marketCoordinates and Driver availability startCoordinates as WGS84 decimal degrees using shared geo.js validation. The Expo forms capture both fields per point, show local and server errors, and preserve legacy address-only records as null coordinates. No geocoding, GPS permission, automatic mapping or road route is inferred. A future OSRM preview must only use validated stored points, keep driver start and one market endpoint, and must not reveal other Farmers' private coordinates. The existing JSON store remains development-only; production database migration is outstanding.


## 2026-11-17: integrated road preview backend
- apps/api/src/route-preview.js builds a deterministic single-request readiness decision from persisted request coordinates, existing matching eligibility, and Driver availability start coordinates.
- GET /api/farmer/requests/:id/route-preview authenticates Farmer and request ownership before any routing. It accepts only an optional vehicleId, never an OSRM URL or raw coordinates.
- When ready, apps/api/src/osrm.js obtains a 3x3 directed road matrix for [Driver start, own Farmer pickup, one market]. The API returns only legs 0→1 and 1→2 and their totals; it never returns the full matrix or other Farmers' private locations.
- Missing coordinates/vehicle eligibility return ready=false and reasons without upstream requests. OSRM failures return sanitized 503. In-process per-Farmer preview limiter protects the public demo from simple repeated calls; this is not a distributed rate limiter.
- This is an estimate for one Farmer request, NOT a multi-Farmer optimized trip, perishability validation, capacity reservation, acceptance or booking. The Expo UI has not yet been wired to the preview endpoint.


## 2026-11-18 native road preview integration
The Expo Farmer request details screen now invokes the previously implemented protected route-preview endpoint through a typed mobile API client. It renders either readiness reasons or directed Driver-start→own-pickup and own-pickup→market road legs, plus totals. All distances originate from the backend OSRM matrix; no mobile straight-line fallback, no location disclosure for other Farmers and no booking mutation. Existing 401 session handling and retry UI apply. This remains one-request road estimation, not Clarke-Wright, 2-opt, volume/perishability feasibility or a confirmed multi-Farmer route.


## Implemented algorithmic domain foundation (2026-11-19)
`apps/api/src/optimization.js` exports `validateRoutingProblem`, `evaluatePickupRoute`, `clarkeWrightOpenRoutes` and `improveFixedEndpointTwoOpt`. A directed road matrix indexes Driver start=0, pickup indices=1..n and one market=n+1 (max 23 pickups, 25 OSRM points). Each route is an open Driver → pickups → market path. Savings compares **two existing open routes** against a merged open route, not the classic depot cycle. A strict positive saving and a feasible merge are required; 2-opt fully recomputes asymmetric internal arcs and retains endpoints. Weight is compared in integer grams. Feasibility also checks a trusted co-loading compatibility callback, optional pickup arrival windows, per-pickup max transit duration and vehicle availability duration. No driver acceptance is assumed.
These are pure functions with no database writes, public endpoint or native UI. Before production use, an authenticated orchestrator must enforce one market/date, ownership and privacy, obtain a trusted OSRM matrix and map Nepal-local pickup/availability windows to route-relative seconds. Perishability, road times and product pairing must be enforced from persisted authoritative records; optional algorithm inputs must not be treated as a substitute for those checks. Existing JSON development store and Expo screens are unchanged.

## 2026-11-20: Multi-Farmer optimized preview orchestration
- API route GET /api/farmer/requests/:id/optimized-preview is owner-scoped, read-only and rate-limited. The route orchestrator reads JSON prototype collections (requests, vehicles, availability), selects a compatible vehicle, filters same-market/date and same destination coordinates, then fetches one directed OSRM table with Driver start, up to 23 Farmer pickups, and fixed destination market.
- It constructs a fixed-endpoint optimization problem with weight, pickup arrival windows (requested pickup instant to +60 minutes), Driver availability end, and per-request max transit hours; runs adapted Clarke-Wright and constraint-aware 2-opt. It selects the route containing the requesting Farmer and returns a sanitized aggregate, not other Farmers' pickup sequence.
- A conservative same-handling restriction avoids claiming unmodeled cross-product compatibility. No reservations, database writes, payment, GPS, background job, PostgreSQL or live-hosted service. Public OSRM service is not production SLA; respect its usage limits.
- Mobile: existing native RequestDetailScreen calls typed client and displays own pickup position, aggregate load/distance/duration and errors. Existing single-request preview is preserved.


## 2026-11-21 compatibility and allocation policy
The existing Farmer matches API uses `product-compatibility.js` for a conservative symmetric co-loading check. Only requests with the same supported handling class (standard, fragile, chilled) may share one vehicle. Vehicle-specific eligibility (covered/refrigerated/open), declared time and weight constraints remain separate. `previewGroupAllocation` tracks the first allocated request in each vehicle bin, then rejects an incompatible co-load. It is deterministic and read-only, and exposes only aggregated counts/weights. This policy is intentionally stricter than eventual crop-specific odor/fragility metadata; it does not guarantee perishability or route feasibility. No new tables or endpoints.


## 2026-11-22 — Single-request offer persistence and acceptance (prototype)
The new `apps/api/src/offers.js` domain module validates a Farmer-owned request and Driver vehicle availability, evaluates a fixed Driver-start → one pickup → one market directed OSRM route, and prepares a short-lived proposed offer. `app.js` exposes authenticated Farmer POST proposal, Driver GET offers, and Driver POST accept/decline endpoints. Offers store request revision, vehicle and Driver identity, market/date, payload, route summary and expiry in the existing serialized JSON store. Driver acceptance revalidates current state and atomically creates `trips` and `tripAssignments` and advances the request to assigned; decline leaves the request pending. Vehicle/date accepted-trip conflicts and duplicate assignments are rejected. The existing multi-Farmer optimized preview is **not** a bookable multi-pickup trip; this first acceptance vertical slice books one Farmer request only. JSON persistence is single-process and is not a production transactional database. Production deployment requires PostgreSQL row-level locks/unique constraints, durable idempotency, and audited state transitions. No new mobile screen or hosted backend is claimed.


## 2026-11-23 native offer workflow integration
Farmer RequestDetailScreen → owner-scoped matches GET → eligible vehicle selection → confirmation → POST Farmer offers → existing JSON offer persistence. Driver Dashboard → DriverOffersScreen → owner-scoped GET offers → confirmation → POST accept/decline → existing serialized JSON transaction and trip assignment. Existing backend revalidates vehicle and request on acceptance; no client-side role or capacity authority. Offer acceptance currently supports a single request per trip. No new database fields or external hosting. Production-grade cross-process transaction isolation and accepted multi-Farmer trips remain future work.


## Trip lifecycle
Driver-only pickup and delivery POSTs authenticate and mutate within JsonStore.transaction. Pickup advances ordered assignment/request/trip; delivery validates every assignment and request before completing all records. Single-process serialization only; no production cross-process isolation. No new collections.
