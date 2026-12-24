import React from 'react';
import { Text, View } from 'react-native';
import { requestBoard } from '../api';
import { Requests } from '../../src/components/Requests';
import { useFeed, useNav } from '../../src/navigation';
import { c, Page, s } from '../../src/components/ui';
export function AdminDashboardScreen() {
  const { token } = useNav();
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
      <Requests board={feed.data} />
    </Page>
  );
}
