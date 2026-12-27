import React from 'react';
import { Text, View } from 'react-native';
import type { Coordinates } from '../../src/auth/client';
import { words, nepal } from '../../src/domain/forms';
import { s, c, Link } from '../../src/components/ui';
export type Group = {
  market: string;
  pin?: Coordinates | null;
  times: string[];
  categories: string[];
  handling: string;
  odor: string;
  weightKg: number;
  farmers: number;
  count: number;
  remainingKg?: number;
  capacityKg?: number;
};
export type Groups = Record<string, Group[]>;
export function SharedDates({
  groups,
  handling,
  odor,
  kg,
  day,
  apply,
}: {
  groups: Group[];
  handling: string;
  odor: string;
  kg: number;
  day: string;
  apply: (group: Group, time: string) => void;
}) {
  const earliest = nepal(Date.now() + 11 * 60000);
  return (
    <View style={s.group}>
      <Text style={s.label}>
        {groups.length ? 'Other pickups on this date' : 'No other shared pickups on this date'}
      </Text>
      {groups.map((g, i) => {
        const times = g.times.filter((t) => {
          if (t === 'Any time') return true;
          const [start, end] = t.split('–');
          return end
            ? day + 'T' + end > nepal(Date.now()).slice(0, 16)
            : day + 'T' + start >= earliest.slice(0, 16);
        });
        const reason =
          g.handling !== handling
            ? 'Different handling'
            : g.odor !== 'neutral' && odor !== 'neutral' && g.odor !== odor
              ? 'Odor conflict'
              : g.remainingKg != null && kg > g.remainingKg
                ? 'Too little space'
                : !times.length
                  ? 'Choose a later time'
                  : null;
        return (
          <View key={i} style={[s.card, { gap: 7 }]}>
            <View style={s.between}>
              <Text style={[s.label, s.grow]}>{g.market}</Text>
              <Text style={[s.tiny, { color: c.green }]}>
                {g.farmers} {g.farmers === 1 ? 'farmer' : 'farmers'}
              </Text>
            </View>
            <Text style={s.tiny}>
              {g.categories.map(words).join(', ')} · {words(g.handling)} · {g.weightKg} kg
            </Text>
            <Text style={s.label}>{g.times.join(' · ')} NPT</Text>
            <Text style={s.tiny}>
              {g.remainingKg != null
                ? g.remainingKg + ' kg free on a ' + g.capacityKg + ' kg vehicle'
                : 'Seeking transport'}
            </Text>
            {reason ? (
              <Text style={[s.tiny, { color: c.rust }]}>{reason}</Text>
            ) : (
              times.map((time) => (
                <Link
                  key={time}
                  label={'Use ' + time + (g.pin ? ' and market pin' : '')}
                  onPress={() => apply(g, time)}
                />
              ))
            )}
          </View>
        );
      })}
      {groups.length ? (
        <Text style={s.tiny}>
          Only use a time when your produce will be ready. Space depends on driver approval and route checks.
        </Text>
      ) : null}
    </View>
  );
}
