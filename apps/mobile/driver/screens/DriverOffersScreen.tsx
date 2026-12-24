import React from 'react';
import { Text, View } from 'react-native';
import { Route, Flag, Truck } from 'lucide-react-native';
import { driverOffers, decideDriverOffer, reviewRoute, acceptRoute, type Plan } from '../api';
import { km, when, words } from '../../src/domain/forms';
import { Badge, Button, c, confirmAction, Journey, Note, Page, s } from '../../src/components/ui';
import { useFeed, useNav, useTask } from '../../src/navigation';

export function DriverOffersScreen() {
  const { token, go } = useNav(),
    task = useTask();
  const feed = useFeed(() => driverOffers(token));
  return (
    <Page
      title="Driver offers"
      subtitle="Farmers invite a specific vehicle. Review the suggested route before accepting."
      feed={feed}
    >
      <Note error message={task.error} />
      {!feed.data?.offers.length ? (
        <Text style={s.body}>No invitations yet. Make sure your shift has a starting pin.</Text>
      ) : null}
      {feed.data?.offers.map((o) => (
        <View key={o.id} style={s.card}>
          <View style={s.between}>
            <Text style={[s.h, s.grow]}>
              {o.productName ?? 'Produce'} · {o.weightKg} kg
            </Text>
            <Badge status={o.status} />
          </View>
          <Journey from={o.pickupName ?? 'Pickup'} to={o.marketName} />
          <Text style={s.body}>
            {o.pickupAt ? when(o.pickupAt) + ' NPT' : o.pickupDate} · {km(o.distanceMeters)} solo
          </Text>
          {o.status === 'proposed' ? (
            <>
              <Text style={s.tiny}>Expires {when(o.expiresAt)} NPT</Text>
              <Button
                label="Review route"
                icon={Route}
                busy={task.busy}
                onPress={() =>
                  task.run(
                    () => reviewRoute(token, o.id),
                    ({ plan }) => go({ name: 'plan', plan }),
                  )
                }
              />
              <Button
                label="Decline"
                variant="secondary"
                disabled={task.busy}
                onPress={() =>
                  confirmAction(
                    'Decline offer?',
                    o.marketName + ' · ' + o.weightKg + ' kg',
                    'Decline',
                    () =>
                      task.run(
                        () => decideDriverOffer(token, o.id, 'decline'),
                        () => void feed.refresh(),
                      ),
                    true,
                  )
                }
              />
            </>
          ) : null}
        </View>
      ))}
    </Page>
  );
}

function Waypoint({
  number,
  name,
  detail,
  time,
}: {
  number?: number;
  name: string;
  detail: string;
  time?: string;
}) {
  const Icon = time ? Flag : Truck;
  return (
    <View style={s.row}>
      <View
        style={[s.icon, { backgroundColor: number ? c.mint : c.pine, width: 34, height: 34, borderWidth: 0 }]}
      >
        {number ? <Text style={s.label}>{number}</Text> : <Icon size={18} color={c.lime} />}
      </View>
      <View style={s.grow}>
        <Text style={s.label}>{name}</Text>
        <Text style={s.tiny}>{detail}</Text>
      </View>
      {time ? <Text style={s.label}>{nepalTime(time)}</Text> : null}
    </View>
  );
}
const nepalTime = (value: string) => when(value).slice(-5);

export function PlanScreen({ plan: p }: { plan: Plan }) {
  const { token, replace } = useNav(),
    task = useTask();
  return (
    <Page title="Review route" subtitle={p.pickupDate + ' · Nepal time'}>
      <View style={s.hero}>
        <Text style={[s.kicker, { color: c.lime }]}>
          {p.stops.length} {p.stops.length === 1 ? 'pickup' : 'pickups'} · {p.weightKg} / {p.capacityKg} kg
        </Text>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: '#417264' }}>
          <View
            style={{
              width: ((100 * p.weightKg) / p.capacityKg + '%') as `${number}%`,
              height: 6,
              backgroundColor: c.lime,
              borderRadius: 3,
            }}
          />
        </View>
        <Text style={[s.title, { color: c.white }]}>{km(p.distanceMeters)}</Text>
        <Text style={[s.body, { color: c.mint }]}>
          {Math.ceil(p.drivingSeconds / 60)} min driving ·{' '}
          {Math.round((p.durationSeconds - p.drivingSeconds) / 60)} min waiting from shift start
        </Text>
        {p.stops.length > 1 ? (
          <Text style={[s.label, { color: c.lime }]}>{km(p.savedMeters)} saved vs. separate trips</Text>
        ) : null}
      </View>
      <View style={s.card}>
        <View
          style={{ position: 'absolute', width: 2, backgroundColor: c.line, left: 33, top: 36, bottom: 36 }}
        />
        <Waypoint name={p.startName} detail="Start" />
        {p.stops.map((stop, i) => (
          <Waypoint
            key={stop.id}
            number={i + 1}
            name={stop.pickupName ?? 'Private pickup'}
            time={stop.estimatedAt}
            detail={
              stop.productName +
              ' · ' +
              stop.quantityKg +
              ' kg · ' +
              words(stop.handling) +
              ' · ' +
              stop.maxTransitHours +
              ' h max'
            }
          />
        ))}
        <Waypoint name={p.marketName} detail="Market delivery" time={p.estimatedDelivery} />
      </View>
      {p.excludedCount ? (
        <Note
          message={
            p.excludedCount + ' other invitations did not fit this route. Their requests stay pending.'
          }
        />
      ) : null}
      <Text style={s.body}>
        Review expires {when(p.expiresAt)} NPT. Accepting books all listed stops for this shift.
      </Text>
      <Text style={s.tiny}>
        Clarke–Wright route · 2-opt saved {km(p.twoOptMeters)} · Times are estimates from OSRM · ©
        OpenStreetMap contributors
      </Text>
      <Note error message={task.error} />
      <Button
        label="Accept route"
        busy={task.busy}
        onPress={() =>
          confirmAction(
            'Book the entire route?',
            p.stops.length +
              (p.stops.length === 1 ? ' pickup to ' : ' pickups to ') +
              p.marketName +
              ' · ' +
              p.weightKg +
              ' kg',
            'Accept',
            () =>
              task.run(
                () => acceptRoute(token, p.planId),
                () => replace({ name: 'trips' }),
              ),
          )
        }
      />
    </Page>
  );
}
