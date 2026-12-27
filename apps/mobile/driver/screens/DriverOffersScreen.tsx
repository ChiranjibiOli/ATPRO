import { MessageLink } from '../../src/components/Messages';
import React from 'react';
import { npr } from '../../src/components/Fare';
import { Text, View } from 'react-native';

import { Route, Flag, Truck } from 'lucide-react-native';
import { driverOffers, decideDriverOffer, reviewRoute, acceptRoute, type Plan } from '../api';
import { displayDate } from '../../src/domain/calendar';
import { km, when, words, pickupWindow, vehicleLabel } from '../../src/domain/forms';
import { Badge, Button, c, confirmAction, Journey, Note, Page, s, Link, Pair } from '../../src/components/ui';
import { useFeed, useNav, useTask } from '../../src/navigation';

export function DriverOffersScreen({ id }: { id?: string }) {
  const { token, go } = useNav(),
    task = useTask();
  const feed = useFeed(() => driverOffers(token));
  return (
    <Page title={id ? 'Pickup request' : 'Inbox'} feed={feed}>
      <Note error message={task.error} />
      {!feed.data?.offers.length ? <Text style={s.body}>No requests yet.</Text> : null}

      {feed.data?.offers
        .filter((o) => !id || o.id === id)
        .sort((a, b) => Number(b.status === 'proposed') - Number(a.status === 'proposed'))
        .map((o) => (
          <View key={o.id} style={s.card}>
            {o.farmerName ? (
              <Text style={s.kicker}>
                {o.farmerName} · {o.direct ? 'Direct request' : 'Invitation'}
              </Text>
            ) : null}
            <View style={s.between}>
              <Text style={[s.h, s.grow]}>
                {o.productName ?? 'Produce'} · {o.weightKg} kg
              </Text>
              <Badge status={o.status === 'proposed' ? 'pending' : o.status} />
            </View>
            {o.farmerVerified != null ? (
              <Text style={[s.tiny, { color: o.farmerVerified ? c.green : c.rust }]}>
                {o.farmerVerified ? 'Verified farmer' : 'Unverified farmer'}
              </Text>
            ) : null}
            {o.category ? (
              <Text style={s.tiny}>
                {words(o.category)}
                {o.handling ? ' · ' + words(o.handling) : ''}
              </Text>
            ) : null}
            <Text style={s.label}>{vehicleLabel(o)}</Text>
            <Journey from={o.pickupName ?? 'Pickup'} to={o.marketName} />
            <Text style={s.body}>
              {o.pickupAt ? pickupWindow({ ...o, pickupAt: o.pickupAt }) + ' NPT' : o.pickupDate}
              {o.distanceMeters !== undefined ? ' · ' + km(o.distanceMeters) + ' solo' : ''}
            </Text>
            {o.fullLoad != null ? <Text style={s.label}>Full vehicle · {npr(o.fullLoad)}</Text> : null}
            {o.reason ? <Note message={o.reason} /> : null}
            {!id ? (
              <Button
                label="View request"
                variant="secondary"
                onPress={() => go({ name: 'invitation', id: o.id })}
              />
            ) : o.status === 'proposed' ? (
              <>
                <Text style={s.tiny}>
                  {displayDate(o.pickupDate, 'BS')} · Until {when(o.expiresAt)} NPT
                </Text>
                <MessageLink id={o.requestId} vehicleId={o.vehicleId} />
                {o.needsShift ? (
                  <Button
                    label="Set shift for this date"
                    onPress={() => go({ name: 'shift', vehicleId: o.vehicleId, date: o.pickupDate })}
                  />
                ) : (
                  <Button
                    label="Review & accept"
                    icon={Route}
                    busy={task.busy}
                    onPress={() =>
                      task.run(
                        () => reviewRoute(token, o.id),
                        ({ plan }) => go({ name: 'plan', plan }),
                      )
                    }
                  />
                )}
                <Button
                  label="Decline"
                  variant="secondary"
                  disabled={task.busy}
                  onPress={() =>
                    confirmAction(
                      'Decline offer?',
                      o.marketName + ' · ' + o.weightKg + ' kg',
                      'Decline',
                      () =>
                        task.run(
                          () => decideDriverOffer(token, o.id, 'decline'),
                          () => void feed.refresh(),
                        ),
                      true,
                    )
                  }
                />
              </>
            ) : null}
          </View>
        ))}
    </Page>
  );
}

function Waypoint({
  number,
  name,
  detail,
  time,
}: {
  number?: number;
  name: string;
  detail: string;
  time?: string;
}) {
  const Icon = time ? Flag : Truck;
  return (
    <View style={s.row}>
      <View
        style={[s.icon, { backgroundColor: number ? c.mint : c.pine, width: 34, height: 34, borderWidth: 0 }]}
      >
        {number ? <Text style={s.label}>{number}</Text> : <Icon size={18} color={c.lime} />}
      </View>
      <View style={s.grow}>
        <Text style={s.label}>{name}</Text>
        <Text style={s.tiny}>{detail}</Text>
      </View>
      {time ? <Text style={s.label}>{nepalTime(time)}</Text> : null}
    </View>
  );
}
const nepalTime = (value: string) => when(value).slice(-5);

export function PlanScreen({ plan: p }: { plan: Plan }) {
  const { token, replace, back } = useNav(),
    task = useTask();
  const [details, toggle] = React.useState(false);
  return (
    <Page title="Review route" subtitle={vehicleLabel(p) + '\n' + p.pickupDate + ' · Nepal time'}>
      <View style={[s.card, { gap: 15 }]}>
        <View style={s.between}>
          <Text style={[s.label, s.grow]}>
            {p.weightKg} / {p.capacityKg} kg
          </Text>
          {p.fare ? <Text style={[s.h, { color: c.green }]}>{npr(p.fare.total)}</Text> : null}
        </View>
        <View style={{ height: 5, borderRadius: 5, backgroundColor: c.line }}>
          <View
            style={{
              height: 5,
              borderRadius: 5,
              backgroundColor: c.green,
              width: ((100 * p.weightKg) / p.capacityKg + '%') as `${number}%`,
            }}
          />
        </View>
        <View style={s.between}>
          <Text style={[s.label, s.grow]}>
            {km(p.distanceMeters)} · {Math.ceil(p.durationSeconds / 60)} min
          </Text>
          {p.stops.length > 1 ? (
            <Text style={[s.tiny, { color: c.green }]}>{km(p.savedMeters)} saved</Text>
          ) : null}
        </View>
        <View style={s.line} />
        {p.fare?.fareMode === 'shared' ? (
          <Text style={s.tiny}>
            {p.farmerCount}{' '}
            {p.farmerCount === 1 ? 'farmer covers the whole truck' : 'farmers split unused space equally'} ·{' '}
            {p.remainingKg} kg free
          </Text>
        ) : null}
        <Waypoint
          name={p.startName}
          detail={p.live ? 'Parked here' : 'Suggested start'}
          time={p.live ? undefined : p.plannedDeparture}
        />
        {p.live && p.loadedKg ? (
          <Text style={s.tiny}>
            {p.loadedKg} kg already loaded · {p.loadedCount} collected
          </Text>
        ) : null}
        {p.stops.map((stop, i) => (
          <Waypoint
            key={stop.id}
            number={(p.loadedCount ?? 0) + i + 1}
            name={stop.pickupName ?? 'Private pickup'}
            time={stop.estimatedAt}
            detail={
              (stop.farmerName ? stop.farmerName + '\n' : '') +
              (stop.booked ? 'Booked · ' : '') +
              stop.productName +
              ' · ' +
              stop.quantityKg +
              ' kg' +
              (stop.quote ? ' · ' + npr(stop.quote.share) : '') +
              '\n' +
              (stop.legMeters != null ? km(stop.legMeters) + ' · ' : '') +
              words(stop.category) +
              ' · ' +
              words(stop.handling) +
              (stop.deliverBy ? ' · By ' + nepalTime(stop.deliverBy) : '')
            }
          />
        ))}
        <Waypoint
          name={p.marketName}
          detail={(p.marketLegMeters != null ? km(p.marketLegMeters) + ' · ' : '') + 'Market delivery'}
          time={p.estimatedDelivery}
        />
      </View>
      {p.existingCount ? (
        <Text style={s.label}>
          {p.existingCount} booked · {p.stops.length - p.existingCount} new
        </Text>
      ) : null}
      <Text style={s.tiny}>
        Confirm by {nepalTime(p.expiresAt)} NPT.{' '}
        {p.live
          ? 'Farmers will receive updated times.'
          : 'Farmers get suggested times now and live estimates at departure.'}
      </Text>
      <Note error message={task.error} />
      {task.error ? <Link label="Back to latest pickups" onPress={back} /> : null}
      <Button
        label={p.live ? 'Add to active trip' : p.existingCount ? 'Update trip' : 'Accept route'}
        busy={task.busy}
        onPress={() =>
          confirmAction(
            p.live
              ? 'Update the remaining stops?'
              : p.existingCount
                ? 'Update your booked trip?'
                : 'Book the entire route?',
            p.stops.length +
              (p.stops.length === 1 ? ' pickup to ' : ' pickups to ') +
              p.marketName +
              ' · ' +
              p.weightKg +
              ' kg',
            p.existingCount || p.live ? 'Update' : 'Accept',
            () =>
              task.run(
                () => acceptRoute(token, p.planId),
                ({ trip }) => replace({ name: 'ride', id: trip.id }),
              ),
          )
        }
      />
      <Link label={details ? 'Hide route checks' : 'How this route fits'} onPress={() => toggle(!details)} />
      {details ? (
        <View style={s.card}>
          {p.stops.length > 1 ? (
            <>
              <Pair label="Separate drives" value={km(p.separateMeters)} />
              {p.exactFallback ? (
                <Text style={s.tiny}>Savings could not join every stop. All pickup orders were checked.</Text>
              ) : (
                <>
                  <Pair label="Clarke–Wright" value={km(p.mergedMeters)} />
                  <Pair label="After 2-opt" value={km(p.mergedMeters - p.twoOptMeters)} />
                </>
              )}
              {p.checkedAll ? <Pair label="Shortest feasible" value={km(p.distanceMeters)} /> : null}
            </>
          ) : null}
          <Pair label="Driving" value={Math.ceil(p.drivingSeconds / 60) + ' min'} />
          <Pair
            label="Wait and load"
            value={Math.round((p.durationSeconds - p.drivingSeconds) / 60) + ' min'}
          />
          <Pair label="Free space" value={p.remainingKg + ' kg'} />
          <Text style={s.tiny}>
            All stops fit the shift, cargo rules and delivery windows with {p.plannedLoadMinutes ?? 5} min
            loading per stop.
          </Text>
          <Text style={s.tiny}>
            {p.fare?.fareMode === 'shared' ? 'Truck price includes unused space' : 'NPR 10/kg collected'} ·
            OSRM · © OpenStreetMap contributors
          </Text>
        </View>
      ) : null}
    </Page>
  );
}
