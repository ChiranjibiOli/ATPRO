# Sharing a truck in ATPRO

See [time changes, route privacy and practice trips](LIVE-TRIPS.md).

## Choose a date

Open **Farmer → New → Pickup date**. A dot marks a day with potentially compatible public pickups. Select a window to narrow the list. Switch between **AD** and **BS** to see the same day in Nepal time. Unmarked dates are still available.

| AD date | Same day in BS | Other pickups |
| --- | --- | --- |
| ![December calendar](screens/community-calendar.png) | ![Poush calendar](screens/shared-bs.png) | ![Kalimati pickup](screens/share-times.png) |

Select a window to see the market, category, handling and other pickup times. Booked trucks show free space and an estimated stop time when available. Unbooked requests show **Seeking a driver**. **Use window and market pin** copies the date, time and destination after confirmation. Check the market location and set your own pickup pin. The app still checks loading time, weight, handling, vehicle, market pin, road travel and delivery limits before booking.

A public post shares the calendar details described on the confirmation screen. Other farmers cannot see your name, phone or pickup pin on the calendar. **Choose driver** keeps the date off that calendar. A date suggestion reserves no space.

## Check the fare

**Farmer’s total = load in kg × NPR 10 + unused kg × NPR 10 ÷ distinct farmers on the truck.**

For a 1,000 kg vehicle the full price is NPR 10,000.

| Loads | Unused capacity | Unused cost per farmer | Farmer totals in load order |
| --- | ---: | ---: | --- |
| 500 kg alone | 500 kg | NPR 5,000 | NPR 10,000 |
| 600 and 300 kg | 100 kg | NPR 500 | NPR 6,500 and 3,500 |
| 300, 200 and 100 kg | 400 kg | about NPR 1,333.33 | NPR 4,333.34, 3,333.33 and 2,333.33 |
| 600 and 400 kg | 0 kg | NPR 0 | NPR 6,000 and 4,000 |

The API uses integer grams and paisa. It assigns leftover paisa in stable farmer ID order so route changes cannot move the rounding difference. Multiple posts by one farmer count once. The app distributes that farmer’s unused charge among their posts in proportion to the load.

| Driver route review | Farmer estimate |
| --- | --- |
| ![Route for two farmers](screens/shared-cost.png) | ![Load charge and unused capacity](screens/my-share.png) |

**Review offers** lets you check the vehicle, current estimate and full solo price before accepting. **Choose driver** shows the same warning before you send the invitation. In **Open matching** you approve a maximum vehicle capacity in advance. For example, a 700 kg limit caps the solo fare at NPR 7,000 and excludes larger trucks.

The first alert after you post counts matching drivers. A driver with space may appear later. Open your pickup to compare the number of farmers, pickups already booked, free space and price. Look at both the current share and the solo price. Other farmers may cancel before departure. Estimates update with approved additions, cancellations and actual weights. Pending offers do not reduce what you owe. A truck with a lower solo price can be a safer choice if others might cancel.

Pricing applies to new or edited posts. Older weight-only bookings stay separate. Delivery saves the final fare. ATPRO does not collect money or guarantee payment.

## Message about a pickup

1. Open a pickup and tap **Message driver** or **Message farmer**. Send one introduction per pickup and driver, even if the driver has multiple vehicles.
2. The recipient can accept or decline under **Alerts → Messages**. Accepting chat alone leaves the booking unchanged. A confirmed booking also opens chat with the selected driver unless a chat request was declined.
3. The active conversation refreshes every five seconds. Each message can contain up to 500 characters. The API keeps the most recent 100 messages per conversation. Phone alerts require push setup. In-app alerts work while signed in.
4. Booking removes conversations with other drivers. Cancellation or delivery clears the conversation and its alert links. The delivery receipt stays in the farmer’s history.

| One introduction | After acceptance |
| --- | --- |
| ![Message request](screens/chat-request.png) | ![Pickup conversation](screens/shared-chat.png) |

These screenshots use the app screens in a mobile-sized browser with test accounts and simulated road times. The API tests exercise booking, access controls, fare updates and cleanup using temporary data.
