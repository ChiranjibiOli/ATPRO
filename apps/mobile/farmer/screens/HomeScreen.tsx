import React from 'react';
import { View, Text, ScrollView, useWindowDimensions } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { Brand, Button, c, Note, s } from '../../src/components/ui';
import { Fieldscape } from '../../src/components/Fieldscape';
import { useNav } from '../../src/navigation';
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
        <Text style={s.title}>Book a pickup</Text>
        <Note message={notice} />
        <View style={[s.group, { marginTop: 8 }]}>
          <Button label="Sign in" onPress={() => go({ name: 'login' })} icon={ArrowRight} />
          <Button variant="secondary" label="Create account" onPress={() => go({ name: 'register' })} />
        </View>
      </View>
    </ScrollView>
  );
}
