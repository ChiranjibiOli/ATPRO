import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { createFarmerRequest, updateFarmerRequest, type RequestInput, type TransportRequest } from '../api';
import { dateAhead, nepal, type Place } from '../../src/domain/forms';
import { Button, Choices, confirmAction, Field, Note, Page, s } from '../../src/components/ui';
import { DateField, TimeField } from '../../src/components/Schedule';
import { SharedDates } from './SharedDates';
import { poolOptions, type Groups } from '../suggestions';
import { apiRequest } from '../../src/auth/client';
import { WeightPrice, npr } from '../../src/components/Fare';
import { PlaceField } from '../../src/components/PlaceField';
import { useNav, useTask, useFeed } from '../../src/navigation';

export function CreateRequestScreen({ existing: r }: { existing?: TransportRequest }) {
  const { token, replace, back } = useNav(),
    task = useTask(),
    errors = task.fields;
  const identity = useFeed(
    () =>
      apiRequest<{ strict: boolean; verified: boolean; review?: string }>(
        '/api/auth/identity',
        'GET',
        undefined,
        token,
      ),
    false,
  );
  const calendar = useFeed(
    () => apiRequest<{ days: Groups }>('/api/farmer/calendar', 'GET', undefined, token),
    20000,
  );
  const [limit, setLimit] = useState(r?.maxTruckKg ? String(r.maxTruckKg) : '');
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
    [time, setTime] = useState(r?.pickupMode === 'any' ? '09:00' : local.slice(11, 16) || '09:00');
  const [pickupMode, setPickupMode] = useState<'any' | 'range' | 'hour'>(
    r ? (r.pickupMode ?? 'hour') : 'any',
  );
  const [until, setUntil] = useState(
    r?.pickupMode === 'range' && r.pickupUntil ? nepal(r.pickupUntil).slice(11, 16) : '17:00',
  );
  const [hours, setHours] = useState(String(r?.maxTransitHours ?? 6));
  const pools = poolOptions(calendar.data?.days ?? {}, {
    day: date,
    pickupMode,
    time,
    until,
    deadline,
    kg: Number(kg),
    handling,
    odor,
    market,
    maxTruckKg: mode === 'open_matching' ? Number(limit) : undefined,
  });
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
      pickupMode,
      pickupTime: pickupMode === 'any' ? undefined : time,
      pickupEndTime: pickupMode === 'range' ? until : undefined,
      publishPickup: true,
      shareDate: mode !== 'invite_only',
      maxTruckKg: mode === 'open_matching' ? Number(limit) : null,
      odor,
      deliveryTime: deadline.trim(),
      allowProposals: mode === 'review_offers',
      openMatching: mode === 'open_matching',
      pickupCoordinates: pickup.point ?? null,
      marketCoordinates: market.point ?? null,
    };
    if (
      mode === 'open_matching' &&
      (!Number.isFinite(Number(limit)) ||
        Number(limit) < Number(kg) ||
        Number(limit) <= 0 ||
        Number(limit) > 50000)
    ) {
      task.setFields({ maxTruckKg: 'Enter the largest truck you agree to cover. It must fit your load.' });
      return;
    }
    const missing = !pickup.point || !market.point;
    if (missing) {
      task.setError(
        'Choose a map pin for ' +
          (!pickup.point ? 'your pickup place' : 'the destination market') +
          ' before posting.',
      );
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
        (pickupMode === 'any'
          ? 'Any time'
          : pickupMode === 'range'
            ? time + '–' + until
            : time + ' for 1 hour') +
        ' NPT\n\nDrivers see your name and public place names.' +
        (mode === 'open_matching'
          ? ' Eligible drivers may book. If no other farmer shares, you pay the full vehicle price, up to ' +
            npr(Math.floor(Number(limit) * 1000 + 1e-7) / 100) +
            '.'
          : mode === 'review_offers'
            ? ' Approve a driver before booking.'
            : ' Only invited drivers can book.') +
        (mode !== 'invite_only'
          ? ' Other farmers can see the date, time, category, load and market pin.'
          : '') +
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
  if (!identity.data || (identity.data.strict && !identity.data.verified))
    return (
      <Page title="New pickup" feed={identity}>
        <View style={s.card}>
          <Text style={s.h}>
            {identity.data?.review === 'pending' ? 'Waiting for approval' : 'Verify your farm'}
          </Text>
          <Text style={s.body}>
            Your ID and farm record need admin approval before you can book transport.
          </Text>
          <Button label="Open profile" onPress={() => replace({ name: 'profile' })} />
        </View>
      </Page>
    );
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
      <WeightPrice kg={Number(kg)} shared />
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
      {mode === 'open_matching' ? (
        <View style={s.card}>
          <Field
            label="Largest vehicle you’ll cover (kg)"
            value={limit}
            onChangeText={setLimit}
            keyboardType="decimal-pad"
            placeholder="e.g. 1000"
            error={errors.maxTruckKg}
          />
          {Number(limit) > 0 && Number(limit) <= 50000 ? (
            <Text style={s.label}>
              Maximum solo fare · {npr(Math.floor(Number(limit) * 1000 + 1e-7) / 100)}
            </Text>
          ) : null}
          <Text style={s.tiny}>
            If nobody joins, you pay the full vehicle price. Choose Review offers to decide after seeing a
            truck.
          </Text>
        </View>
      ) : null}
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
        near={pickup.point ?? undefined}
        onChange={setMarket}
        error={errors.marketName || errors.marketCoordinates}
        placeholder="e.g. Kalimati Market, Kathmandu"
      />
      {!pickup.point || !market.point ? <Note message="Pin both places for booking." /> : null}
      <View style={s.line} />
      <Text style={s.h}>Schedule · Nepal</Text>
      <DateField
        label="Pickup date"
        value={date}
        onChange={setDate}
        error={errors.pickupDate}
        highlighted={pools.highlighted}
      />
      <View style={s.card}>
        <Choices
          label="Pickup window"
          choices={['any', 'range', 'hour'] as const}
          value={pickupMode}
          onChange={setPickupMode}
          format={(v) => (v === 'any' ? 'Any time' : v === 'range' ? 'Set hours' : '1 hour')}
        />
        {pickupMode !== 'any' ? (
          <View style={s.row}>
            <View style={s.grow}>
              <TimeField label="From" value={time} onChange={setTime} error={errors.pickupTime} />
            </View>
            {pickupMode === 'range' ? (
              <View style={s.grow}>
                <TimeField label="Until" value={until} onChange={setUntil} error={errors.pickupEndTime} />
              </View>
            ) : null}
          </View>
        ) : null}
        <Text style={s.tiny}>
          {pickupMode === 'any' ? 'Be ready any time on this date. ' : ''}You’ll get a suggested pickup time
          when booked.
        </Text>
        <TimeField
          label="Deliver by"
          optional
          value={deadline}
          onChange={setDeadline}
          error={errors.deliveryTime}
        />
      </View>
      {calendar.error ? (
        <Note message="Shared dates unavailable. You can still choose a date." />
      ) : calendar.data ? (
        <SharedDates
          selected={pools.selected}
          alternatives={pools.alternatives}
          apply={(group, at, selectedDay) => {
            const use = () => {
              setDate(selectedDay);
              if (!group.pin && !market.name.trim()) setMarket({ name: group.market });
              const [from, to] = at.split('–');
              setPickupMode(at === 'Any time' ? 'any' : to ? 'range' : 'hour');
              if (at !== 'Any time') setTime(from);
              if (to) setUntil(to);
              if (group.pin) setMarket({ name: group.market, point: group.pin });
            };
            if (group.pin)
              confirmAction(
                'Use ' + group.market + '?',
                'Set pickup to ' +
                  selectedDay +
                  ' · ' +
                  at +
                  ' NPT and use the shared market pin. Check the delivery point before posting.',
                'Use time and pin',
                use,
              );
            else use();
          }}
        />
      ) : null}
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
