import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { ChevronLeft, ChevronRight, Flag, Truck } from 'lucide-react-native';
import type { Listing, Vehicle } from '../../src/auth/client';
import { km, words, nepal, pickupWindow, needsSchedule } from '../../src/domain/forms';
import { Button, c, confirmAction, Link, Note, Round, s } from '../../src/components/ui';
import { HelpPress, help } from '../../src/components/Help';
import { npr } from '../../src/components/Fare';
import { useFeed, useNav, useTask } from '../../src/navigation';
import { proposePickup, reviewPickup, routeOptions, type RouteOption } from '../api';
import { visibleRoutes, visiblePendingLoads, refreshMs } from '../discovery';

export function useRoutes(rows: Listing[], tripId?: string, vehicleType?: Vehicle['vehicleType']) {
  const { token } = useNav();
  const page = React.useRef(0);
  const feed = useFeed(() => routeOptions(token, page.current, undefined, vehicleType), refreshMs);
  const previous = React.useRef(vehicleType);
  React.useEffect(() => {
    if (previous.current === vehicleType) return;
    previous.current = vehicleType;
    page.current = 0;
    void feed.refresh();
  }, [vehicleType]);
  const advance = () => {
    page.current = ((feed.data?.page ?? 0) + 1) % (feed.data?.pages ?? 1);
    void feed.refresh();
  };
  const routes = visibleRoutes(feed.data?.routes ?? [], rows).filter((r) => !tripId || r.tripId === tripId);
  const pending = visiblePendingLoads(feed.data?.pendingLoads ?? [], rows, tripId);
  const alongRoute = (feed.data?.alongRoute ?? []).flatMap((o) => {
    const row = rows.find(
      (r) =>
        r.id === o.requestId &&
        (r.revision ?? 1) === o.revision &&
        r.matches?.some((m) => m.vehicleId === o.vehicleId),
    );
    return row && (!tripId || o.tripId === tripId) ? [{ ...o, row }] : [];
  });
  const issues = (feed.data?.issues ?? []).flatMap((issue) => {
    const row = rows.find((r) => r.id === issue.requestId && (r.revision ?? 1) === issue.revision);
    const match = row?.matches?.find((m) => m.vehicleId === issue.vehicleId);
    return row && match && (!tripId || match.extendingTripId === tripId)
      ? [{ ...issue, row, plate: match.plate }]
      : [];
  });
  return { ...feed, routes, pending, advance, issues, alongRoute };
}
const identity = (r: RouteOption) =>
  r.vehicleId +
  ':' +
  r.stops
    .map((s) => s.id)
    .sort()
    .join('/');
const distance = (m: number) => (m < 1000 ? Math.round(m) + ' m' : km(m));
export function RouteChoices({
  feed,
  reload,
}: {
  feed: Pick<ReturnType<typeof useRoutes>, 'routes' | 'pending' | 'error' | 'data' | 'busy' | 'advance'> &
    Partial<Pick<ReturnType<typeof useRoutes>, 'issues' | 'alongRoute'>>;
  reload: () => void;
}) {
  const { token, go } = useNav();
  const task = useTask();
  const [showIssues, setShowIssues] = React.useState(false);
  const [chosen, setChosen] = React.useState('');
  const [shortest, sort] = React.useState(false);
  const routes = shortest
    ? [...feed.routes].sort((a, b) => a.distanceMeters - b.distanceMeters || b.savedMeters - a.savedMeters)
    : feed.routes;
  const index = Math.max(
    0,
    routes.findIndex((r) => identity(r) === chosen),
  );
  const current = routes[index];
  const select = (delta: number) =>
    setChosen(identity(routes[(index + delta + routes.length) % routes.length]));
  const ready = current?.stops.filter((s) => s.action === 'review') ?? [];
  const approvals = current?.stops.filter((s) => s.action === 'offer' || s.action === 'sent') ?? [];
  const pending = approvals.filter((s) => s.action === 'offer');
  function review() {
    const seed = ready.find((s) => s.id === current.seed) ?? ready[0];
    void task.run(
      () =>
        reviewPickup(
          token,
          seed.id,
          current.vehicleId,
          ready.map(({ id, revision }) => ({ id, revision })),
        ),
      ({ plan }) => go({ name: 'plan', plan }),
    );
  }
  function send() {
    confirmAction(
      pending.length === 1 ? 'Send pickup offer?' : 'Send ' + pending.length + ' pickup offers?',
      pending.map((s) => s.productName + ' · ' + s.quantityKg + ' kg').join('\n') +
        '\nEach farmer decides separately. Only approved pickups join the trip.',
      'Send',
      () =>
        task.run(async () => {
          let sent = 0;
          try {
            for (const stop of pending) {
              await proposePickup(token, stop.id, current.vehicleId, stop.revision);
              sent++;
            }
          } catch (e) {
            if (!sent) throw e;
            throw new Error(
              sent + ' sent. ' + (e instanceof Error ? e.message : 'Refresh the remaining pickups.'),
            );
          } finally {
            reload();
          }
        }),
    );
  }
  return (
    <View style={s.group}>
      {feed.data && feed.data.pages > 1 ? (
        <View style={s.between}>
          <Text style={s.tiny}>
            Groups · {feed.data.page + 1} / {feed.data.pages}
          </Text>
          <Link label="Next groups" disabled={feed.busy} onPress={feed.advance} />
        </View>
      ) : null}
      <Note error message={feed.error} />
      {feed.data?.unavailable ? <Note message="Some roads are unavailable. Retrying in 20 seconds." /> : null}
      {!current ? (
        feed.pending.length ||
        feed.alongRoute?.length ||
        feed.issues?.length ||
        feed.error ||
        feed.data?.unavailable ? null : (
          <Text style={s.body}>
            {feed.busy ? 'Checking road times…' : 'No route fits these pickups yet.'}
          </Text>
        )
      ) : (
        <>
          {routes.length > 1 ? (
            <View style={s.between}>
              <HelpPress
                title="Sort routes"
                description="Compare total road distance or distance saved against separate trips."
                onPress={() => {
                  sort(!shortest);
                  setChosen('');
                }}
                style={{ paddingVertical: 11 }}
              >
                <Text style={[s.label, { color: c.green }]}>
                  {shortest ? 'Shortest first' : 'Most km saved'} ⇅
                </Text>
              </HelpPress>
              <View style={s.row}>
                <Round label="Previous route" icon={ChevronLeft} onPress={() => select(-1)} />
                <Text style={s.label}>
                  {index + 1} / {routes.length}
                </Text>
                <Round label="Next route" icon={ChevronRight} onPress={() => select(1)} />
              </View>
            </View>
          ) : null}
          <View style={styles.panel}>
            <View style={styles.head}>
              <View style={s.between}>
                <Text style={[s.tiny, styles.light, s.grow]}>
                  {current.plate} · {current.pickupDate}
                </Text>
                <Text
                  style={[s.tiny, { color: c.lime }]}
                  {...help(
                    'Road savings',
                    'Distance saved compared with sending a separate vehicle from the same start to each pickup.',
                  )}
                >
                  {current.stops.length === 1
                    ? current.loadedCount
                      ? 'Next stop'
                      : 'Direct'
                    : current.savedMeters > 0
                      ? distance(current.savedMeters) + ' saved'
                      : 'Shared'}
                </Text>
              </View>
              {current.vehicleType && current.bodyType ? (
                <Text style={[s.tiny, styles.light]}>
                  {words(current.vehicleType)} · {words(current.bodyType)}
                </Text>
              ) : null}
              <Text style={[s.h, { color: c.white, fontSize: 23 }]}>{current.marketName}</Text>
              <View style={s.between}>
                <Text
                  style={[s.label, styles.light, s.grow]}
                  {...help('Trip time', 'Includes driving, waiting for produce and loading at each stop.')}
                >
                  {distance(current.distanceMeters)} · {Math.ceil(current.durationSeconds / 60)} min
                </Text>
                <Text style={[s.label, { color: c.white }]} {...help('Estimated fare')}>
                  {npr(current.total)}
                </Text>
              </View>
            </View>
            <View style={{ padding: 16, gap: 13 }}>
              <View>
                <View style={s.between}>
                  <Text style={[s.label, s.grow]}>
                    {current.farmerCount === 1
                      ? current.stops.length === 1
                        ? '1 pickup'
                        : current.stops.length + ' pickups'
                      : current.farmerCount + ' farmers'}{' '}
                    · {words(current.handling)}
                  </Text>
                  <Text style={s.tiny}>
                    {current.weightKg} / {current.capacityKg} kg
                  </Text>
                </View>
                <View style={{ height: 5, borderRadius: 5, backgroundColor: c.line, marginTop: 9 }}>
                  <View
                    style={{
                      height: 5,
                      borderRadius: 5,
                      backgroundColor: c.green,
                      width: ((100 * current.weightKg) / current.capacityKg + '%') as `${number}%`,
                    }}
                  />
                </View>
              </View>
              <View>
                <View style={[s.row, { paddingBottom: 6 }]}>
                  <View style={styles.dot}>
                    <Truck size={16} color={c.pine} />
                  </View>
                  <View style={s.grow}>
                    <Text style={s.label}>{current.startName}</Text>
                    {!current.live && current.plannedDeparture ? (
                      <Text style={s.tiny}>
                        Suggested start · {nepal(current.plannedDeparture).slice(11, 16)} NPT
                      </Text>
                    ) : null}
                  </View>
                </View>
                {current.stops.map((stop, i) => (
                  <View key={stop.id} style={[s.row, { paddingVertical: 8 }]}>
                    <View style={styles.rail} />
                    <View style={[styles.dot, { backgroundColor: c.mint }]}>
                      <Text style={[s.label, { color: c.green }]}>{(current.loadedCount ?? 0) + i + 1}</Text>
                    </View>
                    <View style={s.grow}>
                      <Text style={s.label}>{stop.pickupName ?? 'Private pickup'}</Text>
                      <Text style={s.tiny}>
                        {stop.productName} · {stop.quantityKg} kg · {words(stop.category)}
                      </Text>
                      {stop.farmerName ? <Text style={s.tiny}>Farmer · {stop.farmerName}</Text> : null}
                      {stop.suggestedAt ? (
                        <Text style={[s.tiny, { color: c.green }]}>
                          {current.live ? 'ETA' : 'Suggested'} · {nepal(stop.suggestedAt).slice(11, 16)} NPT
                        </Text>
                      ) : null}
                      {stop.action !== 'review' ? (
                        <Text style={[s.tiny, { color: stop.action === 'booked' ? c.green : c.rust }]}>
                          {stop.action === 'booked'
                            ? 'Booked'
                            : stop.action === 'sent'
                              ? 'Awaiting approval'
                              : 'Offer needed'}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={s.tiny} {...help('Road leg', 'Driving distance from the previous stop.')}>
                      {distance(stop.legMeters)}
                    </Text>
                  </View>
                ))}
                <View style={[s.row, { paddingTop: 6 }]}>
                  <View style={styles.dot}>
                    <Flag size={16} color={c.rust} />
                  </View>
                  <Text style={[s.label, s.grow]}>{current.marketName}</Text>
                  <Text style={s.tiny}>{distance(current.marketLegMeters)}</Text>
                </View>
              </View>
              {pending.length ? (
                <Button
                  busy={task.busy}
                  label={pending.length === 1 ? 'Offer pickup' : 'Offer ' + pending.length + ' pickups'}
                  description="Send separate offers. Each farmer decides whether to join."
                  onPress={send}
                />
              ) : null}
              {ready.length ? (
                <Button
                  variant={pending.length ? 'secondary' : 'primary'}
                  busy={task.busy}
                  label={
                    approvals.length
                      ? 'Review ' + ready.length + ' ready to book'
                      : current.tripId
                        ? 'Review updated trip'
                        : current.stops.length === 1
                          ? 'Review pickup'
                          : 'Review shared route'
                  }
                  description="Only ready pickups and previously booked stops appear in the final review."
                  onPress={review}
                />
              ) : null}
              {approvals.length > 0 ? (
                <Text style={s.tiny}>Total assumes all offers are accepted.</Text>
              ) : null}
            </View>
          </View>
          <Note error message={task.error} />
          {task.error ? <Link label="Refresh routes" onPress={reload} /> : null}
          <Text style={s.tiny}>
            {feed.data?.limited ? 'Selected combinations · ' : ''}OSRM · © OpenStreetMap contributors
          </Text>
        </>
      )}
      {feed.alongRoute?.map((o) => (
        <View style={[s.card, { borderLeftColor: c.rust, borderLeftWidth: 4 }]} key={o.tripId + o.requestId}>
          <Text style={[s.label, { color: c.rust }]}>On the way · Separate booking</Text>
          <Text style={s.h}>
            {o.row.pickupName} → {o.row.marketName}
          </Text>
          <Text style={s.body}>
            {o.row.productName} · {o.row.quantityKg} kg · {o.date}
          </Text>
          <View style={s.line} />
          <Text style={s.label}>
            +{distance(o.extraMeters)} · +{Math.ceil(o.extraSeconds / 60)} min
          </Text>
          <Text style={s.tiny}>
            Extra distance and time for {o.plate} on the way to {o.destination}. Book this load separately.
          </Text>
          <Link label="View pickup" onPress={() => go({ name: 'pickup', id: o.requestId })} />
        </View>
      ))}
      {feed.issues?.length ? (
        <>
          {current ? (
            <Link
              label={showIssues ? 'Hide blocked pickups' : 'Why other pickups don’t fit'}
              onPress={() => setShowIssues(!showIssues)}
            />
          ) : (
            <Text style={s.h}>Why pickups don’t fit</Text>
          )}
          {!current || showIssues
            ? feed.issues.map(({ row, vehicleId, plate, reason }) => (
                <View key={vehicleId + row.id} style={s.card}>
                  <Text style={s.h}>
                    {row.productName} · {row.quantityKg} kg
                  </Text>
                  <Text style={s.label}>
                    {row.pickupName ?? 'Pickup'} → {row.marketName}
                  </Text>
                  <Text style={s.tiny}>
                    {plate} · {pickupWindow(row)} NPT
                  </Text>
                  <Text style={[s.body, { color: c.rust }]}>{reason}</Text>
                  {needsSchedule(reason) ? (
                    <Button
                      label="Set schedule"
                      onPress={() => go({ name: 'shift', vehicleId, date: nepal(row.pickupAt).slice(0, 10) })}
                    />
                  ) : (
                    <Link label="View pickup" onPress={() => go({ name: 'pickup', id: row.id })} />
                  )}
                </View>
              ))
            : null}
        </>
      ) : null}
      {feed.pending.map((load) => (
        <View key={load.vehicleId + load.items.map((r) => r.id).join('/')} style={s.card}>
          <View style={s.between}>
            <Text style={[s.h, s.grow]}>{load.marketName}</Text>
            <Text style={[s.tiny, { color: c.rust }]}>Waiting for pins</Text>
          </View>
          <Text style={s.tiny}>
            {load.plate} · {load.date}
          </Text>
          <View style={s.between}>
            <Text style={[s.label, s.grow]}>
              {load.weightKg} / {load.capacityKg} kg
            </Text>
            <Text style={[s.label, { color: c.green }]}>{npr(load.total)}</Text>
          </View>
          <View style={{ height: 5, borderRadius: 5, backgroundColor: c.line }}>
            <View
              style={{
                height: 5,
                borderRadius: 5,
                backgroundColor: c.green,
                width: ((100 * load.weightKg) / load.capacityKg + '%') as `${number}%`,
              }}
            />
          </View>
          <Text style={s.tiny}>
            {load.remainingKg} kg free if combined
            {load.bookedCount ? ' · ' + load.bookedCount + ' booked' : ''}
          </Text>
          {load.items.map((row) => {
            const sent = row.matches?.find((m) => m.vehicleId === load.vehicleId)?.sent;
            return (
              <HelpPress
                key={row.id}
                title={row.productName}
                description="Open this pickup and send an offer."
                accessibilityRole="button"
                onPress={() => go({ name: 'pickup', id: row.id })}
                style={[s.between, { paddingVertical: 5 }]}
              >
                <View style={s.grow}>
                  <Text style={s.label}>{row.pickupName}</Text>
                  <Text style={s.tiny}>
                    {row.productName} · {row.quantityKg} kg
                  </Text>
                  {row.missingPins?.length ? (
                    <Text style={[s.tiny, { color: c.rust }]}>
                      {row.missingPins.length === 2
                        ? 'Pickup and market pins needed'
                        : 'Missing ' + row.missingPins[0] + ' pin'}
                    </Text>
                  ) : null}
                </View>
                <Text style={[s.tiny, { color: c.green }]}>{sent ? 'Offer sent' : 'View pickup'} ›</Text>
              </HelpPress>
            );
          })}
          <Text style={s.tiny}>Pickup order and road times appear once all pins are saved.</Text>
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  panel: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.white,
  },
  head: { backgroundColor: c.pine, paddingHorizontal: 17, paddingVertical: 16, gap: 7 },
  light: { color: '#E0F3EC' },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.white,
  },
  rail: { position: 'absolute', width: 2, left: 13, top: -8, bottom: -8, backgroundColor: c.line },
});
