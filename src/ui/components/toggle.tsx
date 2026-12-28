import React, { useEffect } from 'react';
import { Switch, SwitchProps, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { controlTrack } from './control-track';
import { motionEasing } from '../motion';
import { useTheme } from '../theme';

// Leave dragging, cancellation and screen-reader interaction to the native switch.
// The track and thumb are purely visual and share one animation clock.
export function Toggle({ accent, ...props }: SwitchProps & { accessibilityLabel: string; accent?: boolean }) {
  const { tokens, reducedMotion, isDark } = useTheme();
  const value = props.value ? 1 : 0;
  const progress = useSharedValue(value);
  useEffect(() => {
    progress.value = reducedMotion
      ? value
      : withTiming(value, { duration: tokens.motion.normal, easing: motionEasing });
  }, [value, reducedMotion, progress, tokens.motion.normal]);
  const off = isDark ? '#555459' : '#C4C5CC';
  const on = accent ? tokens.colors.accent : tokens.colors.primary;
  const track = useAnimatedStyle(() => ({ opacity: progress.value }));
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: 20 * progress.value }] }));
  return (
    <View
      style={{
        width: 52,
        height: 48,
        justifyContent: 'center',
        alignItems: 'center',
        opacity: props.disabled ? 0.45 : 1,
      }}
    >
      <View
        pointerEvents="none"
        style={[controlTrack.rail, { position: 'absolute', width: 50, padding: 4, backgroundColor: off }]}
      >
        <Animated.View
          style={[controlTrack.rail, { position: 'absolute', width: 50, backgroundColor: on }, track]}
        />
        <Animated.View style={[controlTrack.thumb, thumb]} />
      </View>
      <Switch {...props} hitSlop={8} style={{ opacity: 0.01 }} />
    </View>
  );
}
