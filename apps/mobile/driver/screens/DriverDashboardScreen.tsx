import { MessageLink } from '../../src/components/Messages';
import React from 'react';
import { Text, View } from 'react-native';
import { HelpPress as Pressable } from '../../src/components/Help';
import { RouteChoices, useRoutes } from './RouteChoices';
import { CalendarDays, ChevronDown, Route, Truck, type LucideIcon } from 'lucide-react-native';
import { requestBoard, reviewPickup, proposePickup, ownTrip } from '../api';
import type { Listing, Vehicle } from '../../src/auth/client';
import { WeightPrice, npr } from '../../src/components/Fare';
import { DateField } from '../../src/components/Schedule';
import { nepal, pickupWindow, words, vehicleLabel, needsSchedule } from '../../src/domain/forms';
import * as Location from 'expo-location';
import type { Coordinates } from '../../src/auth/client';
import { pickupsFor, refreshMs } from '../discovery';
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
    feed = useFeed(() => requestBoard(token), refreshMs);
  const item = feed.data?.requests.find((r) => r.id === id);
  const invited = item?.matches?.some((m) => m.invited);
  return (
    <Page title="Pickup details" feed={feed}>
      {item ? (
        <>
          <LoadCard item={item} />
          <WeightPrice kg={item.quantityKg} shared={item.fareMode === 'shared'} />
          {invited ? (
            <Link label="Review or decline in Inbox" onPress={() => go({ name: 'offers' })} />
          ) : null}
          <View style={s.between}>
            <Text style={s.h}>Your vehicles</Text>
            {item.distanceToPickup != null ? (
              <Text style={s.tiny}>≈ {(item.distanceToPickup / 1000).toFixed(1)} km from start</Text>
            ) : null}
          </View>
          {item.missingPins?.length ? (
            <Note message={'Waiting for the farmer to pin the ' + item.missingPins.join(' and ') + '.'} />
          ) : item.allowProposals ? (
            <Text style={s.body}>Each farmer confirms their own offer.</Text>
          ) : null}
          <MatchActions item={item} reload={feed.refresh} />
          {!item.matches?.length ? (
            <Button label="Add vehicle" onPress={() => go({ name: 'vehicle' })} />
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
  const pendingPins = !!item.missingPins?.length;
  if (!item.matches) return <Note message="Restart the updated API to review pickups here." />;
  if (!item.matches.length) return <Text style={s.tiny}>Register a vehicle to check this load.</Text>;
  return (
    <>
      {item.matches.map((m) =>
        m.reason && !m.canPropose ? (
          <View key={m.vehicleId} style={s.card}>
            <Text style={s.label}>{vehicleLabel(m)}</Text>
            <Text style={s.body}>{m.reason}</Text>
            {needsSchedule(m.reason) ? (
              <Button
                label="Set schedule"
                variant="secondary"
                onPress={() =>
                  go({ name: 'shift', vehicleId: m.vehicleId, date: nepal(item.pickupAt).slice(0, 10) })
                }
              />
            ) : null}
          </View>
        ) : (
          <View style={s.card} key={m.vehicleId}>
            <View style={s.between}>
              <Text style={[s.label, s.grow]}>{m.plate}</Text>
              {m.remainingKg != null ? <Text style={s.tiny}>{m.remainingKg} kg free</Text> : null}
            </View>
            <Text style={s.tiny}>{vehicleLabel({ ...m, plate: undefined })}</Text>
            {m.fullLoad != null ? <Text style={s.label}>Full vehicle · {npr(m.fullLoad)}</Text> : null}
            <MessageLink id={item.id} vehicleId={m.vehicleId} />
            {m.canPropose &&
              !!m.reason &&
              (m.sent ? (
                <Note
                  message={
                    pendingPins ? 'Offer sent · Waiting for map pins' : 'Offer sent · Awaiting approval'
                  }
                />
              ) : (
                <Button
                  label={pendingPins ? 'Send offer and request pins' : 'Offer pickup'}
                  description={
                    pendingPins
                      ? 'The farmer receives your offer and must add the missing pins. The route is checked before booking.'
                      : undefined
                  }
                  busy={task.busy}
                  onPress={() =>
                    confirmAction(
                      'Offer pickup?',
                      item.productName +
                        ' · ' +
                        item.quantityKg +
                        ' kg. ' +
                        (m.fullLoad != null
                          ? 'The trip pays ' + npr(m.fullLoad) + ' split across all farmers. '
                          : '') +
                        (pendingPins
                          ? 'The farmer can accept after adding the missing pins and passing route checks.'
                          : 'The farmer can confirm this booking.'),
                      'Send offer',
                      () =>
                        task.run(
                          () => proposePickup(token, item.id, m.vehicleId, item.revision ?? 1, pendingPins),
                          reload,
                        ),
                    )
                  }
                />
              ))}
            {!m.reason ? (
              <Button
                variant="primary"
                icon={Route}
                busy={task.busy}
                label={m.extending ? 'Review updated trip' : m.invited ? 'Review request' : 'Review route'}
                onPress={() =>
                  task.run(
                    () =>
                      reviewPickup(token, item.id, m.vehicleId, [
                        { id: item.id, revision: item.revision ?? 1 },
                      ]),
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
  }, refreshMs);
  const trip = feed.data?.trip;
  const candidates = (feed.data?.board.requests ?? []).flatMap((r) => {
    const match = r.matches?.find(
      (m) => m.vehicleId === trip?.vehicleId && m.extendingTripId === id && (!m.reason || m.canPropose),
    );
    return match ? [{ ...r, matches: [match] }] : [];
  });
  const routes = useRoutes(feed.data?.board.requests ?? [], id);
  const reload = () => {
    void feed.refresh();
    void routes.refresh();
  };
  const [view, switchTo] = React.useState<'routes' | 'pickups'>();
  const combined =
    view === 'routes' ||
    (!view && (routes.routes.length > 0 || routes.pending.length > 0 || routes.alongRoute.length > 0));
  return (
    <Page title="Add pickups" feed={{ ...feed, refresh: reload }}>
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
      {trip?.status === 'in_transit' ? (
        <Note message="This vehicle has started. Choose another vehicle." />
      ) : trip && trip.status === 'completed' ? (
        <Note message="Delivered. This trip is closed." />
      ) : candidates.length || routes.alongRoute.length ? (
        <>
          <Tabs
            routes={routes.routes.length + routes.pending.length + routes.alongRoute.length}
            pickups={candidates.length}
            combined={combined}
            change={switchTo}
          />
          <Button
            variant="secondary"
            label="Choose pickups"
            onPress={() => go({ name: 'choose', tripId: id })}
          />
          {combined ? (
            <RouteChoices feed={routes} reload={reload} />
          ) : (
            candidates.map((item) => (
              <LoadCard key={item.id} compact item={item}>
                <MatchActions item={item} reload={reload} />
              </LoadCard>
            ))
          )}
        </>
      ) : trip ? (
        <Note message="No compatible pickups at the moment. Refresh when farmers post new requests." />
      ) : null}
      <Button
        variant="secondary"
        label={trip?.status === 'in_transit' ? 'Back to trip' : 'View booked trip'}
        onPress={() => go({ name: 'ride', id })}
      />
    </Page>
  );
}
function Tabs({
  routes,
  pickups,
  combined,
  change,
}: {
  routes: number;
  pickups: number;
  combined: boolean;
  change: (v: 'routes' | 'pickups') => void;
}) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: '#DCE4E9', borderRadius: 15, padding: 4 }}>
      {(['routes', 'pickups'] as const).map((key) => {
        const active = (key === 'routes') === combined;
        return (
          <Pressable
            key={key}
            title={key === 'routes' ? 'Auto' : 'Pickups'}
            description={
              key === 'routes'
                ? 'Compare direct and shared routes for your vehicles.'
                : 'See individual pickups, offer transport or review one load.'
            }
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => change(key)}
            style={{
              flex: 1,
              backgroundColor: active ? c.white : 'transparent',
              borderRadius: 12,
              minHeight: 43,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={[s.label, { color: active ? c.pine : c.muted }]}>
              {key === 'routes' ? 'Auto  ' + routes : 'Pickups  ' + pickups}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
export function DriverDashboardScreen() {
  const { token, go } = useNav();
  const origin = React.useRef<Coordinates | undefined>(undefined);
  const feed = useFeed(() => requestBoard(token, origin.current), refreshMs);
  const gps = useTask();
  const [view, switchTo] = React.useState<'routes' | 'pickups'>();
  const [filter, setFilter] = React.useState<'all_loads' | 'vehicle_matches'>('all_loads');
  const [query, setQuery] = React.useState(''),
    [date, setDate] = React.useState('');
  const [sort, setSort] = React.useState<'nearest' | 'soonest' | 'product'>('nearest');
  const [range, setRange] = React.useState<'any' | '5' | '15' | '30' | '60'>('any');
  const [expanded, show] = React.useState(false);
  const [openId, setOpenId] = React.useState<string>();
  const latest = feed.data?.latestRequest;
  const alerts = feed.data?.readyForAlerts;
  const rows = pickupsFor(
    (feed.data?.requests ?? []).filter(
      (r) => r.allowProposals || r.openMatching || r.matches?.some((m) => m.invited),
    ),
    {
      date,
      radius: range === 'any' ? 0 : Number(range),
      query,
      matched: filter === 'vehicle_matches',
      sort,
    },
  );
  const [category, setCategory] = React.useState<Vehicle['vehicleType'] | 'all'>('all');
  const types = [...new Set((feed.data?.vehicles ?? []).map((v) => v.vehicleType))];
  const activeType = category !== 'all' && types.includes(category) ? category : undefined;
  const autoRows = activeType
    ? rows.map((row) => ({
        ...row,
        matches: row.matches?.filter((m) =>
          feed.data?.vehicles?.some((v) => v.id === m.vehicleId && v.vehicleType === activeType),
        ),
      }))
    : rows;
  const routes = useRoutes(autoRows, undefined, activeType);
  const combined =
    view === 'routes' ||
    (!view && (routes.routes.length > 0 || routes.pending.length > 0 || routes.alongRoute.length > 0));
  const reload = () => {
    void feed.refresh();
    void routes.refresh();
  };
  const shortcuts: [string, LucideIcon, 'vehicle' | 'shift'][] = [
    [feed.data?.vehicleCount ? 'Vehicle' : 'Add vehicle', Truck, 'vehicle'],
    ['Schedule', CalendarDays, 'shift'],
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
    <Page root title="Pickup board" feed={{ ...feed, refresh: reload }}>
      <View style={s.between}>
        {shortcuts.map(([label, Icon, name]) => (
          <Pressable
            key={name}
            title={label}
            onPress={() => go({ name })}
            accessibilityRole="button"
            style={({ pressed }) => [
              s.grow,
              s.row,
              {
                borderRadius: 14,
                backgroundColor: pressed ? c.mint : c.white,
                borderWidth: 1,
                borderColor: c.line,
                minHeight: 46,
                justifyContent: 'center',
              },
            ]}
          >
            <Icon color={c.green} size={18} />
            <Text style={s.label}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {latest && !rows.some((r) => r.id === latest.requestId) ? (
        <Pressable
          title="Direct invitation"
          description="Check the request, set a shift or decline it."
          style={[s.between, { borderRadius: 12, backgroundColor: c.sand, padding: 13 }]}
          accessibilityRole="button"
          onPress={() => go({ name: 'invitation', id: latest.id })}
        >
          <Text style={[s.label, s.grow]}>
            {latest.farmerName ?? 'Farmer'} · {latest.productName} · {latest.weightKg} kg
          </Text>
          <Text style={[s.label, { color: c.rust }]}>View ›</Text>
        </Pressable>
      ) : null}
      {feed.data?.needsApproval ? (
        <Button
          variant="secondary"
          label={alerts ? 'Review new vehicle' : 'Get vehicle approval'}
          onPress={() => go({ name: 'profile' })}
        />
      ) : null}
      <View style={s.group}>
        <View style={s.between}>
          <Text accessibilityLiveRegion="polite" style={[s.tiny, s.grow, { color: c.green }]}>
            Updates every 20s
          </Text>
          <Link label={expanded ? 'Hide filters' : 'Filters'} onPress={() => show(!expanded)} />
        </View>
        {expanded ? (
          <>
            <Field
              label="Search"
              placeholder="Product, pickup or market"
              value={query}
              onChangeText={setQuery}
            />
            {alerts ? (
              <>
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
              </>
            ) : null}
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
            {types.length > 1 ? (
              <Choices
                label="Vehicle for Auto"
                choices={['all' as const, ...types]}
                value={category}
                onChange={(v) => {
                  setCategory(v);
                  switchTo('routes');
                }}
              />
            ) : null}
            <DateField label="Pickup date" optional value={date} onChange={setDate} />
            <Link
              label="Clear filters"
              onPress={() => {
                setCategory('all');
                setFilter('all_loads');
                setRange('any');
                setDate('');
                setQuery('');
                setSort('nearest');
              }}
            />
          </>
        ) : null}
        {!expanded &&
        (activeType || query || range !== 'any' || date || filter !== 'all_loads' || sort !== 'nearest') ? (
          <Text style={s.tiny}>
            {[
              query,
              activeType ? 'Auto · ' + words(activeType) : '',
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
      <Tabs
        routes={routes.routes.length + routes.pending.length + routes.alongRoute.length}
        pickups={rows.length}
        combined={combined}
        change={switchTo}
      />
      <Button
        variant="secondary"
        label="Choose pickups"
        description="Select a vehicle and one or more farmer posts. Check the route before booking."
        onPress={() => go({ name: 'choose' })}
      />
      {combined ? (
        <RouteChoices feed={routes} reload={reload} />
      ) : (
        <>
          {alerts ? (
            <Text style={s.tiny}>Approx. distance from {origin.current ? 'GPS pin' : 'shift start'}</Text>
          ) : null}
          {routes.error || routes.data?.unavailable ? (
            <Note message="Shared routes unavailable. Retrying automatically." />
          ) : null}
          {!rows.length ? (
            <Note
              message={
                range !== 'any'
                  ? 'No pickups in range. Set a start pin or use GPS.'
                  : 'No open pickups for this selection.'
              }
            />
          ) : null}
          {rows.map((item) => {
            const blocked =
              item.matches?.length && item.matches.every((m) => m.reason && !m.canPropose)
                ? item.matches[0].reason
                : undefined;
            if (openId === item.id)
              return (
                <View key={item.id} style={s.group}>
                  <LoadCard item={item}>
                    {item.distanceToPickup != null ? (
                      <Text style={s.tiny}>≈ {(item.distanceToPickup / 1000).toFixed(1)} km to pickup</Text>
                    ) : null}
                    <Link label="Collapse pickup" onPress={() => setOpenId(undefined)} />
                  </LoadCard>
                  <MatchActions item={item} reload={reload} />
                </View>
              );
            const status = blocked
              ? needsSchedule(blocked)
                ? 'Check shift'
                : 'Check details'
              : item.matches?.some((m) => m.invited)
                ? 'Direct request'
                : item.matches?.some((m) => m.sent)
                  ? 'Offer sent'
                  : item.missingPins?.length
                    ? 'Pin needed'
                    : item.allowProposals
                      ? 'Offer pickup'
                      : 'Review route';
            return (
              <Pressable
                key={item.id}
                title={item.productName}
                description="Expand to check the farmer, goods and eligible vehicles."
                accessibilityRole="button"
                accessibilityState={{ expanded: false }}
                onPress={() => setOpenId(item.id)}
                style={s.card}
              >
                <View style={s.between}>
                  <Text style={[s.h, s.grow]}>
                    {item.productName} · {item.quantityKg} kg
                  </Text>
                  <ChevronDown size={21} color={c.green} />
                </View>
                <Text style={s.label}>
                  {item.pickupName || 'Private pickup'} → {item.marketName}
                </Text>
                <Text style={s.body}>{pickupWindow(item)} NPT</Text>
                <View style={s.between}>
                  <Text style={s.tiny}>
                    {item.distanceToPickup != null
                      ? '≈ ' + (item.distanceToPickup / 1000).toFixed(1) + ' km · '
                      : ''}
                    {words(item.category)}
                  </Text>
                  <Text style={[s.tiny, { color: blocked ? c.rust : c.green }]}>{status}</Text>
                </View>
              </Pressable>
            );
          })}
        </>
      )}
    </Page>
  );
}
