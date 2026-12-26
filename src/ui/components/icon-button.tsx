import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { readerAppearance, useTheme } from '../theme';
import { PressableScale } from './pressable-scale';

export function IconButton({
  name,
  label,
  onPress,
  style,
  color,
  dark = false,
  disabled,
}: {
  name: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  color?: string;
  dark?: boolean;
  disabled?: boolean;
}) {
  const { tokens } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      disabled={disabled}
      accessibilityState={{ disabled: Boolean(disabled) }}
      android_ripple={{ color: `${tokens.colors.primary}30`, borderless: true }}
      style={[
        { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
        style,
      ]}
      onPress={onPress}
    >
      <Ionicons
        name={name}
        size={22}
        color={color ?? (dark ? readerAppearance.dark.text : tokens.colors.text)}
      />
    </PressableScale>
  );
}
