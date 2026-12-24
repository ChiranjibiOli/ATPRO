# Mobile Code Flow Manual

> **Current structure** · See the [three app projects and run commands](../README.md) and [dispatch workflow](DISPATCH.md). The combined mobile prototype and role selector described in earlier entries have been retired.


1. Expo loads apps/mobile/App.tsx through expo/AppEntry.js.
2. App initializes home screen, no selected browsing role and loading state.
3. createRolePreferenceStore(AsyncStorage) reads atpro.public.role.v1; isRoleId validates exactly farmer, driver or admin. Missing/corrupt value means no selection.
4. HomeScreen explains the transport workflow and its Explore user roles action calls App.setScreen('roles').
5. RolesScreen maps ROLE_DEFINITIONS into accessible touch selectors. A tap invokes chooseRole from App.
6. App updates the visible selected role immediately, serializes an AsyncStorage write, and renders the relevant responsibilities.
7. If persistence fails, show a warning while keeping the selection for the current app session. No backend request or account creation occurs.
8. Clear role preference resets the UI and calls removeItem; Back to home changes the screen without creating any account.
9. HomeScreen displays the currently selected role as an optional browsing interest.

Tests in apps/mobile/tests/roles.test.mjs verify exact role definitions, valid/invalid IDs, storage default, save, replace, reload, clear and storage errors. Run npm test from apps/mobile using Node 22+. For native UI verification, install dependencies, start Metro and scan Expo Go QR on Android.

SECURITY: role preference is not a permission. Actual Farmer/Driver/Admin screens and data access will require secure server-backed authentication, ownership checks and authorization in later iterations.

## 2026-11-06 authentication code flow

App.tsx exposes Create account and Sign in. AuthScreen.tsx handles Farmer/Driver registration with name/email/password/confirmation, or login with email/password. It validates locally and calls src/auth/client.ts with EXPO_PUBLIC_API_URL. POST /api/auth/register validates again, hashes password using salted scrypt, saves user in serialized atomic JSON storage. POST /api/auth/login validates hash, issues 256-bit bearer token, stores SHA-256 token digest and expiry. App saves token in expo-secure-store and GET /api/auth/me restores server-confirmed identity after restart. AccountScreen displays identity and POST /api/auth/logout revokes session then clears secure token. API router: apps/api/src/app.js; crypto: auth.js; storage: store.js; local launcher: server.js. apps/api/tests/auth.test.js covers registration, duplicates, invalid Admin, hashing, bad login, session and logout.

## 2026-11-07 Farmer dashboard

After login or session restore, App uses the authenticated user's server-supplied role. Farmer opens FarmerDashboardScreen; Driver/Admin remain in AccountScreen. FarmerDashboardScreen calls GET /api/farmer/overview with the bearer token. Server checks the session and role, then counts only requests owned by that Farmer and trips assigned to their requests. 401 clears the mobile token and navigates to login; 403/network failures show an error and retry control; zero records display an honest empty state. Logout uses the existing API session revocation flow.

## 2026-11-08 Farmer request flow
1. Authenticated Farmer dashboard calls GET /api/farmer/overview and GET /api/farmer/requests with its secure token; backend filters by authenticated user.
2. Create transport request opens CreateRequestScreen; required product, category, handling, weight, pickup address, destination market, Nepal pickup date/time and max transit hours are entered. No fourth role or driver assignment.
3. Form performs basic client checks, then POST /api/farmer/requests with bearer token. Backend rechecks session and Farmer role; validates all fields and future pickup time in Nepal local time; discards any injected farmerId/status.
4. JsonStore.transaction appends server-generated pending request to db.requests, returning 201 with saved record. Validation failure returns 400 fields; 401 logs out expired session, 403 rejects non-Farmer, network failure retains form input.
5. Success returns to Farmer dashboard. New mount fetches real counts and persisted requests; cancellation returns without saving. No driver is automatically assigned or accepted.
6. API integration tests cover Nepal date parsing, invalid fields, unauthorized and Driver access, cross-Farmer isolation, injected owner/status ignored, persisted record and dashboard count update.

## 2026-11-09 Farmer request detail/edit/cancel
FarmerDashboardScreen lists owner-scoped requests and passes selected ID to App, which opens RequestDetailScreen. GET /api/farmer/requests/:id retrieves full details and current revision after token/role/ownership checks. Edit opens CreateRequestScreen with the request's values, converts pickupAt to Nepal civil date/time, and sends PATCH with complete validated fields plus revision. The API checks pending status and revision inside the JSON transaction and returns 409 if stale. Cancellation requires a separate confirmation and POST /api/farmer/requests/:id/cancel with revision; it sets status cancelled and retains the record. Returning to dashboard reloads real request counts and statuses. Only pending requests expose edit/cancel actions. Errors remain visible and no records are silently deleted.

## 2026-11-10 Driver module
Authenticated Driver account routes to DriverDashboardScreen. The screen calls GET /api/driver/overview with SecureStore bearer token, shows own vehicle count/list, empty/error/loading and retry. Register vehicle opens RegisterVehicleScreen, validates fields on POST /api/driver/vehicles; API derives driverId from session, validates enums/capacity, checks plate uniqueness in serialized JSON transaction and persists status 'registered'. Success returns to dashboard and refetches. Cancel returns without a write. 401 clears session; 403 is an error. No automatic approval, matching or trip creation.

## 2026-11-11 restored request lifecycle
Dashboard displays owner-scoped list; selecting a request sets the active ID and opens RequestDetailScreen. GET detail fetches authoritative request, revision and status. Edit opens CreateRequestScreen in prefilled mode with Nepal civil date/time derived from UTC pickupAt. PATCH includes expected revision and full validated form. Success returns to dashboard and reloads counts and list; 409 is shown as conflict. Cancel on detail first shows a destructive confirmation; POST cancellation with revision returns to refreshed dashboard, or reloads details on conflict. GET and all mutations require server-issued Farmer session and ownership. The mobile role preference is never used for authorization.


## Driver availability and eligibility code flow (2026-11-12)
1. Authenticated Driver dashboard opens DriverAvailabilityScreen from App.tsx.
2. Screen calls GET /api/driver/overview and GET /api/driver/availability with bearer token; Driver guard and ownership restrict results.
3. Driver selects owned vehicle, enters Nepal-local date, same-day time window and starting address. POST /api/driver/vehicles/:id/availability validates input, rechecks ownership and transactionally inserts or replaces one vehicle/date record.
4. Screen reloads saved declarations. No GPS or trip is created.
5. Driver enters proposed pickup date/time and kg. GET /api/driver/vehicles/:id/eligibility validates query and checks vehicle registered status, max payload, future pickup instant and matching availability window (inclusive start, exclusive end).
6. Screen displays eligible/reasons and explicitly states checks NOT performed. Matching and allocation will later revalidate compatibility, market, perishability, vehicle approval, available volume and trip conflicts.

## 2026-11-13 Farmer matching preview flow
RequestDetailScreen's 'Preview compatible vehicles and market group' action calls farmerRequestMatches(token,id), a GET /api/farmer/requests/:id/matches. Server checks bearer session, Farmer role, owner and pending state, then previewRequestMatches() derives Nepal-local date/time from saved pickupAt, compares declared Driver availability and vehicle weight/body compatibility, and aggregates same-market/date pending requests. Client renders eligible/ineligible vehicles and reasons plus aggregate group count and kg, or empty/error/retry. No mutations, trips or reservations occur.

## 2026-11-14 capacity allocation code flow

Farmer opens pending request detail and presses Preview. RequestDetailScreen invokes farmerRequestMatches(token,id) from apps/mobile/src/auth/client.ts. API verifies bearer session, Farmer role, ownership and pending status; previewRequestMatches groups requests by normalized market and Nepal date. previewGroupAllocation reads that group and eligible vehicles, sorts by descending weight, checks each request's handling/body type, time-window availability and remaining integer-gram payload, and returns aggregate assigned/unassigned kg and per-vehicle remaining kg. API does not write to JsonStore. Mobile renders provisional totals, no booking action. Tests live in apps/api/tests/allocation.test.js. No OSRM, route ordering, perishability feasibility, confirmed driver offer or real capacity reservation.

## 2026-11-16 coordinate capture flow
Farmer create/edit form -> optional paired decimal latitude/longitude -> POST/PATCH /api/farmer/requests -> validateTransportRequest -> optionalCoordinates -> JSON request record (pickupCoordinates, marketCoordinates) -> owner-scoped detail/list. PATCH still requires pending status and current revision. Driver availability form -> optional starting coordinates -> POST /api/driver/vehicles/:id/availability -> Driver role/vehicle ownership -> validateAvailability -> optionalCoordinates -> JSON availability record. Both flows allow null for address-only legacy entries and reject malformed/partial coordinates; they do not call OSRM, share private pickup coordinates or create a trip.

## 2026-11-20 Shared route preview code flow
Farmer RequestDetailScreen -> authenticated farmerOptimizedPreview() -> GET /api/farmer/requests/:id/optimized-preview -> token, role, owner, pending and query checks -> optimizedFarmerPreview -> eligible vehicle + declared start -> same market/date/coordinate candidate pool -> directed OSRM matrix -> clarkeWrightOpenRoutes -> select route containing requesting Farmer -> improveFixedEndpointTwoOpt -> sanitized aggregate (no other Farmer location/ID/order) -> Farmer UI. All read-only. No trip creation or capacity reservation.


## 2026-11-22 Driver offer API flow (backend only)
1. Farmer POST /api/farmer/requests/:id/offers with only vehicleId. Authenticate session, require Farmer role and own pending request; validate vehicle registration, capacity, handling, Driver date/time and stored three coordinates.
2. Server calls directed OSRM matrix for Driver start → Farmer pickup → one market. Evaluate a one-pickup route with fixed endpoints, pickup window, Driver availability and max transit time. Return 409 if infeasible, 503 if road service fails.
3. Serialized JSON transaction rechecks request revision and eligibility, rejects a duplicate active proposal, stores 30-minute proposed offer. No capacity reservation yet.
4. Driver GET /api/driver/offers lists only their offers, with empty array if none. Driver POST /api/driver/offers/:id/decline marks proposal declined; accept runs in a serialized transaction and rechecks expiry, ownership, request revision, eligibility and vehicle/date conflict. Acceptance writes trip, tripAssignment and request assigned status atomically; repeated acceptance returns 409.
5. Native Farmer/Driver offer screens, multi-Farmer trip confirmation, pickup/delivery and cost sharing are not implemented. A live multi-Farmer preview is not a bookable offer.


## 2026-11-23 offer UI code flow
Farmer: RequestDetailScreen → farmerRequestMatches(token,id) → choose eligible vehicle → Alert confirmation → createFarmerOffer(token,id,vehicleId) → POST /api/farmer/requests/:id/offers → server ownership, eligibility, route checks → JSON offer → status/expiry displayed. Driver: Dashboard → DriverOffersScreen → driverOffers(token) → GET /api/driver/offers → choose pending unexpired offer → Alert confirmation → decideDriverOffer(token,id,accept|decline) → server ownership, revision and conflict checks → accepted trip/assignment or declined offer → refresh. No mobile action bypasses server authorization.
