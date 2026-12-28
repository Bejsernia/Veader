import Ionicons from '@expo/vector-icons/Ionicons';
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
  size = 22,
  disabled,
}: {
  name: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  color?: string;
  dark?: boolean;
  size?: number;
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
      style={[
        { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
        style,
      ]}
      onPress={onPress}
    >
      <Ionicons
        name={name}
        size={size}
        color={color ?? (dark ? readerAppearance.dark.text : tokens.colors.text)}
      />
    </PressableScale>
  );
}
