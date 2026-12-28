import { MessageLink } from '../../src/components/Messages';
import { PinRepair } from './PinRepair';
import { Truck } from 'lucide-react-native';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { FareShareDetails, WeightPrice, npr } from '../../src/components/Fare';
import { ObservedRoute } from '../../src/components/ObservedRoute';
import { displayDate } from '../../src/domain/calendar';
import {
  farmerRequestDetail,
  farmerRequestMatches,
  cancelFarmerRequest,
  archiveFarmerRequest,
  requestDriver,
  withdrawDirect,
  answerProposal,
  createFarmerOffer,
  farmerOptimizedPreview,
  farmerRoadPreview,
  type FarmerOptimizedPreview,
  type FarmerRoadPreview,
} from '../api';
import { km, words, when, vehicleLabel, pickupWindow } from '../../src/domain/forms';
import {
  Badge,
  Button,
  c,
  Field,
  Link,
  confirmAction,
  LoadCard,
  Note,
  Page,
  Pair,
  s,
} from '../../src/components/ui';
import { useFeed, useNav, useTask } from '../../src/navigation';
import { MapLink } from '../../src/components/PlaceField';

function solo(price?: number) {
  return price == null
    ? ''
    : 'If you are the only farmer, you pay ' +
        npr(price) +
        '. Otherwise, farmers split unused space equally. The estimate changes with cancellations and loaded weights.';
}
function DriverTerms({
  driver: v,
  showPrice = true,
}: {
  showPrice?: boolean;
  driver: { verified?: boolean; perKg?: number; fullLoad?: number };
}) {
  return (
    <View style={s.group}>
      <View style={s.row}>
        {v.verified ? <Truck size={17} color={c.green} /> : null}
        <Text style={[s.tiny, { color: v.verified ? c.green : c.rust }]}>
          {v.verified ? 'Verified driver and vehicle' : 'Unverified driver or vehicle'}
        </Text>
      </View>
      {showPrice ? <Text style={s.label}>NPR {v.perKg ?? 10}/kg</Text> : null}
    </View>
  );
}
export function RequestDetailScreen({ id }: { id: string }) {
  const { go, replace, token } = useNav(),
    task = useTask();
  const feed = useFeed(async () => {
    const detail = await farmerRequestDetail(token, id);
    const matches = detail.request.status === 'pending' ? await farmerRequestMatches(token, id) : undefined;
    return { ...detail, matches };
  });
  const [estimate, setEstimate] = useState<{
    vehicleId: string;
    revision: number;
    route: FarmerOptimizedPreview | FarmerRoadPreview;
  }>();
  const { request: r, matches, offers, progress } = feed.data ?? {};
  const [query, setQuery] = useState(''),
    [expanded, setExpanded] = useState('');
  const pending = offers?.find((o) => o.direct && o.status === 'proposed');
  const history = offers?.filter((o) => o !== pending);
  const offered = new Set(feed.data?.proposals?.map((p) => p.vehicleId));
  const choices =
    matches?.candidates
      .filter((v) => v.canRequest && !offered.has(v.vehicleId))
      .sort(
        (a, b) =>
          (a.quote?.share ?? Infinity) - (b.quote?.share ?? Infinity) ||
          Number(!!b.joiningTrip) - Number(!!a.joiningTrip),
      ) ?? [];
  const drivers = choices.filter((v) =>
    [v.driverName, v.plate, words(v.vehicleType), words(v.bodyType)]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  function estimateFor(vehicleId: string, shared: boolean) {
    if (!r) return;
    setEstimate(undefined);
    void task.run<FarmerRoadPreview | FarmerOptimizedPreview>(
      () => (shared ? farmerOptimizedPreview(token, id, vehicleId) : farmerRoadPreview(token, id, vehicleId)),
      (route) => setEstimate({ vehicleId, revision: r.revision, route }),
    );
  }
  const pins = !!r?.pickupCoordinates && !!r?.marketCoordinates && r.publishPickup;
  return (
    <Page title="Pickup details" feed={feed}>
      {r ? (
        <>
          <LoadCard
            displayStatus={
              r.status === 'assigned' && progress?.rideStatus === 'in_transit' ? 'on the way' : r.status
            }
            item={{ ...r, pickupName: r.pickupAddress }}
          />
          {r.status === 'pending' && !offered.size ? (
            <WeightPrice kg={r.quantityKg} shared={r.fareMode === 'shared'} />
          ) : null}
          {r.archivedAt ? <Note message="Removed from your history." /> : null}

          {progress ? (
            <View style={s.card}>
              <View style={s.between}>
                <Text style={[s.h, s.grow]}>{progress.driverName ?? 'Your driver'}</Text>
                <Badge
                  status={
                    progress.rideStatus === 'accepted'
                      ? 'accepted'
                      : progress.arrivedAt && progress.status === 'pending_pickup'
                        ? 'arrived'
                        : progress.status
                  }
                />
              </View>
              {progress.plate ? <Text style={s.label}>{vehicleLabel(progress)}</Text> : null}
              {progress.vehicleId && progress.rideStatus !== 'completed' ? (
                <MessageLink id={r.id} vehicleId={progress.vehicleId} />
              ) : null}
              {r.canReschedule ? (
                <>
                  <Note message="Pickup expired. Choose a new date and book again." />
                  <Button label="Reschedule pickup" onPress={() => go({ name: 'form', existing: r })} />
                </>
              ) : progress.rideStatus === 'accepted' ? (
                <View style={{ backgroundColor: c.mint, padding: 14, gap: 6, borderRadius: 12 }}>
                  <Text style={s.label}>Suggested pickup</Text>
                  <Text style={[s.h, { color: c.pine }]}>
                    {progress.suggestedAt ? when(progress.suggestedAt) + ' NPT' : 'Awaiting route update'}
                  </Text>
                  {progress.suggestedDelivery ? (
                    <Text style={s.tiny}>
                      {r.marketName} · {when(progress.suggestedDelivery)} NPT
                    </Text>
                  ) : null}
                  <Text style={s.tiny}>Live arrival times begin at departure.</Text>
                </View>
              ) : null}
              {progress.arrivedAt ? <Pair label="Driver arrived" value={when(progress.arrivedAt)} /> : null}
              {progress.actualKg != null ? (
                <Pair label="Your weight" value={progress.actualKg + ' kg'} />
              ) : null}
              {progress.plannedShare ? (
                <FareShareDetails fare={progress.plannedShare} label="Estimated fare before departure" />
              ) : null}
              {r.fareMode === 'shared' && progress.rideStatus === 'accepted' ? (
                <Text style={[s.tiny, { color: c.rust }]}>{solo(progress.fullLoad)}</Text>
              ) : null}
              {progress.needsReplan ? (
                <Note message="The driver will recalculate the route before starting." />
              ) : null}
              {progress.share != null ? (
                <>
                  <View style={s.line} />
                  <Pair
                    label={progress.rideStatus === 'completed' ? 'Your fare' : 'Estimated fare'}
                    value={npr(progress.share)}
                  />
                  {progress.emptyCost != null ? (
                    <View style={s.group}>
                      <Pair label="Load charge" value={npr(progress.loadCost ?? 0)} />
                      <Pair label="Unused space" value={npr(progress.emptyCost)} />
                      {progress.farmerTotal != null && progress.farmerTotal !== progress.share ? (
                        <Pair label="All your pickups" value={npr(progress.farmerTotal)} />
                      ) : null}
                    </View>
                  ) : progress.perKg != null ? (
                    <Pair label="Rate" value={'NPR ' + progress.perKg + '/kg'} />
                  ) : (
                    <Text style={s.tiny}>Earlier fare agreement</Text>
                  )}
                </>
              ) : null}
              {r.pickupCoordinates && r.marketCoordinates && progress.rideStatus === 'in_transit' ? (
                <>
                  <ObservedRoute
                    roadId={id}
                    key={id + ':' + progress.status + ':' + !!progress.location}
                    points={[r.pickupCoordinates, r.marketCoordinates]}
                    done={progress.status === 'picked_up' ? 1 : 0}
                    location={progress.location}
                  />
                </>
              ) : null}
              <Pair label="Pickup order" value={progress.sequence + ' of ' + progress.totalStops} />
              {progress.estimatedAt && !progress.arrivedAt ? (
                <Pair label="Expected pickup" value={when(progress.estimatedAt)} />
              ) : null}
              {progress.estimatedDelivery && progress.rideStatus !== 'completed' ? (
                <Pair label="At market" value={when(progress.estimatedDelivery)} />
              ) : null}
              {progress.weightKg !== undefined ? (
                <Pair label="Total on route" value={progress.weightKg + ' kg'} />
              ) : null}
              {progress.savedMeters !== undefined && progress.totalStops > 1 ? (
                <Pair label="Route savings" value={km(progress.savedMeters)} />
              ) : null}
            </View>
          ) : null}
          <Note error message={task.error} />
          {r.status === 'pending' ? (
            <>
              {r.onBoard && !pins && r.publishPickup ? (
                <PinRepair
                  key={r.id + r.revision}
                  request={r}
                  reload={feed.refresh}
                  savedMarketPin={feed.data?.savedMarketPin}
                />
              ) : null}
              {feed.data?.proposals?.map((p) => (
                <View key={p.id} style={s.card}>
                  <Text style={s.kicker}>Pickup offer</Text>
                  <Text style={s.h}>{p.driverName}</Text>
                  <Text style={s.body}>{vehicleLabel(p)}</Text>
                  <DriverTerms driver={p} showPrice={!p.quote} />
                  {p.quote ? <FareShareDetails fare={p.quote} label="Current estimate" compact /> : null}
                  {r.fareMode === 'shared' ? (
                    <Text style={[s.tiny, { color: c.rust }]}>{solo(p.fullLoad)}</Text>
                  ) : null}
                  {p.vehicleId ? <MessageLink id={r.id} vehicleId={p.vehicleId} /> : null}
                  {p.pendingPins ? (
                    <Text style={[s.label, { color: c.rust }]}>
                      Add the missing location to accept this offer.
                    </Text>
                  ) : (
                    <Button
                      label="Accept offer"
                      busy={task.busy}
                      onPress={() =>
                        confirmAction(
                          'Book ' + p.driverName + '?',
                          r.productName +
                            ' · ' +
                            r.quantityKg +
                            ' kg' +
                            (r.fareMode === 'shared' ? '\n' + solo(p.fullLoad) : ''),
                          'Book',
                          () =>
                            task.run(() => answerProposal(token, p.id, 'accept', p.fullLoad), feed.refresh),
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
                        p.driverName,
                        'Decline',
                        () => task.run(() => answerProposal(token, p.id, 'decline'), feed.refresh),
                        true,
                      )
                    }
                  />
                </View>
              ))}
              {r.onBoard === false ? (
                <Note message="Pickup window closed. Edit the date to list again." />
              ) : !pins ? (
                !r.publishPickup ? (
                  <Note message="Edit the pickup to share a public meeting place." />
                ) : null
              ) : pending ? (
                <View style={s.card}>
                  <Text style={s.kicker}>Request sent</Text>
                  <Text style={s.h}>{pending.driverName}</Text>
                  <Text style={s.label}>{vehicleLabel(pending)}</Text>
                  {pending.needsShift ? (
                    <Note message="The driver needs to set hours and pin a start for this date." />
                  ) : null}
                  {pending.fullLoad != null ? (
                    <Text style={[s.tiny, { color: c.rust }]}>{solo(pending.fullLoad)}</Text>
                  ) : null}
                  <MessageLink id={r.id} vehicleId={pending.vehicleId} />
                  <Text style={s.body}>
                    {pending.needsShift ? 'Waiting for a shift' : 'Waiting for acceptance'} · Until{' '}
                    {when(pending.expiresAt)} NPT
                  </Text>
                  <Button
                    label="Change driver"
                    variant="secondary"
                    busy={task.busy}
                    onPress={() =>
                      confirmAction(
                        'Withdraw invitation?',
                        'This keeps your pickup and lets you choose another driver.',
                        'Withdraw',
                        () =>
                          task.run(
                            () => withdrawDirect(token, id, pending.id, r.revision),
                            () => {
                              setQuery('');
                              setExpanded('');
                              void feed.refresh();
                            },
                          ),
                        true,
                      )
                    }
                  />
                </View>
              ) : matches && (choices.length || !offered.size) ? (
                <>
                  <View style={s.group}>
                    <View style={s.between}>
                      <Text style={s.h}>Choose a driver</Text>
                      <Text style={s.tiny}>
                        {r.openMatching
                          ? 'Open matching'
                          : r.allowProposals
                            ? 'Review offers'
                            : 'Direct booking'}
                      </Text>
                    </View>
                    <Text style={s.body}>
                      {displayDate(matches.group.pickupDate, 'BS')} · {pickupWindow(r).split(' · ')[1]} NPT
                    </Text>
                    {choices.length > 1 && r.fareMode === 'shared' ? (
                      <Text style={s.tiny}>Lowest current share first. Compare the solo price too.</Text>
                    ) : null}
                    {choices.length > 2 ? (
                      <Field
                        label="Search"
                        placeholder="Driver or vehicle"
                        value={query}
                        onChangeText={setQuery}
                        autoCapitalize="none"
                      />
                    ) : query ? (
                      <Link label="Clear search" onPress={() => setQuery('')} />
                    ) : null}
                    {!drivers.length ? (
                      <Note
                        message={
                          choices.length
                            ? 'No results. Try another name.'
                            : matches.candidates.length
                              ? 'No vehicle fits this load and time.'
                              : 'No registered vehicles yet.'
                        }
                      />
                    ) : null}
                  </View>
                  {!choices.length
                    ? matches.candidates
                        .filter((v) => v.reasons.length)
                        .map((v) => (
                          <View key={v.vehicleId} style={s.card}>
                            <Text style={s.label}>
                              {words(v.vehicleType)} · {words(v.bodyType)} · {v.maximumWeightKg} kg
                            </Text>
                            <Text style={s.body}>{v.reasons.join(' ')}</Text>
                          </View>
                        ))
                    : null}
                  {drivers.map((v) => {
                    const show = expanded === v.vehicleId;
                    const invited = offers?.some(
                      (o) => o.vehicleId === v.vehicleId && o.status === 'proposed',
                    );
                    const plan =
                      estimate?.vehicleId === v.vehicleId && estimate.revision === r.revision
                        ? estimate.route
                        : undefined;
                    return (
                      <View key={v.vehicleId} style={s.card}>
                        <View style={s.row}>
                          <View style={[s.icon, { backgroundColor: c.mint, borderWidth: 0 }]}>
                            <Text style={[s.h, { color: c.green }]}>
                              {v.driverName?.charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <View style={s.grow}>
                            <Text style={s.h}>{v.driverName}</Text>
                            <Text style={s.tiny}>
                              {words(v.vehicleType)} · {words(v.bodyType)} · {v.maximumWeightKg} kg
                            </Text>
                          </View>
                        </View>
                        <View style={s.between}>
                          <Text style={[s.label, s.grow, { color: v.shift ? c.green : c.rust }]}>
                            {v.shift
                              ? v.shift.from === '00:00' && v.shift.until === '23:59'
                                ? 'All day'
                                : v.shift.from + ' – ' + v.shift.until + ' NPT'
                              : 'Shift on request'}
                          </Text>
                          <Text style={s.label}>{v.plate}</Text>
                        </View>
                        <DriverTerms driver={v} showPrice={!v.quote} />
                        {v.quote ? <FareShareDetails compact fare={v.quote} label="If booked now" /> : null}
                        {r.fareMode === 'shared' ? (
                          <Text style={[s.tiny, { color: c.rust }]}>{solo(v.fullLoad)}</Text>
                        ) : null}
                        <MessageLink id={r.id} vehicleId={v.vehicleId} />
                        {v.joiningTrip ? (
                          <Text style={s.body}>
                            {v.bookedFarmers} {v.bookedFarmers === 1 ? 'farmer' : 'farmers'} ·{' '}
                            {v.bookedPickups} {v.bookedPickups === 1 ? 'pickup' : 'pickups'}
                            {'\n'}
                            {v.bookedKg} kg booked · {v.remainingWeightKg} kg free
                          </Text>
                        ) : null}
                        <Button
                          label={v.shift ? 'Request driver' : 'Request this date'}
                          disabled={task.busy}
                          onPress={() =>
                            confirmAction(
                              'Request ' + v.driverName + '?',
                              pickupWindow(r) +
                                ' NPT · ' +
                                r.quantityKg +
                                ' kg\nOnly this driver can accept. This replaces other invitations. Booking is confirmed on acceptance.' +
                                (r.fareMode === 'shared' ? '\n' + solo(v.fullLoad) : ''),
                              'Send request',
                              () =>
                                task.run(
                                  () => requestDriver(token, id, v.vehicleId, r.revision, v.fullLoad),
                                  () => void feed.refresh(),
                                ),
                            )
                          }
                        />
                        {v.eligible && v.startPinned ? (
                          <>
                            <Link
                              label={show ? 'Hide options' : 'More options'}
                              onPress={() => setExpanded(show ? '' : v.vehicleId)}
                            />
                            {show ? (
                              <View style={s.group}>
                                <View style={s.wrap}>
                                  <Button
                                    label="Shared route"
                                    variant="secondary"
                                    disabled={task.busy}
                                    onPress={() => estimateFor(v.vehicleId, true)}
                                  />
                                  <Button
                                    label="Solo route"
                                    variant="secondary"
                                    disabled={task.busy}
                                    onPress={() => estimateFor(v.vehicleId, false)}
                                  />
                                </View>
                                {plan?.ready ? (
                                  <View style={s.group}>
                                    <Pair
                                      label="Estimate"
                                      value={
                                        km(plan.totalDistanceMeters) +
                                        ' · ' +
                                        Math.ceil(plan.totalDurationSeconds / 60) +
                                        ' min'
                                      }
                                    />
                                    {'pickupCount' in plan ? (
                                      <>
                                        <Pair
                                          label="Your pickup"
                                          value={plan.ownPickupPosition + ' of ' + plan.pickupCount}
                                        />
                                        <Pair label="Combined load" value={plan.totalWeightKg + ' kg'} />
                                        <Pair label="2-opt savings" value={km(plan.distanceSavedMeters)} />
                                        {plan.fare ? <FareShareDetails fare={plan.fare} /> : null}
                                        <Text style={s.tiny}>
                                          Possible shared route. Bookings may change.
                                        </Text>
                                      </>
                                    ) : (
                                      plan.legs.map((l, i) => (
                                        <Pair
                                          key={l.from}
                                          label={i ? 'Pickup to market' : 'Start to pickup'}
                                          value={km(l.distanceMeters)}
                                        />
                                      ))
                                    )}
                                    <Text style={s.tiny}>OSRM · © OpenStreetMap contributors</Text>
                                  </View>
                                ) : plan ? (
                                  <Note
                                    message={
                                      plan.explanation ??
                                      (plan.reasons.includes('missing_driver_start_coordinates')
                                        ? 'The driver needs a start pin.'
                                        : plan.reasons.some((reason) => reason.startsWith('missing_'))
                                          ? 'Add the pickup and market pins.'
                                          : 'The driver’s availability has changed. Refresh and choose a vehicle.')
                                    }
                                  />
                                ) : null}
                                {invited ? (
                                  <Badge status="proposed" />
                                ) : (
                                  <Button
                                    label="Invite for 30 minutes"
                                    variant="secondary"
                                    busy={task.busy}
                                    onPress={() =>
                                      confirmAction(
                                        'Send short invite?',
                                        'Other eligible drivers can still accept under your current booking settings.' +
                                          (r.fareMode === 'shared' ? '\n' + solo(v.fullLoad) : ''),
                                        'Invite',
                                        () =>
                                          task.run(
                                            () => createFarmerOffer(token, id, v.vehicleId, v.fullLoad),
                                            () => void feed.refresh(),
                                          ),
                                      )
                                    }
                                  />
                                )}
                              </View>
                            ) : null}
                          </>
                        ) : null}
                      </View>
                    );
                  })}
                  {matches.group.pendingRequestCount > 1 ? (
                    <Text style={s.tiny}>
                      {matches.group.pendingRequestCount} pickups to this market ·{' '}
                      {matches.group.totalWeightKg} kg · {matches.allocation.assignedWeightKg} kg fit
                      scheduled vehicles by weight
                    </Text>
                  ) : null}
                </>
              ) : null}
              <View style={s.row}>
                <View style={s.grow}>
                  <Button
                    label="Edit pickup"
                    variant="secondary"
                    onPress={() => go({ name: 'form', existing: r })}
                  />
                </View>
                <View style={s.grow}>
                  <Button
                    label="Cancel pickup"
                    variant="danger"
                    busy={task.busy}
                    onPress={() =>
                      confirmAction(
                        'Cancel pickup?',
                        'The pickup will leave Home. You can still view it in Alerts.',
                        'Cancel pickup',
                        () =>
                          task.run(
                            () => cancelFarmerRequest(token, id, r.revision),
                            () => replace({ name: 'events' }),
                          ),
                        true,
                      )
                    }
                  />
                </View>
              </View>
            </>
          ) : null}
          {r.status === 'assigned' && r.canCancel ? (
            <Button
              label="Cancel booking"
              variant="danger"
              busy={task.busy}
              onPress={() =>
                confirmAction(
                  'Cancel this booking?',
                  'Your load will be removed from the trip and the driver notified.',
                  'Cancel booking',
                  () =>
                    task.run(
                      () => cancelFarmerRequest(token, id, r.revision),
                      () => replace({ name: 'events' }),
                    ),
                  true,
                )
              }
            />
          ) : null}
          {!r.archivedAt && ['cancelled', 'delivered'].includes(r.status) ? (
            <Button
              label="Remove from history"
              variant="danger"
              busy={task.busy}
              onPress={() =>
                confirmAction(
                  'Remove this record from Alerts?',
                  'This hides it from your request history. An admin can still view or delete the record.',
                  'Remove',
                  () =>
                    task.run(
                      () => archiveFarmerRequest(token, id, r.revision),
                      () => replace({ name: 'events' }),
                    ),
                  true,
                )
              }
            />
          ) : null}
          {history?.length ? (
            <View style={s.card}>
              <Text style={s.h}>Request history</Text>
              {history.map((o) => (
                <View key={o.id} style={s.between}>
                  <View style={s.grow}>
                    <Text style={s.label}>{o.driverName ?? 'Driver'}</Text>
                    <Text style={s.tiny}>{vehicleLabel(o)}</Text>
                    <Text style={s.tiny}>
                      {o.status === 'proposed' ? 'Until ' + when(o.expiresAt) : when(o.createdAt)}
                    </Text>
                  </View>
                  <Badge status={o.status} />
                </View>
              ))}
            </View>
          ) : null}
          {r.pickupCoordinates ? <MapLink point={r.pickupCoordinates} label="View pickup on map" /> : null}
        </>
      ) : null}
    </Page>
  );
}
