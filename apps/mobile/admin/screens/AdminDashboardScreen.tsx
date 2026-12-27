import { HelpPress as Pressable } from '../../src/components/Help';
import React from 'react';
import { Text, View } from 'react-native';
import { km, vehicleLabel, when } from '../../src/domain/forms';
import { requestBoard } from '../api';
import { Requests } from '../../src/components/Requests';
import { useFeed, useNav } from '../../src/navigation';
import { c, Button, Page, s } from '../../src/components/ui';
export function AdminDashboardScreen() {
  const { token, go } = useNav();
  const feed = useFeed(() => requestBoard(token));
  const stats = feed.data?.summary;
  return (
    <Page root title="Operations" feed={feed}>
      {stats ? (
        <View style={[s.card, { borderRadius: 15, gap: 14, borderColor: '#DCE3EA' }]}>
          <Text style={[s.h, { fontSize: 17, color: c.blue }]}>Network overview</Text>
          <View style={s.between}>
            {(['farmer', 'driver'] as const).map((role) => (
              <Pressable
                key={role}
                title={role === 'driver' ? 'Drivers' : 'Farmers'}
                description={'Browse ' + role + ' accounts and work records.'}
                accessibilityRole="button"
                onPress={() => go({ name: 'users', role })}
                style={[s.grow, { gap: 2 }]}
              >
                <Text style={[s.title, { color: c.blue }]}>
                  {role === 'farmer' ? stats.farmers : stats.drivers}
                </Text>
                <Text style={[s.label, { color: c.blue }]}>
                  {role === 'farmer' ? 'Farmers' : 'Drivers'} ›
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={s.line} />
          <View style={s.between}>
            <Text style={s.body}>{stats.vehicles} vehicles</Text>
            <Text style={s.body}>{stats.activeTrips} active trips</Text>
          </View>
        </View>
      ) : null}
      <Text style={s.h}>All requests ({feed.data?.requests.length})</Text>
      <Requests
        board={feed.data}
        renderDetails={(item) => (
          <>
            {item.trip ? (
              <View style={s.group}>
                <Text style={s.label}>
                  {item.trip.driverName} · Stop {item.trip.sequence} of {item.trip.totalStops}
                </Text>
                <Text style={s.label}>{vehicleLabel(item.trip)}</Text>
                {item.trip.suggestedAt ? (
                  <Text style={s.tiny}>Suggested pickup · {when(item.trip.suggestedAt)} NPT</Text>
                ) : null}
                {item.trip.rideStatus === 'in_transit' && item.trip.tripId ? (
                  <Button
                    label="Track ride"
                    onPress={() => go({ name: 'monitor', id: item.trip!.tripId! })}
                  />
                ) : null}
                {item.trip.weightKg !== undefined ? (
                  <Text style={s.body}>
                    {item.trip.weightKg} kg on route · {km(item.trip.distanceMeters ?? 0)}
                    {' · '}
                    {km(item.trip.savedMeters ?? 0)} saved
                  </Text>
                ) : null}
              </View>
            ) : item.status === 'pending' ? (
              <Text style={s.label}>
                {item.onBoard === false
                  ? 'Window closed · reschedule'
                  : item.openMatching
                    ? 'On board · Open matching'
                    : item.allowProposals
                      ? 'On board · Reviewing offers'
                      : 'On board · Invite only'}
              </Text>
            ) : null}
            {item.farmerId ? (
              <Pressable
                title="View request"
                description="Inspect the original pickup and linked bookings."
                accessibilityRole="button"
                style={{ paddingVertical: 8 }}
                onPress={() =>
                  go({ name: 'record', id: item.farmerId!, kind: 'requests', recordId: item.id })
                }
              >
                <Text style={[s.label, { color: c.blue }]}>View request ›</Text>
              </Pressable>
            ) : null}
          </>
        )}
      />
    </Page>
  );
}
