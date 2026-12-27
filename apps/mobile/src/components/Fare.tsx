import React from 'react';
import { View, Text } from 'react-native';
import type { FareShare, FareTotal } from '../auth/client';
import { help } from './Help';
import { c, s, Pair } from './ui';
export const npr = (value: number) => 'NPR ' + value.toLocaleString('en-NP', { maximumFractionDigits: 2 });
export function WeightPrice({
  kg,
  capacity = false,
  shared = false,
}: {
  kg: number;
  capacity?: boolean;
  shared?: boolean;
}) {
  // Local feedback before submit. The server independently computes every quote and receipt.
  const grams = capacity ? Math.floor(kg * 1000 + 1e-7) : Math.ceil(kg * 1000 - 1e-7);
  const valid = kg >= 0.001 && kg <= 50000;
  return (
    <View style={[s.group, { borderRadius: 12, padding: 14, backgroundColor: c.mint }]}>
      <View style={s.between}>
        <Text {...help('Estimated fare')} style={[s.label, s.grow, { color: c.pine }]}>
          {capacity ? 'Full vehicle' : shared ? 'Load charge' : 'Estimated fare'} · NPR 10/kg
        </Text>
        {valid ? <Text style={[s.label, { color: c.green }]}>{npr(grams / 100)}</Text> : null}
      </View>
      {shared ? (
        <Text style={s.tiny}>
          Farmers split unused space equally. A solo farmer pays the entire vehicle price.
        </Text>
      ) : null}
    </View>
  );
}
export function FareShareDetails({
  fare,
  label = 'Your estimated fare',
  compact = false,
}: {
  fare: FareShare;
  label?: string;
  compact?: boolean;
}) {
  return (
    <View
      style={[
        s.group,
        {
          backgroundColor: c.white,
          borderRadius: 14,
          padding: compact ? 8 : 12,
          borderWidth: 1,
          borderColor: c.line,
        },
      ]}
    >
      <Text style={s.tiny}>{label}</Text>
      <Text style={[s.h, { color: c.green }]}>{npr(fare.share)}</Text>
      {fare.emptyCost != null ? (
        <View style={s.group}>
          <Pair label={fare.weightKg + ' kg × NPR 10'} value={npr(fare.loadCost)} />
          <Pair label="Unused space" value={npr(fare.emptyCost)} />
          {fare.farmerTotal != null && fare.farmerTotal !== fare.share ? (
            <Pair label="All your pickups" value={npr(fare.farmerTotal)} />
          ) : null}
          <Text style={s.tiny}>
            {fare.emptyKg} kg unused · {fare.farmerCount} {fare.farmerCount === 1 ? 'farmer' : 'farmers'}
          </Text>
        </View>
      ) : fare.perKg != null ? (
        <Text style={s.tiny}>
          {fare.weightKg} kg × NPR {fare.perKg}/kg
        </Text>
      ) : null}
    </View>
  );
}
export function FareSummary({ fare }: { fare: FareTotal }) {
  return (
    <View style={s.card}>
      <Text style={s.h}>Estimated trip fare</Text>
      <Text style={[s.title, { color: c.green }]}>{npr(fare.total)}</Text>
      <Pair label="Rate" value={npr(fare.perKg) + '/kg'} />
      <Pair label="At full capacity" value={npr(fare.fullLoad)} />
      <Text style={s.tiny}>
        {fare.fareMode === 'shared'
          ? 'Each farmer pays for their load plus an equal share of empty space.'
          : 'Each farmer pays for the weight collected.'}
      </Text>
    </View>
  );
}
