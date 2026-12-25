# Manage users and clear test data

Sign in to **ATPRO Admin** and open **Settings → Users**. Choose **Farmers** or **Drivers** and search by name or email. Open one person to see their verification status, contact information and activity. The counts on **Home** also open the corresponding lists.

| Settings | Users | Farmer details |
| --- | --- | --- |
| ![Admin settings](screens/admin-settings.png) | ![Farmer directory](screens/admin-users.png) | ![Farmer profile and activity](screens/admin-member.png) |

## Delete just one item

Open a heading under **Activity**. Tap a record to check the date, places, load, status and available fare details. Scroll to **Delete** and confirm. **Go back** cancels the deletion. A farmer's **Remove from history** only hides an item from that farmer, so an admin can still find it here.

| Requests | Request details |
| --- | --- |
| ![One farmer's requests](screens/admin-activity.png) | ![Delete one request](screens/admin-request.png) |

Drivers have trips, vehicles, schedules, invitations, pickup offers and alerts. The trip page lists pickups in route order. Select **Track ride** for a trip in progress.

| Driver details | Trip details |
| --- | --- |
| ![Driver activity](screens/admin-driver.png) | ![Shared trip](screens/admin-trip.png) |

- Deleting a booked pickup before departure releases its load. Other farmers stay booked and the driver needs a fresh route and estimate.
- Deleting an unstarted trip returns its requests to Pending. Removing a vehicle also clears its shifts, offers and trips. A shift with a booking is protected.
- For completed trips, farmers keep their own fare receipts when a driver or trip is removed. Removing one farmer's delivery preserves the remaining shares. Route distance still describes the original trip.
- A ride in progress protects its trip, requests, vehicle and participating accounts from individual deletion. If data changes during confirmation, refresh the page and review the current details.

## Clear one person's activity or delete their account

Scroll down on the person's profile. **Clear activity** signs them out and clears their work while keeping their login and registered vehicles. **Delete account** also removes the login and vehicles. Type **DELETE** and confirm the name and email. Admin accounts are excluded. These actions have no in-app undo or automatic individual backup.

## Reset the demo server

Open **Settings → Reset test data**. This affects **everyone connected to this API**, including any real records on that server. Use it only for a demo database. Strict verification mode hides this screen and the API rejects bulk resets.

| Option | Records kept |
| --- | --- |
| **Clear activity** | All accounts and registered vehicles |
| **Keep admins only** | All admin accounts and their sessions |

Both options clear requests, bookings, trips, schedules, offers and alerts. Farmers and drivers are signed out. Check the counts, scroll down and type **RESET**. If a test ride is running, the app requires **RESET RIDES** because the reset also erases those rides. Confirm the final prompt.

[View the reset screen](screens/admin-reset.png)

The API saves one private backup beside the data file before a bulk reset. The default path is `apps/api/data/auth.json.before-reset.bak`. It includes sensitive account and transport data, excludes live sessions and verification challenges, and is replaced on the next bulk reset. The reset stops if the backup fails. There is no in-app restore.

These screenshots show the Expo components in a phone-width browser test with temporary accounts and the local API. The test uses simulated native storage, confirmation dialogs and route distances.
