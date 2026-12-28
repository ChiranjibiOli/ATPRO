# From shared pickup to delivery

Use the latest API and all three app versions together. [Setup on Kali](../README.md#run-on-kali) · [Fleet and vehicle approval](FLEET.md) · [Route algorithm](DISPATCH.md)

## Find a shared trip

1. In **Farmer → New**, enter your goods, handling, weight and market. Pick an AD or BS date and set a pickup window. Times use Nepal time.
2. Look under the window for compatible public requests. The calendar checks the market name, a shared market pin when available, handling, odor compatibility, capacity and your truck limit. It leaves your own requests and private invitations out.
3. A booked truck shows its remaining space and the estimated time of an existing pickup when available. A request still seeking a driver has no confirmed vehicle capacity or ETA. Road checks at booking determine your own pickup time.
4. Review the suggested alternatives. Available trucks come first, then lower estimated shares, nearer dates and closer pickup times. Up to three alternative days or windows appear. Choose a suggestion to update your form. Confirm the market pin and check the final time before posting.

For example, a 1,000 kg truck with 600 kg booked has 400 kg free. If you add 300 kg, both farmers split the price of the empty 100 kg. You pay an estimated NPR 3,500 and the first farmer pays NPR 6,500. A solo farmer pays NPR 10,000. The calendar omits a share when it lacks the information to divide unused capacity. Actual weights and cancellations can change the fare.

| Farmer schedule | Driver board | Expanded pickup |
| --- | --- | --- |
| ![Other windows](screens/smart-alternatives.png) | ![Two loads](screens/smart-pickups.png) | ![Details and vehicle](screens/smart-expanded.png) |

## Choose a route

**Driver → Home → Pickups** lists open work and your invitations. Tap a card to see the farmer, goods, weight, pickup, market and time. Review an eligible pickup individually, or send an offer if the farmer requires approval. A blocked vehicle shows the reason. Farmers see the driver name, plate, vehicle type and capacity. Verification documents stay in the review process.

**Auto** compares single and shared trips. Clarke–Wright savings builds combinations and 2-opt tests changes to the stop order. ATPRO checks road times, vehicle, payload, cargo, shift, pickup windows and delivery limits. A different market can appear under **On the way** with extra distance and time. It needs a separate booking. These algorithms look for a good feasible route without guaranteeing a global optimum.

## Agree on a new time

Open **Message driver** or **Message farmer** for a booked pickup. Choose **Request time change**, set **From** and **Until** on the booked day, then **Send proposal**. The other person can decline or choose **Approve & check route**. The sender can withdraw.

The server checks both participants, the current proposal, trip and request versions, then retrieves road times and rechecks the records before saving. It recalculates the whole itinerary. All affected windows must fit. A failed route, unavailable roads, a withdrawal or a stale approval leaves the existing booking intact. Affected farmers receive revised times. Changes close when the trip starts.

**Confirm pickup time** sends an acknowledgement. **Request location clarification** asks for a landmark. Neither action changes the booking. Changing the date requires rescheduling or a new booking.

| Propose a window | Check a proposal | Practice only |
| --- | --- | --- |
| ![Farmer chat](screens/smart-chat.png) | ![Driver chat](screens/smart-approve.png) | ![Simulated stops](screens/practice.png) |

## Practice and live trips

**Practice trip** uses a copy of the booking. Step through arrival, loading and delivery without posting GPS, sending notifications or changing real records. Exit with **Back to booking**. The previews here use sample records and simulated road geometry in a phone-width browser. Map tiles are suppressed in the rehearsal image.

**Start trip · Live GPS** requires the scheduled day, an open shift, the earliest farmer window and a fresh location. A departing truck stops accepting new bookings for any date until delivery. Existing future bookings remain intact. Other eligible trucks stay bookable. Two concurrent drives need two approved operators.

Keep **On the road** open. GPS updates are requested about every six seconds. The server chooses the next pending pickup, then the market. It allows **I’ve arrived**, **Confirm load** and **Arrived at market · Deliver** only in order. Each action checks all of the following.

- The signed-in operator owns this action on an active trip.
- The GPS sample is less than 30 seconds old and at most five seconds ahead of server time. Reported horizontal accuracy must be positive and at most 35 metres.
- Distance to the saved pin plus reported accuracy is at most 100 metres. At 85 m with 20 m uncertainty, move closer. At 60 m with 10 m uncertainty the distance check passes.
- Loading also requires the farmer’s opening time and space for the remaining loads.

The app rejects a reported mock fix. Device-reported coordinates cannot independently prove physical presence. Later GPS samples stay in memory and expire after 90 seconds. Leaving the screen stops sharing. Return and tap **Share live location** to resume. A delayed trip that started on its booked day can finish after midnight. The departure pin remains part of the trip.

The driver and **Admin → Live → View ride** see remaining road geometry from OSRM. A farmer sees the road to their own pickup when next and the final market leg after collection. Other farmers’ pickup pins are excluded. Road geometry refreshes about every 30 seconds during sharing. Missing road data leaves stop pins visible. GPS actions still require an accurate position.

### Simulated delivery

These phone-width screens use a simulated 8 m accuracy reading. The first stop unlocks near Kapan. Delivery records 600 kg and 300 kg with NPR 500 per farmer for unused capacity.

| Outside the radius | At pickup | Receipt |
| --- | --- | --- |
| ![Arrival locked](screens/smart-away.png) | ![Arrival available](screens/smart-arrive0.png) | ![Shared receipt](screens/smart-delivered.png) |

## Repeat the checks

From the repository root with dependencies installed, run these commands.

```bash
(cd apps/api && npm test)
(cd apps/mobile && npm run check)
(cd apps/mobile && npm run bundle)
```

The tests use temporary data, simulated GPS, deterministic time and road responses. They cover privacy, approval conflicts, withdrawal during routing, parallel reservations, vehicle isolation, GPS quality, stop order, loading and delivery. Bundling verifies the separate Android projects.

### Physical Android checklist

Physical checks remain pending. Use approved accounts, a trusted network and public test locations. Test from a stationary position.

1. Book two nearby stops and one market. Complete practice and check that the booking stays unchanged.
2. Have the farmer propose a window. Approve it as the driver. Check each farmer’s updated time and verify that a conflicting window cannot be applied.
3. Deny precise GPS, then grant it. Start away from the first pin. Confirm departure only with a good fix. Check that arrival stays locked until near the pin.
4. Check road alignment and the moving marker in all three apps. Background Driver, check expiry, reopen it and resume sharing.
5. At the first pin, confirm arrival. Move outside the fence before loading and check that loading locks again. Return, load and repeat at the second stop. Verify that only the correct market allows delivery.
6. While truck A is moving, try a stale booking on A and a valid one on B. Check B’s second operator can start independently. Check the final receipt and closed chat after delivery.
