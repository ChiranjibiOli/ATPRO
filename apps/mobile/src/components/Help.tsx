import React from 'react';
import { Alert, Pressable as NativePressable, type PressableProps } from 'react-native';

// Keep the everyday screen short. These descriptions are also available to
// screen readers and holding an action must never activate it.
const descriptions: Record<string, string> = {
  Home: 'Return to your dashboard and refresh the latest activity.',
  New: 'Post produce, choose a market and set a pickup window.',
  Alerts: 'Open updates, booking decisions and delivery history.',
  Inbox: 'Review requests sent directly to your vehicles. Accept or decline each one separately.',
  Trips: 'Add pickups before departure, assign a driver or start a trip.',
  Profile: 'Manage your account, verification documents and password.',
  Settings: 'Find users and manage their bookings and records.',
  Live: 'View trips that drivers have started and their latest shared positions.',
  Reviews: 'Check submitted farmer and vehicle documents before approving accounts.',
  Vehicle: 'Register a vehicle and check its capacity and body type.',
  Schedule: 'Set the date, working hours and map pin where your vehicle will start.',
  Filters: 'Narrow pickups and shared routes by product, date, distance or vehicle.',
  Refresh: 'Check for new requests and changes without leaving this screen.',
  Back: 'Go back one screen. Unsaved form changes will be lost.',
  Search: 'Enter a product, category, pickup place or market to narrow the results.',
  'Use GPS':
    'Sort by straight-line distance from a one-time phone location. Routes still start at the scheduled pin.',
  'Use shift': 'Clear the phone location and measure distance from the scheduled start.',
  'Dismiss alert': 'Hide this message. You can still open it from Alerts.',
  'Choose pickups': 'Select your vehicle and the farmer posts to include. Existing stops stay booked.',
  'Check route': 'Check your exact selection against the truck, time windows and road distances.',
  'Update schedule': 'Save the new loading time and let farmers know about changes to their pickup.',
  'Request time change':
    'Propose new hours on the booked day. Your current window stays in place until approval and route checks succeed.',
  'Confirm pickup time': 'Send an acknowledgement of the suggested time in this chat.',
  'Request location clarification': 'Ask for a landmark near the pickup. This sends a message.',
  'Approve & check route': 'Recalculate travel and check every pickup, load and delivery time before saving.',
  'Arrived at market · Deliver':
    'Confirm market arrival and delivery together using a fresh location near the market pin.',
  'Review shared route': 'Check each pickup, its estimated fare and order before confirming the trip.',
  'How this route fits': 'Compare separate trips with the merged route and check timing and free space.',
  'Next groups': 'Check more pickup groups for your vehicles, markets and shift dates.',
  'Previous route': 'Compare the previous combination without changing the booking.',
  'Next route': 'Compare the next combination without changing the booking.',
  'Offer pickup': 'Send the farmer a proposal for this vehicle. Space is booked only after approval.',
  'Accept offer': 'Book this driver for your pickup. Other offers for the same post will close.',
  'Accept route': 'Book the stops shown here. Start the ride separately when you leave.',
  'Update trip': 'Keep existing bookings and add only the new stops shown in this review.',
  'Review route': 'Check the pickup order, timing and fares before deciding whether to book.',
  'Review & accept': 'Check this invitation with any existing bookings. You confirm on the following screen.',
  'Request driver': 'Invite only this driver. Booking is confirmed when they accept.',
  'Request this date': 'Invite the driver to set a shift for your date and review your pickup.',
  'Review offers': 'Drivers can propose a pickup. You choose which offer to accept.',
  'Open matching': 'An eligible driver can book your goods directly, including on a shared route.',
  'Choose driver': 'Select one vehicle to invite after saving your pickup.',
  'Find on map': 'Look up this place in Nepal and attach its map pin to your booking.',
  'Use my location': 'Use this phone’s position once to pin your current location.',
  'Pickup date': 'Choose the day in the AD or BS calendar. All times are in Nepal time.',
  'Any time':
    'The route sets a suggested pickup time on your chosen date. Choose Set hours if you need a smaller window.',
  'All day': 'Your shift covers the selected date in Nepal time. The start pin is still required.',
  'Set hours': 'Choose the earliest and latest time you are available on that date.',
  '1 hour': 'Allow the driver one hour from the time you choose to reach the pickup.',
  'Set schedule': 'Choose your working hours and pin your vehicle’s starting point for this date.',
  'Deliver by': 'Optional latest time the goods must reach the market that day.',
  'Max. hours in transit': 'The longest your goods can travel from pickup to market, including other stops.',
  'Weight (kg)': 'Enter the expected load in kilograms. The final price uses the weight collected.',
  Messages: 'See your private chats and respond to new requests.',
  'Message driver': 'Ask this driver about the available space or time for this pickup.',
  'Message farmer': 'Ask about this pickup. The first message needs a reply or a booking to continue.',
  'Accept chat': 'Allow further messages about this pickup without booking it.',
  'Decline chat': 'Close this message request for this pickup.',
  'Largest vehicle you’ll cover (kg)': 'Limits the full vehicle fare if you are the only farmer on the trip.',
  'Estimated fare':
    'NPR 10 per kg for the goods. Farmers on a shared fare divide the cost of empty space equally.',
  Standard: 'Produce that needs no special covering or cooling.',
  Chilled: 'Only refrigerated vehicles can carry this load.',
  Fragile: 'This requires a covered or refrigerated vehicle.',
  'Strong odor': 'Keep this load away from odor-sensitive produce.',
  'Odor sensitive': 'Keep this load away from strong-smelling produce.',
  'Start trip': 'Check your departure time and starting place. Only a confirmed start sends arrival times.',
  'Practice trip': 'Try the stops without changing the booking or sending notifications.',
  'Add pickups': 'Before departure, check if more loads fit your truck and delivery times.',
  'Start ride': 'Recheck the route and send pickup estimates to farmers.',
  Pending: 'Waiting for a confirmed booking. Open the pickup to see offers or make changes.',
  Assigned: 'The driver has accepted the pickup. Arrival estimates start at departure.',
  'On ride': 'Show pickups on trips that have already started.',
  Decline: 'Reject this request without creating a booking.',
  'Check map pin': 'Open the saved location on a map before you confirm it.',
};
export function help(label: string, fallback?: string) {
  const description =
    descriptions[label] ??
    (label.startsWith('Start ride') ? descriptions['Start ride'] : fallback) ??
    (/^Delete|^Remove|^Cancel/.test(label)
      ? 'Review what will be removed before confirming this action.'
      : /^Verified|^Documents approved/.test(label)
        ? descriptions.Profile
        : /^Review/.test(label)
          ? 'Check the details before you confirm.'
          : /^Save|^Update/.test(label)
            ? 'Save the current details and refresh the related information.'
            : 'Tap to ' + label.charAt(0).toLowerCase() + label.slice(1) + '.');
  return {
    accessibilityHint: description,
    onLongPress: () => Alert.alert(label, description, [{ text: 'Got it' }]),
  };
}
export function HelpPress({
  title,
  description,
  ...props
}: PressableProps & { title?: string; description?: string }) {
  const name = title ?? props.accessibilityLabel;
  return <NativePressable {...(name ? help(name, description) : {})} {...props} />;
}
