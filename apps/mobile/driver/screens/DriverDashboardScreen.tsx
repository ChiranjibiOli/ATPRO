import React from 'react';
import { Text, View, Pressable } from 'react-native';
import { CalendarDays, Inbox, Route, Truck, type LucideIcon } from 'lucide-react-native';
import { requestBoard, reviewPickup } from '../api';
import type { Listing } from '../../src/auth/client';
import { DateField } from '../../src/components/Schedule';
import { nepal, when } from '../../src/domain/forms';
import { Requests } from '../../src/components/Requests';
import { useFeed, useNav, useTask } from '../../src/navigation';
import { Button, c, Page, s, Note, Choices } from '../../src/components/ui';
function MatchActions({ item }: { item: Listing }) {
  const { token, go } = useNav();
  const task = useTask();
  if (!item.matches) return <Note message="Restart the updated API to review pickups here." />;
  if (!item.matches.length) return <Text style={s.tiny}>Register a vehicle to check this load.</Text>;
  return (
    <>
      {item.matches.map((m) =>
        m.reason ? (
          <Text key={m.vehicleId} style={s.tiny}>
            {m.plate} · {m.reason}
          </Text>
        ) : (
          <View key={m.vehicleId} style={s.group}>
            <View style={[s.between, { backgroundColor: c.mint, borderRadius: 12, padding: 12 }]}>
              <Text style={[s.label, s.grow, { color: c.pine }]}>{m.plate}</Text>
              <Text style={[s.tiny, { color: c.pine }]}>{m.remainingKg} kg free</Text>
            </View>
            <Button
              icon={Route}
              busy={task.busy}
              label={m.extending ? 'Review updated trip' : m.invited ? 'Review request' : 'Review route'}
              onPress={() =>
                task.run(
                  () => reviewPickup(token, item.id, m.vehicleId),
                  ({ plan }) => go({ name: 'plan', plan }),
                )
              }
            />
          </View>
        ),
      )}
      <Note error message={task.error} />
    </>
  );
}

export function DriverDashboardScreen() {
  const { token, go } = useNav();
  const feed = useFeed(() => requestBoard(token));
  const [filter, setFilter] = React.useState<'all_loads' | 'vehicle_matches'>('all_loads');
  const [date, setDate] = React.useState('');
  const latest = feed.data?.latestRequest;
  const rows = (feed.data?.requests ?? []).filter((r) => !date || nepal(r.pickupAt).slice(0, 10) === date);
  const matches = rows.filter((r) => r.matches?.some((m) => !m.reason));
  const filtered = filter === 'vehicle_matches';
  const shortcuts: [string, LucideIcon, 'offers' | 'trips' | 'vehicle' | 'shift'][] = [
    ['Inbox', Inbox, 'offers'],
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
              {name === 'offers' && feed.data?.invitationCount ? ' (' + feed.data.invitationCount + ')' : ''}
            </Text>
          </Pressable>
        ))}
      </View>
      {latest ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => go({ name: 'offers' })}
          style={[s.hero, { gap: 6 }]}
        >
          <Text style={[s.kicker, { color: c.lime }]}>Pickup request · {latest.farmerName ?? 'Farmer'}</Text>
          <Text style={[s.h, { color: c.white }]}>
            {latest.productName} · {latest.weightKg} kg
          </Text>
          <Text style={[s.body, { color: c.mint }]}>
            {latest.pickupName ?? 'Pickup'} → {latest.marketName}
          </Text>
          <Text style={[s.label, { color: c.white }]}>
            {latest.pickupAt ? when(latest.pickupAt) : latest.pickupDate} · View request →
          </Text>
        </Pressable>
      ) : null}
      {feed.data?.vehicleCount === 0 ? (
        <View style={s.hero}>
          <Text style={[s.h, { color: c.white }]}>Get ready for pickups</Text>
          <Text style={[s.body, { color: c.mint }]}>
            Register a vehicle, then pin your starting place in Schedule.
          </Text>
          <Button variant="lime" label="Add vehicle" icon={Truck} onPress={() => go({ name: 'vehicle' })} />
        </View>
      ) : null}
      <View style={s.group}>
        <Text style={s.h}>
          {rows.length} open · {matches.length} {matches.length === 1 ? 'vehicle match' : 'vehicle matches'}
        </Text>
        <DateField label="Pickup date" optional value={date} onChange={setDate} />
        <Choices
          label="Show"
          choices={['all_loads', 'vehicle_matches'] as const}
          value={filter}
          onChange={setFilter}
        />
      </View>
      <Requests
        board={{ requests: filtered ? matches : rows }}
        renderDetails={(item) => <MatchActions item={item} />}
        empty={
          filtered
            ? 'Check All loads for details, then verify your vehicle and shift.'
            : 'No open pickups for this selection.'
        }
      />
    </Page>
  );
}
