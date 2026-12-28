import { MessageLink } from '../../src/components/Messages';
import React, { useState } from 'react';
import { Text, View, Linking, StyleSheet } from 'react-native';
import * as Location from 'expo-location';
import { Navigation, CircleCheck, Flag, Play, Plus, Truck } from 'lucide-react-native';
import { Badge, Button, confirmAction, Field, Link, Note, Page, s, c } from '../../src/components/ui';
import { npr } from '../../src/components/Fare';
import { TripMap } from './TripMap';
import {
  driverTrips,
  confirmStop,
  ownTrip,
  startRide,
  arriveAt,
  changeOperator,
  updateSchedule,
  previewRide,
  type PracticeTrip,
  type Trip,
} from '../api';
import { km, when, words, vehicleLabel, pickupWindow } from '../../src/domain/forms';
import { useFeed, useNav, useTask } from '../../src/navigation';

type Stop = Trip['stops'][number];
const time = (stamp: string) => when(stamp).slice(-5);
const minutes = (seconds: number) => Math.ceil(seconds / 60) + ' min';
const count = (n: number) => n + (n === 1 ? ' pickup' : ' pickups');
const weight = (t: Trip) => t.weightKg + ' / ' + t.capacityKg + ' kg';
const total = (t: Trip) => t.cost ?? t.plannedFare?.total;
const shortDate = (t: Trip) =>
  t.plannedDeparture
    ? when(t.plannedDeparture) + ' NPT'
    : t.departAt
      ? when(t.departAt) + ' NPT'
      : t.pickupDate;
function position() {
  return Location.requestForegroundPermissionsAsync().then(async (permission) => {
    if (!permission.granted) throw new Error('Enable precise location to start a real trip.');
    const { coords, timestamp, mocked } = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    return {
      point: { latitude: coords.latitude, longitude: coords.longitude },
      timestamp: Math.floor(timestamp),
      accuracy: coords.accuracy,
      mocked,
    };
  });
}

export function TripsScreen() {
  const { token, go } = useNav(),
    feed = useFeed(() => driverTrips(token)),
    task = useTask();
  return (
    <Page title="My trips" feed={feed}>
      {feed.data?.driverCode ? (
        <View style={[s.card, { borderLeftColor: c.blue, borderLeftWidth: 4 }]}>
          <View style={s.between}>
            <Text style={s.label}>Your driver code</Text>
            <Text style={[s.label, { color: c.blue, letterSpacing: 1 }]} selectable>
              {feed.data.driverCode}
            </Text>
          </View>
          <Text style={s.tiny}>Share with a vehicle owner to receive a driving invitation.</Text>
        </View>
      ) : null}
      <Note error message={task.error} />
      {feed.data?.invitations?.map((i) => (
        <View key={i.id} style={s.card}>
          <Text style={[s.label, { color: c.blue }]}>{i.ownerName} invited you to drive</Text>
          <Text style={s.h}>
            {i.plate} · {i.marketName}
          </Text>
          <Text style={s.body}>
            {i.plannedDeparture ? when(i.plannedDeparture) + ' NPT' : i.pickupDate} · {i.weightKg} kg ·{' '}
            {count(i.stops)}
          </Text>
          <Button
            label="Accept invitation"
            busy={task.busy}
            onPress={() => task.run(() => changeOperator(token, i.id, i.revision, 'accept'), feed.refresh)}
          />
          <Link
            label="Decline"
            disabled={task.busy}
            onPress={() => task.run(() => changeOperator(token, i.id, i.revision, 'decline'), feed.refresh)}
          />
        </View>
      ))}
      {!feed.data?.trips.length && !feed.data?.invitations?.length ? (
        <Text style={s.body}>Accepted pickups will appear here.</Text>
      ) : null}
      {feed.data?.trips.map((t) => (
        <View style={s.card} key={t.id}>
          <View style={s.between}>
            <View style={s.grow}>
              <Text style={s.h}>{t.marketName}</Text>
              <Text style={s.tiny}>{vehicleLabel(t)}</Text>
            </View>
            <Badge status={t.status} />
          </View>
          {t.delegated || t.invitationName ? (
            <Text style={[s.label, { color: c.blue }]}>
              {t.invitationName
                ? 'Invited · ' + t.invitationName
                : t.owner
                  ? 'Driver · ' + t.driverName
                  : 'Owner · ' + t.ownerName}
            </Text>
          ) : null}
          <Text style={s.label}>
            {t.status === 'accepted' ? shortDate(t) : t.pickupDate} · {count(t.stops.length)}
          </Text>
          <Text style={s.body}>
            {t.stops
              .map((a) => a.pickupName?.split(',')[0])
              .filter(Boolean)
              .join(' → ')}
          </Text>
          <View style={s.line} />
          <View style={s.between}>
            <Text style={[s.label, s.grow]}>{weight(t)}</Text>
            {total(t) != null ? <Text style={[s.label, { color: c.green }]}>{npr(total(t)!)}</Text> : null}
          </View>
          <Button
            variant={t.status === 'in_transit' || t.departure === 'ready' ? 'primary' : 'secondary'}
            label={
              t.status === 'in_transit'
                ? 'Open trip'
                : t.status === 'completed'
                  ? 'View receipt'
                  : t.canDrive !== false && t.departure === 'ready'
                    ? 'Review & start'
                    : 'View booking'
            }
            onPress={() => go({ name: 'ride', id: t.id })}
          />
        </View>
      ))}
    </Page>
  );
}

function Summary({ t }: { t: Trip }) {
  const active = t.status === 'in_transit',
    complete = t.status === 'completed';
  const fare = total(t);
  return (
    <View style={styles.summary}>
      <View style={s.between}>
        <View style={s.grow}>
          <Text style={[s.h, { color: c.white, fontSize: 22 }]}>{t.marketName}</Text>
          <Text style={[s.tiny, { color: c.white }]}>{vehicleLabel(t)}</Text>
        </View>
        <Text style={[s.label, { color: c.lime }]}>{count(t.stops.length)}</Text>
      </View>
      <View style={[s.line, { borderColor: '#396658' }]} />
      <View style={s.between}>
        <View style={s.grow}>
          <Text style={styles.dim}>{complete ? 'Delivered' : active ? 'Loaded' : 'Booked'}</Text>
          <Text style={styles.bright}>
            {active ? (t.loadedKg ?? 0) + ' kg' : complete ? t.weightKg + ' kg' : weight(t)}
          </Text>
        </View>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text style={styles.dim}>{complete ? 'Total fare' : 'Est. fare'}</Text>
          <Text style={styles.bright}>{fare != null ? npr(fare) : 'Updating'}</Text>
        </View>
      </View>
      {!complete ? (
        <View style={styles.track}>
          <View
            style={{
              height: 5,
              backgroundColor: c.lime,
              width: ((100 * (t.weightKg ?? 0)) / (t.capacityKg || 1) + '%') as `${number}%`,
            }}
          />
        </View>
      ) : null}
      <View style={s.wrap}>
        {!complete ? <Text style={styles.dim}>{t.remainingKg} kg free</Text> : null}
        {!t.needsReplan ? (
          <Text style={styles.dim}>
            {t.replannedAt ? 'Last plan · ' : ''}
            {km(t.distanceMeters)} · {minutes(t.durationSeconds)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Departure({
  t,
  started,
  practice,
  reload,
}: {
  t: Trip;
  reload: () => void;
  started: (share: boolean) => void;
  practice: (p: PracticeTrip) => void;
}) {
  const { token } = useNav(),
    task = useTask();
  const [mins, setMinutes] = useState(String(t.plannedLoadMinutes ?? 5));
  const [options, setOptions] = useState(false);
  const [notice, setNotice] = useState('');
  const ready = t.departure === 'ready';
  const allowPreview = ready || t.departure === 'later';
  function duration() {
    if (!/^\d{1,3}$/.test(mins.trim()) || Number(mins) > 120) throw new Error('Enter 0 to 120 minutes.');
    return Number(mins);
  }
  function begin() {
    confirmAction(
      'Start real trip?',
      'Share GPS with booked farmers, the owner and admin while this screen is open. Pickups close at departure.',
      'Start trip',
      () =>
        task.run(
          async () => {
            const loadMinutes = duration();
            return startRide(token, t.id, { revision: t.revision, loadMinutes, ...(await position()) });
          },
          () => started(true),
        ),
    );
  }
  const problem =
    t.departure === 'expired'
      ? 'Pickup window closed. Ask the farmer to reschedule.'
      : t.departure === 'missing'
        ? 'No shift saved for this day.'
        : t.departure === 'busy'
          ? 'Finish your active trip or assign another driver.'
          : undefined;
  return (
    <View style={s.card}>
      <View style={s.between}>
        <View style={s.grow}>
          <Text style={s.tiny}>
            {t.plannedDeparture ? 'Suggested start' : ready ? 'Ready to leave' : 'Scheduled start'}
          </Text>
          <Text style={s.h}>{shortDate(t)}</Text>
        </View>
        <Truck color={c.green} size={25} />
      </View>
      <Text style={s.label}>From {t.startName ?? 'saved pin'}</Text>
      {t.departure === 'later' ? (
        <Text style={s.tiny}>
          Start unlocks {t.departAt ? when(t.departAt) + ' NPT' : 'during your shift'}.
        </Text>
      ) : null}
      <Note error message={problem ?? task.error} />
      {notice ? <Note message={notice} /> : null}
      {options && allowPreview ? (
        <View style={s.group}>
          <Field
            label="Loading time per pickup (min)"
            placeholder="e.g. 5"
            keyboardType="number-pad"
            value={mins}
            onChangeText={setMinutes}
            maxLength={3}
          />
          <Text style={s.tiny}>
            Shift {t.shiftStart} – {t.shiftEnd} NPT
          </Text>
          <Button
            label="Update schedule"
            variant="secondary"
            busy={task.busy}
            onPress={() =>
              confirmAction(
                'Update pickup times?',
                'Recalculate from the saved start. Farmers will be notified if their pickup time or stop number changes.',
                'Update',
                () =>
                  task.run(
                    async () => updateSchedule(token, t.id, t.revision, duration()),
                    ({ updated }) => {
                      setOptions(false);
                      setNotice(
                        updated
                          ? 'Schedule saved · ' + updated + ' pickup times updated.'
                          : 'Schedule saved · Same pickup times.',
                      );
                      reload();
                    },
                  ),
              )
            }
          />
        </View>
      ) : null}
      <Button
        icon={Play}
        label="Start trip · Live GPS"
        disabled={!ready}
        busy={task.busy}
        onPress={begin}
        description="Start from your GPS position and notify farmers after confirmation."
      />
      {allowPreview ? (
        <View style={s.wrap}>
          <Link label={options ? 'Hide settings' : 'Loading time'} onPress={() => setOptions(!options)} />
          <Text style={s.tiny}>·</Text>
          <Link
            label="Practice trip"
            disabled={task.busy}
            onPress={() =>
              task.run(
                async () => previewRide(token, t.id, t.revision, duration()),
                (r) => practice(r.preview),
              )
            }
          />
        </View>
      ) : null}
    </View>
  );
}

function AddPickups({ t }: { t: Trip }) {
  const { go } = useNav();
  if (
    t.status !== 'accepted' ||
    t.owner === false ||
    !t.remainingKg ||
    t.departure === 'expired' ||
    t.stops.length >= 23
  )
    return null;
  return (
    <Button
      variant="secondary"
      label="Add pickups"
      icon={Plus}
      onPress={() => go({ name: 'pool', id: t.id })}
    />
  );
}

function FleetAssignment({ t, reload }: { t: Trip; reload: () => void }) {
  const { token } = useNav(),
    task = useTask();
  const [code, setCode] = useState(''),
    [open, setOpen] = useState(false);
  const pending = !!t.invitationName,
    assigned = !!t.delegated;
  const action = (a: 'invite' | 'release') =>
    task.run(
      () => changeOperator(token, t.id, t.revision, a, code.trim()),
      () => {
        setOpen(false);
        setCode('');
        reload();
      },
    );
  if (t.status !== 'accepted' && !assigned) return null;
  return (
    <View style={[s.card, { borderLeftColor: c.blue, borderLeftWidth: 4 }]}>
      <View style={s.between}>
        <Text style={[s.label, s.grow]}>
          {pending
            ? 'Waiting for ' + t.invitationName
            : t.owner === false
              ? 'Owner · ' + t.ownerName
              : 'Driver · ' + (assigned ? t.driverName : 'You')}
        </Text>
        {!assigned && !pending ? (
          <Link label={open ? 'Close' : 'Assign driver'} onPress={() => setOpen(!open)} />
        ) : null}
      </View>
      {assigned && t.owner ? <Text style={s.tiny}>{t.driverName} handles GPS and stop updates.</Text> : null}
      {t.status === 'accepted' ? (
        assigned || pending ? (
          <Link
            label={pending ? 'Cancel invitation' : t.owner ? 'Remove driver' : 'Give trip back'}
            disabled={task.busy}
            onPress={() =>
              confirmAction(
                'Change driver?',
                'The vehicle owner will drive this trip.',
                'Confirm',
                () => void action('release'),
              )
            }
          />
        ) : open ? (
          <View style={s.group}>
            <Field
              label="Other driver’s code"
              value={code}
              placeholder="10 characters from Trips"
              maxLength={10}
              autoCapitalize="characters"
              onChangeText={setCode}
            />
            <Button
              label="Send invitation"
              disabled={code.trim().length !== 10}
              busy={task.busy}
              onPress={() => action('invite')}
            />
          </View>
        ) : null
      ) : null}
      <Note error message={task.error} />
    </View>
  );
}

function NextStop({
  t,
  stop,
  reload,
  gate,
}: {
  t: Trip;
  stop?: Stop;
  reload: () => void;
  gate?: Trip['gate'];
}) {
  const [clock, tick] = React.useState(Date.now);
  React.useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const expected = stop ? (stop.arrivedAt ? 'load' : 'arrive') : 'deliver';
  const fresh =
    gate?.action === expected &&
    gate.requestId === (stop?.requestId ?? null) &&
    (gate.expiresAt ?? 0) > clock;
  const canAct = fresh && gate?.allowed;
  const { token } = useNav(),
    task = useTask();
  const [kg, setKg] = useState(String(stop?.weightKg ?? ''));
  const point = stop ? stop.point : t.marketPoint;
  const name = stop ? (stop.pickupName ?? 'Pickup') : t.marketName;
  const label = !stop ? 'Arrived at market · Deliver' : stop.arrivedAt ? 'Confirm load' : 'I’ve arrived';
  const arrival = stop ? stop.estimatedAt : t.estimatedDelivery;
  function act() {
    if (stop?.arrivedAt && (!kg.trim() || !(Number(kg) > 0) || !Number.isFinite(Number(kg)))) {
      task.setError('Enter the weight loaded in kg.');
      return;
    }
    confirmAction(label + '?', stop?.arrivedAt ? kg + ' kg · ' + stop.productName : name, label, () => {
      if (stop && !stop.arrivedAt) void task.run(() => arriveAt(token, t.id, stop.requestId), reload);
      else
        void task.run(() => confirmStop(token, t.id, stop?.requestId, stop ? Number(kg) : undefined), reload);
    });
  }
  return (
    <View style={[s.card, { borderColor: c.green }]}>
      <View style={s.between}>
        <Text style={[s.label, s.grow, { color: c.green }]}>
          {stop
            ? (stop.arrivedAt ? 'Loading' : 'Next pickup') + ' · ' + stop.sequence + '/' + t.stops.length
            : 'Market delivery'}
        </Text>
        {arrival && !stop?.arrivedAt ? <Text style={s.label}>ETA {time(arrival)}</Text> : null}
      </View>
      <Text style={s.h}>{name}</Text>
      {stop ? (
        <Text style={s.body}>
          {stop.farmerName} · {stop.productName} · {stop.weightKg} kg
        </Text>
      ) : null}
      {point && !stop?.arrivedAt ? (
        <Button
          variant="secondary"
          label="Navigate"
          icon={Navigation}
          description="Open driving directions to the exact pin for this stop."
          onPress={() =>
            void Linking.openURL(
              'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' +
                point.latitude +
                ',' +
                point.longitude,
            ).catch(() => task.setError('Could not open directions.'))
          }
        />
      ) : null}
      <View style={s.line} />
      {fresh && gate ? (
        <Text style={[s.label, { color: canAct ? c.green : c.rust }]}>
          {gate.distanceMeters} m away · GPS ±{gate.accuracy} m
        </Text>
      ) : null}
      {!canAct ? (
        <Text style={s.body}>
          {fresh ? gate?.reason : 'Waiting for precise GPS. Share location on the map to confirm this stop.'}
        </Text>
      ) : null}
      {stop?.arrivedAt && canAct ? (
        <Field
          label="Loaded weight (kg)"
          placeholder={'e.g. ' + stop.weightKg}
          keyboardType="decimal-pad"
          value={kg}
          onChangeText={setKg}
        />
      ) : null}
      <Note error message={task.error} />
      {canAct ? <Button icon={CircleCheck} busy={task.busy} label={label} onPress={act} /> : null}
    </View>
  );
}

function Itinerary({ t }: { t: Trip }) {
  const booked = t.status === 'accepted';
  const [details, setDetails] = useState(false);
  return (
    <View style={s.group}>
      <Text style={s.h}>{booked ? 'Pickup schedule' : 'Stops'}</Text>
      {t.stops.map((a) => {
        const whenAt = a.pickedUpAt ?? a.arrivedAt ?? a.estimatedAt ?? a.suggestedAt ?? a.pickupAt;
        const label = a.pickedUpAt
          ? 'Loaded'
          : a.arrivedAt
            ? 'Arrived'
            : a.estimatedAt
              ? 'ETA'
              : a.suggestedAt
                ? 'Suggested'
                : 'Ready';
        const price = a.share ?? a.plannedShare?.share;
        const emptyCost = a.emptyCost ?? a.plannedShare?.emptyCost;
        return (
          <View style={styles.stop} key={a.requestId}>
            <View style={s.row}>
              <View style={[styles.number, { backgroundColor: a.pickedUpAt ? c.mint : c.pine }]}>
                {a.pickedUpAt ? (
                  <CircleCheck size={18} color={c.green} />
                ) : (
                  <Text style={styles.bright}>{a.sequence}</Text>
                )}
              </View>
              <View style={s.grow}>
                <Text style={s.label}>{a.pickupName}</Text>
                {a.farmerName ? <Text style={s.tiny}>{a.farmerName}</Text> : null}
                {t.canDrive !== false && t.status !== 'completed' ? (
                  <MessageLink id={a.requestId} vehicleId={t.vehicleId} />
                ) : null}
              </View>
            </View>
            <View style={s.line} />
            <View style={s.between}>
              <Text style={[s.label, s.grow]}>
                {a.productName} · {a.actualKg ?? a.weightKg} kg
              </Text>
              {price != null ? <Text style={[s.label, { color: c.green }]}>{npr(price)}</Text> : null}
            </View>
            {emptyCost != null && emptyCost > 0 ? (
              <Text style={s.tiny}>Includes {npr(emptyCost)} for unused space</Text>
            ) : null}
            <View style={s.wrap}>
              {whenAt ? (
                <Text style={s.tiny}>
                  {label}{' '}
                  {label === 'Ready' && a.pickupAt
                    ? pickupWindow({ ...a, pickupAt: a.pickupAt })
                    : when(whenAt)}
                </Text>
              ) : null}
              {a.category ? <Text style={s.tiny}>· {words(a.category)}</Text> : null}
              {a.handling ? <Text style={s.tiny}>· {a.handling}</Text> : null}
            </View>
          </View>
        );
      })}
      <View style={[styles.stop, { backgroundColor: c.mint }]}>
        <View style={s.row}>
          <Flag color={c.green} size={20} />
          <Text style={[s.label, s.grow]}>{t.marketName}</Text>
        </View>
        {t.estimatedDelivery || t.suggestedDelivery ? (
          <Text style={s.tiny}>
            {booked ? 'Planned delivery' : t.status === 'completed' ? 'Planned delivery' : 'Delivery ETA'} ·{' '}
            {when((t.estimatedDelivery ?? t.suggestedDelivery)!)} NPT
          </Text>
        ) : null}
      </View>
      <Link label={details ? 'Hide trip details' : 'Trip details'} onPress={() => setDetails(!details)} />
      {details ? (
        <View style={s.card}>
          <Text style={s.label}>
            {t.farmerCount ?? t.stops.length} {(t.farmerCount ?? t.stops.length) === 1 ? 'farmer' : 'farmers'}{' '}
            · {t.capacityKg} kg capacity
          </Text>
          {t.perKg != null ? (
            <Text style={s.body}>
              {npr(t.perKg)}/kg {t.fareMode === 'shared' ? 'plus equally shared unused space' : 'collected'}
            </Text>
          ) : null}
          <Text style={s.body}>{t.loadMinutes ?? t.plannedLoadMinutes ?? 5} min loading per pickup</Text>
          {!t.needsReplan ? (
            <>
              <Text style={s.body}>Driving · {minutes(t.drivingSeconds ?? 0)}</Text>
              {t.stops.length > 1 ? <Text style={s.body}>Saved · {km(t.savedMeters ?? 0)}</Text> : null}
              {t.twoOptMeters != null ? (
                <Text style={s.body}>2-opt reduction · {km(t.twoOptMeters)}</Text>
              ) : null}
            </>
          ) : null}
          {t.replannedAt ? (
            <Text style={s.tiny}>Road estimates cover the route remaining at {when(t.replannedAt)}.</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Practice({ preview, exit }: { preview: PracticeTrip; exit: () => void }) {
  const [step, setStep] = useState(0);
  const index = Math.floor(step / 2),
    stop = preview.stops[index],
    complete = step > 2 * preview.stops.length;
  const simulatedPoint = complete
    ? preview.marketPoint
    : step % 2
      ? stop?.point
      : index
        ? preview.stops[index - 1]?.point
        : preview.startPoint;
  const view: Trip = {
    ...preview,
    status: 'accepted',
    location: simulatedPoint ? { point: simulatedPoint, updatedAt: new Date().toISOString() } : null,
  };
  return (
    <Page
      key={step}
      title="Practice trip"
      subtitle="Simulated stops only. No GPS sharing, alerts or booking changes."
    >
      <View style={s.card}>
        <Text style={[s.label, { color: c.rust }]}>
          {complete
            ? 'Route complete'
            : stop
              ? 'Pickup ' + stop.sequence + ' of ' + preview.stops.length
              : 'Delivery'}
        </Text>
        <Text style={s.h}>{stop?.pickupName ?? preview.marketName}</Text>
        {stop ? (
          <Text style={s.body}>
            {stop.productName} · {stop.weightKg} kg · {time(stop.estimatedAt!)} NPT
          </Text>
        ) : null}
        {!complete ? (
          <Button
            label={!stop ? 'Simulate delivery' : step % 2 ? 'Simulate loading' : 'Simulate arrival'}
            onPress={() => setStep(step + 1)}
          />
        ) : null}
        <Button label="Back to booking" variant="secondary" onPress={exit} />
      </View>
      <TripMap trip={view} practiceLine={preview.line} practiceDone={index} />
    </Page>
  );
}

export function RideScreen({ id }: { id: string }) {
  const { token } = useNav(),
    feed = useFeed(() => ownTrip(token, id));
  const t = feed.data?.trip;
  const [share, setShare] = useState(false);
  const [gate, setGate] = useState<Trip['gate']>();
  const [practice, setPractice] = useState<PracticeTrip>();
  const active = t?.status === 'in_transit',
    booked = t?.status === 'accepted';
  const next = t?.stops.find((a) => a.status === 'pending_pickup');
  if (practice && booked && practice.revision === t?.revision)
    return <Practice preview={practice} exit={() => setPractice(undefined)} />;
  return (
    <Page
      key={t?.status}
      title={active ? 'On the road' : booked ? 'Booked trip' : 'Trip details'}
      feed={feed}
    >
      {t ? (
        <View style={s.section}>
          <Summary t={t} />
          {booked && t.canDrive !== false ? (
            <Departure
              t={t}
              reload={feed.refresh}
              practice={setPractice}
              started={(gps) => {
                setShare(gps);
                void feed.refresh();
              }}
            />
          ) : null}
          {active && t.canDrive !== false ? (
            <NextStop gate={gate} t={t} key={next?.requestId ?? 'market'} stop={next} reload={feed.refresh} />
          ) : null}
          {t.needsReplan ? <Note message="Stop times will update when the route is checked." /> : null}
          <AddPickups t={t} />
          {active ? <Text style={s.tiny}>On the road · Pickups closed for {t.plate}</Text> : null}
          <FleetAssignment t={t} reload={feed.refresh} />
          {booked || active ? (
            <TripMap onGate={setGate} key={t.status} trip={t} autoShare={active && share} />
          ) : null}
          {t.historyEdited ? (
            <Note message="Fare reflects the remaining records. Distance covers the original route." />
          ) : null}
          <Itinerary t={t} />
        </View>
      ) : null}
    </Page>
  );
}
const styles = StyleSheet.create({
  summary: { padding: 17, gap: 11, borderRadius: 19, backgroundColor: c.pine },
  dim: { ...s.tiny, color: '#D7EBE6' },
  bright: { ...s.label, color: c.white, fontSize: 16 },
  track: { height: 5, borderRadius: 8, backgroundColor: '#396658', overflow: 'hidden' },
  stop: { ...s.card, gap: 10, padding: 14 },
  number: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
