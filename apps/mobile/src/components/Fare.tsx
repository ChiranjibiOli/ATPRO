import React from 'react';
import { View, Text } from 'react-native';
import type { FareShare, FareTotal } from '../auth/client';
import {help} from './Help';
import { c, s, Pair } from './ui';
export const npr = (value: number) => 'NPR ' + value.toLocaleString('en-NP', { maximumFractionDigits: 2 });
export function WeightPrice({ kg, capacity = false }: { kg: number; capacity?: boolean }) {
  // Local feedback before submit. The server independently computes every quote and receipt.
  const grams = capacity ? Math.floor(kg * 1000 + 1e-7) : Math.ceil(kg * 1000 - 1e-7);
  const valid = kg >= 0.001 && kg <= 50000;
  return (
    <View style={[s.between, { borderRadius: 12, padding: 14, backgroundColor: c.mint }]}>
      <Text {...help("Estimated fare")} style={[s.label, s.grow, { color: c.pine }]}>
        {capacity ? 'At capacity' : 'Estimated fare'} · NPR 10/kg
      </Text>
      {valid ? <Text style={[s.label, { color: c.green }]}>{npr(grams / 100)}</Text> : null}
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
      {fare.perKg != null ? (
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
      <Text style={s.tiny}>Each farmer pays for the weight collected.</Text>
    </View>
  );
}
