import { HelpPress as Pressable } from './Help';
import React from 'react';
import { AccessibilityInfo, Animated, Keyboard, Platform, View, Text } from 'react-native';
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
      : page.name==='messages'||page.name==='chat'||(page.name === 'detail' && page.source === 'events')
        ? 'events'
        : page.name === 'ride' || page.name === 'pool' || page.name === 'plan'
          ? 'trips'
          : page.name === 'monitor'
            ? 'rides'
            : page.name === 'invitation'
              ? 'offers'
              : page.name === 'pickup' || page.name === 'choose' || page.name === 'detail'
                ? 'dashboard'
                : page.name;
  const index = Math.max(
    0,
    items.findIndex(([item]) => item.name === current),
  );
  const [width, measure] = React.useState(0);
  const [hover, setHover] = React.useState('');
  const [reduced, setReduced] = React.useState(true);
  const motion = React.useRef(new Animated.Value(0)).current;
  const step = width / items.length;
  React.useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (active) setReduced(v);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      sub?.remove();
    };
  }, []);
  React.useEffect(() => {
    const toValue = step * index;
    if (reduced) {
      motion.setValue(toValue);
      return;
    }
    const shift = Animated.spring(motion, {
      toValue,
      damping: 24,
      stiffness: 280,
      mass: 0.8,
      useNativeDriver: Platform.OS !== 'web',
    });
    shift.start();
    return () => shift.stop();
  }, [index, step, reduced, motion]);
  if (hidden) return null;
  return (
    <View
      onLayout={(e) => measure(Math.max(0, e.nativeEvent.layout.width - 12))}
      style={{
        borderWidth: 1,
        borderColor: c.line,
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
      {step > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 5,
            top: 5,
            bottom: 5,
            width: step,
            borderRadius: 26,
            backgroundColor: app === 'admin' ? '#DFEEFD' : c.mint,
            transform: [{ translateX: motion }],
          }}
        />
      ) : null}
      {items.map(([target, label, Icon]) => {
        const selected = items[index][0].name === target.name;
        const color = selected ? (app === 'admin' ? c.blue : c.pine) : c.muted;
        return (
          <Pressable
            key={label}
            title={label}
            onHoverIn={() => setHover(label)}
            onHoverOut={() => setHover('')}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => select(target)}
            style={({ pressed }) => ({
              flex: 1,
              backgroundColor: pressed || (!selected && hover === label) ? '#EAF2EF' : 'transparent',
              transform: [{ scale: pressed && !reduced ? 0.94 : 1 }],
              alignItems: 'center',
              paddingVertical: 7,
              borderRadius: 27,
              gap: 2,
            })}
          >
            <Icon color={color} strokeWidth={selected ? 2.5 : 1.8} size={21} />
            <Text style={[s.tiny, { color, fontSize: 11, lineHeight: 15 }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
