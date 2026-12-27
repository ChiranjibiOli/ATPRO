# Booking by date and tracking a pickup

[Current ride screens, cost and verification setup](RIDES.md)

These earlier screenshots use sample accounts and dates. The map uses OpenStreetMap tiles, an OSRM route and a simulated driver position.

| AD calendar | BS calendar | Nepal time |
| --- | --- | --- |
| ![Gregorian picker](screens/date.png) | ![Bikram Sambat picker](screens/bs.png) | ![Hour and minute picker](screens/time.png) |

## Request a driver

1. In **Driver → Vehicle**, register a covered 500 kg vehicle. Leave tomorrow unscheduled and close Driver.
2. In **Farmer → New pickup**, enter 300 kg of tomatoes. Select **Choose driver**. Pin a public meeting place and the market.
3. Select tomorrow in AD or BS. The same day appears in both calendars. Choose an hour and minute in Nepal time, for example 09:00. Use the + or − button for a one-minute change. The earliest valid pickup is more than ten minutes away. The latest is 365 days ahead.
4. Save the pickup. Choose a vehicle by driver name, type, capacity, shift and remaining space. Search appears when there are more than two options. **Request this date** lets you ask a driver who has no shift for that date. **Request driver** sends the request for a scheduled vehicle. Both require driver acceptance.
5. Reopen **Driver → Inbox**. Review the farmer's name, produce, weight, meeting place, market and time. If prompted, tap **Set shift for this date**. The app preselects the vehicle and date. Check the hours and pin the start. Save to return to Inbox.
6. Choose **Decline** or **Review & accept**. The invitation review keeps existing bookings and adds only this request. Tap **Accept route** to book. To combine multiple invitations first, use **Home → Auto**. When adding to a trip, tap **Update trip**. The [pooling and optimization rules](DISPATCH.md) apply to both booking methods.

| Farmer's driver list | Driver's inbox | Driver's trip |
| --- | --- | --- |
| ![Driver options](screens/detail.png) | ![Pickup request](screens/inbox.png) | ![Driver map](screens/trip.png) |

### What other drivers see

Sending a direct request switches off open matching. The updated mobile board hides it from other drivers. The API can still include the public listing, without exact pins, in the response for older clients. Only the selected vehicle can book it. Prior invitations and unconfirmed plans become invalid. The request stays in the driver's inbox across app closures and API restarts. The deadline is the earlier of the market deadline and one hour after the ready time.

After a decline, choose another driver or edit the pickup to reopen matching. Editing withdraws outstanding invitations. After the deadline, edit the date or time before retrying. An old pickup without published pins needs both pins saved before booking.

**Open matching** lets any eligible driver review a load. **More options** on a scheduled, pinned vehicle includes solo and shared route estimates and a separate 30-minute invitation. That short invitation keeps the existing matching setting.

## Follow a delivery

The first farmer’s requested time and the shift must both have begun. For an earlier rehearsal, use **Practice trip**. On the Nepal pickup date, open **Driver → Trips**, select a booking and tap **Start trip** or start from the saved pin and tap **Share live location**. Allow foreground location access. Keep On the road open. Admin can use **Live** to see an active trip. In **Farmer**, open the booked pickup. Use a second phone to test simultaneous tracking.

- Driver sees the route origin, numbered remaining stops, road line and market. Tap a number to focus on that pickup, **All stops** to fit the route or **Refresh route** to fetch the latest road line. The live marker and the planned road line update separately. The driver confirms collections in order and then delivery.
- Farmer sees their pickup, market, current stop status, estimates and a blue marker for the last shared driver position. Other farms' pins and the driver's start stay private. The location time is the last update time. Route estimates do not use live traffic.
- The app requests a GPS fix about every six seconds. Farmer refreshes every 15 seconds while active and on foreground return. Stop sharing, leave On the road, or background the app to stop updates. Delivery clears the point. If a phone loses its connection, the last sample expires in 90 seconds. The API keeps only the latest point in memory.
- No GPS fix means no live marker. A road lookup failure leaves the ordered pins available. Tile and routing services need internet. Use public landmarks and test data on the local HTTP demo. Use HTTPS before transmitting real personal information.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The device requests visible map tiles. The API sends planned stop coordinates to OSRM. The GPS departure option saves the starting pin for routing. Subsequent position reports are separate.

## Enable Android phone alerts

The inbox works without notification credentials. Remote alerts while Driver is closed require a native Driver build with Expo and Firebase configured. Android Expo Go can test the inbox.

1. Link the **Driver** app to an Expo project. In Firebase, register Android package `com.chiranjibioli.atpro.driver`. Configure the [FCM v1 service account in Expo](https://docs.expo.dev/push-notifications/fcm-credentials/). Keep the private key out of the app and repository.
2. Download the Android client configuration from Firebase. Add these values to the existing `apps/mobile/.env` on the build machine. Keep the existing `EXPO_PUBLIC_API_URL`. Use the actual Expo project ID and an absolute path to the client file.

   ```dotenv
   ATPRO_DRIVER_PROJECT_ID=your-expo-project-uuid
   ATPRO_GOOGLE_SERVICES_FILE=/absolute/path/to/google-services.json
   ```

3. With Android SDK, JDK and a connected device, run from the mobile workspace. Back up any custom native changes before regenerating the local Android project.

   ```bash
   cd ~/ATPRO/apps/mobile
   npm run prebuild:android --workspace @atpro/driver
   npm run android --workspace @atpro/driver
   ```

4. In the installed Driver app, sign in and select **Alerts → Enable phone alerts**. Allow notifications. Put the app in the background and send a direct request from Farmer. Tapping the notification opens the request. A typical preview shows **New pickup request** with weight, date and time. Names and addresses stay out of the notification.
5. Phone alerts are opt-in for the current eight-hour session. Sign-out or expiration stops new sends. Enable them again after signing in. If Expo push security is enabled, set `EXPO_ACCESS_TOKEN` in the **API server environment only**. See [Expo setup](https://docs.expo.dev/push-notifications/push-notifications-setup/).

For Farmer push, use a separate Expo project and Firebase Android app for `com.chiranjibioli.atpro.farmer`. Use `ATPRO_FARMER_PROJECT_ID` and `ATPRO_FARMER_GOOGLE_SERVICES_FILE` for that build. Repeat the build steps with `@atpro/farmer`, then use **Alerts → Enable phone alerts** on the farmer phone. Both apps can register through `/api/auth/notifications`.

The server saves the request first and attempts push delivery separately. A push ticket is not proof of delivery. No receipt processing or retry worker is included. The inbox remains authoritative. A signed-out driver can still see the request on next login.

## API checks

| Endpoint | Access and behavior |
| --- | --- |
| GET /api/farmer/requests/:id/matches | Pickup owner sees vehicle options and eligible driver names. |
| POST /api/farmer/requests/:id/direct | Owner supplies vehicleId and current revision. The server checks the day, pins, handling and capacity before saving. |
| GET /api/driver/offers | Driver sees their inbox, shift requirements and alert setting. |
| POST /api/driver/notifications | Driver registers the Expo token for this session or sends null to disable. |
| POST /api/driver/offers/:id/route | Driver requests a feasible plan after setting the shift. |
| POST /api/driver/plans/:id/accept | Driver confirms the reviewed route. The API rechecks all stops in one transaction. |
| POST /api/driver/offers/:id/decline | The addressed driver declines. No trip is created. |
| GET /api/driver/trips/:id/shape | Assigned driver gets the active route in longitude, latitude order. |
| POST /api/driver/trips/:id/location | Assigned driver sends a point on the pickup date or null to clear it. |
| GET /api/farmer/requests/:id | Owner sees their own progress and the latest unexpired position for their trip. |
