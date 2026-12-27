import React, { useRef, useEffect } from 'react';
import { Text, View, Linking, Pressable } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Coordinates, Position } from '../auth/client';
import { mapHtml } from '../domain/map';
import { when } from '../domain/forms';
import { s, c } from './ui';

type Props = {
  points: Coordinates[];
  offset?: number;
  names?: string[];
  focus?: number;
  onFocus?: (index: number) => void;
  start?: boolean;
  done: number;
  location?: Position | null;
  line?: [number, number][];
  picker?: { market: boolean; center?: Coordinates; onPick: (point: Coordinates) => void };
};
const source = { html: mapHtml, baseUrl: 'https://atpro.invalid/' };
const pair = (p: Coordinates) => [p.longitude, p.latitude];
export function RouteMap({
  points,
  start = false,
  done,
  location,
  line = [],
  picker,
  offset = 0,
  names,
  focus = -1,
  onFocus,
}: Props) {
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
    offset,
    focus,
    start,
    truck: current ? pair(current.point) : null,
  }).replace(/</g, '\\u003c');
  const script = 'window.setTrip && window.setTrip(' + data + ');true;';
  useEffect(() => {
    view.current?.injectJavaScript(script);
  }, [script]);
  return (
    <View style={s.group}>
      <View
        style={{ height: names ? 292 : 256, overflow: 'hidden', borderRadius: 17, backgroundColor: c.mint }}
      >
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
      {names && onFocus ? (
        <View style={{ gap: 7 }}>
          <View style={[s.wrap, { gap: 7 }]}>
            {[
              'All stops',
              ...names.map((_, i) => (!i ? 'Start' : i === names.length - 1 ? 'Market' : String(i + offset))),
            ].map((title, i) => (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={i ? 'Show ' + names[i - 1] : 'Show full route'}
                accessibilityState={{ selected: focus === i - 1 }}
                onPress={() => {
                  onFocus(i - 1);
                  view.current?.injectJavaScript('window.focusStop?.(' + (i - 1) + ');true;');
                }}
                style={{
                  paddingHorizontal: 12,
                  minWidth: 39,
                  minHeight: 40,
                  justifyContent: 'center',
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: focus === i - 1 ? c.pine : c.line,
                  backgroundColor: focus === i - 1 ? c.pine : c.white,
                }}
              >
                <Text style={[s.label, { textAlign: 'center', color: focus === i - 1 ? c.white : c.pine }]}>
                  {title}
                </Text>
              </Pressable>
            ))}
          </View>
          {focus >= 0 ? <Text style={s.label}>{names[focus]}</Text> : null}
        </View>
      ) : null}
      <View style={{ gap: 2 }}>
        {names ? null : (
          <Text style={s.tiny}>
            {picker
              ? 'Tap to zoom in, then tap the exact meeting point.'
              : start
                ? 'S Start · ' + (points.length > 3 ? '1–' + (points.length - 2) + ' Pickups' : '1 Pickup')
                : 'P Your pickup'}
            {picker ? null : ' · M Market'}
          </Text>
        )}
        <Text
          accessibilityRole="link"
          style={s.tiny}
          onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}
        >
          © OpenStreetMap contributors{line.length ? ' · OSRM' : ''}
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
