import React from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { motionEasing, motionSpring } from '../motion';
import { useTheme } from '../theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  scale?: number;
  cover?: boolean;
};

// A single native target owns both the accessible content and its visual bounds.
export function PressableScale({
  scale = 0.975,
  cover = false,
  onPressIn,
  onPressOut,
  style,
  disabled,
  children,
  ...props
}: Props) {
  const { tokens, reducedMotion } = useTheme();
  const progress = useSharedValue(0);
  const feedback = useAnimatedStyle(() => ({
    // Avoid a second full-area fade over the image during cover presses.
    opacity: disabled ? 0.48 : 1 - progress.value * (cover ? 0 : 0.08),
    transform: [{ scale: reducedMotion ? 1 : 1 - progress.value * (1 - scale) }],
  }));
  const animate = (down: boolean) => {
    const value = down ? 1 : 0;
    progress.value = reducedMotion
      ? value
      : down
        ? withTiming(value, {
            duration: cover ? tokens.motion.cover : tokens.motion.press,
            easing: motionEasing,
          })
        : withSpring(value, motionSpring);
  };
  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      style={[style, feedback]}
      onPressIn={(event) => {
        animate(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        animate(false);
        onPressOut?.(event);
      }}
    >
      {children}
    </AnimatedPressable>
  );
}
