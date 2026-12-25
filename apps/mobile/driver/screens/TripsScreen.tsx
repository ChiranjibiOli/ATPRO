import React from 'react';
import { View, Text } from 'react-native';
import { Badge, Button, confirmAction, Note, Page, s } from '../../src/components/ui';
import { TripMap } from './TripMap';
import { MapLink } from '../../src/components/PlaceField';
import { driverTrips, confirmStop, type Trip } from '../api';
import { km, when } from '../../src/domain/forms';
import { useFeed, useNav, useTask } from '../../src/navigation';

function TripCard({ trip: t, reload }: { trip: Trip; reload: () => void }) {
  const { token } = useNav(),
    task = useTask();
  const next = t.stops.find((stop) => stop.status === 'pending_pickup');
  function finish(id?: string) {
    confirmAction(
      id ? 'Confirm collection?' : 'Confirm delivery?',
      id ? 'Confirm you have collected this load.' : 'Confirm every load reached ' + t.marketName + '.',
      id ? 'Collected' : 'Delivered',
      () => task.run(() => confirmStop(token, t.id, id), reload),
    );
  }
  return (
    <View style={s.card}>
      <Badge status={t.status} />
      <Text style={s.h}>{t.marketName}</Text>
      <Text style={s.body}>
        {t.pickupDate} · {km(t.distanceMeters)} · {Math.ceil(t.durationSeconds / 60)} min
      </Text>
      {t.weightKg !== undefined ? (
        <View style={s.group}>
          <Text style={s.label}>
            {t.stops.length} {t.stops.length === 1 ? 'pickup' : 'pickups'} · {t.weightKg} kg
            {t.stops.length > 1 ? ' · ' + km(t.savedMeters ?? 0) + ' saved' : ''}
          </Text>
          {t.status === 'accepted' && (t.remainingKg ?? 0) > 0 ? (
            <Text style={s.tiny}>{t.remainingKg} kg free until first pickup</Text>
          ) : null}
        </View>
      ) : null}
      {t.status !== 'completed' ? <TripMap trip={t} /> : null}
      {t.startName ? <Text style={s.label}>Start at {t.startName}</Text> : null}
      {t.stops.map((stop) => (
        <View key={stop.sequence} style={s.group}>
          <View style={s.line} />
          <Text style={s.label}>
            {stop.sequence}. {stop.pickupName ?? 'Pickup unavailable'}
          </Text>
          <Text style={s.body}>
            {stop.productName} · {stop.weightKg} kg · {stop.handling}
          </Text>
          {stop.farmerName ? <Text style={s.label}>{stop.farmerName}</Text> : null}
          <Text style={s.tiny}>
            {stop.estimatedAt
              ? 'Planned ' + when(stop.estimatedAt) + ' NPT'
              : stop.pickupAt
                ? when(stop.pickupAt) + ' NPT'
                : ''}
          </Text>
          <Badge status={stop.status} />
          {stop.point ? <MapLink point={stop.point} label="Open pickup map" /> : null}
          {stop === next ? (
            <Button label="Confirm pickup" busy={task.busy} onPress={() => finish(stop.requestId)} />
          ) : null}
        </View>
      ))}
      <View style={s.line} />
      <Text style={s.label}>Deliver to {t.marketName}</Text>
      {t.estimatedDelivery ? <Text style={s.tiny}>Planned {when(t.estimatedDelivery)} NPT</Text> : null}
      {t.marketPoint ? <MapLink point={t.marketPoint} label="Open market map" /> : null}
      {!next && t.status === 'in_transit' ? (
        <Button label="Confirm delivery" busy={task.busy} onPress={() => finish()} />
      ) : null}
      <Note message={task.error} error />
    </View>
  );
}
export function TripsScreen() {
  const { token } = useNav(),
    feed = useFeed(() => driverTrips(token));
  return (
    <Page title="My trips" feed={feed}>
      {!feed.data?.trips.length ? <Text style={s.body}>No trips yet.</Text> : null}
      {feed.data?.trips.map((trip) => (
        <TripCard trip={trip} key={trip.id} reload={feed.refresh} />
      ))}
    </Page>
  );
}
