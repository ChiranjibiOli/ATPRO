import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { PlaceField } from '../../src/components/PlaceField';
import { completePickupPins, type TransportRequest } from '../api';
import type { Coordinates } from '../../src/auth/client';
import type { Place } from '../../src/domain/forms';
import { useNav, useTask } from '../../src/navigation';
import { Button, Link, Note, s } from '../../src/components/ui';

type Props = { request: TransportRequest; reload: () => void; savedMarketPin?: Coordinates };

export function PinRepair({ request: r, reload, savedMarketPin }: Props) {
  const { token } = useNav();
  const task = useTask();
  const [pickup, setPickup] = useState<Place>({ name: r.pickupAddress, point: r.pickupCoordinates });
  const [market, setMarket] = useState<Place>({ name: r.marketName, point: r.marketCoordinates });
  const [saved, setSaved] = useState(false);

  function save() {
    if (!pickup.point || !market.point) return;
    const pins: { revision: number; pickupCoordinates?: Coordinates; marketCoordinates?: Coordinates } = {
      revision: r.revision,
    };
    if (!r.pickupCoordinates) pins.pickupCoordinates = pickup.point;
    if (!r.marketCoordinates) pins.marketCoordinates = market.point;
    void task.run(
      () => completePickupPins(token, r.id, pins),
      () => {
        setSaved(true);
        reload();
      },
    );
  }

  return (
    <View style={s.card}>
      <Text style={s.h}>Confirm the location</Text>
      {!r.pickupCoordinates ? (
        <PlaceField
          fixed
          label="Pickup place"
          placeholder="Pickup"
          value={pickup}
          onChange={setPickup}
          near={market.point ?? savedMarketPin}
        />
      ) : null}
      {!r.marketCoordinates ? (
        <PlaceField
          fixed
          market
          label="Destination market"
          placeholder="Market"
          value={market}
          onChange={setMarket}
          near={pickup.point ?? undefined}
        />
      ) : null}
      {!market.point && savedMarketPin ? (
        <Link
          label={'Use my saved ' + r.marketName + ' pin'}
          onPress={() => setMarket({ ...market, point: savedMarketPin })}
        />
      ) : null}
      <Note error message={task.error} />
      <Button
        label={saved ? 'Pins saved' : 'Save map pins'}
        disabled={saved || !pickup.point || !market.point}
        busy={task.busy}
        onPress={save}
      />
      <Text style={s.tiny}>Saving keeps your offers and lets ATPRO check road times.</Text>
    </View>
  );
}
