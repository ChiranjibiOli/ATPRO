import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { createFarmerRequest, updateFarmerRequest, type RequestInput, type TransportRequest } from '../api';
import { dateAhead, nepal, type Place } from '../../src/domain/forms';
import { Button, Choices, confirmAction, Field, Note, Page, s } from '../../src/components/ui';
import { PlaceField } from '../../src/components/PlaceField';
import { useNav, useTask } from '../../src/navigation';

export function CreateRequestScreen({ existing: r }: { existing?: TransportRequest }) {
  const { token, replace, back } = useNav(),
    task = useTask(),
    errors = task.fields;
  const local = r ? nepal(r.pickupAt) : '';
  const [product, setProduct] = useState(r?.productName ?? ''),
    [kg, setKg] = useState(r ? String(r.quantityKg) : '');
  const [category, setCategory] = useState<RequestInput['category']>(r?.category ?? 'vegetable');
  const [handling, setHandling] = useState<RequestInput['handling']>(r?.handling ?? 'standard');
  const [mode, setMode] = useState<'open_matching' | 'invite_only'>(
    !r || r.openMatching ? 'open_matching' : 'invite_only',
  );
  const [odor, setOdor] = useState<NonNullable<RequestInput['odor']>>(r?.odor ?? 'neutral');
  const [deadline, setDeadline] = useState(r?.deliverBy ? nepal(r.deliverBy).slice(11, 16) : '');
  const [pickup, setPickup] = useState<Place>({ name: r?.pickupAddress ?? '', point: r?.pickupCoordinates });
  const [market, setMarket] = useState<Place>({ name: r?.marketName ?? '', point: r?.marketCoordinates });
  const [date, setDate] = useState(local.slice(0, 10) || dateAhead(1)),
    [time, setTime] = useState(local.slice(11, 16) || '09:00');
  const [hours, setHours] = useState(String(r?.maxTransitHours ?? 6));
  function submit() {
    const input: RequestInput = {
      productName: product,
      category,
      handling,
      quantityKg: Number(kg),
      maxTransitHours: Number(hours),
      pickupAddress: pickup.name,
      marketName: market.name,
      pickupDate: date,
      pickupTime: time,
      publishPickup: true,
      odor,
      deliveryTime: deadline.trim(),
      openMatching: mode === 'open_matching',
      pickupCoordinates: pickup.point ?? null,
      marketCoordinates: market.point ?? null,
    };
    const missing = !pickup.point || !market.point;
    confirmAction(
      r ? 'Update this request?' : 'Post this request?',
      product +
        ' · ' +
        kg +
        ' kg\n' +
        pickup.name +
        ' → ' +
        market.name +
        '\n' +
        date +
        ' · ' +
        time +
        ' NPT\n\nDrivers see these place names.' +
        (mode === 'open_matching'
          ? ' Any eligible driver may book this pickup as part of a shared route.'
          : ' Only drivers you invite may book this pickup. They may combine compatible loads.') +
        (missing ? ' Both pins are required for booking.' : ' Routing uses these pins with OSRM.'),
      r ? 'Update' : 'Post',
      () => {
        void task.run(
          () => (r ? updateFarmerRequest(token, r.id, r.revision, input) : createFarmerRequest(token, input)),
          ({ request }) => (r ? back() : replace({ name: 'detail', id: request.id })),
        );
      },
    );
  }
  return (
    <Page
      title={r ? 'Edit request' : 'New pickup'}
      subtitle="Tell drivers what you’re sending and where it needs to go."
    >
      <Field
        label="Produce"
        value={product}
        onChangeText={setProduct}
        placeholder="e.g. Tomatoes"
        autoCapitalize="words"
        error={errors.productName}
        maxLength={80}
      />
      <Choices
        label="Category"
        choices={['vegetable', 'fruit', 'grain', 'other'] as const}
        value={category}
        onChange={setCategory}
      />
      <Field
        label="Weight (kg)"
        value={kg}
        keyboardType="decimal-pad"
        onChangeText={setKg}
        placeholder="e.g. 150"
        error={errors.quantityKg}
      />
      <Choices
        label="Handling"
        choices={['standard', 'fragile', 'chilled'] as const}
        value={handling}
        onChange={setHandling}
      />
      <Choices
        label="Odor handling"
        choices={['neutral', 'strong_odor', 'odor_sensitive'] as const}
        value={odor}
        onChange={setOdor}
      />
      <Text style={s.tiny}>Strong odors and odor-sensitive produce travel separately.</Text>
      <View style={s.line} />
      <Choices
        label="Who can book?"
        choices={['open_matching', 'invite_only'] as const}
        value={mode}
        onChange={setMode}
      />
      <Text style={s.body}>
        {mode === 'open_matching'
          ? 'Eligible drivers can accept this pickup from the board and combine it with compatible loads.'
          : 'Drivers see the listing. Only a driver you invite can accept it.'}
      </Text>
      <Text style={s.h}>Pickup and market</Text>
      <Text style={s.body}>
        Use public place names. Drivers see them on the request board. Your assigned driver also sees your
        name and pickup pin.
      </Text>
      <PlaceField
        label="Pickup place"
        value={pickup}
        onChange={setPickup}
        error={errors.pickupAddress || errors.pickupCoordinates}
        placeholder="e.g. Thimi, Bhaktapur"
      />
      <PlaceField
        label="Destination market"
        value={market}
        market
        onChange={setMarket}
        error={errors.marketName || errors.marketCoordinates}
        placeholder="e.g. Kalimati Market, Kathmandu"
      />
      {!pickup.point || !market.point ? (
        <Note message="Find both places on the map for road routing. You can post names now and add pins later." />
      ) : null}
      <View style={s.line} />
      <Text style={s.h}>Pickup window</Text>
      <Field
        label="Date in Nepal"
        value={date}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
        error={errors.pickupDate}
      />
      <Field
        label="Ready from (24-hour time)"
        value={time}
        onChangeText={setTime}
        placeholder="HH:mm"
        hint="Allow one hour for the driver to arrive."
      />
      <Field
        label="Maximum hours in transit"
        value={hours}
        onChangeText={setHours}
        keyboardType="number-pad"
        error={errors.maxTransitHours}
      />
      <Field
        label="Deliver by (optional)"
        placeholder="HH:mm"
        value={deadline}
        onChangeText={setDeadline}
        hint="Latest market arrival on the same day, Nepal time."
        error={errors.deliveryTime}
      />
      <Note message={task.error} error />
      <Button
        icon={ArrowRight}
        busy={task.busy}
        label={r ? 'Review changes' : 'Review pickup'}
        onPress={submit}
      />
    </Page>
  );
}
