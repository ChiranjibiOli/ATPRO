import React, { useState } from 'react';
import { Text, View } from 'react-native';
import {
  driverOverview,
  driverAvailability,
  saveDriverAvailability,
  previewDriverEligibility,
  type Vehicle,
  type DriverAvailability,
} from '../api';
import { DateField, TimeField } from '../../src/components/Schedule';
import { displayDate } from '../../src/domain/calendar';
import { dateAhead, type Place } from '../../src/domain/forms';
import { Button, Choices, Field, Link, Note, Page, s } from '../../src/components/ui';
import { PlaceField } from '../../src/components/PlaceField';
import { useFeed, useNav, useTask } from '../../src/navigation';

function ShiftForm({
  vehicle,
  entries,
  initial,
  reload,
}: {
  vehicle: Vehicle;
  entries: DriverAvailability[];
  initial?: string;
  reload: () => void;
}) {
  const { token, back } = useNav(),
    task = useTask();
  const existing = entries.find((e) => e.date === (initial ?? dateAhead(1)));
  const [availability, setAvailability] = useState<'all' | 'hours'>(
    existing && !existing.allDay ? 'hours' : 'all',
  );
  const [date, setDate] = useState(initial ?? dateAhead(1)),
    [start, setStart] = useState(existing?.allDay ? '07:00' : (existing?.startTime ?? '07:00')),
    [end, setEnd] = useState(existing?.allDay ? '17:00' : (existing?.endTime ?? '17:00'));
  const [place, setPlace] = useState<Place>({
    name: existing?.startAddress ?? '',
    point: existing?.startCoordinates,
  });
  const [kg, setKg] = useState(''),
    [time, setTime] = useState('09:00'),
    [notice, setNotice] = useState('');
  const choose = (a: DriverAvailability) => {
    setDate(a.date);
    setAvailability(a.allDay ? 'all' : 'hours');
    setStart(a.allDay ? '07:00' : a.startTime);
    setEnd(a.allDay ? '17:00' : a.endTime);
    setPlace({ name: a.startAddress, point: a.startCoordinates });
    setNotice('');
  };
  const save = () => {
    setNotice('');
    if (!place.point) {
      task.setError('Use Find on map or Use my location to pin your start.');
      return;
    }
    void task.run(
      () =>
        saveDriverAvailability(token, vehicle.id, {
          date,
          allDay: availability === 'all',
          startTime: start,
          endTime: end,
          startAddress: place.name,
          startCoordinates: place.point ?? null,
        }),
      () => {
        if (initial && date === initial && place.point) {
          back();
          return;
        }
        setNotice('Shift saved for ' + date + '.');
        reload();
      },
    );
  };
  const check = () => {
    setNotice('');
    void task.run(
      () => previewDriverEligibility(token, vehicle.id, { date, time, weightKg: Number(kg) }),
      (data) => setNotice(data.eligible ? 'Weight and time fit this shift.' : data.reasons.join(' ')),
    );
  };
  return (
    <>
      {!initial &&
        entries.map((a) => (
          <View style={s.card} key={a.date}>
            <Text style={s.label}>
              {displayDate(a.date, 'AD')} · {a.allDay ? 'All day' : a.startTime + ' – ' + a.endTime}
            </Text>
            <Text style={s.body}>
              {a.startAddress}
              {a.startCoordinates ? ' · Pinned' : ''}
            </Text>
            <Link label="Edit this shift" onPress={() => choose(a)} />
          </View>
        ))}
      <Text style={s.h}>Shift · Nepal time</Text>
      <DateField
        label="Shift date"
        value={date}
        onChange={(d) => {
          const found = entries.find((a) => a.date === d);
          if (found) choose(found);
          else setDate(d);
          setNotice('');
        }}
        error={task.fields.date}
      />
      <Choices
        label="Availability"
        choices={['all', 'hours'] as const}
        value={availability}
        format={(v) => (v === 'all' ? 'All day' : 'Set hours')}
        onChange={setAvailability}
      />
      {availability === 'all' ? (
        <Text style={s.tiny}>Available any time on this date. Set hours to limit your shift.</Text>
      ) : (
        <View style={s.row}>
          <View style={s.grow}>
            <TimeField label="From" value={start} onChange={setStart} error={task.fields.startTime} />
          </View>
          <View style={s.grow}>
            <TimeField label="Until" value={end} onChange={setEnd} error={task.fields.endTime} />
          </View>
        </View>
      )}
      <PlaceField
        label="Start location"
        value={place}
        onChange={setPlace}
        placeholder="e.g. Banepa, Kavre"
        error={task.fields.startAddress || task.fields.startCoordinates}
      />
      {!place.point ? <Text style={s.tiny}>Pin your start to accept requests.</Text> : null}
      <Button
        label={entries.some((a) => a.date === date) ? 'Update shift' : 'Save shift'}
        busy={task.busy}
        onPress={save}
      />
      <Note message={notice} />
      <Note error message={task.error} />
      <View style={s.line} />
      <Text style={s.h}>Check a load</Text>

      <TimeField label="Pickup time" value={time} onChange={setTime} error={task.fields.time} />
      <Field
        label="Load (kg)"
        value={kg}
        onChangeText={setKg}
        keyboardType="decimal-pad"
        error={task.fields.weightKg}
      />
      <Button variant="secondary" label="Check weight and time" busy={task.busy} onPress={check} />
    </>
  );
}
export function DriverAvailabilityScreen({ vehicleId, date }: { vehicleId?: string; date?: string }) {
  const { token, replace } = useNav(),
    [plate, setPlate] = useState('');
  const feed = useFeed(async () => {
    const [o, a] = await Promise.all([driverOverview(token), driverAvailability(token)]);
    return { ...o, ...a };
  }, false);
  const vehicles = feed.data?.vehicles ?? [],
    vehicle =
      vehicles.find((v) => (plate ? v.registrationPlate === plate : v.id === vehicleId)) ?? vehicles[0];
  return (
    <Page title="Schedule" feed={feed}>
      {vehicle ? (
        <>
          <Choices
            label="Vehicle"
            choices={vehicles.map((v) => v.registrationPlate)}
            value={vehicle.registrationPlate}
            onChange={setPlate}
          />
          <ShiftForm
            key={vehicle.id}
            initial={date}
            vehicle={vehicle}
            entries={feed.data?.availability.filter((a) => a.vehicleId === vehicle.id) ?? []}
            reload={feed.refresh}
          />
        </>
      ) : (
        <Button label="Add your first vehicle" onPress={() => replace({ name: 'vehicle' })} />
      )}
    </Page>
  );
}
