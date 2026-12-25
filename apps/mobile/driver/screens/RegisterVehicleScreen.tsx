import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { driverOverview, publishPrices, registerVehicle, type Vehicle } from '../api';
import { words } from '../../src/domain/forms';
import { Button, confirmAction, Choices, Field, Link, Note, Page, s } from '../../src/components/ui';
import { useNav, useFeed, useTask } from '../../src/navigation';
function SetPrices({ vehicle, reload }: { vehicle: Vehicle; reload: () => void }) {
  const [full, setFull] = useState(''),
    [rate, setRate] = useState('');
  const { token } = useNav(),
    task = useTask();
  return (
    <>
      <Field label="Full load (NPR)" keyboardType="decimal-pad" value={full} onChangeText={setFull} />
      <Field label="Price per km (NPR)" keyboardType="decimal-pad" value={rate} onChangeText={setRate} />
      <Note error message={task.error} />
      <Button
        label="Publish prices"
        busy={task.busy}
        disabled={!full.trim() || !rate.trim()}
        onPress={() =>
          confirmAction(
            'Publish vehicle prices?',
            'NPR ' + full + ' full load · NPR ' + rate + '/km. These prices are fixed for this vehicle.',
            'Publish',
            () => task.run(() => publishPrices(token, vehicle.id, Number(full), Number(rate)), reload),
          )
        }
      />
    </>
  );
}
export function RegisterVehicleScreen() {
  const { token, replace } = useNav();
  const feed = useFeed(() => driverOverview(token), false),
    task = useTask();
  const [plate, setPlate] = useState(''),
    [kg, setKg] = useState(''),
    [full, setFull] = useState(''),
    [rate, setRate] = useState(''),
    [volume, setVolume] = useState('');
  const [type, setType] = useState<Vehicle['vehicleType']>('mini_truck');
  const [body, setBody] = useState<Vehicle['bodyType']>('covered');
  const save = () =>
    task.run(
      () =>
        registerVehicle(token, {
          registrationPlate: plate,
          vehicleType: type,
          bodyType: body,
          maximumWeightKg: Number(kg),
          rate: Number(rate),
          fullLoad: full.trim() ? Number(full) : -1,
          maximumVolumeM3: volume.trim() ? Number(volume) : undefined,
        }),
      () => replace({ name: 'shift' }),
    );
  return (
    <Page title="My vehicles" feed={feed}>
      {feed.data?.vehicles.map((v) => (
        <View key={v.id} style={s.card}>
          <Text style={s.h}>{v.registrationPlate}</Text>
          <Text style={s.body}>
            {words(v.vehicleType)} · {words(v.bodyType)} · {v.maximumWeightKg} kg
          </Text>
          {v.rate != null ? (
            <Text style={s.label}>
              NPR {v.fullLoad} full load · {v.rate}/km
            </Text>
          ) : (
            <SetPrices vehicle={v} reload={feed.refresh} />
          )}
        </View>
      ))}
      {feed.data?.vehicles.length ? (
        <Link label="Manage availability" onPress={() => replace({ name: 'shift' })} />
      ) : null}
      <Text style={s.h}>Add a vehicle</Text>
      <Field
        label="Registration plate"
        value={plate}
        onChangeText={setPlate}
        autoCapitalize="characters"
        error={task.fields.registrationPlate}
        placeholder="e.g. BA 2 KHA 1234"
      />
      <Choices
        label="Vehicle type"
        choices={['bike', 'mini_truck', 'truck'] as const}
        value={type}
        onChange={setType}
      />
      <Choices
        label="Body"
        choices={['open', 'covered', 'refrigerated'] as const}
        value={body}
        onChange={setBody}
      />
      <Note error message={task.fields.bodyType} />
      <Field
        label="Payload capacity (kg)"
        value={kg}
        keyboardType="decimal-pad"
        onChangeText={setKg}
        error={task.fields.maximumWeightKg}
      />
      <Field
        label="Volume (m³, optional)"
        value={volume}
        keyboardType="decimal-pad"
        onChangeText={setVolume}
        error={task.fields.maximumVolumeM3}
      />
      <Field
        label="Full load (NPR)"
        value={full}
        onChangeText={setFull}
        keyboardType="decimal-pad"
        error={task.fields.fullLoad}
      />
      <Field
        label="Price per km (NPR)"
        value={rate}
        onChangeText={setRate}
        keyboardType="decimal-pad"
        error={task.fields.rate}
      />
      <Note error message={task.error} />
      <Button busy={task.busy} label="Save and set schedule" onPress={save} />
    </Page>
  );
}
