import React, { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { Platform, Pressable, Text, View } from 'react-native';
import { Bell } from 'lucide-react-native';
import { useNav, useTask, useFeed, type Screen } from '../navigation';
import { Button, Note, s, Page } from './ui';
import { apiRequest } from '../auth/client';
import { when } from '../domain/forms';
const registerAlerts = (token: string, device: string | null) =>
  apiRequest<{ enabled: boolean }>('/api/auth/notifications', 'POST', { token: device }, token);
type Event = { id: string; title: string; body: string; at: string; data: Record<string, unknown> };
function destination(data: Record<string, unknown>, app: string): Screen {
  if (app === 'driver' && data.screen === 'invitation' && typeof data.id === 'string')
    return { name: 'invitation', id: data.id };
  if (app === 'farmer' && data.screen === 'detail' && typeof data.id === 'string')
    return { name: 'detail', id: data.id };
  if (app === 'driver' && (data.screen === 'trips' || data.screen === 'offers')) return { name: data.screen };
  return { name: 'dashboard' };
}
export function EventsScreen() {
  const { app, token, go } = useNav();
  const feed = useFeed(() =>
    apiRequest<{ events: Event[]; alertsEnabled: boolean }>(
      '/api/auth/notifications',
      'GET',
      undefined,
      token,
    ),
  );
  return (
    <Page title="Alerts" feed={feed}>
      <AlertControl enabled={!!feed.data?.alertsEnabled} reload={feed.refresh} />
      {!feed.data?.events.length ? <Text style={s.body}>No updates yet.</Text> : null}
      {feed.data?.events.map((e) => (
        <Pressable
          key={e.id}
          accessibilityRole="button"
          style={s.card}
          onPress={() => go(destination(e.data, app))}
        >
          <Text style={s.kicker}>{when(e.at)} NPT</Text>
          <Text style={s.h}>{e.title}</Text>
          <Text style={s.body}>{e.body}</Text>
        </Pressable>
      ))}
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
  const { go, page, app } = useNav();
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
  return null;
}

export function AlertControl({ enabled, reload }: { enabled: boolean; reload: () => void }) {
  const { token } = useNav(),
    task = useTask();
  const [status, setStatus] = useState('');
  if (!push) return <Text style={s.tiny}>Phone alerts unavailable on this build</Text>;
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
