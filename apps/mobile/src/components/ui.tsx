import { HelpPress as Pressable, help } from './Help';
import React, { type ReactNode, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
  type TextInputProps,
} from 'react-native';
import {
  Apple,
  Carrot,
  Wheat,
  Package,
  ArrowLeft,
  ChevronRight,
  Eye,
  EyeOff,
  MapPin,
  Navigation,
  RefreshCw,
  Sprout,
  Truck,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react-native';
import { c, font } from '../theme/palette';
import { apiRequest } from '../auth/client';
import { useFeed, useNav } from '../navigation';
import { pickupWindow, when, words } from '../domain/forms';
import type { Listing } from '../auth/client';
export { c, font };
export { ActionButton as Button } from './ActionButton';
export const s = StyleSheet.create({
  title: { color: c.ink, fontFamily: font.heavy, fontSize: 28, lineHeight: 35, letterSpacing: -1.15 },
  h: { color: c.ink, fontFamily: font.heavy, fontSize: 19, lineHeight: 25, letterSpacing: -0.55 },
  body: { color: c.muted, fontFamily: font.regular, fontSize: 15, lineHeight: 22 },
  label: { color: c.ink, fontFamily: font.bold, fontSize: 15, lineHeight: 21 },
  tiny: { color: c.muted, fontFamily: font.bold, fontSize: 12, lineHeight: 18 },
  kicker: {
    fontFamily: font.heavy,
    fontSize: 11,
    letterSpacing: 1.6,
    color: c.green,
    textTransform: 'uppercase',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  wrap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  grow: { flex: 1 },
  group: { gap: 9 },
  section: { gap: 15 },
  card: {
    backgroundColor: c.white,
    borderColor: c.line,
    borderWidth: 1,
    borderRadius: 14,
    shadowColor: '#1A3446',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
    padding: 16,
    gap: 13,
  },
  line: { borderBottomWidth: 1, borderColor: c.line },
  input: {
    flex: 1,
    color: c.ink,
    fontFamily: font.regular,
    fontSize: 16,
    paddingVertical: 12,
    minHeight: 52,
  },
  icon: {
    height: 44,
    width: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  hero: { backgroundColor: c.pine, padding: 20, borderRadius: 24, gap: 14 },
  err: { fontSize: 14, color: c.red, fontFamily: font.bold, lineHeight: 20 },
});
export function Round({
  label,
  icon: Icon,
  onPress,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      style={({ pressed }) => [s.icon, pressed && { backgroundColor: c.mint }]}
      onPress={onPress}
    >
      <Icon size={21} color={c.ink} />
    </Pressable>
  );
}
export function Link({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      title={label}
      disabled={disabled}
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'center', opacity: disabled ? 0.45 : 1 }}
    >
      <Text style={[s.label, { color: c.green, textAlign: 'center' }]}>{label}</Text>
    </Pressable>
  );
}
export function Brand({ dark = false }: { dark?: boolean }) {
  const { app } = useNav();
  const Icon = { farmer: Sprout, driver: Truck, admin: ShieldCheck }[app];
  const color = { farmer: c.pine, driver: '#91350D', admin: '#163552' }[app];
  const tint = { farmer: c.lime, driver: '#FFE0AF', admin: '#A5DEFF' }[app];
  return (
    <View style={s.row}>
      <View style={[s.icon, { borderWidth: 0, backgroundColor: dark ? '#244766' : color }]}>
        <Icon color={tint} size={26} />
      </View>
      <View>
        <Text
          style={[s.h, { fontSize: 19, lineHeight: 22, letterSpacing: -0.7, color: dark ? c.white : color }]}
        >
          ATPRO
        </Text>
        <Text style={[s.kicker, { color: dark ? tint : color, fontSize: 10 }]}>{app}</Text>
      </View>
    </View>
  );
}
type Feed = { data?: unknown; busy: boolean; error: string; refresh: () => void };
function AccountButton() {
  const { app, go, token } = useNav();
  const feed = useFeed(async () =>
    app === 'admin'
      ? null
      : apiRequest<{ review?: string; verified: boolean; hasApprovedVehicle: boolean }>(
          '/api/auth/identity',
          'GET',
          undefined,
          token,
        ),
  );
  const approved = feed.data?.verified || feed.data?.review === 'approved';
  return (
    <Round
      label={approved ? (feed.data?.verified ? 'Verified ' : 'Documents approved · ') + app : 'My account'}
      icon={approved ? (app === 'farmer' ? Sprout : Truck) : UserRound}
      onPress={() => go({ name: 'profile' })}
    />
  );
}
export function Page({
  title,
  subtitle,
  children,
  feed,
  root = false,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  feed?: Feed;
  root?: boolean;
  footer?: ReactNode;
}) {
  const { back, user, notice } = useNav();
  return (
    <KeyboardAvoidingView style={s.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View
        style={[
          s.between,
          {
            backgroundColor: c.white,
            borderBottomWidth: 1,
            borderBottomColor: c.line,
            paddingHorizontal: 20,
            paddingVertical: 10,
          },
        ]}
      >
        {root ? (
          <View style={s.row}>
            <AccountButton />
            <View>
              <Text style={s.kicker}>{user?.role}</Text>
              <Text numberOfLines={1} style={[s.label, { maxWidth: 185 }]}>
                {user?.name}
              </Text>
            </View>
          </View>
        ) : (
          <Round icon={ArrowLeft} label="Back" onPress={back} />
        )}
        {feed ? <Round label="Refresh" icon={RefreshCw} onPress={feed.refresh} /> : <Brand />}
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 15,
          paddingBottom: 32,
          gap: 15,
          width: '100%',
          maxWidth: 720,
          alignSelf: 'center',
        }}
        refreshControl={
          feed ? (
            <RefreshControl
              refreshing={!!feed.data && feed.busy}
              onRefresh={feed.refresh}
              tintColor={c.green}
            />
          ) : undefined
        }
      >
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={s.title}>
            {title}
          </Text>
          {subtitle ? <Text style={s.body}>{subtitle}</Text> : null}
        </View>
        {notice ? <Note message={notice} /> : null}
        {feed?.error ? <Note error message={feed.error} /> : null}
        {feed && !feed.data ? (
          feed.error ? (
            <Link label="Try again" onPress={feed.refresh} />
          ) : (
            <ActivityIndicator color={c.green} />
          )
        ) : (
          children
        )}
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  );
}
export function Note({ message, error = false }: { message?: string; error?: boolean }) {
  if (!message) return null;
  return (
    <View style={{ borderRadius: 14, padding: 14, backgroundColor: error ? '#FDECE5' : c.mint }}>
      <Text
        accessibilityRole={error ? 'alert' : undefined}
        style={error ? s.err : [s.body, { color: c.pine }]}
      >
        {message}
      </Text>
    </View>
  );
}
export function Field({
  label,
  error,
  secret,
  hint,
  ...props
}: TextInputProps & { label: string; error?: string; secret?: boolean; hint?: string }) {
  const [show, setShow] = useState(false);
  const Icon = show ? EyeOff : Eye;
  return (
    <View style={{ gap: 6, minWidth: 0 }}>
      <Text
        style={s.label}
        {...help(label, hint ?? props.placeholder ?? 'Enter ' + label.toLowerCase() + ' here.')}
      >
        {label}
      </Text>
      <View
        style={[
          s.row,
          {
            backgroundColor: c.white,
            paddingHorizontal: 14,
            borderColor: error ? c.red : '#C8D6CC',
            borderWidth: 1,
            borderRadius: 14,
          },
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          style={s.input}
          placeholderTextColor="#76867F"
          autoCorrect={false}
          autoCapitalize="none"
          secureTextEntry={secret && !show}
          {...props}
        />
        {secret ? (
          <Pressable
            accessibilityLabel={(show ? 'Hide ' : 'Show ') + label}
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => setShow(!show)}
          >
            <Icon size={21} color={c.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={s.err}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={s.tiny}>{hint}</Text>
      ) : null}
    </View>
  );
}
export function Choices<T extends string>({
  label,
  choices,
  format = words,
  value,
  onChange,
}: {
  label: string;
  choices: readonly T[];
  format?: (value: T) => string;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={s.group}>
      <Text style={s.label}>{label}</Text>
      <View style={s.wrap}>
        {choices.map((item) => (
          <Pressable
            key={item}
            title={format(item)}
            description={'Select ' + format(item) + ' for ' + label.toLowerCase() + '.'}
            accessibilityRole="radio"
            accessibilityState={{ checked: item === value }}
            onPress={() => onChange(item)}
            style={{
              backgroundColor: item === value ? c.pine : c.white,
              borderColor: item === value ? c.pine : c.line,
              borderWidth: 1,
              minHeight: 44,
              justifyContent: 'center',
              paddingHorizontal: 14,
              borderRadius: 22,
            }}
          >
            <Text style={[s.label, { fontSize: 14, color: item === value ? c.white : c.muted }]}>
              {format(item)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
export function statusTone(status: string) {
  if (['pending', 'proposed', 'pending_pickup', 'needs_shift'].includes(status))
    return {
      bg: '#FFF4DE',
      ink: '#85420E',
      line: '#E5C78B',
      label: status === 'pending' ? 'Pending' : words(status),
    };
  if (['assigned', 'accepted', 'booked'].includes(status))
    return {
      bg: '#EAF1FF',
      ink: '#214E94',
      line: '#AFC4EA',
      label: status === 'accepted' ? 'Booked' : words(status),
    };
  if (['in_transit', 'on the way', 'arrived', 'picked_up'].includes(status))
    return {
      bg: '#F1EAFA',
      ink: '#684098',
      line: '#D2BCEB',
      label: status === 'picked_up' ? 'Loaded' : words(status),
    };
  if (['delivered', 'completed'].includes(status))
    return { bg: '#E7F5E9', ink: '#17603B', line: '#ABD4B5', label: words(status) };
  if (['declined', 'cancelled', 'unavailable', 'expired', 'withdrawn'].includes(status))
    return { bg: '#FCECE8', ink: '#9A392B', line: '#E7BDB5', label: words(status) };
  return { bg: c.mint, ink: c.green, line: c.line, label: words(status) };
}
export function Badge({ status }: { status: string }) {
  const tone = statusTone(status);
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: tone.bg,
        paddingVertical: 5,
        paddingHorizontal: 10,
        borderRadius: 8,
      }}
    >
      <Text style={[s.tiny, { color: tone.ink }]} {...help(tone.label, 'Current status of this request.')}>
        {tone.label}
      </Text>
    </View>
  );
}
export function Pair({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.between}>
      <Text
        style={[s.body, { flexShrink: 1 }]}
        {...help(label, label + ' for this record is ' + value + '.')}
      >
        {label}
      </Text>
      <Text style={[s.label, { flexShrink: 1, textAlign: 'right' }]}>{value}</Text>
    </View>
  );
}
export function Journey({ from, to }: { from: string; to: string }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={s.row}>
        <MapPin size={17} color={c.green} />
        <Text style={[s.label, s.grow]}>{from}</Text>
      </View>
      <View style={s.row}>
        <Navigation size={17} color={c.rust} />
        <Text style={[s.label, s.grow]}>{to}</Text>
      </View>
    </View>
  );
}
export function LoadCard({
  item,
  onPress,
  children,
  displayStatus,
  compact = false,
}: {
  item: Listing;
  displayStatus?: string;
  compact?: boolean;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const Icon = { fruit: Apple, vegetable: Carrot, grain: Wheat, other: Package }[item.category] ?? Package;
  const status = displayStatus ?? item.status;
  const content = (
    <View
      style={[
        s.card,
        { borderLeftColor: statusTone(status).line, borderLeftWidth: 4, padding: 16, gap: compact ? 10 : 13 },
      ]}
    >
      <View style={s.between}>
        <View style={[s.icon, { backgroundColor: c.sand, borderWidth: 0, borderRadius: 12 }]}>
          <Icon size={23} color={c.rust} />
        </View>
        <View style={s.grow}>
          <Text style={s.h}>{item.productName}</Text>
          <Text style={s.tiny}>
            {item.quantityKg} kg · {words(item.handling)}
          </Text>
        </View>
        <Badge status={status} />
      </View>
      {!compact ? (
        <Text style={s.tiny}>
          {words(item.category)} · {item.maxTransitHours} h max transit
          {item.odor && item.odor !== 'neutral' ? ' · ' + words(item.odor) : ''}
          {item.deliverBy ? ' · Market by ' + when(item.deliverBy).slice(-5) : ''}
        </Text>
      ) : null}
      {item.farmerVerified != null ? (
        <View style={s.row}>
          {item.farmerVerified ? <Sprout color={c.green} size={18} /> : null}
          <Text style={[s.tiny, { color: item.farmerVerified ? c.green : c.rust }]}>
            {item.farmerVerified ? 'Verified farmer' : 'Unverified farmer'}
          </Text>
        </View>
      ) : null}
      {item.farmerName ? <Text style={s.label}>Farmer · {item.farmerName}</Text> : null}
      <Journey from={item.pickupName || 'Private pickup'} to={item.marketName} />
      <View style={s.line} />
      <View style={s.between}>
        <Text style={[s.body, s.grow, { fontSize: 14 }]}>{pickupWindow(item)} NPT</Text>
        {onPress ? <ChevronRight color={c.green} size={19} /> : null}
      </View>
      {children}
    </View>
  );
  return onPress ? (
    <Pressable
      title={item.productName}
      description={
        'View this ' + item.quantityKg + ' kg pickup for ' + item.marketName + ' and its available actions.'
      }
      accessibilityRole="button"
      onPress={onPress}
    >
      {content}
    </Pressable>
  ) : (
    content
  );
}
export function confirmAction(
  title: string,
  body: string,
  action: string,
  fn: () => void,
  destructive = false,
) {
  Alert.alert(title, body, [
    { text: 'Go back', style: 'cancel' },
    { text: action, style: destructive ? 'destructive' : 'default', onPress: fn },
  ]);
}
