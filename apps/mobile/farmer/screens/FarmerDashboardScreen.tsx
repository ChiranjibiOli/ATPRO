import React from 'react';
import { Text, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { farmerRequests } from '../api';
import { useFeed, useNav } from '../../src/navigation';
import { Button, c, LoadCard, Page, s } from '../../src/components/ui';
export function FarmerDashboardScreen() {
  const { go, token } = useNav();
  const feed = useFeed(() => farmerRequests(token));
  const requests = feed.data?.requests ?? [];
  const pending = requests.filter((r) => r.status === 'pending').length;
  const booked = requests.filter((r) => ['assigned', 'in_transit'].includes(r.status)).length;
  return (
    <Page root title="My harvest" feed={feed}>
      <View style={s.hero}>
        <Text style={[s.kicker, { color: c.lime }]}>Transport</Text>
        <Text style={[s.h, { color: c.white }]}>
          {pending} pending · {booked} on trips
        </Text>
        <Button variant="lime" icon={Plus} label="New pickup" onPress={() => go({ name: 'form' })} />
      </View>
      <Text style={s.h}>My requests</Text>
      {!requests.length ? (
        <Text style={s.body}>
          Post your first pickup to find a driver. Your delivery status will appear here.
        </Text>
      ) : null}
      {requests.map((r) => (
        <LoadCard
          key={r.id}
          item={{ ...r, pickupName: r.pickupAddress }}
          onPress={() => go({ name: 'detail', id: r.id })}
        />
      ))}
    </Page>
  );
}
