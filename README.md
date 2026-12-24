# ATPRO • Agricultural Transport Route Optimization

ATPRO helps farmers and drivers combine compatible pickups into a single market trip in Nepal. The Android-first Expo app talks to a Node.js API. The local setup needs no paid map key.

## Screens

These phone-width previews render the mobile components in a web test harness with sample accounts and test pins. The trip shown used an OSRM road matrix. Native Android location permission, device geocoding and hardware back still need a device check.

| Welcome | Create account | Farmer |
|---|---|---|
| ![Welcome](docs/screens/home.png) | ![Farmer signup](docs/screens/signup.png) | ![Farmer requests](docs/screens/farmer.png) |

| Driver board | Optimized route | Admin |
|---|---|---|
| ![Public pickup names](docs/screens/driver.png) | ![Two-stop itinerary](docs/screens/plan.png) | ![Request monitor](docs/screens/admin.png) |

## Run on Kali and Android

Use Node 22.13+ and a compatible Expo Go on Android. Connect the laptop and phone to the same trusted private Wi-Fi. Stop the existing API and Metro processes with Ctrl+C in their terminals before updating. Keep your existing mobile .env.

In terminal one, from your clone, run the following. Skip the admin command if you already have an admin.

```bash
cd ~/ATPRO
git pull --ff-only origin main
cd apps/api
npm run create-admin
HOST=0.0.0.0 npm start
```

Create an admin interactively while the API is stopped. Use a unique test email and a password of 12–128 characters. There is no shared password or public admin signup. Running the command again with an existing email leaves that account unchanged.

In terminal two, install the new mobile dependencies and start Expo.

```bash
cd ~/ATPRO/apps/mobile
npm install
test -f .env || cp .env.example .env
hostname -I
nano .env
npx expo start -c
```

Set `EXPO_PUBLIC_API_URL=http://192.168.1.66:4100` with your current laptop Wi-Fi address. Omit the trailing /api. In the phone browser, open the same address followed by `/api/health` and check for `{"status":"ok"}`. Scan Metro's QR in Expo Go. Keep both terminals running. If port 4100 is already in use, check `ss -ltnp 'sport = :4100'` before restarting the old server.

## Demonstrate the workflow

1. Create a Driver account. Sign in, add a covered mini truck with 500 kg payload, and set tomorrow's shift from 08:30 to 17:00. Pin the starting place.
2. Create two Farmer accounts with separate email addresses. Post 300 kg of tomatoes and 200 kg of carrots. Use standard handling, tomorrow at 09:00, different public pickup names, and the exact same market name and pin. Check each map pin. The account icon opens sign-out for testing on one phone.
3. Open each request, review eligible vehicles, then invite the same truck from both Farmer accounts. A listing alone gives no driver the right to book it.
4. Open Driver → Offers → Review route. Check the load, stop order, road estimates and waiting time, then accept. Feasibility depends on the chosen places and times. Confirm pickups in order and then delivery under Trips.
5. Sign in as Admin to search requests by crop, place, farmer name or status. Check both farmers' individual delivery progress.

See [the dispatch design and API walkthrough](docs/DISPATCH.md) for scope, constraints and tests.

## Verification

```bash
cd ~/ATPRO/apps/api
npm test
cd ../mobile
npm test
npm run typecheck
npx expo export --platform android --output-dir dist
```

## Development limits

The API uses a single-process JSON store in `apps/api/data/auth.json`. Use test accounts and public landmarks only on the local HTTP demo. Keep the data file and .env out of Git. The app stores bearer tokens in Expo SecureStore. Production deployment still needs HTTPS, a multi-user database, email verification and recovery, and a routing service sized for its traffic.

Map links use [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The phone resolves places through Expo Location. Road previews send pins to [OSRM](https://project-osrm.org/) for distance and duration estimates. Use the public service only for light testing. Set `ATPRO_OSRM_URL` on the server to a trusted public HTTPS OSRM origin to change providers.
