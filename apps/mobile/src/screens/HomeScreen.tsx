import React from 'react';
import { View, Text, ScrollView, useWindowDimensions } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { Brand, Button, c, Link, Note, s } from '../components/ui';
import { Fieldscape } from '../components/Fieldscape';
import { useNav } from '../navigation';
export function HomeScreen() {
  const { go, notice } = useNav();
  const { width, height } = useWindowDimensions();
  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between' }}
      style={{ backgroundColor: c.paper }}
    >
      <View style={{ backgroundColor: '#DDEEE2' }}>
        <View style={[s.between, { paddingHorizontal: 23, paddingTop: 19 }]}>
          <Brand />
          <Text style={s.kicker}>Nepal</Text>
        </View>
        <View style={{ height: Math.min(width * 0.725, height * 0.38) }}>
          <Fieldscape />
        </View>
      </View>
      <View style={{ padding: 25, gap: 15, flexGrow: 1, justifyContent: 'center' }}>
        <Text
          style={[
            s.title,
            {
              fontSize: Math.min(44, width * 0.105),
              lineHeight: Math.min(50, width * 0.12),
              letterSpacing: -1.7,
            },
          ]}
        >
          From farm to{String.fromCharCode(10)}
          <Text style={{ color: c.green }}>market, together.</Text>
        </Text>
        <Text style={s.body}>Find a vehicle for your harvest or collect produce along one shared route.</Text>
        <Note message={notice} />
        <View style={[s.group, { marginTop: 8 }]}>
          <Button label="Sign in" onPress={() => go({ name: 'roles' })} icon={ArrowRight} />
          <Button variant="secondary" label="Create account" onPress={() => go({ name: 'signup' })} />
        </View>
        <Link label="Admin sign-in" onPress={() => go({ name: 'login', role: 'admin' })} />
      </View>
    </ScrollView>
  );
}
