import React from 'react';
import { Text, View } from 'react-native';
import { km } from '../../src/domain/forms';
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
        <View style={[s.hero, { backgroundColor: '#152F49' }]}>
          <Text style={[s.kicker, { color: '#A5DEFF' }]}>Network overview</Text>
          <View style={s.wrap}>
            {Object.entries({
              Farmers: stats.farmers,
              Drivers: stats.drivers,
              Vehicles: stats.vehicles,
              'Active trips': stats.activeTrips,
            }).map(([label, n]) => (
              <View key={label} style={{ width: '47%' }}>
                <Text style={[s.title, { color: c.white }]}>{n}</Text>
                <Text style={[s.body, { color: c.mint }]}>{label}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <Text style={s.h}>All requests ({feed.data?.requests.length})</Text>
      <Requests
        board={feed.data}
        renderDetails={(item) =>
          item.trip ? (
            <View style={s.group}>
              <Text style={s.label}>
                {item.trip.driverName} · Stop {item.trip.sequence} of {item.trip.totalStops}
              </Text>
              {item.trip.rideStatus === 'in_transit' && item.trip.tripId ? (
                <Button label="Track ride" onPress={() => go({ name: 'monitor', id: item.trip!.tripId! })} />
              ) : null}
              {item.trip.weightKg !== undefined ? (
                <Text style={s.body}>
                  {item.trip.rideStatus === 'in_transit' && item.trip.tripId ? (
                    <Button
                      label="Track ride"
                      onPress={() => go({ name: 'monitor', id: item.trip!.tripId! })}
                    />
                  ) : null}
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
          ) : null
        }
      />
    </Page>
  );
}
