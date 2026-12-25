import React, { useState } from 'react';
import { View, Text } from 'react-native';
import * as Location from 'expo-location';
import { Navigation, CircleCheck } from 'lucide-react-native';
import { Badge, Button, confirmAction, Field, Pair, Note, Page, s, c } from '../../src/components/ui';
import {FareSummary, FareShareDetails} from '../../src/components/Fare';
import { TripMap } from './TripMap';
import { MapLink } from '../../src/components/PlaceField';
import { driverTrips, confirmStop, ownTrip, startRide, arriveAt, type Trip } from '../api';
import { dateAhead, km, when } from '../../src/domain/forms';
import { useFeed, useNav, useTask } from '../../src/navigation';

export function TripsScreen() {
  const { token, go } = useNav(),
    feed = useFeed(() => driverTrips(token));
  return (
    <Page title="My trips" feed={feed}>
      {!feed.data?.trips.length ? <Text style={s.body}>No trips yet.</Text> : null}
      {feed.data?.trips.map((t) => (
        <View style={s.card} key={t.id}>
          <View style={s.between}>
            <Text style={[s.h, s.grow]}>{t.marketName}</Text>
            <Badge status={t.status} />
          </View>
          <Text style={s.body}>
            {t.pickupDate} · {t.stops.length} stops · {t.weightKg} kg
          </Text>
          <Text style={s.label}>
            {t.stops
              .map((a) => a.pickupName)
              .filter(Boolean)
              .join(' → ')}
          </Text>
          <Button
            variant={t.status === 'in_transit' ? 'primary' : 'secondary'}
            label={
              t.status === 'in_transit'
                ? 'Ride now'
                : t.status === 'completed'
                  ? 'View receipt'
                  : t.pickupDate === dateAhead(0)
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

function Departure({ trip: t, started }: { trip: Trip; started: (share: boolean) => void }) {
  const { token } = useNav(),
    task = useTask();
  const [full, setFull] = useState(String(t.fullLoad ?? '')),
    [rate, setRate] = useState(String(t.rate ?? '')),
    [minutes, setMinutes] = useState(String(t.plannedLoadMinutes??5));
  const today = dateAhead(0);
  function begin(gps: boolean) {
    confirmAction(
      'Start this ride?',
      (gps
        ? 'Use current GPS and share it with booked farmers and admin while Ride now is open.'
        : 'Leave from ' + t.startName + '. Live sharing stays off.') +
        ' The route closes to new bookings and farmers get arrival times.',
      'Start ride',
      () =>
        task.run(
          async () => {
            if (!full.trim() || !rate.trim() || !minutes.trim())
              throw new Error('Enter prices and loading time.');
            let point;
            if (gps) {
              if (!(await Location.requestForegroundPermissionsAsync()).granted)
                throw new Error('Allow GPS or start from the saved pin.');
              const { latitude, longitude } = (
                await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
              ).coords;
              point = { latitude, longitude };
            }
            return startRide(token, t.id, {
              revision: t.revision,
              rate: Number(rate),
              fullLoad: Number(full),
              loadMinutes: Number(minutes),
              point,
            });
          },
          () => started(gps),
        ),
    );
  }
  return (
    <View style={s.card}>
      <Text style={s.h}>Departure</Text>
      <Pair label="Saved start" value={t.startName ?? 'Shift pin'} />
      {t.rate != null ? (
        <Text style={s.label}>
          NPR {t.fullLoad} full load · NPR {t.rate}/km
        </Text>
      ) : (
        <>
          <Field label="Full load (NPR)" onChangeText={setFull} keyboardType="decimal-pad" value={full} />
          <Field label="Price per km (NPR)" onChangeText={setRate} keyboardType="decimal-pad" value={rate} />
        </>
      )}
      <Field
        label="Loading minutes per stop"
        onChangeText={setMinutes}
        value={minutes}
        keyboardType="number-pad"
      />
      <Note error message={task.error} />
      {today === t.pickupDate ? (
        <>
          <Button
            icon={Navigation}
            label="Start ride with GPS"
            busy={task.busy}
            onPress={() => begin(true)}
          />
          <Button
            variant="secondary"
            label="Start ride from saved pin"
            disabled={task.busy}
            onPress={() => begin(false)}
          />
        </>
      ) : (
        <Note
          message={
            today < t.pickupDate
              ? 'Start on ' + t.pickupDate + ' during your shift.'
              : 'Booking expired. The farmer can reschedule.'
          }
        />
      )}
    </View>
  );
}
function NextStop({
  trip: t,
  stop,
  reload,
}: {
  trip: Trip;
  stop?: Trip['stops'][number];
  reload: () => void;
}) {
  const { token } = useNav(),
    task = useTask();
  const [kg, setKg] = useState(String(stop?.weightKg ?? ''));
  const point = stop ? stop.point : t.marketPoint;
  const name = stop ? (stop.pickupName ?? 'Pickup') : t.marketName;
  const label = !stop ? 'Confirm delivery' : stop.arrivedAt ? 'Load produce' : 'Arrived';
  return (
    <View style={[s.card, { borderColor: c.green }]}>
      <Text style={s.kicker}>
        {stop ? 'Next pickup · ' + stop.sequence + ' of ' + t.stops.length : 'Market delivery'}
      </Text>
      <Text style={s.h}>{name}</Text>
      {stop ? (
        <Text style={s.label}>
          {stop.farmerName} · {stop.productName} · {stop.weightKg} kg
        </Text>
      ) : null}
      {stop?.estimatedAt && !stop.arrivedAt ? (
        <Text style={s.body}>Expected {when(stop.estimatedAt)} NPT</Text>
      ) : null}
      {point ? <MapLink point={point} label="Open directions" /> : null}
      {stop?.arrivedAt ? (
        <Field label="Actual weight (kg)" value={kg} onChangeText={setKg} keyboardType="decimal-pad" />
      ) : null}
      <Note error message={task.error} />
      <Button
        icon={CircleCheck}
        label={label}
        busy={task.busy}
        onPress={() =>
          confirmAction(label + '?', stop?.arrivedAt ? kg + ' kg · ' + stop.productName : name, label, () => {
            if (stop && !stop.arrivedAt) void task.run(() => arriveAt(token, t.id, stop.requestId), reload);
            else
              void task.run(
                () => confirmStop(token, t.id, stop?.requestId, stop ? Number(kg) : undefined),
                reload,
              );
          })
        }
      />
    </View>
  );
}
export function RideScreen({ id }: { id: string }) {
  const { token,go } = useNav(),
    feed = useFeed(() => ownTrip(token, id));
  const t = feed.data?.trip,
    next = t?.stops.find((a) => a.status === 'pending_pickup');
  const [share, setShare] = useState(false);
  const active = t?.status === 'in_transit',
    booked = t?.status === 'accepted';
  return (
    <Page title={active ? 'Ride now' : booked ? 'Booked trip' : 'Trip details'} feed={feed}>
      {t ? (
        <>
          <View style={s.hero}>
            <Text style={[s.kicker, { color: c.lime }]}>
              {t.pickupDate} · {t.farmerCount??t.stops.length} {(t.farmerCount??t.stops.length)===1?'farmer':'farmers'} · {t.stops.length} stops
            </Text>
            <Text style={[s.title, { color: c.white }]}>{t.marketName}</Text>
            <Text style={[s.label, { color: c.mint }]}>
              {t.weightKg} / {t.capacityKg} kg ·{' '}
              {booked ? t.remainingKg + ' kg available' : (t.loadedKg ?? 0) + ' kg collected'}
            </Text>
            {t.needsReplan ? (
              <Text style={[s.body, { color: c.white }]}>Route updates at departure</Text>
            ) : (
              <Text style={[s.body, { color: c.white }]}>
                {booked ? 'Planned · ' : ''}
                {km(t.distanceMeters)} · {Math.ceil(t.durationSeconds / 60)} min
              </Text>
            )}
            {t.estimatedDelivery ? (
              <Text style={[s.label, { color: c.lime }]}>Market ETA · {when(t.estimatedDelivery)} NPT</Text>
            ) : null}
          </View>
          {booked&&!!t.remainingKg&&t.pickupDate>=dateAhead(0)?<Button label="Find more pickups" onPress={()=>go({name:'pool',id:t.id})}/>:null}
          {booked&&t.plannedFare?<FareSummary fare={t.plannedFare}/>:null}
          {booked&&!t.needsReplan? <TripMap key={'planned-'+id} trip={t}/>:null}
          {booked ? (
            <Departure
              trip={t}
              started={(gps) => {
                setShare(gps);
                void feed.refresh();
              }}
            />
          ) : null}
          {active ? (
            <>
              <NextStop key={next?.requestId ?? 'market'} trip={t} stop={next} reload={feed.refresh} />
              <TripMap key={'active-'+id} trip={t} autoShare={share} />
            </>
          ) : null}
          {t.historyEdited ? <Note message="Totals reflect remaining pickups. Distance covers the original route." /> : null}
          {t.cost != null ? (
            <View style={s.card}>
              <Text style={s.kicker}>{next ? 'Estimated fare' : 'Trip total'}</Text>
              <Text style={s.title}>NPR {t.cost.toFixed(2)}</Text>
              <Pair label="Full load" value={'NPR ' + t.fullLoad} />
              <Pair label="Distance rate" value={'NPR ' + t.rate + '/km'} />
              <Pair label="Driving" value={Math.ceil((t.drivingSeconds ?? 0) / 60) + ' min'} />
              <Pair label="Planning speed cap" value={t.speedKmh + ' km/h'} />
              <Pair label="Loading" value={t.loadMinutes + ' min per stop'} />
              {t.stops.length > 1 ? (
                <>
                  <Pair label="Distance saved" value={km(t.savedMeters ?? 0)} />
                  <Pair label="From 2-opt" value={km(t.twoOptMeters ?? 0)} />
                </>
              ) : null}
            </View>
          ) : null}
          <View style={s.card}>
            <Text style={s.h}>{booked ? 'Planned order' : 'Pickup order'}</Text>
            {t.stops.map((a) => (
              <View style={s.group} key={a.requestId}>
                <View style={s.line} />
                <Text style={s.label}>
                  {a.sequence}. {a.pickupName} · {a.productName}
                </Text>
                <Text style={s.body}>
                  {a.actualKg ?? a.weightKg} kg · {a.handling}
                  {a.share != null ? ' · NPR ' + a.share.toFixed(2) : ''}
                </Text>
                {booked&&a.plannedShare?<FareShareDetails fare={a.plannedShare} label='Estimated farmer fare' compact/>:null}
                <Badge status={a.arrivedAt && a.status === 'pending_pickup' ? 'arrived' : a.status} />
                {a.pickedUpAt || a.estimatedAt || a.pickupAt ? (
                  <Text style={s.tiny}>
                    {a.pickedUpAt ? 'Loaded ' : a.estimatedAt ? 'ETA ' : 'Ready '}
                    {when((a.pickedUpAt ?? a.estimatedAt ?? a.pickupAt)!)} NPT
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </>
      ) : null}
    </Page>
  );
}
