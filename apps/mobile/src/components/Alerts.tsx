import { HelpPress as Pressable } from './Help';
import React, { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { Platform, Text, View } from 'react-native';
import { Bell, ChevronRight, PackageCheck, XCircle, X } from 'lucide-react-native';
import { useNav, useTask, useFeed, type Screen } from '../navigation';
import { Button, Note, s, Page, c, statusTone } from './ui';
import { apiRequest, type HistoryEntry } from '../auth/client';
import { when } from '../domain/forms';
const registerAlerts = (token: string, device: string | null) =>
  apiRequest<{ enabled: boolean }>('/api/auth/notifications', 'POST', { token: device }, token);
type Event = { id: string; title: string; body: string; at: string; data: Record<string, unknown> };
function destination(data: Record<string, unknown>, app: string): Screen {
  if (data.screen === 'profile') return { name: 'profile' };
  if (app === 'admin' && data.screen === 'reviews') return { name: 'reviews' };
  if (data.screen === 'chat' && typeof data.id === 'string' && typeof data.vehicleId === 'string')
    return { name: 'chat', id: data.id, vehicleId: data.vehicleId };
  if (app === 'driver' && data.screen === 'trips' && typeof data.id === 'string')
    return { name: 'ride', id: data.id };
  if (app === 'driver' && data.screen === 'pickup' && typeof data.id === 'string')
    return { name: 'pickup', id: data.id };
  if (app === 'driver' && data.screen === 'invitation' && typeof data.id === 'string')
    return { name: 'invitation', id: data.id };
  if (app === 'farmer' && data.screen === 'detail' && typeof data.id === 'string')
    return { name: 'detail', id: data.id, source: 'events' };
  if (app === 'driver' && (data.screen === 'trips' || data.screen === 'offers')) return { name: data.screen };
  return { name: 'dashboard' };
}
export function EventsScreen() {
  const { app, token, go } = useNav();
  const [filter, setFilter] = useState<'all' | 'updates' | 'delivered' | 'cancelled'>('all');
  const feed = useFeed(() =>
    apiRequest<{ events: Event[]; alertsEnabled: boolean; history?: HistoryEntry[] }>(
      '/api/auth/notifications',
      'GET',
      undefined,
      token,
    ),
  );
  const history = feed.data?.history ?? [];
  const terminalIds = new Set(history.map((h) => h.id));
  const activity = (feed.data?.events ?? []).filter(
    (e) => !(e.data.screen === 'detail' && terminalIds.has(String(e.data.id))),
  );
  const rows = [
    ...history
      .filter((h) => filter === 'all' || filter === h.status)
      .map((h) => ({ kind: 'history' as const, at: h.at, key: h.id, h })),
    ...activity
      .filter(() => filter === 'all' || filter === 'updates' || app !== 'farmer')
      .map((e) => ({ kind: 'event' as const, at: e.at, key: e.id, e })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Page title="Alerts" feed={feed}>
      <Button label="Messages" variant="secondary" onPress={() => go({ name: 'messages' })} />
      {app === 'farmer' ? (
        <View
          style={[
            s.wrap,
            { justifyContent: 'space-between', gap: 0, borderBottomWidth: 1, borderBottomColor: c.line },
          ]}
        >
          {(
            [
              ['all', 'All'],
              ['updates', 'Updates'],
              ['delivered', 'Delivered'],
              ['cancelled', 'Cancelled'],
            ] as const
          ).map(([value, label]) => (
            <Pressable
              key={value}
              title={label}
              description={'Show ' + label.toLowerCase() + ' in your alerts.'}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === value }}
              onPress={() => setFilter(value)}
              style={{
                paddingHorizontal: 6,
                paddingVertical: 10,
                borderBottomWidth: 2,
                borderBottomColor: filter === value ? c.green : 'transparent',
              }}
            >
              <Text style={[s.tiny, { color: filter === value ? c.green : c.muted }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!rows.length ? (
        <View style={s.card}>
          <Text style={s.label}>Nothing here yet</Text>
          <Text style={s.body}>Updates appear when your pickups change.</Text>
        </View>
      ) : null}
      {rows.map((row) => {
        if (row.kind === 'history') {
          const h = row.h,
            tone = statusTone(h.status),
            Icon = h.status === 'delivered' ? PackageCheck : XCircle;
          return (
            <Pressable
              key={'history-' + row.key}
              description={'View the final status and details for ' + h.productName + '.'}
              accessibilityRole="button"
              accessibilityLabel={h.status + ' ' + h.productName + ', view details'}
              onPress={() => go({ name: 'detail', id: h.id, source: 'events' })}
              style={[s.card, { borderRadius: 15, padding: 16, gap: 10 }]}
            >
              <View style={s.between}>
                <View style={s.row}>
                  <Icon color={tone.ink} size={21} />
                  <Text style={[s.label, { color: tone.ink }]}>{tone.label}</Text>
                </View>
                <Text style={s.tiny}>{when(h.at)}</Text>
              </View>
              <Text style={s.h}>{h.productName}</Text>
              <Text style={s.label}>
                {h.quantityKg} kg · {h.marketName}
              </Text>
              <View style={s.between}>
                <Text style={s.label}>{h.fare != null ? 'NPR ' + h.fare.toFixed(2) : 'View details'}</Text>
                <ChevronRight size={20} color={tone.ink} />
              </View>
            </Pressable>
          );
        }
        const e = row.e;
        return (
          <Pressable
            key={'event-' + row.key}
            title={e.title}
            description={'Open the update for this request. ' + e.body}
            accessibilityRole="button"
            style={s.card}
            onPress={() => go(destination(e.data, app))}
          >
            <View style={s.between}>
              <Text style={s.tiny}>{when(e.at)} NPT</Text>
              <ChevronRight size={18} color={c.green} />
            </View>
            <Text style={s.h}>{e.title}</Text>
            <Text style={s.body}>{e.body}</Text>
          </Pressable>
        );
      })}
      <AlertControl enabled={!!feed.data?.alertsEnabled} reload={feed.refresh} />
    </Page>
  );
}

const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
// Android Expo Go does not contain remote push support. Keep the inbox usable there.
const push: typeof import('expo-notifications') | null =
  Constants.executionEnvironment === 'storeClient' || !projectId ? null : require('expo-notifications');
push?.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export function AlertListener() {
  const { go, page, app, token } = useNav();
  const [banner, setBanner] = useState<Event>();
  const seen = React.useRef<Set<string> | null>(null);
  const feed = useFeed(
    () =>
      apiRequest<{ events: Event[]; alertsEnabled: boolean }>(
        '/api/auth/notifications',
        'GET',
        undefined,
        token,
      ),
    20_000,
  );
  // Signed-in fallback for Expo Go and phones without a push token. On launch
  // establish a baseline instead of replaying old alerts or expired requests.
  useEffect(() => {
    if (!feed.data) return;
    const { events, alertsEnabled } = feed.data;
    const previous = seen.current;
    seen.current = new Set(events.map((e) => e.id));
    if (!previous || (push && alertsEnabled) || page.name === 'events') return;
    const entry = events.find(
      (e) =>
        !previous.has(e.id) &&
        ['pickup', 'invitation', 'detail', 'trips', 'chat'].includes(String(e.data.screen)),
    );
    if (entry) {
      const samePage =
        'id' in page &&
        page.id === entry.data.id &&
        (entry.data.screen !== 'chat' || (page.name === 'chat' && page.vehicleId === entry.data.vehicleId));
      if (!samePage) setBanner(entry);
    }
  }, [feed.data]);
  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(undefined), 10000);
    return () => clearTimeout(timer);
  }, [banner]);
  const current = React.useRef({ go, page });
  current.current = { go, page };
  useEffect(() => {
    if (!push) return;
    const open = (res: import('expo-notifications').NotificationResponse | null) => {
      if (!res?.notification.request.content.data?.screen) return;
      push.clearLastNotificationResponse();
      current.current.go(destination(res.notification.request.content.data, app));
    };
    const sub = push.addNotificationResponseReceivedListener(open);
    open(push.getLastNotificationResponse());
    return () => sub.remove();
  }, []);
  if (!banner || page.name === 'events') return null;
  return (
    <View
      style={[
        s.row,
        {
          position: 'absolute',
          top: 6,
          left: 12,
          right: 12,
          zIndex: 10,
          elevation: 10,
          backgroundColor: c.pine,
          paddingHorizontal: 14,
          borderRadius: 16,
        },
      ]}
    >
      <Bell size={20} color={c.lime} />
      <Pressable
        title={banner.title}
        description="Open the latest details for this update."
        accessibilityRole="button"
        style={[s.grow, { paddingVertical: 12 }]}
        onPress={() => {
          setBanner(undefined);
          go(destination(banner.data, app));
        }}
      >
        <Text accessibilityLiveRegion="polite" style={[s.label, { color: c.white }]}>
          {banner.title}
        </Text>
        <Text style={[s.tiny, { color: c.mint }]} numberOfLines={4}>
          {banner.body}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss alert"
        style={{ paddingVertical: 12, paddingLeft: 6 }}
        onPress={() => setBanner(undefined)}
      >
        <X size={20} color={c.white} />
      </Pressable>
    </View>
  );
}

export function AlertControl({ enabled, reload }: { enabled: boolean; reload: () => void }) {
  const { token } = useNav(),
    task = useTask();
  const [status, setStatus] = useState('');
  if (!push) return null;
  async function toggle() {
    if (!push) return;
    if (enabled) return registerAlerts(token, null);
    if (Platform.OS === 'android')
      await push.setNotificationChannelAsync('requests', {
        name: 'Pickup requests',
        importance: push.AndroidImportance.HIGH,
        sound: 'default',
      });
    const permission = await push.requestPermissionsAsync();
    if (!permission.granted) throw new Error('Allow notifications in your phone settings.');
    const device = await push.getExpoPushTokenAsync({ projectId });
    return registerAlerts(token, device.data);
  }
  return (
    <View style={s.group}>
      <Button
        label={enabled ? 'Turn off phone alerts' : 'Enable phone alerts'}
        icon={Bell}
        variant="secondary"
        busy={task.busy}
        onPress={() =>
          task.run(toggle, (r) => {
            setStatus(r?.enabled ? 'Phone alerts on' : 'Phone alerts off');
            reload();
          })
        }
      />
      <Note message={task.error || status} error={!!task.error} />
    </View>
  );
}
