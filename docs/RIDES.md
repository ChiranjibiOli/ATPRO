# Pickup alerts, shared routes and fares

The Farmer, Driver and Admin apps share one API. **Every new trip uses NPR 10 per kg**. Road distance determines pickup order and travel time. A farmer's price depends on the weight collected.

## Try one 700 kg trip

1. Open **Driver → Vehicle** and register a covered truck with 700 kg payload. After registration, open **Profile** to submit documents. Approve the test driver in **Admin → Reviews**. See [verification](#verify-people-and-vehicles) below.
2. In Driver, open **Schedule** and save a start pin and shift for the pickup day. Give the driver enough time to reach the farms and market. Use a public meeting place at each farm.
3. In two Farmer accounts, post 100 kg of tomatoes and 600 kg of cauliflower. Choose **Open matching** on both posts, standard handling, compatible times, the same date and the same market name **and pin**. Pin both pickups. Check the price estimate under Weight.
4. In Driver, open **Home → Routes**. New combinations appear every 20 seconds. Choose **Review shared route** and check each fare and stop before **Accept route**. Tap **How this route fits** for the distance comparison. To book just one load, select it under **Pickups**. See [shared route options](DISPATCH.md#compare-shared-routes).
5. Acceptance reserves space. To add a load later, choose **Trips → View booking → Find more pickups** while there is space, then **Review updated trip → Update trip**. The driver can only add loads before departure. Farmer approval is required for posts using **Review offers**. An offer holds no space.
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

ATPRO estimates each share from booked kg and replaces that estimate with the weight the driver confirms at pickup. Each gram costs one paisa. The trip total is the sum of the individual fares. Unused space costs nothing. Changing the order, distance, or another farmer’s weight cannot change your price.

| Pickup | Loaded | Charge |
| --- | ---: | ---: |
| Tomatoes | 100 kg | NPR 1,000 |
| Cauliflower | 600 kg | NPR 6,000 |
| Full truck | 700 kg | **NPR 7,000** |

If the second farmer brings only 550 kg, that farmer pays NPR 5,500, the first still pays NPR 1,000 and the driver’s total becomes NPR 6,500. The route optimizer still looks for a shorter feasible journey. The driver benefits from consolidating work, while the farmer knows the unit price in advance.

The API controls the price. Driver-supplied rates are ignored. Existing unstarted bookings are quoted at the new rate. Completed receipts and rides already underway keep their earlier terms. ATPRO calculates amounts due without taking payments.

| Farmer enters weight | Driver reviews both shares | Farmer sees own fare |
| --- | --- | --- |
| ![Estimated charge](screens/pickup-price.png) | ![Charge per pickup](screens/route-review.png) | ![Booked farmer fare](screens/shared-fare.png) |

## Find pickups

**Open matching** lets a driver review and book compatible pickups in one trip. **Review offers** lets a driver tap **Offer pickup**. The farmer taps the alert and accepts or declines. Each acceptance rechecks the proposed load against the current trip. **Choose driver** sends a direct invitation. Direct invitations do not broadcast a new public pickup alert.

Drivers with an approved, compatible vehicle receive an in-app alert for new public pickups, including dates without a scheduled shift. Alerts go to a driver once per post, even with multiple matching vehicles. Drivers still need a suitable shift and pins for the booking. They can search by crop, category, pickup or market, filter by date, radius and vehicle matches, and sort by distance, time or product.

Distance on the board is approximate, rounded to 0.1 km from a saved shift start for that day or a GPS point the driver chooses. **Use GPS** sends a foreground location sample to the API for sorting. The API does not store this sample. **Use shift** switches back. Unknown distances sort last and are excluded when filtering by radius. Driver discovery does not start live ride tracking.

| Pickup board | Filter by distance | Alert | Send an offer |
| --- | --- | --- | --- |
| ![Review shared route](screens/driver-board.png) | ![Filters](screens/driver-filters.png) | ![New pickup](screens/new-alert.png) | ![Offer pickup](screens/offer-combination.png) |

## Verify people and vehicles

After signup the app opens **Profile**. Existing users can open it from the bottom bar. Enter the district and choose **Photos** or **In person**. Farmers supply ID and farm or cooperative records. Drivers register the vehicle and supply ID, licence and registration for each vehicle.

- **Use sample documents only on the local HTTP demo.** The app reduces each selected photo to a JPEG. The prototype holds pending photos inside its local data file. Only an authenticated admin can request previews from the API. Decisions remove the photos from the live store. Bulk-reset backups omit them. The server stores no original-document authenticity check beyond the admin’s decision.
- In **Admin → Reviews**, open the photos when supplied, compare the original documents and then approve or reject. A rejection allows resubmission. Newly added vehicles need review. Document approval displays a sprout for a farmer or a truck for a driver with an approved vehicle.
- In demo mode approved vehicle documents enable public pickup alerts. The **Verified** label additionally requires SMS confirmation. Strict mode requires verification for booking and alerts.

| Driver uploads | Approved farmer | Approved driver |
| --- | --- | --- |
| ![Driver documents](screens/driver-documents.png) | ![Farmer icon](screens/verified-farmer.png) | ![Driver icon](screens/verified-driver.png) |

- With no SMS provider and no explicit setting, the local API runs in demo mode. Unverified test bookings are allowed and labelled. Set `ATPRO_VERIFICATION_MODE=strict` explicitly outside a demo. Strict mode blocks unverified posting, matching, booking and departure. Configure SMS before switching over so existing accounts can be verified.
- Configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID` in the **API process environment only**. Restart the API. With all three present, the default becomes strict. Explicit `ATPRO_VERIFICATION_MODE=demo` allows unverified bookings. Never place provider secrets in mobile configuration or Git. Provider fees may apply.
- All roles can change a password in **Profile**. Other sessions end. Admin creation stays restricted to the server operator.

## Notifications and privacy

**Alerts** keeps recent updates for signed-in farmers and drivers, and durable delivered/cancelled records for each farmer. Requests survive app closure. An active app without phone push shows new eligible alerts as tappable banners, checked every 20 seconds. Expo Go must stay open for these banners. For Android push, follow [the setup guide](BOOKING.md). SMS verification and Expo notifications are independent.

A GPS departure uses that location as a saved route origin and sends the route points to the configured routing provider. Later live samples are kept in memory only. Sharing runs with consent while the driver keeps Ride now in the foreground. Samples expire in 90 seconds and delivery clears sharing. Trip views refresh every 15 seconds. The pickup board and route suggestions refresh every 20 seconds. A driver returning to the screen needs to re-enable sharing. Saved-pin departure works without live GPS.

## Preview and tests

[Shared route feasibility](screens/route-review.png) · [Admin cleanup](ADMIN.md). The images show the app screens in a phone-width browser test with temporary accounts, a test road matrix and simulated GPS. The API tests exercise document review, alerts, route acceptance, vehicle constraints, changes to actual weight and final receipts. Native image selection, SMS and push delivery require a configured phone.
