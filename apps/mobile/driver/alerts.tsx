import React, { useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { Platform, Text, View } from 'react-native';
import { Bell } from 'lucide-react-native';
import { useNav, useTask } from '../src/navigation';
import { Button, Note, s } from '../src/components/ui';
import { registerAlerts } from './api';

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
  const { go, page } = useNav();
  const current = React.useRef({ go, page });
  current.current = { go, page };
  useEffect(() => {
    if (!push) return;
    const open = (res: import('expo-notifications').NotificationResponse | null) => {
      if (res?.notification.request.content.data?.screen !== 'offers') return;
      push.clearLastNotificationResponse();
      if (current.current.page.name !== 'offers') current.current.go({ name: 'offers' });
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
