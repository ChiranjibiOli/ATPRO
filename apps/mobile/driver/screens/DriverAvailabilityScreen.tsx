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
import { dateAhead, type Place } from '../../src/domain/forms';
import { Button, Choices, Field, Link, Note, Page, s } from '../../src/components/ui';
import { PlaceField } from '../../src/components/PlaceField';
import { useFeed, useNav, useTask } from '../../src/navigation';

function ShiftForm({
  vehicle,
  entries,
  reload,
}: {
  vehicle: Vehicle;
  entries: DriverAvailability[];
  reload: () => void;
}) {
  const { token } = useNav(),
    task = useTask();
  const [date, setDate] = useState(dateAhead(1)),
    [start, setStart] = useState('07:00'),
    [end, setEnd] = useState('17:00');
  const [place, setPlace] = useState<Place>({ name: '' });
  const [kg, setKg] = useState(''),
    [time, setTime] = useState('09:00'),
    [notice, setNotice] = useState('');
  const choose = (a: DriverAvailability) => {
    setDate(a.date);
    setStart(a.startTime);
    setEnd(a.endTime);
    setPlace({ name: a.startAddress, point: a.startCoordinates });
    setNotice('');
  };
  const save = () => {
    setNotice('');
    void task.run(
      () =>
        saveDriverAvailability(token, vehicle.id, {
          date,
          startTime: start,
          endTime: end,
          startAddress: place.name,
          startCoordinates: place.point ?? null,
        }),
      () => {
        setNotice('Shift saved for ' + date + '.');
        reload();
      },
    );
  };
  const check = () => {
    setNotice('');
    void task.run(
      () => previewDriverEligibility(token, vehicle.id, { date, time, weightKg: Number(kg) }),
      (data) =>
        setNotice(
          data.eligible
            ? 'Weight and time fit this saved shift. Road and handling checks come later.'
            : data.reasons.join(' '),
        ),
    );
  };
  return (
    <>
      {entries.map((a) => (
        <View style={s.card} key={a.date}>
          <Text style={s.label}>
            {a.date} · {a.startTime} – {a.endTime}
          </Text>
          <Text style={s.body}>
            {a.startAddress}
            {a.startCoordinates ? ' · Pinned' : ''}
          </Text>
          <Link label="Edit this shift" onPress={() => choose(a)} />
        </View>
      ))}
      <Text style={s.h}>Set availability</Text>
      <Text style={s.body}>
        One shift per vehicle per day, in Nepal time. Saving the same date replaces that shift.
      </Text>
      <Field
        label="Date"
        value={date}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
        error={task.fields.date}
      />
      <View style={s.row}>
        <View style={s.grow}>
          <Field
            label="From"
            value={start}
            placeholder="HH:mm"
            onChangeText={setStart}
            error={task.fields.startTime}
          />
        </View>
        <View style={s.grow}>
          <Field
            label="Until"
            value={end}
            placeholder="HH:mm"
            onChangeText={setEnd}
            error={task.fields.endTime}
          />
        </View>
      </View>
      <PlaceField
        label="Start location"
        value={place}
        onChange={setPlace}
        placeholder="e.g. Banepa, Kavre"
        error={task.fields.startAddress || task.fields.startCoordinates}
      />
      <Text style={s.tiny}>
        {place.point
          ? 'Routing uses your start pin with OSRM.'
          : 'Add a map pin to receive invitations for this shift.'}
      </Text>
      <Button label="Save shift" busy={task.busy} onPress={save} />
      <Note message={notice} />
      <Note error message={task.error} />
      <View style={s.line} />
      <Text style={s.h}>Check a load</Text>
      <Text style={s.body}>Test the saved shift for {date}.</Text>
      <Field label="Pickup time" value={time} onChangeText={setTime} error={task.fields.time} />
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
export function DriverAvailabilityScreen() {
  const { token, replace } = useNav(),
    [plate, setPlate] = useState('');
  const feed = useFeed(async () => {
    const [o, a] = await Promise.all([driverOverview(token), driverAvailability(token)]);
    return { ...o, ...a };
  }, false);
  const vehicles = feed.data?.vehicles ?? [],
    vehicle = vehicles.find((v) => v.registrationPlate === plate) ?? vehicles[0];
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
