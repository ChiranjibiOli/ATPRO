import React from 'react';
import {FareSummary,FareShareDetails} from '../../src/components/Fare';
import { Text, View } from 'react-native';

import { Route, Flag, Truck, CircleCheck } from 'lucide-react-native';
import { driverOffers, decideDriverOffer, reviewRoute, acceptRoute, type Plan } from '../api';
import { displayDate } from '../../src/domain/calendar';
import { km, when, words } from '../../src/domain/forms';
import { Badge, Button, c, confirmAction, Journey, Note, Page, s } from '../../src/components/ui';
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
            {o.farmerName ? <Text style={s.kicker}>{o.farmerName} · Direct request</Text> : null}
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
            <Journey from={o.pickupName ?? 'Pickup'} to={o.marketName} />
            <Text style={s.body}>
              {o.pickupAt ? when(o.pickupAt) + ' NPT' : o.pickupDate}
              {o.distanceMeters !== undefined ? ' · ' + km(o.distanceMeters) + ' solo' : ''}
            </Text>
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
  const { token, replace } = useNav(),
    task = useTask();
  return (
    <Page title="Review route" subtitle={p.pickupDate + ' · Nepal time'}>
      {p.existingCount ? (
        <Note
          message={
            p.existingCount +
            ' already booked · ' +
            (p.stops.length - p.existingCount) +
            ' new. Confirm to update the same trip and its pickup order.'
          }
        />
      ) : null}
      <View style={s.hero}>
        <Text style={[s.kicker, { color: c.lime }]}>{p.farmerCount??p.stops.length} {(p.farmerCount??p.stops.length)===1?'farmer':'farmers'} · {p.stops.length>1?'Shared trip':'Single pickup'}</Text>
        <Text style={[s.label, { color: c.white }]}>
          {p.stops.length} {p.stops.length === 1 ? 'pickup' : 'pickups'} · {p.weightKg} / {p.capacityKg} kg
        </Text>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: '#417264' }}>
          <View
            style={{
              width: ((100 * p.weightKg) / p.capacityKg + '%') as `${number}%`,
              height: 6,
              backgroundColor: c.lime,
              borderRadius: 3,
            }}
          />
        </View>
        <Text style={[s.label, { color: c.mint }]}>
          {p.plate} · {p.remainingKg} kg left
        </Text>
        <View style={s.between}>
          <View style={s.grow}><Text style={[s.tiny,{color:c.mint}]}>Route distance</Text><Text style={[s.title, { color: c.white, fontSize:26 }]}>{km(p.distanceMeters)}</Text></View>
          {p.fare?<View style={s.grow}><Text style={[s.tiny,{color:c.mint}]}>Estimated total</Text><Text style={[s.title,{color:c.white,fontSize:24}]}>NPR {p.fare.total.toLocaleString('en-NP',{maximumFractionDigits:2})}</Text></View>:null}
        </View>
        <Text style={[s.body, { color: c.mint }]}>
          {Math.ceil(p.drivingSeconds / 60)} min driving ·{' '}
          {Math.round((p.durationSeconds - p.drivingSeconds) / 60)} min waiting and loading
        </Text>
        {p.stops.length > 1 ? (
          <Text style={[s.label, { color: c.lime }]}>{km(p.savedMeters)} saved vs. separate trips</Text>
        ) : null}
      </View>
      <View style={s.card}>
        <Text style={s.h}>Feasibility checks</Text>
        {['Same market and date','Payload capacity and vehicle type','Compatible produce and handling','Pickup windows, market deadline and transit limits','Driver shift and '+(p.plannedLoadMinutes??5)+' min loading per stop'].map(label=><View key={label} style={s.row}><CircleCheck size={18} color={c.green}/><Text style={[s.label,s.grow]}>{label}</Text></View>)}
        <Text style={s.tiny}>Checked using the road matrix and scheduled departure.</Text>
      </View>
      {p.fare?<FareSummary fare={p.fare}/>:<Note message="Vehicle rates must be published to show estimated farmer fares."/>}
      <View style={s.card}>
        <Text style={s.h}>Optimized pickup order</Text>
        <View
          style={{ position: 'absolute', width: 2, backgroundColor: c.line, left: 33, top: 36, bottom: 36 }}
        />
        <Waypoint name={p.startName} detail="Start" />
        {p.stops.map((stop, i) => (
          <Waypoint
            key={stop.id}
            number={i + 1}
            name={stop.pickupName ?? 'Private pickup'}
            time={stop.estimatedAt}
            detail={
              (stop.booked ? 'Booked · ' : '') +
              stop.productName +
              ' · ' +
              stop.quantityKg +
              ' kg · ' +
              words(stop.handling) +
              ' · ' +
              stop.maxTransitHours +
              ' h max' +
              (stop.odor && stop.odor !== 'neutral' ? ' · ' + words(stop.odor) : '') +
              (stop.deliverBy ? ' · Deliver by ' + nepalTime(stop.deliverBy) : '')
            }
          />
        ))}
        <Waypoint name={p.marketName} detail="Market delivery" time={p.estimatedDelivery} />
      </View>
      {p.fare?<View style={s.group}><Text style={s.h}>Farmer fare breakdown</Text>{p.stops.map((a,i)=>a.quote?<View key={a.id} style={s.card}><Text style={s.label}>{i+1}. {a.productName} · {a.quantityKg} kg</Text><Text style={s.tiny}>{a.pickupName}</Text><FareShareDetails fare={a.quote} label="Estimated share"/></View>:null)}</View>:null}
      {p.excludedCount ? <Note message={p.excludedCount + ' loads remain open.'} /> : null}
      <Text style={s.body}>Confirm all stops by {when(p.expiresAt)} NPT.</Text>
      {p.stops.length > 1 ? (
        <View style={s.card}>
          <Text style={s.h}>Route comparison</Text>
          {(
            [
              ['Separate trips', p.separateMeters],
              ['Clarke–Wright', p.mergedMeters],
              ['After 2-opt', p.distanceMeters],
            ] as const
          ).map(([label, meters]) => (
            <View style={s.group} key={label}>
              <View style={s.between}>
                <Text style={s.label}>{label}</Text>
                <Text style={s.label}>{km(meters)}</Text>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: c.line }}>
                <View
                  style={{
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: label === 'Separate trips' ? c.rust : c.green,
                    width: ((100 * meters) / Math.max(1, p.separateMeters) + '%') as `${number}%`,
                  }}
                />
              </View>
            </View>
          ))}
          <Text style={s.tiny}>
            {p.twoOptMeters > 0
              ? 'Reordering saved another ' + Math.round(p.twoOptMeters) + ' m.'
              : '2-opt found no shorter feasible order.'}
          </Text>
        </View>
      ) : null}
      <Text style={s.tiny}>OSRM · © OpenStreetMap contributors</Text>
      <Note error message={task.error} />
      <Button
        label={p.existingCount ? 'Update trip' : 'Accept route'}
        busy={task.busy}
        onPress={() =>
          confirmAction(
            p.existingCount ? 'Update your booked trip?' : 'Book the entire route?',
            p.stops.length +
              (p.stops.length === 1 ? ' pickup to ' : ' pickups to ') +
              p.marketName +
              ' · ' +
              p.weightKg +
              ' kg',
            p.existingCount ? 'Update' : 'Accept',
            () =>
              task.run(
                () => acceptRoute(token, p.planId),
                ({ trip }) => replace({ name: 'ride', id: trip.id }),
              ),
          )
        }
      />
    </Page>
  );
}
