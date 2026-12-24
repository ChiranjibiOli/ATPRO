import React, { useState } from 'react';
import { Text, View, Pressable } from 'react-native';
import { CalendarDays, Inbox, Route, Truck, type LucideIcon } from 'lucide-react-native';
import { driverOverview, driverOffers, requestBoard, type Board } from '../auth/client';
import { findListings } from '../domain/forms';
import { useFeed, useNav } from '../navigation';
import { Button, c, Field, LoadCard, Page, s } from '../components/ui';

function Requests({ board }: { board?: Board }) {
  const [search, setSearch] = useState('');
  const items = findListings(board?.requests ?? [], search);
  return (
    <>
      <Field
        label="Search requests"
        placeholder="Crop, place or status"
        value={search}
        onChangeText={setSearch}
      />
      {!items.length ? (
        <Text style={s.body}>
          {search ? 'No matching requests.' : 'No requests yet. Pull down to refresh.'}
        </Text>
      ) : null}
      {items.map((item) => (
        <LoadCard key={item.id} item={item} />
      ))}
    </>
  );
}
export function AdminDashboardScreen() {
  const { token } = useNav();
  const feed = useFeed(() => requestBoard(token, 'admin'));
  const stats = feed.data?.summary;
  return (
    <Page root title="Operations" feed={feed}>
      {stats ? (
        <View style={s.hero}>
          <Text style={[s.kicker, { color: c.lime }]}>Network overview</Text>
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
export function DriverDashboardScreen() {
  const { token, go } = useNav();
  const feed = useFeed(async () => {
    const [board, overview, offers] = await Promise.all([
      requestBoard(token, 'driver'),
      driverOverview(token),
      driverOffers(token),
    ]);
    return {
      board,
      vehicles: overview.vehicles,
      count: offers.offers.filter((o) => o.status === 'proposed').length,
    };
  });
  const shortcuts: [string, LucideIcon, 'offers' | 'trips' | 'vehicle' | 'shift'][] = [
    ['Offers', Inbox, 'offers'],
    ['Trips', Route, 'trips'],
    ['Vehicle', Truck, 'vehicle'],
    ['Schedule', CalendarDays, 'shift'],
  ];
  return (
    <Page root title="Pickup board" feed={feed}>
      <View style={s.between}>
        {shortcuts.map(([label, Icon, name]) => (
          <Pressable
            key={name}
            onPress={() => go({ name })}
            accessibilityRole="button"
            style={[s.grow, { alignItems: 'center', gap: 6 }]}
          >
            <View
              style={[
                s.icon,
                {
                  backgroundColor: name === 'offers' ? c.lime : c.white,
                  width: 52,
                  height: 52,
                  borderRadius: 18,
                },
              ]}
            >
              <Icon color={c.green} size={23} />
            </View>
            <Text style={s.tiny}>
              {label}
              {name === 'offers' && feed.data?.count ? ' (' + feed.data.count + ')' : ''}
            </Text>
          </Pressable>
        ))}
      </View>
      {!feed.data?.vehicles.length ? (
        <View style={s.hero}>
          <Text style={[s.h, { color: c.white }]}>Get ready for pickups</Text>
          <Text style={[s.body, { color: c.mint }]}>
            Add your vehicle and a shift so farmers can invite you.
          </Text>
          <Button variant="lime" label="Add vehicle" icon={Truck} onPress={() => go({ name: 'vehicle' })} />
        </View>
      ) : null}
      <Text style={s.body}>
        Open loads from farmers. To accept a trip, review your invitations in Offers.
      </Text>
      <Requests board={feed.data?.board} />
    </Page>
  );
}
