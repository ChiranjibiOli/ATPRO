# ATPRO • Agricultural Transport Route Optimization

ATPRO has **three separate mobile apps** in one repository on `main`. Each Expo project has its own executable entry point, launcher icon, application ID, login and session storage. All three use one Node.js API and one data store.

## Booking and live trips

[See the booking and GPS walkthrough](docs/LIVE-TRIPS.md) for a two-farm example, application previews and Android checks.

- **Farmer** shows shared pickup windows, truck space and estimated costs. Open a booked pickup to discuss changes with the driver.
- **Driver** shows the available loads under **Pickups**. Tap one for the farmer, vehicle checks and booking action. **Auto** compares shared routes.
- **Admin** shows the driver and remaining route in **Live**. A farmer sees the road to their own pickup when it is next, then the final market leg.

## Before booking

Farmer and Driver accounts need approval. Open **Profile**, submit your district and request a check. In **Admin → Reviews**, check the original documents and approve or return the submission. Each vehicle needs approval and its own schedule. On a local HTTP connection, use in-person review.

The [fleet walkthrough](docs/FLEET.md) covers shared pickups, separate market suggestions and assigning a second driver. Book multiple trucks on one date. Starting a trip closes only that vehicle for new pickups on the trip date. The same person can drive the next truck after delivery. A second approved driver can take it out at the same time.

## Manage users in Admin

Open **Settings → Users → Farmers or Drivers**. Select a person to inspect and delete individual records, clear their activity or delete their account.

[Admin guide and screenshots](docs/ADMIN.md) · [Users](docs/screens/admin-users.png) · [Request details](docs/screens/admin-request.png)

## Book a driver

Use **Farmer → New → Pickup date** to see other farmers’ public pickups in AD or BS. Choose **Any time** for a flexible date, **Set hours** for a range or **1 hour** for a fixed window. Pick a market, post the load and compare drivers by name, plate, vehicle type, capacity and estimated share.

In **Driver → Schedule**, select the vehicle, date, **All day** or **Set hours**, then pin your start and save. If **Auto** has no route, check the reason beside each blocked pickup. The [booking guide](docs/BOOKING.md#flexible-pickups) shows a two-farmer example and how to fix a missing shift.

Tap **Message driver** for a pickup question. Both apps have **Alerts → Messages**.

**New pickups share the whole vehicle price.** The load costs NPR 10/kg. Each distinct farmer also pays an equal share of the unused capacity. A single farmer pays the full price. On a 1,000 kg truck, 600 kg and 300 kg cost **NPR 6,500** and **NPR 3,500**. [See the calculation, booking alerts and screenshots](docs/SHARING.md).

With **Open matching**, set the largest truck you agree to cover alone. For a demo, post two loads for the same date and market pin, then choose **Driver → Home → Auto → Review shared route**. **Review offers** lets the farmer decide on each driver first.

**Missing a pin?** Open the pickup in Driver and tap **Send offer and request pins**. In Farmer, confirm the missing place and tap **Save map pins**. Each approval can add a stop to the same unstarted trip, even for two posts from one farmer. [See the 295 kg example](docs/DISPATCH.md#combine-pickups-with-a-missing-pin).

[Choose pickups](docs/screens/manual-choices.png) · [Driver board](docs/screens/auto-choices.png) · [Pickup filters](docs/screens/driver-filters.png) · [Verification](docs/screens/fleet-review-admin.png) · [Route review](docs/screens/shared-cost.png)

[Ride walkthrough, screenshots, cost example and verification setup](docs/RIDES.md)

[Active pickups](docs/screens/active-pickups.png) · [Delivery history](docs/screens/delivery-history.png) · [Offer pickup](docs/screens/offer-combination.png) · [Receive an alert](docs/screens/live-banner.png) · [Farmer fare](docs/screens/my-share.png)

**Auto** checks for eligible single and shared routes every 20 seconds while the board is open. Use **Filters → Vehicle for Auto** if you have more than one vehicle category. **Choose pickups** lets you select one vehicle and exactly the farmer posts to check. The route keeps previous bookings. See [route selection and constraints](docs/DISPATCH.md#compare-shared-routes).

**Accept route** reserves space and sends suggested pickup times. **Practice trip** rehearses the stops without changing bookings. **Start trip · Live GPS** requires a fresh position. It unlocks on the scheduled Nepal date once the shift and the earliest pickup window have opened. Use **Add pickups** before starting to check the remaining space, cargo compatibility and road time.

Farmer Home shows active pickups by status. Alerts contains clickable delivery history. Farmers can cancel before departure or remove a closed record from their history. Admins can still view or delete that record. Use **Admin → Live** to follow active rides and **Admin → Reviews** for document checks.

Choose a pickup date in AD or BS and select a driver, even if they have no shift yet. The driver can set a shift, decline, or review and accept a pooled route. On the delivery day, booked farmers can follow the driver when location sharing is on.

[Booking walkthrough and phone alert setup](docs/BOOKING.md) · [Calendar](docs/screens/bs.png) · [Driver list](docs/screens/detail.png) · [Inbox](docs/screens/inbox.png) · [Route map](docs/screens/trip.png)

## Earlier screens

| [ATPRO Farmer](apps/mobile/farmer) | [ATPRO Driver](apps/mobile/driver) | [ATPRO Admin](apps/mobile/admin) |
| --- | --- | --- |
| ![Farmer welcome](docs/screens/farmer-home.png) | ![Driver welcome](docs/screens/driver-home.png) | ![Admin sign-in](docs/screens/admin-home.png) |
| Post produce and track a shared trip | Review loads and accept routes | Monitor requests and trips |
| ![Farmer trip progress](docs/screens/farmer.png) | ![Driver pickup board](docs/screens/driver.png) | ![Admin activity](docs/screens/admin.png) |

[Farmer registration](docs/screens/signup.png) · [Driver route review](docs/screens/plan.png) · [Dispatch walkthrough](docs/DISPATCH.md)

These previews render the separate entry points at phone width in a browser test harness. The workflow uses sample accounts, test pins, a simulated GPS position and OSRM road estimates. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). GPS permission, native storage, hardware back and actual installation still need a phone check.

## Run on Kali

Use Node 22.13+ and npm. Stop the old API and Expo terminals with Ctrl+C before updating. Keep your current mobile .env and API data.

### 1. Start one API

```bash
cd ~/ATPRO
# Back up an untracked lockfile from the previous mobile install, if present.
lock=apps/mobile/package-lock.json
if [ -f "$lock" ] && ! git ls-files --error-unmatch "$lock" >/dev/null 2>&1; then
  mv "$lock" "$HOME/atpro-lock-$(date +%s).json"
fi
git pull --ff-only origin main
cd apps/api
HOST=0.0.0.0 npm start
```

For the first admin account, run `npm run create-admin` in the API folder while the server is stopped, then start the API. This prompts for a name, unique email and a hidden 12–128 character password. There is no public admin signup. Existing accounts continue to work in their corresponding apps. Sign in again after moving from the old combined app.

### 2. Install the mobile workspaces once

```bash
cd ~/ATPRO/apps/mobile
npm ci
test -f .env || cp .env.example .env
hostname -I
nano .env
```

The three start commands load the same **apps/mobile/.env**. Set `EXPO_PUBLIC_API_URL=http://192.168.1.66:4100` with your current laptop Wi-Fi address. Omit the trailing /api. Connect the laptop and phone to the same trusted private Wi-Fi. Open that address followed by `/api/health` in the phone browser and check for `{"status":"ok"}`.

### 3. Preview the three projects

Run each command in its own terminal. Keep the API and the projects you are testing running.

| App | Command | Metro port |
| --- | --- | --- |
| Farmer | `cd ~/ATPRO/apps/mobile && npm run farmer` | 8081 |
| Driver | `cd ~/ATPRO/apps/mobile && npm run driver` | 8082 |
| Admin | `cd ~/ATPRO/apps/mobile && npm run admin` | 8083 |

Scan each terminal's QR with a compatible Expo Go. You can test each app on a different phone or switch projects in Expo Go. Expo Go previews projects inside its own installation. Use native builds to get three separate launcher icons.

### 4. Install separate Android development builds

With a working Android SDK, JDK, and USB-debugging device or emulator, stop the preview servers from step 3. From **apps/mobile**, run the following commands in separate terminals. Each builds and launches one app with its own development server.

```bash
npm run android --workspace @atpro/farmer
npm run android --workspace @atpro/driver
npm run android --workspace @atpro/admin
```

| App | Android application ID and iOS bundle identifier |
| --- | --- |
| ATPRO Farmer | `com.chiranjibioli.atpro.farmer` |
| ATPRO Driver | `com.chiranjibioli.atpro.driver` |
| ATPRO Admin | `com.chiranjibioli.atpro.admin` |

## Test the shared workflow

See the [step-by-step pooling demo and algorithm walkthrough](docs/DISPATCH.md) for screenshots, order calculations and the four-stop test.

1. In Driver, add a covered 500 kg mini truck. Set tomorrow’s shift from 08:30 to 17:00 and pin its starting place.
2. In Farmer, post 300 kg of tomatoes with **Open matching**, a public pickup place and a market. Pin both. Open **Driver → Home → Pickups** and refresh. **Inbox** contains requests sent to a specific driver.
3. Review and accept the route. Before starting the ride, post 200 kg of compatible carrots from a second account. Use the same date, destination name and pin.
4. Open **Trips → View booking → Add pickups**, then **Review updated trip → Update trip**. Check the estimated share for both farms before starting. On the trip day, open **Trips**, start at or after the first scheduled pickup time during your shift and confirm arrival and weight at both pickups before delivery. Check the new status in Farmer and Admin.

If a post is missing, run `npm run check-pickups` from the API folder. The read-only report shows whether each pickup is visible, closed or booked. Older posts remain invitation-only until edited. Choose **Edit pickup → Open matching** to allow eligible drivers to book directly.

## Verify the code

```bash
cd ~/ATPRO/apps/api
npm test
cd ../mobile
npm run check
npm run bundle
```

The test suite runs the three client modules against a temporary API. The Android export check verifies that each bundle contains only its own dashboard and role-specific API routes. It also checks that Admin contains no public registration call. The exported JavaScript bundles are development checks, not installable APK files.

## Development limits

Use fictional identities and public landmarks during development. Document approval is mandatory. See the [ride guide](docs/RIDES.md) for optional phone verification. Keep the JSON data file and .env out of Git. Production deployment still needs HTTPS, a multi-user database, email verification and recovery, and a routing service sized for its traffic.

Interactive maps and links use [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Farmer and Driver use Expo Location for place lookup. Road previews send pins to [OSRM](https://project-osrm.org/) for distance and duration estimates. Use the public service only for light testing. Set `ATPRO_OSRM_URL` on the server to a trusted public HTTPS OSRM origin to change providers.
