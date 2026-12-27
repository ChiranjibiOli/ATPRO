import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { createFarmerRequest, updateFarmerRequest, type RequestInput, type TransportRequest } from '../api';
import { dateAhead, nepal, type Place } from '../../src/domain/forms';
import { Button, Choices, confirmAction, Field, Note, Page, s } from '../../src/components/ui';
import { DateField, TimeField } from '../../src/components/Schedule';
import {WeightPrice} from '../../src/components/Fare';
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
  const [mode, setMode] = useState<'open_matching' | 'invite_only' | 'review_offers'>(
    !r || r.allowProposals ? 'review_offers' : r.openMatching ? 'open_matching' : 'invite_only',
  );
  const [odor, setOdor] = useState<NonNullable<RequestInput['odor']>>(r?.odor ?? 'neutral');
  const [deadline, setDeadline] = useState(r?.deliverBy ? nepal(r.deliverBy).slice(11, 16) : '');
  const [pickup, setPickup] = useState<Place>({ name: r?.pickupAddress ?? '', point: r?.pickupCoordinates });
  const [market, setMarket] = useState<Place>({ name: r?.marketName ?? '', point: r?.marketCoordinates });
  const [date, setDate] = useState(
      r?.canReschedule || r?.onBoard === false ? dateAhead(1) : local.slice(0, 10) || dateAhead(1),
    ),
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
      allowProposals: mode === 'review_offers',
      openMatching: mode === 'open_matching',
      pickupCoordinates: pickup.point ?? null,
      marketCoordinates: market.point ?? null,
    };
    const missing = !pickup.point || !market.point;
    if (missing) {
      task.setError('Choose a map pin for ' + (!pickup.point ? 'your pickup place' : 'the destination market') + ' before posting.');
      return;
    }
    confirmAction(
      r?.canReschedule
        ? 'Release the expired booking and repost?'
        : r
          ? 'Update this request?'
          : 'Post this request?',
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
        ' NPT\n\nDrivers see public place names.' +
        (mode === 'open_matching'
          ? ' Eligible drivers can book.'
          : mode === 'review_offers'
            ? ' Approve a driver before booking.'
            : ' Only invited drivers can book.') +
        ' Pins go to OSRM for routing.',
      r ? 'Update' : mode === 'invite_only' ? 'Save & continue' : 'Post',
      () => {
        void task.run(
          () => (r ? updateFarmerRequest(token, r.id, r.revision, input) : createFarmerRequest(token, input)),
          ({ request }) => (r ? back() : replace({ name: 'detail', id: request.id })),
        );
      },
    );
  }
  return (
    <Page title={r ? 'Edit request' : 'New pickup'}>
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
      <WeightPrice kg={Number(kg)}/>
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

      <View style={s.line} />
      <Choices
        label="Booking"
        format={(value) =>
          value === 'invite_only'
            ? 'Choose driver'
            : value === 'review_offers'
              ? 'Review offers'
              : 'Open matching'
        }
        choices={['review_offers', 'open_matching', 'invite_only'] as const}
        value={mode}
        onChange={setMode}
      />
      <Text style={s.tiny}>
        {mode === 'open_matching'
          ? 'Drivers can combine your pickup with others going to this market.'
          : mode === 'review_offers'
            ? 'Approve a driver’s offer before they can add your pickup to a trip.'
            : 'Choose a driver after saving.'}
      </Text>
      <Text style={s.h}>Route</Text>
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
        near={pickup.point??undefined}
        onChange={setMarket}
        error={errors.marketName || errors.marketCoordinates}
        placeholder="e.g. Kalimati Market, Kathmandu"
      />
      {!pickup.point || !market.point ? <Note message="Pin both places for booking." /> : null}
      <View style={s.line} />
      <Text style={s.h}>Schedule · Nepal</Text>
      <DateField label="Pickup date" value={date} onChange={setDate} error={errors.pickupDate} />
      <View style={s.row}>
        <View style={s.grow}>
          <TimeField label="Pickup time" value={time} onChange={setTime} />
        </View>
        <View style={s.grow}>
          <TimeField
            label="Deliver by"
            optional
            value={deadline}
            onChange={setDeadline}
            error={errors.deliveryTime}
          />
        </View>
      </View>
      <Text style={s.tiny}>Choose today or a future date. After booking, your driver’s route gives you a suggested time within the pickup hour.</Text>
      <Field
        label="Max. hours in transit"
        placeholder="e.g. 6"
        value={hours}
        onChangeText={setHours}
        keyboardType="number-pad"
        error={errors.maxTransitHours}
      />
      <Note message={task.error} error />
      <Button
        icon={ArrowRight}
        busy={task.busy}
        label={r ? 'Review changes' : mode === 'invite_only' ? 'Choose driver' : 'Review pickup'}
        onPress={submit}
      />
    </Page>
  );
}
