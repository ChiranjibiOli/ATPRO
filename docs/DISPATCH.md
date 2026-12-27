# How ATPRO pools produce and plans a route

[Current app walkthrough, fare calculation and account verification](RIDES.md)

## Find a missing post

Open **Driver → Home → Pickups**, open **Filters** and tap **Clear filters**. A post can be visible before the driver registers a truck. **Vehicle matches** narrows the list to vehicles that pass the initial checks. **Inbox** shows only invitations sent to the driver's vehicles. **Trips** shows booked work. The board refreshes on entry, on foregrounding, by pull-to-refresh and every 20 seconds while active.

On the API laptop, run the read-only check in the same environment as the running API.

```bash
cd ~/ATPRO/apps/api
npm run check-pickups
```

| What you see | What to do |
| --- | --- |
| No matching row on the laptop | Verify that Farmer saved the request. Both phones must use the same API URL, server process and data file. Check the current laptop Wi-Fi address in the shared mobile .env and restart Expo after changing it. |
| Visible · invite only | The mobile board hides this pickup from drivers without an invitation. Only an invited vehicle can book it. In Farmer, invite that vehicle or use Edit pickup → Open matching and save. Older posts retain their original permissions. |
| Visible · add both pins | In Driver, open the load and choose **Send offer and request pins**. In Farmer, open the same pickup and choose **Save map pins** after confirming the missing locations. |
| Visible · review offers | Open **Pickups**, select the load and tap **Offer pickup**. The farmer approves or declines the proposal. |
| Visible · open matching | Check the driver board for eligibility feedback under each vehicle. Set a shift and pin a starting place in Schedule. |
| Closed | Edit the date or window in Farmer. Check the optional market deadline. All times use Nepal time. |
| Assigned or in transit | The assigned driver sees the route in Trips. It has left the open board. |
| Cancelled or delivered | Check Farmer history or Admin operations. This load is no longer available. |

**Any time** stays open for the chosen Nepal day. **Set hours** closes at the selected end time. **1 hour** keeps the earlier behavior, so a 09:00 start closes at 10:00. An earlier market deadline, cancellation or booking closes the listing. Road checks can rule out an arrival before the listing expires.

Auto and manual review report the timing constraint that failed. If market arrival would be 09:15 and the shift ends at 09:10, allow at least five more minutes or use a closer starting point. Separate dates, destination pins, handling conflicts and remaining load capacity are checked before routing.

## Combine pickups with a missing pin

A saved place name can be missing its map coordinates. Driver can send a conditional offer for a public pickup that allows offers or open matching. The driver needs a pinned shift and a suitable vehicle. The farmer gets an alert and can decline immediately.

1. Open **Driver → Home → Auto**. **Waiting for pins** shows a possible load at the truck's current capacity. Tap the pickup that needs a pin, then **Send offer and request pins**. You can also open the post under **Pickups**. Use **Filters → Clear filters** to include distant pickups and those with unknown distance.
2. In **Farmer**, open the pickup from Home or Alerts. Tap **Find on map**, **Pick on map**, or **Use my location** at the pickup place. If the market is missing, the farmer can reuse a pin from their own earlier request for that market. Confirm the unloading point before saving.
3. Tap **Save map pins**. This preserves pending offers for that post. Editing other details invalidates them. A conditional offer reserves zero kg. Each pickup in **Review offers** still needs separate approval.
4. Open **Driver → Home → Auto** again or let the board refresh. Once all pins are present, ATPRO checks road times and savings. After approval, open **Trips → View booking** and check both stops before starting the ride.

For example, 150 kg from Kapan and 145 kg from Sukedhara to Kalimati use **295 of 700 kg**, leaving **405 kg**. Two farmers each cover half of the NPR 4,050 unused space. The shares are **NPR 3,525** and **NPR 3,475**. If one farmer owns both posts, that farmer pays NPR 7,000 in total. Only a confirmed booking reserves space.

[Capacity preview](screens/pending-pool.png) · [Offer from Driver](screens/send-pins.png) · [Repair in Farmer](screens/repair-pins.png) · [Shared route](screens/pooled-pickups.png)

These phone-width examples use sample accounts, simulated coordinates and a test road matrix. Actual order, travel time and distance depend on the saved points and road data.

`POST /api/farmer/requests/:id/pins` accepts the owner's current revision and only the missing coordinates. It never changes the names, quantities, existing pins or permissions. `POST /api/driver/pools` returns possible weight combinations in `pendingLoads`. For each eligible unpinned load it adds compatible pickups in board priority order, up to the payload and stop limits. This estimate has no itinerary or ETA. The server checks the full road plan again when the farmer accepts. If either pickup expires or no feasible route exists, previously booked stops remain intact.

## Try the complete flow

1. In Driver, register a covered 500 kg truck. Under Schedule, save tomorrow from 08:30 to 17:00 with a pinned start in Banepa.
2. In Farmer, post 300 kg of tomatoes from Bhaktapur to Kalimati Market, ready at 09:00 tomorrow. Choose standard handling, neutral odor and Open matching. Pin both places. Check Pickup details for board status.
3. Open **Driver → Home → Pickups**, select Tomatoes and tap **Review route**. Accept the tomato pickup. The trip has 200 kg free. Wait before starting.
4. From a second Farmer account post 200 kg of carrots from Madhyapur Thimi, same handling, date, market name and market pin. The driver can now select **Review updated trip** and **Update trip**. The original stop stays booked. Both farmers see the revised stop order. Suggested pickup times appear on booking. Live arrival estimates begin at departure. Admin sees one active trip.
5. Post another 100 kg. It stays pending for another vehicle. On the trip day, select **Start trip** during the shift once the first pickup time arrives. Confirm arrival and loaded kg at each stop, then delivery. Check both farmers and Admin for Delivered.

If both loads exist before the first review, open **Home → Auto → Review shared route**. A single pickup review only adds that load to the existing bookings. Each farmer using **Choose driver** must invite that vehicle. [Direct requests](BOOKING.md) are exclusive until resolved or the pickup window closes.

## Compare shared routes

**Home → Choose pickups** lets the driver select a vehicle and one or more posts. **Check route** previews all selected posts with prior bookings. One pickup uses the direct start → pickup → market path. Multiple pickups use the savings and 2-opt steps below. If a chosen post becomes unavailable, the driver must review the selection again. A pickup awaiting farmer approval stays outside a confirmed plan until approved.

**Home → Auto** compares combinations for the signed-in driver. It refreshes every 20 seconds while open and when the app returns to the foreground. **Add pickups** on an accepted trip limits the results to that trip. A new combination is a suggestion. Refreshing cannot accept an invitation, approve an offer, change a booking or redirect a ride.

| Screen | Driver action | Farmer action |
| --- | --- | --- |
| ![New pickup alert](screens/live-banner.png) | ![Mix of ready and approval-required pickups](screens/offer-combination.png) | ![Approve this vehicle](screens/choose-offer.png) |

1. Post the first load using **Open matching**. Post a compatible second load using **Review offers** from the same account or another farmer. Both must have a public pickup pin, a common market pin, matching Nepal date and compatible handling.
2. A driver with a suitable vehicle and pinned shift can see both in one estimate. The driver can offer to carry the second load. For several offers, ATPRO sends each separately. No space is reserved while waiting. The farmer opens **Alerts → Pickup offer** and chooses **Accept offer** or **Decline**.
3. The server checks availability and road timing again on each approval. If a farmer approves first, that stop becomes a booking. The driver can add the open load with **Review updated trip → Update trip**. If the open load was booked first, approval adds the second stop to it if it still fits. If two drivers race, only the first valid booking wins.
4. Use the arrows to compare routes. **Most km saved** compares with a separate drive for each pickup. **Shortest first** compares total road kilometres. The arrows and filters change the preview only. Drivers can hold a control for help. Open [How this route fits](screens/route-checks.png) for the road and time breakdown.

The Driver app sends { includeSolo: true } to include direct routes for stops with no shared match. A vehicleType filter restricts Auto to the driver's bikes, mini trucks or trucks. Each vehicle has its own declared payload, body, date, shift and starting point. Manual selection sends vehicleId and selected, an array of request IDs with current revisions. The API checks ownership, consent, revisions and availability before routing. A preview never reserves capacity.

Each call to `POST /api/driver/pools` checks up to four groups of vehicle, Nepal date, market name and pin, and handling. **Next groups** opens the next page. Each road table includes the saved start, up to 23 stops including existing bookings, and the market. Identical pin sequences reuse the OSRM result for two minutes. A road failure leaves individual pickup listings available.

With up to six total stops per group, the server tests every subset of new requests against the booked stops. Larger groups use one Clarke–Wright search per possible first new request. Oversized groups are split into batches. This bounded search can miss combinations across batches or feasible orders. Auto keeps one itinerary per pickup set and vehicle, preferring shared routes with positive savings. It includes an eligible direct route where no shared option exists. Two requests from one farmer qualify. The dispatcher rechecks the exact selected IDs and revisions before a plan is issued. Only an explicit confirmation books that plan.

These screenshots use test accounts and simulated road distances. The app uses the existing Expo, Node.js and JSON prototype. The October proposal describes Flutter, Django and PostGIS. The implementation follows its routing and agricultural constraints on the existing stack.

## How the backend decides

### 1. Listing and eligibility

The server derives the farmer from the session. A new mobile form defaults to **Review offers**. A driver can offer pickup and the farmer can approve or decline. **Open matching** explicitly allows a driver to confirm a reviewed route. Choosing a driver restricts booking to the invited vehicle. Missing permission on old records defaults to Invite only. Public listings show place names. Only the addressed driver sees the requesting farmer’s name in a direct invitation. Exact pickup pins stay off the board. After booking, the assigned driver receives the pickup details. Admin sees all statuses.

The matching code checks vehicle ownership and registration, the Nepal date, available shift, remaining payload, body type, handling, odor and any existing trip. Chilled loads require refrigeration. Fragile produce requires a covered or refrigerated body. Loads must share the same handling class. A strong-odor load cannot travel with an odor-sensitive one. Farmers choose these properties.

The Farmer capacity estimate uses first-fit decreasing. It tries heavier requests first, uses integer grams and avoids counting two vehicles from one driver on the same day. Each request is indivisible. That estimate and the Farmer shared preview describe potential combinations, including farmers who may still need to invite the vehicle. Neither reserves a seat on a truck.

### 2. Driver review and candidate selection

The driver chooses a single pickup or a suggested combination for one vehicle. The API keeps all previously booked stops and requires every selected pickup. The search considers pending open requests and live invitations for that vehicle. It excludes declined invitations for the current request revision, unpinned loads, other dates and different markets. Market names match after case and whitespace normalization. Each market pin must be within 0.0001 degrees on each axis of the destination. The first confirmed trip fixes that destination.

Candidates are ordered by the earliest closing window or delivery deadline, then shorter maximum transit, earlier posting and ID. The matrix contains up to 23 pickups plus the driver start and market. Optional requests that cannot fit alongside the required load do not consume matrix space. The backend asks OSRM for road distance and travel time in each direction. A routing failure produces a retry message. It never fabricates distances.

### 3. Clarke–Wright savings for different start and end points

Let D be the driver's start, A and B two pickups, and M the market. Compare two separate trips with one shared trip.

- Separate distance = d(D,A) + d(A,M) + d(D,B) + d(B,M)
- Shared distance = d(D,A) + d(A,B) + d(B,M)
- Saving for A then B = d(A,M) + d(D,B) − d(A,B)

The reverse order can have a different cost. ATPRO uses sequential open-route Clarke–Wright, growing the driver's selected route. It compares both orientations, also tries inserting a new stop between existing stops, and chooses the largest positive feasible saving. Ties favor greater payload, then candidate priority and a stable order. A committed trip keeps all its pickups. A manual selection of up to six stops can still yield a feasible order with no distance savings. A failed check leaves the existing trip unchanged.

Before departure, each trial starts at the latest of current time, shift start and the earliest pickup window opening. With flexible windows, the solver shifts departure later to reduce waiting at farms while preserving pickup, shift and delivery limits. When the driver and all farmers are available all day, 08:00 NPT is the preferred departure. An earlier deadline can bring that time forward. A booking later in the day uses the remaining time. Active additions start at the current time from the parked position. An early driver waits. The evaluation checks capacity, every pair of cargo requirements, each pickup window, maximum time from each collection to market including later waits, shift end and all market deadlines.

### 4. Fixed-endpoint 2-opt

The driver start and market stay fixed. The optimizer tries reversing each contiguous segment of pickups. It recalculates every directed road leg and the full timetable. It keeps the best feasible reduction, then repeats until no improvement exists or the iteration limit is reached. For a fixed set of up to six remaining pickups, ATPRO also evaluates all orders, up to 720, breaking distance ties by total duration. This gives the shortest feasible order for the supplied road matrix and constraints. It cannot predict traffic. Larger sets use bounded heuristics and can miss a better order. A separate test enumerates orders independently for 60 directed cases. See [route order tests](../apps/api/tests/route-orders.test.js).

| Example | Separate trips | After merging | After 2-opt | Total saved |
| --- | ---: | ---: | ---: | ---: |
| Two pickups, OSRM estimate using sample pins | 61.599 km | 32.002 km | 32.002 km | 29.597 km |
| Four pickups, fixed test matrix | 39.824 km | 20.398 km | 19.610 km | 20.214 km |

In the two-stop example the best order was Banepa → Bhaktapur → Madhyapur Thimi → Kalimati Market. Both orders had already been checked, so 2-opt saved zero additional distance. In the four-stop test, reversing stops 2 and 3 in the sequence 4 → 2 → 3 → 1 produced 4 → 3 → 2 → 1 and saved another 788 m. The comparisons use a separate start-to-pickup-to-market run for each load. They exclude return trips, live traffic, loading delays, volume and pricing.

### 5. Acceptance, later matches and delivery

A plan expires within five minutes, sooner if a selected invitation, pickup window or shift ends. Plans are in memory and expire on server restart. Acceptance checks the session, vehicle, selected request revisions, invitations, prior bookings, shift, elapsed time and route constraints again in one serialized store transaction. Two drivers may review one load. The first successful acceptance wins. Others must refresh.

A truck with capacity left can add compatible bookings before departure. With driver proposals the farmer confirms the individual booking. **Start trip** recomputes the route from GPS or the saved start and sends each farmer an ETA. The driver can [add pickups while parked](RIDES.md#add-pickups-after-departure) with a fresh location. Loaded stops remain fixed. Drivers must confirm each stop in sequence before delivery. The API updates the trip and all assigned requests together. Use a single API process with this local JSON store.

## Code and verification

| Responsibility | Implementation |
| --- | --- |
| Board visibility and validation | [requests.js](../apps/api/src/requests.js) |
| Live combinations and ranking | [suggestions.js](../apps/api/src/suggestions.js) |
| Vehicle eligibility and committed cargo | [pooling.js](../apps/api/src/pooling.js) |
| Preliminary capacity allocation | [matching.js](../apps/api/src/matching.js) |
| Road matrix and preview | [osrm.js](../apps/api/src/osrm.js) and [optimized-preview.js](../apps/api/src/optimized-preview.js) |
| Savings, insertion and 2-opt | [optimization.js](../apps/api/src/optimization.js) |
| Driver selection, review and atomic booking | [dispatch.js](../apps/api/src/dispatch.js) |
| Collection and delivery | [trip-lifecycle.js](../apps/api/src/trip-lifecycle.js) |
| Regression tests | [Pooling](../apps/api/tests/pooling.test.js) and [three mobile clients](../apps/mobile/tests/apps.test.mjs) |

Run the following from the project root to repeat the four-stop example and the three-client test without contacting a road service.

```bash
cd apps/api
node --test tests/pooling.test.js
cd ../mobile
npm test
```

## Shared fare and feasibility at booking

The driver reviews route feasibility, the proposed stop order, driving time plus waiting and five minutes of loading per stop, and an estimated fare for each farmer. The server charges NPR 10 per kg of load plus an equal share of the unused vehicle capacity per farmer. See [shared fares](SHARING.md). Preview totals use booked weights and final charges use actual weights. Route comparisons show distance saved. The fare is independent of road distance. See the worked example and cancellation rules in [RIDES.md](RIDES.md).
