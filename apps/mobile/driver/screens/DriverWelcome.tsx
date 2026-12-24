import React from 'react';
import { View, Text, ScrollView, useWindowDimensions } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import Svg, { Path, G, Circle, Rect } from 'react-native-svg';
import { Brand, Button, c, Note, s } from '../../src/components/ui';
import { useNav } from '../../src/navigation';

function DriverMap() {
  const road = 'M-20 244 L88 170 Q105 159 127 160 H221 Q248 160 258 140 L296 65 Q307 46 334 46 H427';
  return (
    <Svg width="100%" height="100%" viewBox="0 0 400 275" preserveAspectRatio="xMidYMax slice">
      <Rect width="400" height="275" fill="#FFE6BF" />
      <Path d="M0 110L80 170 61 273H0ZM284 0L400 0V108L324 92Z" fill="#EBCC9D" />
      <Path d="M0 67Q48 49 79 0H137Q121 70 0 111ZM240 275C210 199 280 144 400 166V275Z" fill="#C9D7A4" />
      <Path d="M106 -8C120 91 213 46 178 161S207 222 224 290" stroke="#97C9C8" strokeWidth="23" fill="none" />
      <Path
        d="M-10 15L156 137 352 281M209 -10L53 280M-20 133L188 277M112 62L237 82L264 14M400 136L327 147L286 281M389 275L271 215L400 73"
        stroke="#FFFAED"
        strokeWidth="12"
        fill="none"
      />
      <Path d={road} stroke="#FFFAED" strokeWidth="29" fill="none" />
      <Path d={road} stroke="#9A4419" strokeWidth="9" fill="none" />
      <Path d={road} stroke="#FFDA93" strokeWidth="2" strokeDasharray="9 8" fill="none" />
      {[
        [73, 181],
        [236, 156],
      ].map(([x, y]) => (
        <Circle key={x} cx={x} cy={y} r="10" fill="#FFFBEF" stroke="#95380C" strokeWidth="6" />
      ))}
      <G transform="translate(321 47)">
        <Path d="M0 2C-12-11-21-19-21-29A21 21 0 1 1 21-29C21-19 12-11 0 2Z" fill="#123F32" />
        <Circle cy="-29" r="8" fill="#DCF481" />
      </G>
      <G transform="translate(102 85)">
        <Rect x="0" y="0" width="83" height="66" rx="7" fill="#164E3D" />
        <Path d="M4 52H85V65H4Z" fill="#0B332A" />
        <Path d="M85 16H108Q116 16 119 24L130 44H134Q140 44 140 50V65H85Z" fill="#F06F2A" />
        <Path d="M94 24H110L120 43H94Z" fill="#173F34" />
        <Path
          d="M41 43V25M41 30Q18 31 20 13Q40 13 41 30M41 35Q42 16 64 16Q63 35 41 35"
          fill="#DAF07F"
          stroke="#DAF07F"
          strokeWidth="3"
        />
        <Rect x="129" y="49" width="11" height="6" rx="2" fill="#FFEDB8" />
        {[23, 111].map((x) => (
          <G key={x}>
            <Circle cx={x} cy="65" r="13" fill="#102D27" />
            <Circle cx={x} cy="65" r="6" fill="#FFF8E3" />
          </G>
        ))}
      </G>
    </Svg>
  );
}
export function DriverWelcome() {
  const { go, notice } = useNav();
  const { width, height } = useWindowDimensions();
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1 }} style={{ backgroundColor: c.paper }}>
      <View style={{ backgroundColor: '#FFE6BF' }}>
        <View style={[s.between, { paddingHorizontal: 23, paddingTop: 19 }]}>
          <Brand />
          <Text style={[s.kicker, { color: c.rust }]}>Nepal</Text>
        </View>
        <View style={{ height: Math.min(width * 0.6875, height * 0.38) }}>
          <DriverMap />
        </View>
      </View>
      <View style={{ padding: 25, gap: 15, flexGrow: 1, justifyContent: 'center' }}>
        <Text
          style={[
            s.title,
            {
              fontSize: Math.min(44, width * 0.104),
              lineHeight: Math.min(50, width * 0.12),
              letterSpacing: -1.7,
            },
          ]}
        >
          Your truck.{'\n'}
          <Text style={{ color: c.rust }}>One smart route.</Text>
        </Text>
        <Text style={s.body}>
          Set your schedule, combine nearby pickups and deliver fresh produce to market.
        </Text>
        <Note message={notice} />
        <View style={[s.group, { marginTop: 8 }]}>
          <Button label="Sign in" icon={ArrowRight} onPress={() => go({ name: 'login' })} />
          <Button label="Create account" variant="secondary" onPress={() => go({ name: 'register' })} />
        </View>
      </View>
    </ScrollView>
  );
}
