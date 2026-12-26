import React, { useRef, useEffect } from 'react';
import { Text, View, Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Coordinates, Position } from '../auth/client';
import { mapHtml } from '../domain/map';
import { when } from '../domain/forms';
import { s, c } from './ui';

type Props = {
  points: Coordinates[];
  start?: boolean;
  done: number;
  location?: Position | null;
  line?: [number, number][];
  picker?: { market: boolean; center?: Coordinates; onPick: (point: Coordinates) => void };
};
const source = { html: mapHtml, baseUrl: 'https://atpro.invalid/' };
const pair = (p: Coordinates) => [p.longitude, p.latitude];
export function RouteMap({ points, start = false, done, location, line = [], picker }: Props) {
  const view = useRef<WebView<{}>>(null);
  const [expired, setExpired] = React.useState('');
  const stamp = location?.updatedAt;
  useEffect(() => {
    if (!stamp) return;
    const timer = setTimeout(
      () => setExpired(stamp),
      Math.max(0, Math.min(90000, Date.parse(stamp) + 90000 - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [stamp]);
  const current = location && stamp !== expired ? location : null;
  const data = JSON.stringify({
    select: !!picker,
    market: picker?.market,
    center: picker?.center ? pair(picker.center) : null,
    stops: points.map(pair),
    line,
    done,
    start,
    truck: current ? pair(current.point) : null,
  }).replace(/</g, '\\u003c');
  const script = 'window.setTrip && window.setTrip(' + data + ');true;';
  useEffect(() => {
    view.current?.injectJavaScript(script);
  }, [script]);
  return (
    <View style={s.group}>
      <View style={{ height: 256, overflow: 'hidden', borderRadius: 17, backgroundColor: c.mint }}>
        <WebView<{}>
          ref={view}
          originWhitelist={['https://atpro.invalid', 'about:blank']}
          source={source}
          style={{ flex: 1 }}
          thirdPartyCookiesEnabled={false}
          scrollEnabled={false}
          allowFileAccess={false}
          javaScriptCanOpenWindowsAutomatically={false}
          userAgent="ATPRO/0.5 (+https://github.com/ChiranjibiOli/ATPRO)"
          onShouldStartLoadWithRequest={(r) => r.url === source.baseUrl || r.url === 'about:blank'}
          onLoadEnd={() => view.current?.injectJavaScript(script)}
          onMessage={
            picker
              ? (event) => {
                  try {
                    const { latitude, longitude } = JSON.parse(event.nativeEvent.data);
                    if (
                      Number.isFinite(latitude) &&
                      Math.abs(latitude) <= 90 &&
                      Number.isFinite(longitude) &&
                      Math.abs(longitude) <= 180
                    )
                      picker.onPick({ latitude, longitude });
                  } catch {
                    /* Only accept a valid point from this view. */
                  }
                }
              : undefined
          }
        />
      </View>
      <View style={{ gap: 2 }}>
        <Text style={s.tiny}>
          {picker
            ? 'Tap to zoom in, then tap the exact meeting point.'
            : start
              ? 'S Start · ' + (points.length > 3 ? '1–' + (points.length - 2) + ' Pickups' : '1 Pickup')
              : 'P Your pickup'}
          {picker ? null : ' · M Market'}
        </Text>
        <Text
          accessibilityRole="link"
          style={s.tiny}
          onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}
        >
          © OpenStreetMap contributors
        </Text>
      </View>
      {picker ? null : current ? (
        <Text style={[s.tiny, { color: '#135BE2' }]}>● Driver · {when(current.updatedAt)} NPT</Text>
      ) : start ? null : (
        <Text style={s.tiny}>Driver location unavailable</Text>
      )}
    </View>
  );
}
