import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ActivityIndicator, StyleProp, Text, TextStyle, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { PressableScale } from './pressable-scale';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
  labelStyle,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
}) {
  const { tokens } = useTheme();
  const isDisabled = disabled || loading;
  const backgroundColor =
    variant === 'primary'
      ? tokens.colors.primary
      : variant === 'danger'
        ? tokens.colors.dangerContainer
        : variant === 'accent' ? tokens.colors.accentSurface
        : variant === 'secondary'
          ? tokens.colors.selectedContainer
          : 'transparent';
  const foreground =
    variant === 'primary'
      ? tokens.colors.onPrimary
      : variant === 'danger'
        ? tokens.colors.danger
        : variant === 'accent' ? tokens.colors.accentText : tokens.colors.primary;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={[
        {
          minHeight: 48,
          minWidth: 48,
          paddingHorizontal: tokens.spacing.lg,
          paddingVertical: tokens.spacing.md,
          borderRadius: tokens.radius.pill,
          backgroundColor,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: tokens.spacing.sm,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : icon ? (
        <Ionicons name={icon} size={19} color={foreground} />
      ) : null}
      <View style={{ minWidth: 0, flexShrink: 1 }}>
        <Text
          numberOfLines={2}
          style={[{ color: foreground, ...tokens.typography.label, textAlign: 'center' }, labelStyle]}
        >
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}
