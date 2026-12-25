import React from 'react';
import { Text, View, Pressable } from 'react-native';
import { Bell, CalendarDays, Route, Truck, type LucideIcon } from 'lucide-react-native';
import { requestBoard, reviewPickup, proposePickup, ownTrip } from '../api';
import type { Listing } from '../../src/auth/client';
import { WeightPrice } from '../../src/components/Fare';
import { DateField } from '../../src/components/Schedule';
import { nepal, when } from '../../src/domain/forms';
import * as Location from 'expo-location';
import type { Coordinates } from '../../src/auth/client';
import { pickupsFor, sharedChoices } from '../discovery';
import { useFeed, useNav, useTask } from '../../src/navigation';
import {
  Field,
  Link,
  Button,
  c,
  Page,
  s,
  Note,
  Choices,
  LoadCard,
  confirmAction,
} from '../../src/components/ui';
export function PickupScreen({ id }: { id: string }) {
  const { token, go } = useNav(),
    feed = useFeed(() => requestBoard(token));
  const item = feed.data?.requests.find((r) => r.id === id);
  return (
    <Page title="Pickup details" feed={feed}>
      {item ? (
        <>
          <LoadCard item={item} />
          <WeightPrice kg={item.quantityKg} />
          <Text style={s.h}>Your vehicles</Text>
          {item.allowProposals ? (
            <Text style={s.body}>
              The farmer approves each offer. Compatible bookings join your trip before departure.
            </Text>
          ) : null}
          <MatchActions item={item} reload={feed.refresh} />
          {item.matches?.length && item.matches.every((m) => m.reason && !m.canPropose) ? (
            <Button
              label="Set schedule"
              variant="secondary"
              onPress={() => go({ name: 'shift', date: nepal(item.pickupAt).slice(0, 10) })}
            />
          ) : null}
        </>
      ) : (
        <Note message="This pickup has closed or been booked." />
      )}
    </Page>
  );
}
function MatchActions({ item, reload }: { item: Listing; reload: () => void }) {
  const { token, go } = useNav();
  const task = useTask();
  if (!item.matches) return <Note message="Restart the updated API to review pickups here." />;
  if (!item.matches.length) return <Text style={s.tiny}>Register a vehicle to check this load.</Text>;
  return (
    <>
      {item.matches.map((m) =>
        m.reason && !m.canPropose ? (
          <Text key={m.vehicleId} style={s.tiny}>
            {m.plate} · {m.reason}
          </Text>
        ) : (
          <View style={s.card} key={m.vehicleId}>
            <View style={s.between}>
              <Text style={s.label}>{m.plate}</Text>
              {m.remainingKg != null ? <Text style={s.tiny}>{m.remainingKg} kg free</Text> : null}
            </View>
            {m.canPropose &&
              (m.sent ? (
                <Note message="Offer sent · Awaiting approval" />
              ) : (
                <Button
                  label="Offer pickup"
                  busy={task.busy}
                  onPress={() =>
                    confirmAction(
                      'Offer pickup?',
                      item.productName +
                        ' · ' +
                        item.quantityKg +
                        ' kg. The farmer can confirm this booking.',
                      'Send offer',
                      () =>
                        task.run(
                          () => proposePickup(token, item.id, m.vehicleId, item.revision ?? 1),
                          reload,
                        ),
                    )
                  }
                />
              ))}
            {!m.reason ? (
              <Button
                variant={m.canPropose ? 'secondary' : 'primary'}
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
            ) : null}
          </View>
        ),
      )}
      <Note error message={task.error} />
    </>
  );
}

export function PoolScreen({ id }: { id: string }) {
  const { token, go } = useNav();
  const feed = useFeed(async () => {
    const [{ trip }, board] = await Promise.all([ownTrip(token, id), requestBoard(token)]);
    return { trip, board };
  });
  const trip = feed.data?.trip;
  const candidates = (feed.data?.board.requests ?? []).flatMap((r) => {
    const match = r.matches?.find(
      (m) => m.vehicleId === trip?.vehicleId && m.extendingTripId === id && (!m.reason || m.canPropose),
    );
    return match ? [{ ...r, matches: [match] }] : [];
  });
  return (
    <Page title="Add pickups" feed={feed}>
      {trip ? (
        <View style={s.card}>
          <Text style={s.h}>{trip.marketName}</Text>
          <Text style={s.label}>{trip.pickupDate}</Text>
          <Text style={[s.title, { color: c.green }]}>{trip.remainingKg} kg free</Text>
          <Text style={s.body}>
            {trip.stops.length} booked pickups · {trip.weightKg} kg reserved
          </Text>
        </View>
      ) : null}
      {trip && trip.status !== 'accepted' ? (
        <Note message="This trip is closed to new loads." />
      ) : candidates.length ? (
        <>
          <Text style={s.h}>Eligible pickups ({candidates.length})</Text>
          <Text style={s.tiny}>Review the route to check road time and deadlines.</Text>
          {candidates.map((item) => (
            <LoadCard key={item.id} compact item={item}>
              <MatchActions item={item} reload={feed.refresh} />
            </LoadCard>
          ))}
        </>
      ) : trip ? (
        <Note message="No compatible pickups at the moment. Refresh when farmers post new requests." />
      ) : null}
      <Button variant="secondary" label="View booked trip" onPress={() => go({ name: 'ride', id })} />
    </Page>
  );
}
export function DriverDashboardScreen() {
  const { token, go } = useNav();
  const origin = React.useRef<Coordinates | undefined>(undefined);
  const feed = useFeed(() => requestBoard(token, origin.current));
  const task = useTask(),
    gps = useTask();
  const [filter, setFilter] = React.useState<'all_loads' | 'vehicle_matches'>('all_loads');
  const [query, setQuery] = React.useState(''),
    [date, setDate] = React.useState('');
  const [sort, setSort] = React.useState<'nearest' | 'soonest' | 'product'>('nearest');
  const [range, setRange] = React.useState<'any' | '5' | '15' | '30' | '60'>('any');
  const [expanded, show] = React.useState(false);
  const latest = feed.data?.latestRequest;
  const alerts = feed.data?.readyForAlerts;
  const rows = pickupsFor(feed.data?.requests ?? [], {
    date,
    radius: range === 'any' ? 0 : Number(range),
    query,
    matched: filter === 'vehicle_matches',
    sort,
  });
  const choices = sharedChoices(rows);
  const shortcuts: [string, LucideIcon, 'vehicle' | 'shift' | 'events'][] = [
    ['Vehicle', Truck, 'vehicle'],
    ['Schedule', CalendarDays, 'shift'],
    ['Alerts', Bell, 'events'],
  ];
  function locate() {
    gps.run(
      async () => {
        if (origin.current) return undefined;
        if (!(await Location.requestForegroundPermissionsAsync()).granted)
          throw new Error('Location is off. You can use a scheduled start instead.');
        const {
          coords: { latitude, longitude },
        } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        return { latitude, longitude };
      },
      (point) => {
        origin.current = point;
        setSort('nearest');
        setRange('any');
        void feed.refresh();
      },
    );
  }
  return (
    <Page root title="Pickup board" feed={feed}>
      <View style={s.between}>
        {shortcuts.map(([label, Icon, name]) => (
          <Pressable
            key={name}
            onPress={() => go({ name })}
            accessibilityRole="button"
            style={[s.grow, { alignItems: 'center', gap: 5 }]}
          >
            <View style={[s.icon, { backgroundColor: c.white }]}>
              <Icon color={c.green} size={21} />
            </View>
            <Text style={s.tiny}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {latest ? (
        <Pressable
          style={s.card}
          accessibilityRole="button"
          onPress={() => go({ name: 'invitation', id: latest.id })}
        >
          <Text style={[s.label, { color: c.green }]}>Invitation from {latest.farmerName ?? 'a farmer'}</Text>
          <Text style={s.h}>
            {latest.productName} · {latest.weightKg} kg
          </Text>
          <Text style={s.body}>
            {latest.pickupName ?? 'Pickup'} → {latest.marketName}
          </Text>
          <Text style={s.tiny}>
            {latest.pickupAt ? when(latest.pickupAt) : latest.pickupDate} · Open invitation ›
          </Text>
        </Pressable>
      ) : null}
      {!feed.data?.vehicleCount ? (
        <Button label="Add vehicle" icon={Truck} onPress={() => go({ name: 'vehicle' })} />
      ) : !alerts ? (
        <Button
          variant="secondary"
          label="Verify vehicle for pickup alerts"
          onPress={() => go({ name: 'profile' })}
        />
      ) : null}
      <View style={s.group}>
        <View style={s.between}>
          <Text style={s.h}>{rows.length} open</Text>
          <Link label={expanded ? 'Hide filters' : 'Filters'} onPress={() => show(!expanded)} />
        </View>
        <Field label="Search" placeholder="Product, pickup or market" value={query} onChangeText={setQuery} />
        {alerts ? (
          <View style={s.group}>
            <View style={s.between}>
              <Text style={[s.tiny, s.grow]}>
                {origin.current ? 'Distance from GPS pin' : 'Distance from shift start'}
              </Text>
              <Link
                label={gps.busy ? 'Locating…' : origin.current ? 'Use shift' : 'Use GPS'}
                disabled={feed.busy || gps.busy}
                onPress={locate}
              />
            </View>
            <Note error message={gps.error} />
          </View>
        ) : null}
        {expanded ? (
          <>
            <Choices
              label="Sort by"
              value={sort}
              choices={['nearest', 'soonest', 'product'] as const}
              onChange={setSort}
            />
            {alerts ? (
              <Choices
                label="Within"
                format={(v) => (v === 'any' ? 'Any' : v + ' km')}
                choices={['any', '5', '15', '30', '60'] as const}
                value={range}
                onChange={setRange}
              />
            ) : null}
            <Choices
              label="Show"
              choices={['all_loads', 'vehicle_matches'] as const}
              value={filter}
              onChange={setFilter}
            />
            <DateField label="Pickup date" optional value={date} onChange={setDate} />
            <Link
              label="Clear filters"
              onPress={() => {
                setFilter('all_loads');
                setRange('any');
                setDate('');
                setQuery('');
                setSort('nearest');
              }}
            />
          </>
        ) : null}
        {!expanded && (range !== 'any' || date || filter !== 'all_loads' || sort !== 'nearest') ? (
          <Text style={s.tiny}>
            {[
              sort,
              range !== 'any' ? range + ' km' : '',
              date,
              filter === 'vehicle_matches' ? 'Matches only' : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}
      </View>
      {choices.map((g) => (
        <View key={g.vehicleId + g.date + g.market} style={s.card}>
          <View style={s.row}>
            <Route size={20} color={c.green} />
            <Text style={[s.h, s.grow]}>{g.market}</Text>
          </View>
          <Text style={s.label}>
            {g.plate} · {g.date}
          </Text>
          <Text style={s.body}>
            {g.ids.length} possible {g.ids.length === 1 ? 'pickup' : 'pickups'} · {g.free} kg free
          </Text>
          <Button
            label={g.extending ? 'Review combined trip' : 'Build shared route'}
            busy={task.busy}
            onPress={() =>
              task.run(
                () => reviewPickup(token, g.first.id, g.vehicleId, g.ids),
                ({ plan }) => go({ name: 'plan', plan }),
              )
            }
          />
        </View>
      ))}
      <Note error message={task.error} />
      {!rows.length ? (
        <Note
          message={
            range !== 'any'
              ? 'No pickups in range. Set a start pin or use GPS.'
              : 'No open pickups for this selection.'
          }
        />
      ) : null}
      {rows.map((item) => (
        <LoadCard key={item.id} compact item={item} onPress={() => go({ name: 'pickup', id: item.id })}>
          <View style={s.between}>
            <Text style={[s.label, { color: c.green }]}>
              {item.distanceToPickup != null
                ? '≈ ' + (item.distanceToPickup / 1000).toFixed(1) + ' km'
                : 'View pickup'}
            </Text>
            <Text style={s.tiny}>
              {item.allowProposals ? 'Offer pickup' : item.openMatching ? 'Open matching' : 'Invitation only'}
            </Text>
          </View>
        </LoadCard>
      ))}
    </Page>
  );
}
