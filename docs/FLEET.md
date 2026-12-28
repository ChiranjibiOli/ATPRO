# Shared pickups and multiple vehicles

Use **Farmer**, **Driver** and **Admin** with the same API. Each person signs in to their own account. The vehicle owner manages bookings. The assigned driver operates the trip.

## 1. Approve accounts and trucks

Open **Profile**, enter the district and request an in-person check. In **Admin → Reviews**, compare the originals and approve or return the submission with a reason. Admin approval records a human decision. ATPRO does not query a government registry.

| Applicant | Documents |
| --- | --- |
| Farmer | Photo ID and farm or cooperative record |
| Vehicle owner | Photo ID, driving licence and registration matching each plate |
| Additional driver | Photo ID and driving licence. Select **Drive someone else’s vehicle** without registering a truck. |

New and existing accounts require approval to book. An approved truck stays available while another registration is pending. Only the admin can open submitted photos. The apps use in-person checks on HTTP. Use fictional records in development. [Phone and document settings](RIDES.md#verify-people-and-vehicles)

## 2. Book multiple pickups

1. Under **Driver → Vehicle**, add each truck. Set its schedule, date, starting point and hours independently.
2. Each farmer chooses the date, **Any time** or a narrower window, produce, weight and market. Pin both locations.
3. Open **Driver → Home → Auto** to compare suggested orders, road distance, time and savings. **Choose pickups** checks a manual selection. Only the selected vehicle and date reserve capacity.
4. Review compatible requests going to the same market and pin. With **Review offers**, each farmer accepts separately. **Open matching** permits the driver to confirm within the farmer’s vehicle limit. Each confirmed pickup can update the proposed order and times.
5. **Trips → Add pickups** stays available before departure if space remains. **Start trip** checks the date in Nepal, shift, pickup limits, vehicle, operator, remaining delivery time and route. Only the assigned driver can start the trip, send GPS or confirm loads.

ATPRO checks cargo and handling compatibility, payload, timing and market before combining loads. The [route planner](DISPATCH.md) compares directed road times and uses Clarke–Wright savings and 2-opt. The result is a feasible proposal. A short route does not override a deadline or cold storage requirement.

## 3. Assign a second driver

| Truck A | Truck B under the same owner |
| --- | --- |
| Booked | Can take bookings for the same date |
| On the road | Can still take bookings. A second approved driver can start B. |
| Delivered | The owner can start B if B still meets the pickup and delivery limits. |

The second driver opens **Trips** and shares their driver code with the owner. The owner opens B’s booking, taps **Assign driver**, enters the code and sends the invitation. The second driver accepts in **Trips**. The owner can cancel an invitation, and either participant can release the assignment before departure. The farmer gets a driver update. The invitation alone gives no access to exact pickup pins.

When A starts, its pickup list closes for this ride. Until delivery, A cannot accept an older route preview or a new farmer request for any date. Its previously booked future trips stay reserved. One person cannot run two trucks at once. A booking alone does not guarantee enough time to finish both trips.

## 4. Read an on-the-way suggestion

**On the way · Separate booking** is an estimate for another market. The comparison starts with an existing booking and a public pickup on the same date. It tries inserting the other pickup and its own delivery in order, retaining the existing stops. It compares road distance and completion time including waits, loading and one extra unloading stop budgeted at the same service time.

The estimate appears when the detour is at most **10% of the original distance**, capped at **3 km**, and adds at most **15 minutes**. It requires room, compatible produce, working road data and valid timing. The comparison accepts up to 21 booked pickups within the road table limit. It never reserves space, changes the fare or adds a second market to the current trip. Use another available truck or a later separate trip.

## Screen walkthrough

These captures use fictional people and simulated road data in a mobile-sized browser. The example truck costs NPR 10,000 for 1,000 kg. Two farmers book 600 kg and 300 kg. Each pays for 50 kg of unused space, bringing their totals to NPR 6,500 and NPR 3,500.

| Admin review | Two pickups | Before departure |
| --- | --- | --- |
| ![Admin review](screens/fleet-review-admin.png) | ![Automatic shared route](screens/fleet-auto.png) | ![Booked load and controls](screens/fleet-trip.png) |

| Driver invitation | Farmer after handoff | Separate market |
| --- | --- | --- |
| ![Invitation](screens/fleet-invite.png) | ![Updated driver](screens/fleet-details.png) | ![Detour estimate](screens/fleet-road.png) |

## Reproduce the checks

From apps/api run `node --test --test-name-pattern="fleet:|corridor:|approval:" tests/direct.test.js`. Run `npm test` for all API checks. In apps/mobile, run `npm run check` and `npm run bundle` to verify all three projects.
