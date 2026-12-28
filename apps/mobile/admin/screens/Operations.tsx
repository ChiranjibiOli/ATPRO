import React from 'react';
import { View, Text, Image } from 'react-native';
import { useNav, useFeed, useTask } from '../../src/navigation';
import { Note, Button, Page, Pair, Field, s, confirmAction } from '../../src/components/ui';
import { ObservedRoute } from '../../src/components/ObservedRoute';
import { km, when, words, vehicleLabel } from '../../src/domain/forms';
import type { Coordinates } from '../../src/auth/client';
import { reviews, rides, decide, reviewDocuments } from '../api';

function SubmittedPhotos({ id }: { id: string }) {
  const { token } = useNav(),
    task = useTask();
  const [docs, setDocs] = React.useState<{ label: string; photo: string }[]>([]);
  return (
    <View style={s.group}>
      <Button
        label={docs.length ? 'Close photos' : 'View documents'}
        variant="secondary"
        busy={task.busy}
        onPress={() =>
          docs.length
            ? setDocs([])
            : task.run(
                () => reviewDocuments(token, id),
                (res) => setDocs(res.documents),
              )
        }
      />
      <Note error message={task.error} />
      {docs.map((d) => (
        <View key={d.label} style={s.group}>
          <Text style={s.label}>{d.label}</Text>
          <Image
            accessibilityLabel={d.label}
            resizeMode="contain"
            style={{ width: '100%', height: 300, backgroundColor: '#F1F3F2' }}
            source={{ uri: 'data:image/jpeg;base64,' + d.photo }}
          />
        </View>
      ))}
    </View>
  );
}
export function AdminReviews() {
  const { token } = useNav(),
    feed = useFeed(() => reviews(token)),
    task = useTask();
  const [reasons, setReasons] = React.useState<Record<string, string>>({});
  return (
    <Page title="Account reviews" feed={feed}>
      <Note error message={task.error} />
      <Text style={s.tiny}>
        {feed.data?.requirePhone
          ? 'Original documents and verified phone required'
          : 'Check original documents before approval'}
      </Text>
      {!feed.data?.reviews.length ? <Text style={s.body}>No pending reviews.</Text> : null}
      {feed.data?.reviews.map((u) => {
        const check = u.checklist.join(', ');
        return (
          <View style={s.card} key={u.id}>
            <Text style={s.kicker}>
              {u.role} · {u.district}
            </Text>
            <Text style={s.h}>{u.name}</Text>
            <Text style={s.body}>{u.email}</Text>
            {u.phone || feed.data?.requirePhone ? (
              <Pair label="Phone" value={u.phone ?? 'Unverified'} />
            ) : null}
            <Pair label="Submitted" value={when(u.submittedAt) + ' NPT'} />
            <Text style={s.label}>Originals to check</Text>
            {u.checklist.map((d) => (
              <Text key={d} style={s.body}>
                {d}
              </Text>
            ))}
            {u.vehicles.map((v) => (
              <Text style={s.label} key={v.plate}>
                {v.plate} · {words(v.type)} · {words(v.body)} · {v.kg} kg
              </Text>
            ))}
            {u.hasPhotos ? <SubmittedPhotos id={u.id} /> : <Text style={s.tiny}>In-person review</Text>}
            <Button
              busy={task.busy}
              label="Approve documents"
              onPress={() =>
                confirmAction(
                  'Confirm original documents',
                  'I checked the ' + check + ' in person for ' + u.name + '.',
                  'Approve',
                  () => task.run(() => decide(token, u.id, 'approved'), feed.refresh),
                )
              }
            />
            <View style={s.line} />
            <Field
              label="Reason if rejecting"
              placeholder="e.g. Registration plate does not match"
              value={reasons[u.id] ?? ''}
              maxLength={240}
              onChangeText={(note) => setReasons((prev) => ({ ...prev, [u.id]: note }))}
            />
            <Button
              disabled={task.busy}
              variant="danger"
              label="Reject"
              onPress={() =>
                confirmAction(
                  'Reject documents?',
                  u.name,
                  'Reject',
                  () => task.run(() => decide(token, u.id, 'rejected', reasons[u.id]), feed.refresh),
                  true,
                )
              }
            />
          </View>
        );
      })}
    </Page>
  );
}
export function AdminRides({ id }: { id?: string }) {
  const { go, token } = useNav(),
    feed = useFeed(() => rides(token));
  const list = feed.data?.trips.filter((t) => !id || t.id === id);
  return (
    <Page title={id ? 'Ride details' : 'Live rides'} feed={feed}>
      {!list?.length ? (
        <Text style={s.body}>{id ? 'This ride is no longer active.' : 'No active rides.'}</Text>
      ) : null}
      {list?.map((t) => (
        <View key={t.id} style={s.card}>
          <Text style={s.kicker}>
            {t.driverName} · {t.pickupDate}
          </Text>
          <Text style={s.h}>{t.marketName}</Text>
          <Text style={s.label}>{vehicleLabel(t)}</Text>
          {!t.location ? <Text style={s.tiny}>Location unavailable</Text> : null}
          <Pair label="Collected" value={(t.loadedKg ?? 0) + ' / ' + t.capacityKg + ' kg'} />
          {t.estimatedDelivery ? <Pair label="Market ETA" value={when(t.estimatedDelivery)} /> : null}
          {!id ? (
            <Button label="View ride" onPress={() => go({ name: 'monitor', id: t.id })} />
          ) : (
            <>
              {t.marketPoint ? (
                <ObservedRoute
                  roadId={t.id}
                  key={t.id + ':' + t.loadedKg + ':' + !!t.location}
                  start={!!t.startPoint}
                  points={[t.startPoint, ...t.stops.map((a) => a.point), t.marketPoint].filter(
                    (p): p is Coordinates => !!p,
                  )}
                  location={t.location}
                  done={t.stops.filter((a) => a.status === 'picked_up').length}
                />
              ) : null}
              <Pair
                label="Route"
                value={km(t.distanceMeters) + ' · ' + Math.ceil(t.durationSeconds / 60) + ' min'}
              />
              {t.cost != null ? <Pair label="Trip fare" value={'NPR ' + t.cost.toFixed(2)} /> : null}
              {t.stops.map((a) => (
                <View key={a.requestId} style={s.group}>
                  <View style={s.line} />
                  <Text style={s.label}>
                    {a.sequence}. {a.pickupName} · {a.farmerName}
                  </Text>
                  <Text style={s.body}>
                    {a.productName} · {a.category ? words(a.category) + ' · ' : ''}
                    {a.actualKg ?? a.weightKg} kg ·{' '}
                    {a.pickedUpAt
                      ? 'Loaded'
                      : a.arrivedAt
                        ? 'Arrived'
                        : a.estimatedAt
                          ? 'ETA ' + when(a.estimatedAt)
                          : 'Pending'}
                  </Text>
                </View>
              ))}
            </>
          )}
        </View>
      ))}
    </Page>
  );
}
