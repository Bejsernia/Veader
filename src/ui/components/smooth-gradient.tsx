import React from 'react';
import {
  Platform,
  StyleProp,
  UIManager,
  View,
  ViewStyle,
  processColor,
  requireNativeComponent,
} from 'react-native';

type Orientation = 'horizontal' | 'vertical';
type NativeGradientProps = {
  colors: number[];
  orientation: Orientation;
  pointerEvents?: 'none';
  style?: StyleProp<ViewStyle>;
};

let NativeGradient: React.ComponentType<NativeGradientProps> | null | undefined;
function getNativeGradient() {
  if (NativeGradient !== undefined) return NativeGradient;
  NativeGradient =
    Platform.OS === 'android' && UIManager.getViewManagerConfig?.('VeaderGradient')
      ? requireNativeComponent<NativeGradientProps>('VeaderGradient')
      : null;
  return NativeGradient;
}

export function withAlpha(hex: string, alpha: number): string {
  const match = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!match) return hex;
  const value = parseInt(match[1]!, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r},${g},${b},${clamped})`;
}

export function SmoothGradient({
  colors,
  orientation = 'horizontal',
  style,
}: {
  colors: string[];
  orientation?: Orientation;
  style?: StyleProp<ViewStyle>;
}) {
  const Component = getNativeGradient();
  if (Component && colors.length >= 2) {
    return (
      <Component
        pointerEvents="none"
        orientation={orientation}
        colors={colors.map((color) => Number(processColor(color) ?? 0))}
        style={style}
      />
    );
  }
  return <View pointerEvents="none" style={[style, { backgroundColor: colors[colors.length - 1] }]} />;
}
