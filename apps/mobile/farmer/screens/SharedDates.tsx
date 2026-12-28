import React from 'react';
import { Text, View } from 'react-native';
import { words } from '../../src/domain/forms';
import { s, c, Link } from '../../src/components/ui';
import { npr } from '../../src/components/Fare';
import type { Group, Option } from '../suggestions';

export function SharedDates({
  selected,
  alternatives,
  apply,
}: {
  selected: Option[];
  alternatives: Option[];
  apply: (group: Group, time: string, day: string) => void;
}) {
  const [more, setMore] = React.useState(false);
  function card(x: Option, i: number) {
    const g = x.group;
    return (
      <View key={i} style={[s.card, { gap: 6 }]}>
        <View style={s.between}>
          <Text style={[s.label, s.grow]}>{g.market}</Text>
          <Text style={[s.tiny, { color: c.green }]}>
            {g.remainingKg != null ? g.remainingKg + ' kg free' : 'Seeking a driver'}
          </Text>
        </View>
        <Text style={s.tiny}>
          {words(x.category)} · {words(g.handling)} · {g.count} {g.count === 1 ? 'request' : 'requests'}
        </Text>
        <Text style={s.label}>
          {x.day} · {x.at} NPT
        </Text>
        <Text style={s.tiny}>
          {x.estimate
            ? 'Existing stop around ' + x.estimate + ' NPT'
            : g.remainingKg == null
              ? 'Pickup estimate and space pending'
              : 'Pickup estimate pending'}
        </Text>
        {x.cost != null ? (
          <Text style={[s.label, { color: c.green }]}>Your estimated share · {npr(x.cost)}</Text>
        ) : null}
        <Link
          label={g.pin ? 'Use window and market pin' : 'Use pickup window'}
          onPress={() => apply(g, x.at, x.day)}
        />
      </View>
    );
  }
  const count = selected.length;
  return (
    <View style={s.group}>
      <Text style={s.label}>
        {count ? 'Shared pickups in your window' : 'No shared pickups in this window'}
      </Text>
      {selected.slice(0, more ? count : 2).map(card)}
      {count > 2 ? (
        <Link label={more ? 'Show fewer' : 'See all ' + count + ' matches'} onPress={() => setMore(!more)} />
      ) : null}
      {alternatives.length ? (
        <View style={s.group}>
          <Text style={s.label}>Other times to share a ride</Text>
          {alternatives.map(card)}
        </View>
      ) : null}
      {count || alternatives.length ? (
        <Text style={s.tiny}>
          Space and fare can change. Your pickup time is calculated when the driver books the route.
        </Text>
      ) : null}
    </View>
  );
}
