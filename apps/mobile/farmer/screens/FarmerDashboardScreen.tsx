import React from 'react';
import { Text, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { farmerRequests } from '../api';
import { useFeed, useNav } from '../../src/navigation';
import { Button, c, LoadCard, Page, s } from '../../src/components/ui';
const updates = {
  accepted: 'Accepted',
  proposed: 'Awaiting reply',
  needs_shift: 'Awaiting shift',
  declined: 'Declined · Choose another driver',
  unavailable: 'Unavailable · Choose another driver',
  expired: 'Expired · Reschedule',
  withdrawn: 'Invitation withdrawn',
};
export function FarmerDashboardScreen() {
  const { go, token } = useNav();
  const feed = useFeed(() => farmerRequests(token));
  const requests = feed.data?.requests ?? [];
  const pending = requests.filter((r) => r.status === 'pending').length;
  const booked = requests.filter((r) => ['assigned', 'in_transit'].includes(r.status)).length;
  return (
    <Page root title="My harvest" feed={feed}>
      <View style={s.hero}>
        <Text style={[s.h, { color: c.white }]}>
          {pending} pending · {booked} on trips
        </Text>
        <Button variant="lime" icon={Plus} label="New pickup" onPress={() => go({ name: 'form' })} />
      </View>
      <Text style={s.h}>My requests</Text>
      {!requests.length ? <Text style={s.body}>No pickups yet.</Text> : null}
      {requests.map((r) => (
        <LoadCard
          key={r.id}
          item={{ ...r, pickupName: r.pickupAddress }}
          onPress={() => go({ name: 'detail', id: r.id })}
        >
          {r.proposalCount ? (
            <Text style={s.label}>
              {r.proposalCount} pickup offer{r.proposalCount > 1 ? 's' : ''}
            </Text>
          ) : null}
          {r.driverUpdate ? (
            <Text
              style={[
                s.label,
                {
                  color: ['declined', 'expired', 'unavailable'].includes(r.driverUpdate.status)
                    ? c.rust
                    : c.green,
                },
              ]}
            >
              {r.driverUpdate.name} ·{' '}
              {r.driverUpdate.rideStatus === 'in_transit'
                ? r.status === 'in_transit'
                  ? 'Loaded'
                  : 'On the way'
                : updates[r.driverUpdate.status]}
            </Text>
          ) : null}
        </LoadCard>
      ))}
    </Page>
  );
}
