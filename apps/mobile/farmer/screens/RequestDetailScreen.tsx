import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Send } from 'lucide-react-native';
import {
  farmerRequestDetail,
  farmerRequestMatches,
  cancelFarmerRequest,
  createFarmerOffer,
  farmerOptimizedPreview,
  farmerRoadPreview,
  type FarmerOptimizedPreview,
  type FarmerRoadPreview,
} from '../api';
import { km, words, when } from '../../src/domain/forms';
import { Badge, Button, confirmAction, LoadCard, Note, Page, Pair, s } from '../../src/components/ui';
import { useFeed, useNav, useTask } from '../../src/navigation';
import { MapLink } from '../../src/components/PlaceField';

export function RequestDetailScreen({ id }: { id: string }) {
  const { go, back, token } = useNav(),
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
  const eligible = matches?.candidates.filter((v) => v.eligible) ?? [];
  function estimateFor(vehicleId: string, shared: boolean) {
    if (!r) return;
    setEstimate(undefined);
    void task.run<FarmerRoadPreview | FarmerOptimizedPreview>(
      () => (shared ? farmerOptimizedPreview(token, id, vehicleId) : farmerRoadPreview(token, id, vehicleId)),
      (route) => setEstimate({ vehicleId, revision: r.revision, route }),
    );
  }
  const readyCount = eligible.filter((v) => v.startPinned).length;
  const pins = !!r?.pickupCoordinates && !!r?.marketCoordinates;
  return (
    <Page title="Pickup details" feed={feed}>
      {r ? (
        <>
          <LoadCard item={{ ...r, pickupName: r.pickupAddress }} />
          {r.pickupCoordinates ? <MapLink point={r.pickupCoordinates} label="View pickup on map" /> : null}
          {progress ? (
            <View style={s.card}>
              <Text style={s.h}>Trip progress</Text>
              <Pair label="Driver" value={progress.driverName ?? 'Assigned'} />
              <Pair label="Pickup order" value={progress.sequence + ' of ' + progress.totalStops} />
              {progress.estimatedAt ? (
                <Pair label="Expected pickup" value={when(progress.estimatedAt)} />
              ) : null}
              {progress.estimatedDelivery ? (
                <Pair label="At market" value={when(progress.estimatedDelivery)} />
              ) : null}
              {progress.weightKg !== undefined ? (
                <Pair label="Total on route" value={progress.weightKg + ' kg'} />
              ) : null}
              {progress.savedMeters !== undefined && progress.totalStops > 1 ? (
                <Pair label="Route savings" value={km(progress.savedMeters)} />
              ) : null}
              {progress.status === 'pending_pickup' ? (
                <Text style={s.tiny}>Order and estimates can change until the first pickup.</Text>
              ) : null}
              <Badge status={progress.status} />
            </View>
          ) : null}
          {offers?.length ? (
            <View style={s.card}>
              <Text style={s.h}>Invitations</Text>
              {offers.map((o) => (
                <View key={o.id} style={s.between}>
                  <View style={s.grow}>
                    <Text style={s.label}>{words(o.vehicleType ?? 'Vehicle')}</Text>
                    <Text style={s.tiny}>
                      {o.status === 'proposed' ? 'Expires ' + when(o.expiresAt) : when(o.createdAt)}
                    </Text>
                  </View>
                  <Badge status={o.status} />
                </View>
              ))}
            </View>
          ) : null}
          {r.status === 'pending' && matches ? (
            <>
              <View style={s.card}>
                <Text style={s.h}>
                  {r.onBoard === false
                    ? 'Pickup window closed'
                    : r.onBoard
                      ? 'On the driver board'
                      : 'Check API version'}
                </Text>
                <Text style={s.body}>
                  {r.onBoard === undefined
                    ? 'Restart the updated API to see board status.'
                    : r.onBoard === false
                      ? 'Edit the pickup date and time to list it again.'
                      : !pins
                        ? 'Drivers can see your post. Pin both places to enable booking.'
                        : r.openMatching
                          ? 'Eligible drivers can review and book this pickup directly.'
                          : 'Invite a vehicle below or edit this pickup and choose Open matching.'}
                </Text>
                {r.onBoard !== false && pins ? (
                  <Text style={s.tiny}>
                    {readyCount} vehicles pass the initial checks. Road times are checked during review.
                  </Text>
                ) : null}
              </View>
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
                    label="Cancel"
                    variant="danger"
                    busy={task.busy}
                    onPress={() =>
                      confirmAction(
                        'Cancel pickup?',
                        'This removes your request from the driver board.',
                        'Cancel pickup',
                        () => task.run(() => cancelFarmerRequest(token, id, r.revision), back),
                        true,
                      )
                    }
                  />
                </View>
              </View>
              {r.onBoard !== false ? (
                <>
                  <Text style={s.h}>Vehicles for this pickup</Text>
                  <Text style={s.body}>
                    {matches.group.pendingRequestCount}{' '}
                    {matches.group.pendingRequestCount === 1 ? 'request' : 'requests'} to this market on the
                    same day · {matches.group.totalWeightKg} kg. Preliminary weight allocation covers{' '}
                    {matches.allocation.assignedWeightKg} kg, leaving {matches.allocation.unassignedWeightKg}{' '}
                    kg unassigned. Road times and booking permissions can reduce this estimate.
                  </Text>
                  {!pins ? (
                    <Note message="Edit your pickup to add both map pins before inviting a vehicle." />
                  ) : null}
                  {!eligible.length ? (
                    <Note
                      message={
                        matches.candidates.length
                          ? 'No initial match. ' +
                            [...new Set(matches.candidates.flatMap((v) => v.reasons))].slice(0, 3).join(' ')
                          : 'There are no registered vehicles yet.'
                      }
                    />
                  ) : null}
                  {eligible.map((v) => {
                    const invited = offers?.some(
                      (o) => o.vehicleId === v.vehicleId && o.status === 'proposed',
                    );
                    const plan =
                      estimate?.vehicleId === v.vehicleId && estimate.revision === r.revision
                        ? estimate.route
                        : undefined;
                    return (
                      <View key={v.vehicleId} style={s.card}>
                        <Text style={s.h}>
                          {words(v.vehicleType)} · {v.maximumWeightKg} kg
                        </Text>
                        <Text style={s.body}>
                          {words(v.bodyType)} · Vehicle {v.vehicleId.slice(0, 6).toUpperCase()}
                        </Text>
                        {v.joiningTrip ? (
                          <Note
                            message={'Existing trip · ' + v.remainingWeightKg + ' kg free before your load.'}
                          />
                        ) : null}
                        {v.startPinned === false ? (
                          <Note message="The driver still needs to pin a start location." />
                        ) : pins ? (
                          <>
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
                                  label="Estimated route"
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
                                    <Pair label="2-opt improvement" value={km(plan.distanceSavedMeters)} />
                                    <Text style={s.tiny}>
                                      {plan.excludedRequestCount} other requests outside this route. Actual
                                      stops depend on booking permissions and driver acceptance.
                                    </Text>
                                  </>
                                ) : (
                                  plan.legs.map((leg, i) => (
                                    <Pair
                                      key={leg.from}
                                      label={i ? 'Pickup to market' : 'Start to pickup'}
                                      value={km(leg.distanceMeters)}
                                    />
                                  ))
                                )}
                              </View>
                            ) : plan ? (
                              <Note
                                message={
                                  plan.reasons.includes('missing_driver_start_coordinates')
                                    ? 'The driver needs to pin their starting place.'
                                    : 'No route fits right now. Refresh or choose another vehicle.'
                                }
                              />
                            ) : null}
                            {invited ? (
                              <Badge status="proposed" />
                            ) : (
                              <Button
                                label="Invite driver"
                                icon={Send}
                                busy={task.busy}
                                onPress={() =>
                                  confirmAction(
                                    'Invite this driver?',
                                    'Invitation valid for up to 30 minutes. Compatible loads may travel together.',
                                    'Send invite',
                                    () =>
                                      task.run(
                                        () => createFarmerOffer(token, id, v.vehicleId),
                                        () => void feed.refresh(),
                                      ),
                                  )
                                }
                              />
                            )}
                          </>
                        ) : null}
                      </View>
                    );
                  })}
                  <Note error message={task.error} />
                  <Text style={s.tiny}>
                    Road estimates by OSRM · © OpenStreetMap contributors. Travel times exclude traffic and
                    loading.
                  </Text>
                </>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
