import { HelpPress as Pressable } from '../../src/components/Help';
import { when, vehicleLabel } from '../../src/domain/forms';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { farmerRequests } from '../api';
import { useFeed, useNav } from '../../src/navigation';
import { c, LoadCard, Page, s } from '../../src/components/ui';

const updates = {
  accepted: 'Driver booked',
  proposed: 'Awaiting reply',
  needs_shift: 'Awaiting shift',
  declined: 'Declined',
  unavailable: 'Unavailable',
  expired: 'Reschedule',
  withdrawn: 'Invitation withdrawn',
};
type Filter = 'all' | 'pending' | 'assigned' | 'in_transit';
export function FarmerDashboardScreen() {
  const { go, token } = useNav(),
    feed = useFeed(() => farmerRequests(token));
  const [filter, setFilter] = useState<Filter>('all');
  const requests = (feed.data?.requests ?? []).filter(
    (r) => ['pending', 'assigned', 'in_transit'].includes(r.status) && !r.archivedAt,
  );
  const state = (r: (typeof requests)[number]) =>
    r.driverUpdate?.rideStatus === 'in_transit' ? 'in_transit' : r.status;
  const counts = (f: Filter) =>
    f === 'all' ? requests.length : requests.filter((r) => state(r) === f).length;
  const rows = requests.filter((r) => filter === 'all' || state(r) === filter);
  return (
    <Page root title="My harvest" feed={feed}>
      <View
        style={[
          s.wrap,
          { justifyContent: 'space-between', gap: 4, borderBottomColor: c.line, borderBottomWidth: 1 },
        ]}
      >
        {(
          [
            ['all', 'All'],
            ['pending', 'Pending'],
            ['assigned', 'Assigned'],
            ['in_transit', 'On ride'],
          ] as const
        ).map(([value, label]) => {
          const selected = filter === value;
          return (
            <Pressable
              key={value}
              title={label}
              description={'Show ' + label.toLowerCase() + ' pickups.'}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setFilter(value)}
              style={{
                paddingVertical: 12,
                paddingHorizontal: 2,
                borderBottomWidth: 2,
                borderBottomColor: selected ? c.pine : 'transparent',
              }}
            >
              <Text style={[s.tiny, { color: selected ? c.pine : c.muted, fontSize: 13 }]}>
                {label} {counts(value)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {!rows.length ? (
        <View style={s.card}>
          <Text style={s.label}>{requests.length ? 'No pickups in this status' : 'No active pickups'}</Text>
          <Text style={s.body}>
            {requests.length
              ? 'Choose another status above.'
              : 'Tap New to arrange transport for your produce. Completed pickups are in Alerts.'}
          </Text>
        </View>
      ) : null}
      {rows.map((r) => (
        <LoadCard
          key={r.id}
          compact
          displayStatus={r.status === 'assigned' && state(r) === 'in_transit' ? 'on the way' : r.status}
          item={{ ...r, pickupName: r.pickupAddress }}
          onPress={() => go({ name: 'detail', id: r.id })}
        >
          {r.status === 'pending' && r.publishPickup && (!r.pickupCoordinates || !r.marketCoordinates) ? (
            <Text style={[s.label, { color: c.rust }]}>Add missing map pins ›</Text>
          ) : null}
          {r.proposalCount ? (
            <Text style={[s.label, { color: c.green }]}>
              {r.proposalCount} pickup offer{r.proposalCount > 1 ? 's' : ''} to review
            </Text>
          ) : null}
          {r.driverUpdate ? (
            <View style={s.group}>
              <View style={s.between}>
                <Text style={[s.label, s.grow]}>{r.driverUpdate.name}</Text>
                <Text style={[s.tiny, { flexShrink: 1 }]}>
                  {r.driverUpdate.rideStatus === 'in_transit'
                    ? r.status === 'in_transit'
                      ? 'Produce loaded'
                      : 'Driver on the way'
                    : updates[r.driverUpdate.status]}
                </Text>
              </View>
              {r.driverUpdate.plate ? <Text style={s.tiny}>{vehicleLabel(r.driverUpdate)}</Text> : null}
              {r.driverUpdate.suggestedAt ? (
                <Text style={[s.label, { color: c.green }]}>
                  Pickup · {when(r.driverUpdate.suggestedAt)} NPT
                </Text>
              ) : null}
            </View>
          ) : null}
        </LoadCard>
      ))}
    </Page>
  );
}
