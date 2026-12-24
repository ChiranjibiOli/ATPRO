# ATPRO • pickup to market

## Page plan and acceptance criteria

- **Welcome and sign-in.** Launch Farmer, Driver and Admin as separate applications. Bind each sign-in to that app’s fixed account type and check the stored account on the server before issuing a session. Give every child page an arrow and the same Android back action.
- **Create account.** Open registration directly from the Farmer or Driver app. Confirm the password, handle duplicate email, and return to a clean sign-in form. Only the server operator can create an admin.
- **Farmer.** Create or edit produce, weight, handling, date and journey limit. Use named pickup and market locations. Show what drivers will see. Keep an address-only path when a map service is unavailable. Review matches and a shared route estimate before inviting a specific vehicle. Show current offers and assignment progress.
- **Driver.** Browse future pending produce by public pickup name, product, kg, time and market. Manage vehicles and shifts. Review direct offers and the optimized itinerary before accepting. See the actual sequence and record each collection, then delivery. No driver may book a listing without an invitation.
- **Admin.** Provide an authenticated read-only overview of persisted activity with searchable farmer requests and their status. No password, session token or raw coordinate fields in board data.
- **Dispatch.** Build a directed road matrix for invited loads on one vehicle to one market on one Nepal date. Respect payload, handling, pickup and shift windows, and maximum transit. Compare both orientations in open-route Clarke–Wright, then improve feasible sequences with fixed-endpoint 2-opt. Revalidate the reviewed plan before an atomic write. Leave excess requests pending.
- **Verify.** Cover wrong roles, stale edits, concurrent decisions, missing pins, unreachable roads, ordered pickups, final status, type checking and Android bundling. Keep limitations and a repeatable local walkthrough below.

## Implemented flow

Each app has a separate Expo entry point, icon, native package and set of screens. The shared AppShell handles navigation and session restoration. Farmer and Driver can create only their own account types. Admin opens directly to staff sign-in and has no registration module. The operator creates admin accounts locally. Each app sends its fixed role on sign-in and checks the role again before accepting a saved session. API authorization comes from the stored user record. Older combined-app tokens are ignored. The profile icon opens sign-out.

The mobile UI uses named public meeting places. Find on map looks up a name only when tapped. Use my location requests a foreground fix and derives an area name. Check the pin in OpenStreetMap before saving. Editing the name clears an existing pin. The app allows text-only requests while location services are unavailable. Add pins to the request and driver shift before requesting a route. Map and routing providers can receive location data. No background tracking is used.

| Page or action | API | Rules |
| --- | --- | --- |
| New pickup | POST /api/farmer/requests | Owner comes from the session. The mobile confirmation discloses publication of place names. |
| Driver board | GET /api/driver/requests | Future pending loads. Legacy pickup names remain private until explicitly published. No farmer identity or raw pins. |
| Operations | GET /api/admin/requests | Admin only. All request statuses, farmer name, place names and real counts. |
| Farmer detail | GET /api/farmer/requests/:id | Own invitations, driver after assignment, pickup position and progress. |
| Send invitation | POST /api/farmer/requests/:id/offers | One vehicle per invitation. Expiry is 30 minutes. Request edits or changed shifts invalidate the proposal. |
| Review | POST /api/driver/offers/:id/route | Only the invited driver can generate a review. No reservation at this point. |
| Accept | POST /api/driver/plans/:id/accept | Recheck session, owner, offers, revisions, availability, route and booking conflicts in one transaction. |
| Trips | GET /api/driver/trips or /api/driver/trips/:id | Ordered assignments only for this driver. Exact map pins and farmer name are removed from the response on completion. |
| Collect | POST /api/driver/trips/:id/pickups/:requestId/confirm | Only the next outstanding stop is allowed. |
| Deliver | POST /api/driver/trips/:id/deliver | Requires every pickup. Updates the requests and trip together. |

Boards refresh on entry, by pull-to-refresh, when returning to the foreground, and every 15 seconds while open. Search filters loaded rows. There is no background push notification service.

## Route calculation

The farmer's shared preview models pending requests, including farmers who have yet to invite the same vehicle. The driver's review uses only unexpired invitations for that vehicle, market, Nepal date and handling class. The selected invitation anchors the route. At most 23 pickup points are considered per matrix, plus the start and destination. Matching requires the same normalized market name and market pins within 0.0001 degrees on each axis.

The API evaluates directed road distances. For each pair of partial routes, Clarke–Wright compares both concatenation directions and orientations against their separate distances. A merge requires positive savings, capacity in integer grams, a one-hour pickup window, the declared shift and each load's maximum transit time. Fixed-endpoint 2-opt reverses an interior segment only when the resulting complete directed path is feasible and shorter. These heuristics do not guarantee a global optimum.

The review shows estimated pickup times, driving and waiting minutes, the final market arrival and distance saved against separate driver-to-pickup-to-market trips. The 2-opt value measures only the additional improvement after merging. A value of zero can be correct. OSRM failures produce a retryable error. Route calculations never substitute invented road distances.

Review IDs expire after five minutes or earlier if any selected invitation expires. The server retains up to 100 pending reviews in memory. Restarting discards unaccepted reviews. Acceptance uses the saved matrix and order, repeats timing checks, and commits the trip and assignments atomically. A driver or vehicle can have one active trip on that date. Unselected loads stay pending. The legacy single-offer accept API is retained for older clients.

## Scope and verification

The board and admin dashboard are read-only. Vehicle approval, volume constraints, crop-specific odor compatibility, traffic, loading delays, cost sharing and billing remain outside this version. A saved optional vehicle volume is informational. The app opens map pins externally. It does not offer embedded turn-by-turn navigation.

The API suite includes one complete two-farmer trip, competing confirmations, stale requests, incompatible roles, failed routing, pickup order and delivery. Mobile tests cover registration validation, client contracts, pin changes, search, Nepal date rollover and session failures. For the device check, test Android Back and the top arrow from sign-in, registration, details and edit. Deny location once, post by name only, then allow foreground access and check a pin. Confirm that losing connectivity shows a retry path.
