# Pickup alerts, shared routes and fares

The Farmer, Driver and Admin apps share one API. For new posts the driver’s total is **NPR 10 × vehicle capacity in kg**. Farmers pay for the weight collected and split the unused space equally. Road distances affect the pickup order and travel time. See [calendar, prices and messages](SHARING.md).

## Try one 700 kg trip

1. Open **Driver → Vehicle** and register a covered truck with 700 kg payload. After registration, open **Profile** to submit documents. Approve both farmers and the driver in **Admin → Reviews**. See [verification](#verify-people-and-vehicles) below.
2. In Driver, open **Schedule** and save a start pin and shift for the pickup day. Give the driver enough time to reach the farms and market. Use a public meeting place at each farm.
3. In two Farmer accounts, post 100 kg of tomatoes and 600 kg of cauliflower. Choose **Open matching** with a 700 kg vehicle limit on both posts, standard handling, compatible times, the same date and the same market name **and pin**. Pin both pickups. Check the price estimate under Weight.
4. Use **Home → Auto** to compare routes. Or open **Choose pickups**, tap the vehicle and one or more pickup cards, then **Check route**. The number beside Route shows selected kilograms and space left. Check the fare, distance and order before confirming. **How this route fits** shows the calculations.
5. **Accept route** reserves space and sends each farmer a suggested pickup time. With **Review offers**, each farmer decides on their own offer first. To change the time spent loading, open **Trips → View booking → Loading time → Update schedule**. This also refreshes older bookings. Only farmers whose suggested minute or stop number changes get an update.
6. Use **Practice trip** to step through a future booking without sending alerts or starting tracking. Once the earliest pickup window and the driver’s shift have opened on the booked date, choose **Start trip · Live GPS** and allow precise location. ATPRO rechecks the entire route. If feasible, the driver sees the next stop and farmers receive live estimates.
7. In **Driver → Trips → Open trip**, use **Navigate** for directions to the next pin. Use **Farmer → My harvest → pickup** or **Admin → Live → View ride** to follow the trip. Farmers see only their own pickup and market pins.
8. Tap **I’ve arrived**, check the actual kg and tap **Confirm load** at each stop. Loading waits until that farmer’s pickup window opens. The next stop appears automatically. Tap **Arrived at market · Deliver** at the market. Each step requires a recent GPS fix inside the [stop radius](LIVE-TRIPS.md).
9. A pending pickup can be edited, including its ready time and market deadline. For a missed booking that never started, **Reschedule pickup** releases that load, preserves the other bookings and reposts it for fresh approval. Check the revised order at departure. Started rides cannot be edited this way.
10. **My harvest** shows active pickups on white cards with small status labels. Tap Pending, Assigned or On ride to filter, then open a card for details. **Alerts** has clickable delivered and cancelled records. These records persist independently of the most recent 60 notifications.
11. **Cancel pickup** or **Cancel booking** is available until departure. It withdraws offers, releases only the cancelled load, notifies the driver and remaining farmers, and invalidates the old route and quote. If no loads remain, the unstarted trip is removed. If loads remain, review again or start to calculate a fresh route. **Remove from history** hides a closed request from the farmer but keeps the record for Admin. Active rides are protected from individual deletion and cancellation. See [Admin settings](ADMIN.md) for shared-trip cleanup and the demo reset.

## Kapan and Sukedhara example

For a 700 kg truck, 150 kg from Kapan and 145 kg from Sukedhara leave 405 kg free. If each load belongs to a different farmer, each pays an extra NPR 2,025 for unused space. Their shares are NPR 3,525 and NPR 3,475. One farmer posting both loads covers the entire NPR 7,000. The older route screenshots below illustrate the controls with test accounts, the previous weight-only fare and simulated roads. See the [current fare screens](SHARING.md#check-the-fare).

| Select the truck and pickups | Review the order | Farmer’s suggested time |
| --- | --- | --- |
| ![Manual selection](screens/manual-choices.png) | ![Checked combination](screens/checked-choices.png) | ![Farmer schedule](screens/farmer-time.png) |

| Book ahead | At the requested time | After starting |
| --- | --- | --- |
| ![Scheduled departure](screens/scheduled-trip.png) | ![Starting options](screens/ready-trip.png) | ![Next pickup](screens/on-road.png) |

## Add pickups before departure

Use **Trips → View booking → Add pickups** to check compatible loads for the same date and market while the truck has room. Once the trip starts, the API closes this truck to new pickups for the ride. Other trucks remain available. See [managing a fleet](FLEET.md).

## How the route changes

The [matching and routing guide](DISPATCH.md) describes the open-route Clarke–Wright and 2-opt calculations. At departure, ATPRO obtains a directed road matrix for the selected origin, every booked pickup and the market. It compares a fresh savings order with the previous order, tries feasible 2-opt reversals and keeps the shorter complete result. It refuses to start a partial route. A change to the booking during the road lookup invalidates the result.

For each leg, planning seconds are the greater of OSRM seconds and meters × 3.6 / speed cap. The default is 40 km/h. The API reads `ATPRO_MAX_KMH` in the range above 0 through 80. This ceiling is for estimates only. Follow posted limits. The app does not detect legal speed limits or live traffic.

The initial booking budgets five minutes of loading per stop. The saved loading time applies to later additions. Departure recalculates from the actual start time, point and driver-entered loading minutes. The schedule includes early waits and loading at every stop. It checks the chosen pickup windows, shift, market deadlines and maximum transit times. Arrival and collection refresh the remaining timetable using the planned legs. GPS moves the map marker independently. There is no continuous traffic rerouting.

## How much each farmer pays

ATPRO starts with the booked weight, then uses the weight the driver confirms at each pickup. On a full truck there is no unused space charge.

| Pickup | Loaded | Charge |
| --- | ---: | ---: |
| Tomatoes | 100 kg | NPR 1,000 |
| Cauliflower | 600 kg | NPR 6,000 |
| Full truck | 700 kg | **NPR 7,000** |

If the second farmer brings 550 kg, the 50 kg of unused capacity costs NPR 500. Each farmer pays an extra NPR 250, giving NPR 1,250 and NPR 5,750. The trip total stays at NPR 7,000. See [the fare calculation](SHARING.md#check-the-fare) for rounding and multiple posts.

The API controls the price. Existing weight-only posts and bookings keep their terms. Editing a post or rescheduling an expired booking requires reviewing the new terms. ATPRO calculates amounts due without taking payments.

## Find pickups

**Open matching** lets a driver review and book compatible pickups in one trip. **Review offers** lets a driver tap **Offer pickup**. The farmer taps the alert and accepts or declines. Each acceptance rechecks the proposed load against the current trip. **Choose driver** sends a direct invitation. Direct invitations do not broadcast a new public pickup alert.

Drivers with an approved, compatible vehicle receive an in-app alert for new public pickups, including dates without a scheduled shift. Alerts go to a driver once per post, even with multiple matching vehicles. Drivers still need a suitable shift and pins for the booking. They can search by crop, category, pickup or market, filter by date, radius and vehicle matches, and sort by distance, time or product.

Distance on the board is approximate, rounded to 0.1 km from a saved shift start for that day or a GPS point the driver chooses. **Use GPS** sends a foreground location sample to the API for sorting. The API does not store this sample. **Use shift** switches back. Unknown distances sort last and are excluded when filtering by radius. Driver discovery does not start live ride tracking.

| Pickup board | Filter by distance | Alert | Send an offer |
| --- | --- | --- | --- |
| ![Review shared route](screens/auto-choices.png) | ![Filters](screens/driver-filters.png) | ![New pickup](screens/new-alert.png) | ![Offer pickup](screens/offer-combination.png) |

## Verify people and vehicles

Open **Profile** after signup. Enter your district and request a review. Farmers show ID and a farm or cooperative record. Drivers show ID, licence and registration for each vehicle. A driver without a vehicle can select **Drive someone else’s vehicle**.

- The app offers **In person** on HTTP. On HTTPS it can also send reduced JPEG photos. Only an administrator can open pending images through the API. The server stores them in the local JSON file and removes them from that file at decision time. Keep the data file and its backups private. For development use fictional data.
- In **Admin → Reviews**, check the originals before approval. Reject with feedback if a document needs correction. Farmers and drivers receive the decision in Alerts. The applicant can resubmit from Profile.
- All bookings require approval by default, including existing accounts. Set all three API variables TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID to require phone verification as well. ATPRO_VERIFICATION_MODE=strict requires SMS even when the provider is unavailable, which prevents new verification until configured. Restart the API after changes. Keep secrets out of Git and mobile configuration.

[Vehicle and driver checks](FLEET.md) · [Admin checklist](screens/fleet-review-admin.png)

- All roles can change a password in **Profile**. Other sessions end. Admin creation stays restricted to the server operator.

## Notifications and privacy

**Alerts** keeps recent updates for signed-in farmers and drivers, and durable delivered/cancelled records for each farmer. Requests survive app closure. An active app without phone push shows new eligible alerts as tappable banners, checked every 20 seconds. Expo Go must stay open for these banners. For Android push, follow [the setup guide](BOOKING.md). SMS verification and Expo notifications are independent.

A GPS departure uses that location as a saved route origin and sends the route points to the configured routing provider. Later live samples are kept in memory only. Sharing runs with consent while the driver keeps On the road in the foreground. Samples expire in 90 seconds and delivery clears sharing. Trip views refresh every 15 seconds. The pickup board and route suggestions refresh every 20 seconds. A driver returning to the screen needs to re-enable sharing. Practice uses the saved pin. A real departure and all stop confirmations need precise GPS.

## Preview and tests

[Shared route feasibility](screens/route-review.png) · [Admin cleanup](ADMIN.md). The images show the app screens in a phone-width browser test with temporary accounts, a test road matrix and simulated GPS. The API tests exercise document review, alerts, route acceptance, vehicle constraints, changes to actual weight and final receipts. Native image selection, SMS and push delivery require a configured phone.
