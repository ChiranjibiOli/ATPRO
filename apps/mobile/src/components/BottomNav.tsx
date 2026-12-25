import React from 'react';
import { Keyboard, Pressable, View, Text } from 'react-native';
import {
  House,
  Settings,
  CirclePlus,
  Bell,
  UserRound,
  Route,
  Inbox,
  MapPinned,
  ContactRound,
  type LucideIcon,
} from 'lucide-react-native';
import { type Screen, useNav } from '../navigation';
import { c, s } from './ui';
type Tab = [Screen, string, LucideIcon];
const tabs: Record<'farmer' | 'driver' | 'admin', Tab[]> = {
  farmer: [
    [{ name: 'form' }, 'New', CirclePlus],
    [{ name: 'events' }, 'Alerts', Bell],
  ],
  driver: [
    [{ name: 'offers' }, 'Inbox', Inbox],
    [{ name: 'trips' }, 'Trips', Route],
    [{ name: 'events' }, 'Alerts', Bell],
  ],
  admin: [
    [{ name: 'rides' }, 'Live', MapPinned],
    [{ name: 'reviews' }, 'Reviews', ContactRound],
  ],
};
export function BottomNav({ select }: { select: (target: Screen) => void }) {
  const { app, page } = useNav();
  const [hidden, hide] = React.useState(false);
  React.useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => hide(true));
    const close = Keyboard.addListener('keyboardDidHide', () => hide(false));
    return () => {
      show.remove();
      close.remove();
    };
  }, []);
  if (hidden) return null;
  const items: Tab[] = [
    [{ name: 'dashboard' }, 'Home', House],
    ...tabs[app],
    app === 'admin'
      ? [{ name: 'settings' }, 'Settings', Settings]
      : [{ name: 'profile' }, 'Profile', UserRound],
  ];
  const current =
    app === 'admin' && ['users', 'member', 'activity', 'record', 'profile', 'resetDemo'].includes(page.name)
      ? 'settings'
      : page.name === 'detail' && page.source === 'events'
        ? 'events'
        : page.name === 'ride' || page.name === 'pool' || page.name === 'plan'
          ? 'trips'
          : page.name === 'monitor'
            ? 'rides'
            : page.name === 'invitation'
              ? 'offers'
              : page.name === 'pickup' || page.name === 'detail'
                ? 'dashboard'
                : page.name;
  return (
    <View
      style={{
        flexDirection: 'row',
        marginHorizontal: 12,
        marginTop: 3,
        marginBottom: 8,
        padding: 5,
        borderRadius: 32,
        backgroundColor: c.white,
        elevation: 6,
        shadowColor: c.ink,
        shadowOpacity: 0.12,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 3 },
      }}
    >
      {items.map(([target, label, Icon]) => {
        const selected = target.name === current;
        const color = selected ? c.white : c.muted;
        return (
          <Pressable
            key={label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => select(target)}
            style={({ pressed }) => ({
              flex: 1,
              backgroundColor: selected ? (app === 'admin' ? c.blue : c.pine) : pressed ? c.mint : c.white,
              alignItems: 'center',
              paddingVertical: 7,
              borderRadius: 27,
              gap: 2,
            })}
          >
            <Icon color={color} size={21} />
            <Text style={[s.tiny, { color, fontSize: 11, lineHeight: 15 }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
