import React from 'react';
import { Text, View, Pressable } from 'react-native';
import { CalendarDays, Inbox, Route, Truck, type LucideIcon } from 'lucide-react-native';
import { driverOverview, driverOffers, requestBoard } from '../api';
import { Requests } from '../../src/components/Requests';
import { useFeed, useNav } from '../../src/navigation';
import { Button, c, Page, s } from '../../src/components/ui';
export function DriverDashboardScreen() {
  const { token, go } = useNav();
  const feed = useFeed(async () => {
    const [board, overview, offers] = await Promise.all([
      requestBoard(token),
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
                  backgroundColor: name === 'offers' ? '#FFD299' : c.white,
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
