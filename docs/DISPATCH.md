# How ATPRO pools produce and plans a route

[Current app walkthrough, fare calculation and account verification](RIDES.md)

## Find a missing post

Open **Driver → Pickup board → All loads**, clear the search field, select All dates and refresh. A post can be visible before the driver registers a truck. **Vehicle matches** narrows the list to vehicles that pass the initial checks. **Inbox** shows only invitations sent to the driver's vehicles. **Trips** shows booked work. The board refreshes on entry, on foregrounding, by pull-to-refresh and every 15 seconds while active.

On the API laptop, run the read-only check in the same environment as the running API.

```bash
cd ~/ATPRO/apps/api
npm run check-pickups
```

| What you see | What to do |
| --- | --- |
| No matching row on the laptop | Verify that Farmer saved the request. Both phones must use the same API URL, server process and data file. Check the current laptop Wi-Fi address in the shared mobile .env and restart Expo after changing it. |
| Visible · invite only | The listing is public but only a driver with a current invitation can book it. In Farmer, invite that vehicle or use Edit pickup → Open matching and save. Older posts retain their original permissions. |
| Visible · add both pins | Use Find on map for the pickup and market and verify both pins. Changing either name clears that pin. |
| Visible · review offers | Open **View pickup → Offer pickup**. The farmer approves or declines the proposal. |
| Visible · open matching | Check the driver board for eligibility feedback under each vehicle. Set a shift and pin a starting place in Schedule. |
| Closed | Edit the date and time in Farmer. A new time must be over ten minutes ahead. The one-hour pickup window and the optional market deadline use Nepal time. |
| Assigned or in transit | The assigned driver sees the route in Trips. It has left the open board. |
| Cancelled or delivered | Check Farmer history or Admin operations. This load is no longer available. |

The old board removed a request at its **ready time**. A 09:00 pickup now stays open until 10:00 unless the farmer sets an earlier market deadline, cancels, or a driver books it. Road checks may still rule out a late arrival. A closed pending record remains editable.

## Try the complete flow

1. In Driver, register a covered 500 kg truck. Under Schedule, save tomorrow from 08:30 to 17:00 with a pinned start in Banepa.
2. In Farmer, post 300 kg of tomatoes from Bhaktapur to Kalimati Market, ready at 09:00 tomorrow. Choose standard handling, neutral odor and Open matching. Pin both places. Check Pickup details for board status.
3. Open Driver → All loads → View pickup → Review route. Accept the tomato pickup. The trip has 200 kg free. Wait before starting.
4. From a second Farmer account post 200 kg of carrots from Madhyapur Thimi, same handling, date, market name and market pin. The driver can now select **Review updated trip** and **Update trip**. The original stop stays booked. Both farmers see the revised stop order. Arrival estimates appear after departure. Admin sees one active trip.
5. Post another 100 kg. It stays pending for another vehicle. On the trip day, select **Start ride** during the shift. Confirm arrival and loaded kg at each stop, then delivery. Check both farmers and Admin for Delivered.

If both loads exist before the first review, ATPRO can combine them in one acceptance. Each farmer using **Choose driver** must invite that vehicle. [Direct requests](BOOKING.md) are exclusive until resolved or the pickup window closes. A separate short invitation under More options lasts up to 30 minutes and preserves open matching.

| [Board](screens/driver.png) | [Revised route](screens/plan.png) | [Booked trip](screens/trip.png) |
| --- | --- | --- |
| ![Driver sees spare payload](screens/driver.png) | ![Revised road plan](screens/plan.png) | ![Pickup order](screens/trip.png) |

## How the backend decides

### 1. Listing and eligibility

The server derives the farmer from the session. A new mobile form defaults to **Review offers**. A driver can offer pickup and the farmer can approve or decline. **Open matching** explicitly allows a driver to confirm a reviewed route. Choosing a driver restricts booking to the invited vehicle. Missing permission on old records defaults to Invite only. Public listings show place names. Only the addressed driver sees the requesting farmer’s name in a direct invitation. Exact pickup pins stay off the board. After booking, the assigned driver receives the pickup details. Admin sees all statuses.

The matching code checks vehicle ownership and registration, the Nepal date, available shift, remaining payload, body type, handling, odor and any existing trip. Chilled loads require refrigeration. Fragile produce requires a covered or refrigerated body. Loads must share the same handling class. A strong-odor load cannot travel with an odor-sensitive one. Farmers choose these properties.

The Farmer capacity estimate uses first-fit decreasing. It tries heavier requests first, uses integer grams and avoids counting two vehicles from one driver on the same day. Each request is indivisible. That estimate and the Farmer shared preview describe potential combinations, including farmers who may still need to invite the vehicle. Neither reserves a seat on a truck.

### 2. Driver review and candidate selection

The driver selects a request and a vehicle. The API keeps all previously booked stops and requires the selected pickup. It considers other pending open requests and live invitations for that vehicle. It excludes declined invitations for the current request revision, unpinned loads, other dates and different markets. Market names match after case and whitespace normalization. Each market pin must be within 0.0001 degrees on each axis of the destination. The first confirmed trip fixes that destination.

Candidates are ordered by the earliest closing window or delivery deadline, then shorter maximum transit, earlier posting and ID. The matrix contains up to 23 pickups plus the driver start and market. Optional requests that cannot fit alongside the required load do not consume matrix space. The backend asks OSRM for road distance and travel time in each direction. A routing failure produces a retry message. It never fabricates distances.

### 3. Clarke–Wright savings for different start and end points

Let D be the driver's start, A and B two pickups, and M the market. Compare two separate trips with one shared trip.

- Separate distance = d(D,A) + d(A,M) + d(D,B) + d(B,M)
- Shared distance = d(D,A) + d(A,B) + d(B,M)
- Saving for A then B = d(A,M) + d(D,B) − d(A,B)

The reverse order can have a different cost. ATPRO uses sequential open-route Clarke–Wright, growing the driver's selected route. It compares both orientations, also tries inserting a new stop between existing stops, and chooses the largest positive feasible saving. Ties favor greater payload, then candidate priority and a stable order. A committed trip keeps all its pickups. If no feasible saving adds the requested pickup, the existing trip remains unchanged.

Every trial starts from the later of shift start and current time at the saved starting pin. An early driver waits. The evaluation checks capacity, every pair of cargo requirements, each pickup window, maximum time from each collection to market including later waits, shift end and all market deadlines.

### 4. Fixed-endpoint 2-opt

The driver start and market stay fixed. The optimizer tries reversing each contiguous segment of pickups. It recalculates every directed road leg and the full timetable. It keeps the best feasible reduction, then repeats until no improvement exists or the iteration limit is reached. These heuristics do not guarantee a global optimum.

| Example | Separate trips | After merging | After 2-opt | Total saved |
| --- | ---: | ---: | ---: | ---: |
| Two pickups, OSRM estimate using sample pins | 61.599 km | 32.002 km | 32.002 km | 29.597 km |
| Four pickups, fixed test matrix | 39.824 km | 20.398 km | 19.610 km | 20.214 km |

In the two-stop example the best order was Banepa → Bhaktapur → Madhyapur Thimi → Kalimati Market. Both orders had already been checked, so 2-opt saved zero additional distance. In the four-stop test, reversing stops 2 and 3 in the sequence 4 → 2 → 3 → 1 produced 4 → 3 → 2 → 1 and saved another 788 m. The comparisons use a separate start-to-pickup-to-market run for each load. They exclude return trips, live traffic, loading delays, volume and pricing.

### 5. Acceptance, later matches and delivery

A plan expires within five minutes, sooner if a selected invitation, pickup window or shift ends. Plans are in memory and expire on server restart. Acceptance checks the session, vehicle, selected request revisions, invitations, prior bookings, shift, elapsed time and route constraints again in one serialized store transaction. Two drivers may review one load. The first successful acceptance wins. Others must refresh.

A truck with capacity left can add compatible bookings before departure. With driver proposals the farmer confirms the individual booking. **Start ride** locks the set of stops, recomputes the route from GPS or the saved start and sends each farmer an ETA. Drivers must confirm each stop in sequence before delivery. The API updates the trip and all assigned requests together. Use a single API process with this local JSON store.

## Code and verification

| Responsibility | Implementation |
| --- | --- |
| Board visibility and validation | [requests.js](../apps/api/src/requests.js) |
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

The driver reviews route feasibility, the proposed stop order, driving time plus waiting and five minutes of loading per stop, and an estimated fare for each farmer. Fare previews and final fares use the same kg-based and leg-based allocation function. The solo comparison charges only the farmer’s direct loaded road distance (no empty approach in either fare). See the worked example and cancellation rules in [RIDES.md](RIDES.md).
