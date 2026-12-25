import React from 'react';
import { Text, View, Pressable } from 'react-native';
import { CalendarDays, Route, Truck, type LucideIcon } from 'lucide-react-native';
import { requestBoard, reviewPickup, proposePickup, ownTrip } from '../api';
import type { Listing } from '../../src/auth/client';
import { DateField } from '../../src/components/Schedule';
import { nepal, when } from '../../src/domain/forms';
import { Requests } from '../../src/components/Requests';
import { useFeed, useNav, useTask } from '../../src/navigation';
import { Button, c, Page, s, Note, Choices, LoadCard, confirmAction } from '../../src/components/ui';
export function PickupScreen({ id }: { id: string }) {
  const { token } = useNav(),
    feed = useFeed(() => requestBoard(token));
  const item = feed.data?.requests.find((r) => r.id === id);
  return (
    <Page title="Pickup details" feed={feed}>
      {item ? (
        <>
          <LoadCard item={item} />
          <Text style={s.h}>Your vehicles</Text>
          <MatchActions item={item} reload={feed.refresh} />
        </>
      ) : (
        <Note message="This pickup has closed or been booked." />
      )}
    </Page>
  );
}
function MatchActions({ item, reload }: { item: Listing; reload: () => void }) {
  const { token, go } = useNav();
  const task = useTask();
  if (!item.matches) return <Note message="Restart the updated API to review pickups here." />;
  if (!item.matches.length) return <Text style={s.tiny}>Register a vehicle to check this load.</Text>;
  return (
    <>
      {item.matches.map((m) =>
        m.reason && !m.canPropose ? (
          <Text key={m.vehicleId} style={s.tiny}>
            {m.plate} · {m.reason}
          </Text>
        ) : (
          <View style={s.card} key={m.vehicleId}>
            <View style={s.between}>
              <Text style={s.label}>{m.plate}</Text>
              {m.remainingKg != null ? <Text style={s.tiny}>{m.remainingKg} kg free</Text> : null}
            </View>
            {m.canPropose &&
              (m.sent ? (
                <Note message="Offer sent · Awaiting approval" />
              ) : (
                <Button
                  label="Offer pickup"
                  busy={task.busy}
                  onPress={() =>
                    confirmAction(
                      'Offer pickup?',
                      item.productName +
                        ' · ' +
                        item.quantityKg +
                        ' kg. The farmer can confirm this booking.',
                      'Send offer',
                      () =>
                        task.run(
                          () => proposePickup(token, item.id, m.vehicleId, item.revision ?? 1),
                          reload,
                        ),
                    )
                  }
                />
              ))}
            {!m.reason ? (
              <Button
                variant={m.canPropose ? 'secondary' : 'primary'}
                icon={Route}
                busy={task.busy}
                label={m.extending ? 'Review updated trip' : m.invited ? 'Review request' : 'Review route'}
                onPress={() =>
                  task.run(
                    () => reviewPickup(token, item.id, m.vehicleId),
                    ({ plan }) => go({ name: 'plan', plan }),
                  )
                }
              />
            ) : null}
          </View>
        ),
      )}
      <Note error message={task.error} />
    </>
  );
}

export function PoolScreen({id}:{id:string}){
 const {token,go}=useNav();
 const feed=useFeed(async()=>{const [{trip},board]=await Promise.all([ownTrip(token,id),requestBoard(token)]);return {trip,board}});
 const trip=feed.data?.trip;
 const candidates=(feed.data?.board.requests??[]).flatMap(r=>{
   const match=r.matches?.find(m=>m.vehicleId===trip?.vehicleId&&m.extendingTripId===id&&(!m.reason||m.canPropose));
   return match?[{...r,matches:[match]}]:[];
 });
 return <Page title="Add pickups" feed={feed}>
 {trip?<View style={s.card}><Text style={s.h}>{trip.marketName}</Text><Text style={s.label}>{trip.pickupDate}</Text><Text style={[s.title,{color:c.green}]}>{trip.remainingKg} kg free</Text><Text style={s.body}>{trip.stops.length} booked pickups · {trip.weightKg} kg reserved</Text></View>:null}
 {trip&&trip.status!=='accepted'?<Note message="This trip is closed to new loads."/>:candidates.length?<>
 <Text style={s.h}>Eligible pickups ({candidates.length})</Text>
 <Text style={s.tiny}>Review the route to check road time and deadlines.</Text>
 {candidates.map(item=><LoadCard key={item.id} compact item={item}><MatchActions item={item} reload={feed.refresh}/></LoadCard>)}
 </>:trip?<Note message="No compatible pickups at the moment. Refresh when farmers post new requests."/>:null}
 <Button variant="secondary" label="View booked trip" onPress={()=>go({name:'ride',id})}/>
 </Page>
}
export function DriverDashboardScreen() {
  const { token, go } = useNav();
  const feed = useFeed(() => requestBoard(token));
  const [filter, setFilter] = React.useState<'all_loads' | 'vehicle_matches'>('all_loads');
  const [date, setDate] = React.useState('');
  const latest = feed.data?.latestRequest;
  const rows = (feed.data?.requests ?? []).filter((r) => !date || nepal(r.pickupAt).slice(0, 10) === date);
  const matches = rows.filter((r) => r.matches?.some((m) => !m.reason || m.canPropose));
  const filtered = filter === 'vehicle_matches';
  const shortcuts: [string, LucideIcon, 'offers' | 'trips' | 'vehicle' | 'shift'][] = [
    ['Vehicle', Truck, 'vehicle'],
    ['Schedule', CalendarDays, 'shift'],
  ];
  return (
    <Page root title="Pickup board" feed={feed}>
      <View style={s.between}>
        {shortcuts.map(([label, Icon, name]) => (
          <Pressable
            key={name}
            onPress={() => go({ name })}
            accessibilityRole="button"
            style={[s.grow, { alignItems: 'center', gap: 6 }]}
          >
            <View
              style={[
                s.icon,
                {
                  backgroundColor: name === 'offers' ? '#FFD299' : c.white,
                  width: 52,
                  height: 52,
                  borderRadius: 18,
                },
              ]}
            >
              <Icon color={c.green} size={23} />
            </View>
            <Text style={s.tiny}>
              {label}
              {name === 'offers' && feed.data?.invitationCount ? ' (' + feed.data.invitationCount + ')' : ''}
            </Text>
          </Pressable>
        ))}
      </View>
      {latest ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => go({ name: 'invitation', id: latest.id })}
          style={[s.hero, { gap: 6 }]}
        >
          <Text style={[s.kicker, { color: c.lime }]}>Pickup request · {latest.farmerName ?? 'Farmer'}</Text>
          <Text style={[s.h, { color: c.white }]}>
            {latest.productName} · {latest.weightKg} kg
          </Text>
          <Text style={[s.body, { color: c.mint }]}>
            {latest.pickupName ?? 'Pickup'} → {latest.marketName}
          </Text>
          <Text style={[s.label, { color: c.white }]}>
            {latest.pickupAt ? when(latest.pickupAt) : latest.pickupDate} · View request →
          </Text>
        </Pressable>
      ) : null}
      {feed.data?.vehicleCount === 0 ? (
        <View style={s.hero}>
          <Text style={[s.h, { color: c.white }]}>Get ready for pickups</Text>
          <Text style={[s.body, { color: c.mint }]}>
            Register a vehicle, then pin your starting place in Schedule.
          </Text>
          <Button variant="lime" label="Add vehicle" icon={Truck} onPress={() => go({ name: 'vehicle' })} />
        </View>
      ) : null}
      <View style={s.group}>
        <Text style={s.h}>
          {rows.length} open · {matches.length} {matches.length === 1 ? 'vehicle match' : 'vehicle matches'}
        </Text>
        <DateField label="Pickup date" optional value={date} onChange={setDate} />
        <Choices
          label="Show"
          choices={['all_loads', 'vehicle_matches'] as const}
          value={filter}
          onChange={setFilter}
        />
      </View>
      <Requests
        board={{ requests: filtered ? matches : rows }}
        renderDetails={(item) => (
          <Button
            variant="secondary"
            label="View pickup"
            onPress={() => go({ name: 'pickup', id: item.id })}
          />
        )}
        empty={
          filtered
            ? 'Check All loads for details, then verify your vehicle and shift.'
            : 'No open pickups for this selection.'
        }
      />
    </Page>
  );
}
