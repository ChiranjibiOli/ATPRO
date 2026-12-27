import React, { useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { Check, Truck, Route } from 'lucide-react-native';
import { useFeed, useNav, useTask } from '../../src/navigation';
import { HelpPress } from '../../src/components/Help';
import { Page, Button, c, s, Link, Note } from '../../src/components/ui';
import { pickupWindow, words, nepal, needsSchedule } from '../../src/domain/forms';
import { requestBoard, routeOptions, type Selection } from '../api';
import { refreshMs, visibleRoutes } from '../discovery';
import { RouteChoices } from './RouteChoices';

type Options = Awaited<ReturnType<typeof routeOptions>>;

export function ChoosePickups({ tripId }: { tripId?: string }) {
  const { token, go } = useNav(),
    feed = useFeed(() => requestBoard(token), refreshMs);
  const task = useTask();
  const [vehicle, setVehicle] = useState('');
  const [selected, setSelected] = useState<Selection[]>([]);
  const [result, setResult] = useState<Options>();
  const rows = (feed.data?.requests ?? []).filter(
    (r) => r.openMatching || r.allowProposals || r.matches?.some((m) => m.invited),
  );
  const vehicles = (feed.data?.vehicles ?? []).filter(
    (v) =>
      !tripId ||
      rows.some((r) => r.matches?.some((m) => m.vehicleId === v.id && m.extendingTripId === tripId)),
  );
  const truck = vehicles.find((v) => v.id === vehicle) ?? vehicles[0];
  const candidates = rows
    .map((row) => ({ row, match: row.matches?.find((m) => m.vehicleId === truck?.id) }))
    .filter(({ match }) => !tripId || match?.extendingTripId === tripId);
  const chosen = candidates.filter(({ row }) =>
    selected.some((p) => p.id === row.id && p.revision === (row.revision ?? 1)),
  );
  const first = chosen[0],
    space = first?.match?.remainingKg ?? truck?.maximumWeightKg ?? 0;
  const kg = chosen.reduce((total, x) => total + Math.round(x.row.quantityKg * 1000), 0) / 1000;
  const stale =
    chosen.length !== selected.length ||
    chosen.some(({ match, row }) => !match || (match.reason && !match.canPropose) || row.missingPins?.length);
  const routes =
    result && !stale
      ? visibleRoutes(result.routes, rows).filter(
          (r) => r.vehicleId === truck?.id && (!tripId || r.tripId === tripId),
        )
      : [];
  function reset(picks: Selection[] = []) {
    setSelected(picks);
    setResult(undefined);
    task.setError('');
  }
  const expired = stale || !!(result && !routes.length);
  return (
    <Page title="Choose pickups" feed={feed}>
      <Text style={s.h}>1. Vehicle</Text>
      {vehicles.map((v) => {
        const active = truck?.id === v.id;
        return (
          <HelpPress
            key={v.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            title={v.registrationPlate}
            description="Changing vehicle clears your selection."
            style={[s.card, s.row, active && styles.selected]}
            disabled={task.busy}
            onPress={() => {
              if (!active) {
                setVehicle(v.id);
                reset();
              }
            }}
          >
            <Truck size={22} color={c.green} />
            <View style={s.grow}>
              <Text style={s.label}>{v.registrationPlate}</Text>
              <Text style={s.tiny}>
                {words(v.vehicleType)} · {words(v.bodyType)} · {v.maximumWeightKg} kg
              </Text>
            </View>
            {active ? <Check size={20} color={c.green} /> : null}
          </HelpPress>
        );
      })}
      {!truck && feed.data ? (
        tripId ? (
          <Note message="No more pickups for this trip. Check your position and available space." />
        ) : (
          <Button label="Add vehicle" onPress={() => go({ name: 'vehicle' })} />
        )
      ) : null}
      {truck ? (
        <>
          <View style={s.between}>
            <Text style={[s.h, s.grow]}>2. Pickups</Text>
            {selected.length ? <Link label="Clear" disabled={task.busy} onPress={() => reset()} /> : null}
          </View>
          {!candidates.length ? <Note message="No open requests yet." /> : null}
          {candidates.map(({ row, match }) => {
            const checked = selected.some((p) => p.id === row.id);
            const reason = !match
              ? 'Vehicle unavailable'
              : row.missingPins?.length
                ? 'Waiting for map pins'
                : match.reason && !match.canPropose
                  ? match.reason
                  : first && nepal(row.pickupAt).slice(0, 10) !== nepal(first.row.pickupAt).slice(0, 10)
                    ? 'Different dates. Choose pickups on the same day.'
                    : first &&
                        row.marketName.trim().replace(/\s+/g, ' ').toLowerCase() !==
                          first.row.marketName.trim().replace(/\s+/g, ' ').toLowerCase()
                      ? 'Different markets. Choose one destination.'
                      : first && row.handling !== first.row.handling
                        ? 'Different handling. Match the first pickup.'
                        : !checked && Math.round((kg + row.quantityKg) * 1000) > Math.round(space * 1000)
                          ? 'Needs ' +
                            row.quantityKg +
                            ' kg. Only ' +
                            Math.round((space - kg) * 1000) / 1000 +
                            ' kg left.'
                          : undefined;
            const blocked = !!reason && !checked;
            return (
              <View key={row.id} style={s.group}>
                <HelpPress
                  title={row.productName}
                  description={reason ?? 'Select this pickup. The route includes all previous bookings.'}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: blocked }}
                  style={[s.card, s.row, checked && styles.selected]}
                  disabled={task.busy || blocked}
                  onPress={() =>
                    reset(
                      checked
                        ? selected.filter((p) => p.id !== row.id)
                        : [...selected, { id: row.id, revision: row.revision ?? 1 }],
                    )
                  }
                >
                  <View style={[styles.check, checked && { backgroundColor: c.green, borderColor: c.green }]}>
                    {checked ? <Check size={16} color={c.white} /> : null}
                  </View>
                  <View style={s.grow}>
                    <Text style={s.label}>
                      {row.pickupName ?? 'Private pickup'} → {row.marketName}
                    </Text>
                    <Text style={s.tiny}>
                      {row.productName} · {row.quantityKg} kg · {words(row.handling)}
                    </Text>
                    {row.distanceToPickup != null ? (
                      <Text style={s.tiny}>
                        ≈ {(row.distanceToPickup / 1000).toFixed(1)} km from shift start
                      </Text>
                    ) : null}
                    {row.farmerName ? <Text style={s.label}>Farmer · {row.farmerName}</Text> : null}
                    <Text style={s.tiny}>{pickupWindow(row)} NPT</Text>
                    {reason ? (
                      <Text style={[s.tiny, { color: c.rust }]}>{reason}</Text>
                    ) : match?.reason && match.canPropose ? (
                      <Text style={[s.tiny, { color: c.green }]}>
                        {match.sent ? 'Offer sent' : 'Farmer approval required'}
                      </Text>
                    ) : null}
                  </View>
                </HelpPress>
                {blocked && needsSchedule(reason) ? (
                  <Link
                    label="Set schedule"
                    onPress={() =>
                      go({ name: 'shift', vehicleId: truck.id, date: nepal(row.pickupAt).slice(0, 10) })
                    }
                  />
                ) : null}
              </View>
            );
          })}
          {selected.length ? (
            <View style={s.group}>
              <View style={s.between}>
                <Text style={s.h}>3. Route</Text>
                <Text style={s.label}>
                  {kg} kg · {Math.round((space - kg) * 1000) / 1000} kg left
                </Text>
              </View>
              {expired ? (
                <Note error message="The board changed. Clear and select the current pickups." />
              ) : null}
              <Note error message={task.error} />
              {!routes.length ? (
                <Button
                  icon={Route}
                  label="Check route"
                  busy={task.busy}
                  disabled={expired || kg > space}
                  onPress={() =>
                    task.run(() => routeOptions(token, 0, { vehicleId: truck.id, selected }), setResult)
                  }
                />
              ) : (
                <RouteChoices
                  feed={{ routes, pending: [], data: result, error: '', busy: false, advance: () => {} }}
                  reload={() => {
                    reset();
                    void feed.refresh();
                  }}
                />
              )}
            </View>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
const styles = StyleSheet.create({
  selected: { backgroundColor: c.mint, borderColor: c.green },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: c.muted,
    borderWidth: 1.5,
  },
});
