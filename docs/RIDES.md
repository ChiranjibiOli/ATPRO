# Booking, departure and fares

Farmer, Driver and Admin run as three separate apps on one API. The screenshots below use sample data in a phone-width web test. GPS and SMS need a configured device and provider.

| Farmer chooses | Driver starts | Next stop | Admin reviews |
| --- | --- | --- | --- |
| ![Pickup offer](screens/offer.png) | ![Start ride](screens/departure.png) | ![Ride now](screens/ride.png) | ![Review](screens/review.png) |

## Updated screens

| Farmer active pickups | Alerts and history | Assigned fare |
| --- | --- | --- |
| ![Active pickups](screens/active-pickups.png) | ![Delivery history](screens/delivery-history.png) | ![Shared fare](screens/shared-fare.png) |

| Driver adds a pickup | Feasibility and route review | Fare per farmer |
| --- | --- | --- |
| ![Add pickups](screens/add-pickups.png) | ![Route review](screens/route-review.png) | ![Farmer fare breakdown](screens/fare-breakdown.png) |

[Delivered receipt and remove-from-history action](screens/delivery-receipt.png). These screenshots render the app screens in a phone-sized browser with sample accounts and no native GPS or push service. The active pickups and history previews use a temporary local API. Other previews use mocked responses. Backend integration tests independently exercise the real API state changes.

## Try it with two farms

1. In Driver, open **Vehicle** and register a covered vehicle with 500 kg payload, NPR 1,000 for a full load and NPR 30 per km. An older vehicle without prices has **Publish prices**. Published prices are fixed. If an older vehicle still has no prices, the farmer sees “Rates set at departure” and the driver must enter both before starting.
2. In **Schedule**, choose today in Nepal, hours covering the journey and a starting pin. For a quick test, choose public pickup points and a market near the start. Use the same market name and pin on both requests. Leave enough time for driving and loading.
3. In Farmer, post 300 kg of tomatoes with **Review offers** and a ready time more than ten minutes ahead. From **Driver → Home → View pickup**, select **Offer pickup**. In Farmer, open the alert or the matching request and accept. Declining leaves the pickup open. The offer alone holds no capacity.
4. A second farmer can send a 200 kg compatible load with **Choose driver**. The driver opens **Inbox → View request**, then declines or reviews the updated trip and confirms it. The two farms now fill one vehicle. For **Open matching**, the farmer pre-authorizes eligible drivers to confirm a reviewed route. The driver may also offer pickup for the farmer to approve.
5. Check **Trips → View booking → Find more pickups**. Acceptance reserves payload, not departure. The list only shows eligible loads that can join that specific trip. Review the updated route for open matching, or send an offer for farmer approval. The driver sees planned distance, driving/waiting/loading time, capacity, feasibility checks and fare per pickup. Each farmer sees only their own estimated fare and pickup position. Actual arrival estimates and live location appear after departure.
6. During the shift, open the trip, enter minutes per pickup, and choose **Start ride with GPS** or **Start ride from saved pin**. Starting locks the stops and sends pickup and market estimates. A failed route check keeps the booking unchanged.
7. Open **Driver → Trips → Ride now**, **Farmer → My harvest → pickup**, and **Admin → Live → View ride**. The driver can share or stop sharing location. A farmer sees their own pins. Admin sees the active itinerary. The driver map includes the road line when available.
8. At the next stop, tap **Arrived** and enter the actual kg. Tap **Load produce**. ATPRO checks remaining commitments, updates the fare and timetable, then displays the next stop. **Confirm delivery** appears after the final pickup. The driver reports these events manually.
9. A pending pickup can be edited, including its ready time and market deadline. For a missed booking that never started, **Reschedule pickup** releases that load, preserves the other bookings and reposts it for fresh approval. Check the revised order at departure. Started rides cannot be edited this way.
10. **My harvest** shows active pickups on white cards with small status labels. Tap Pending, Assigned or On ride to filter, then open a card for details. **Alerts** has clickable delivered and cancelled records. These records persist independently of the most recent 60 notifications.
11. **Cancel pickup** or **Cancel booking** is available until departure. It withdraws offers, releases only the cancelled load, notifies the driver and remaining farmers, and invalidates the old route and quote. If no loads remain, the unstarted trip is removed. If loads remain, review again or start to calculate a fresh route. **Remove from history** hides a closed request from the farmer but keeps the record for Admin. Active rides are protected from individual deletion and cancellation. See [Admin settings](ADMIN.md) for shared-trip cleanup and the demo reset.

## How the route changes

The [matching and routing guide](DISPATCH.md) describes the open-route Clarke–Wright and 2-opt calculations. At departure, ATPRO obtains a directed road matrix for the selected origin, every booked pickup and the market. It compares a fresh savings order with the previous order, tries feasible 2-opt reversals and keeps the shorter complete result. It refuses to start a partial route. A change to the booking during the road lookup invalidates the result.

For each leg, planning seconds are the greater of OSRM seconds and meters × 3.6 / speed cap. The default is 40 km/h. The API reads `ATPRO_MAX_KMH` in the range above 0 through 80. This ceiling is for estimates only. Follow posted limits. The app does not detect legal speed limits or live traffic.

The booking preview budgets five minutes of loading per stop. Departure recalculates from the actual start time, point and driver-entered loading minutes. The schedule includes early waits and loading at every stop. It checks the one-hour pickup windows, shift, market deadlines and maximum transit times. Arrival and collection refresh the remaining timetable using the planned legs. GPS moves the map marker independently. There is no continuous traffic rerouting.

## How much each farmer pays

- **Load charge** equals the driver's full-load amount × farmer kg / vehicle capacity in kg. Unused payload is unbilled.
- **Road charge** for each leg equals the driver's NPR/km × leg km. The farmers onboard split this by weight. The empty drive to the first pickup is free.
- The first estimate appears during route review when the vehicle has published prices. It uses booked weights and the planned pickup order; the separate-service comparison uses each farm’s direct road-to-market distance and its own load charge. A shared route is not guaranteed to save money; negative savings are displayed as additional shared cost. Departure recalculates the estimate. Each collection replaces that farmer's booked weight with actual weight. The server reconciles shares in paisa. The final amounts are available after all loads are weighed. This is a fare calculation, with no payment processing.

For the truck above, suppose A loads 300 kg, the truck drives 4 km to B, then carries both loads 10 km to the market.

| Farmer | Load charge | 4 km leg | 10 km leg | Total NPR |
| --- | ---: | ---: | ---: | ---: |
| A, 300 kg | 600 | 120 | 180 | 900 |
| B, 200 kg | 400 | 0 | 120 | 520 |
| Total | 1,000 | 120 | 300 | 1,420 |

If A would travel 14 km directly and B 10 km directly, separate-service estimates are NPR 1,020 and NPR 700 (NPR 1,720 total). The shared route saves NPR 300: A saves NPR 120, B saves NPR 180. These are illustrative distances, not real road measurements. The API uses the actual road matrix for each booking. Fare savings exclude the empty approach, whereas distance savings include it.

## Verify people and vehicles

- **Profile** lets a driver or farmer verify a Nepal mobile number and submit a district for an in-person document check. Register vehicles before driver review. Enter only test data over local HTTP.
- **Admin → Reviews** lists pending checks. Compare the account to original ID and farm records, or the driver's licence and vehicle registrations. Approve only after checking the originals. The API records the reviewer, time and vehicle IDs. It stores no document images. Rejected applicants can resubmit. A new vehicle needs review.
- A verified badge requires both an SMS-confirmed number and an approved review. A driver listing also requires approval of that vehicle. The app relies on human review for authenticity. The API stores the confirmed phone number and exposes only its last four digits to the review screen.
- With no SMS provider and no explicit setting, the local API runs in demo mode. Unverified test bookings are allowed and labelled. Set `ATPRO_VERIFICATION_MODE=strict` explicitly outside a demo. Strict mode blocks unverified posting, matching, booking and departure. Configure SMS before switching over so existing accounts can be verified.
- Configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID` in the **API process environment only**. Restart the API. With all three present, the default becomes strict. Explicit `ATPRO_VERIFICATION_MODE=demo` allows unverified bookings. Never place provider secrets in mobile configuration or Git. Provider fees may apply.
- All roles can change a password in **Profile**. Other sessions end. Admin creation stays restricted to the server operator.

## Notifications and privacy

**Alerts** keeps recent updates for signed-in farmers and drivers, and durable delivered/cancelled records for each farmer. Requests survive app closure. For Android push, follow [the setup guide](BOOKING.md). SMS verification and Expo notifications are independent.

A GPS departure uses that location as a saved route origin and sends the route points to the configured routing provider. Later live samples are kept in memory only. Sharing runs with consent while the driver keeps Ride now in the foreground. Samples expire in 90 seconds and delivery clears sharing. The apps refresh every 15 seconds. A driver returning to the screen needs to re-enable sharing. Saved-pin departure works without live GPS.
