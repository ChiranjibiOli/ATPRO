import { HelpPress as Pressable } from './Help';
import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { c, font } from '../theme/palette';

export function ActionButton({
  label,
  description,
  onPress,
  icon: Icon,
  variant = 'primary',
  disabled = false,
  busy = false,
}: {
  label: string;
  description?: string;
  onPress: () => void;
  icon?: LucideIcon;
  variant?: 'primary' | 'secondary' | 'danger' | 'lime';
  disabled?: boolean;
  busy?: boolean;
}) {
  const color = variant === 'primary' ? c.white : variant === 'danger' ? c.red : c.pine;
  const backgroundColor = variant === 'primary' ? c.green : variant === 'lime' ? c.lime : c.white;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      description={description}
      accessibilityState={{ busy, disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: disabled || busy ? 0.55 : pressed ? 0.8 : 1,
        backgroundColor,
        borderRadius: 14,
        borderColor: variant === 'secondary' || variant === 'danger' ? c.line : backgroundColor,
        borderWidth: 1,
        paddingHorizontal: 18,
        minHeight: 50,
        justifyContent: 'center',
      })}
    >
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? <ActivityIndicator color={color} /> : null}
        <Text style={{ fontFamily: font.heavy, fontSize: 16, color, textAlign: 'center', flexShrink: 1 }}>
          {label}
        </Text>
        {Icon && !busy ? <Icon color={color} size={20} /> : null}
      </View>
    </Pressable>
  );
}
