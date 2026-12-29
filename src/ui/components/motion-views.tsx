import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { motionEasing } from '../motion';
import { useTheme } from '../theme';

export function PageTransition({
  kind,
  children,
}: {
  kind: 'tab' | 'enter' | 'back';
  children: React.ReactNode;
}) {
  const { tokens, reducedMotion } = useTheme();
  const distance = kind === 'back' ? -5 : 8;
  const duration = kind === 'back' ? tokens.motion.normal : tokens.motion.navigation;
  const progress = useSharedValue(reducedMotion || kind === 'tab' ? 1 : 0);
  useEffect(() => {
    progress.value = reducedMotion || kind === 'tab' ? 1 : withTiming(1, { duration, easing: motionEasing });
  }, [progress, reducedMotion, duration, kind]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.9 + progress.value * 0.1,
    transform: [{ translateX: distance * (1 - progress.value) }],
  }));
  // The selection indicator already animates the tab change. Fading the
  // entire screen also fades its thumbnails and exposes the background.
  if (kind === 'tab' || reducedMotion) return <>{children}</>;
  return (
    <View style={{ flex: 1, backgroundColor: tokens.colors.background }}>
      <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>
    </View>
  );
}

// Measure the actual track so rotation, insets and large screens stay aligned.
export function SelectionTrack({
  index,
  count,
  tab = false,
  color,
}: {
  index: number;
  count: number;
  tab?: boolean;
  color?: string;
}) {
  const { tokens, reducedMotion } = useTheme();
  const [width, setWidth] = useState(0);
  const position = useSharedValue(Math.max(0, index));
  useEffect(() => {
    if (index >= 0)
      position.value = reducedMotion
        ? index
        : withTiming(index, { duration: tokens.motion.normal, easing: motionEasing });
  }, [position, index, reducedMotion, tokens.motion.normal]);
  const cell = width / Math.max(1, count);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: cell * position.value }] }));
  const inset = tab ? 0 : 4;
  return (
    <View
      pointerEvents="none"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ position: 'absolute', left: inset, right: inset, top: tab ? 8 : inset, bottom: inset }}
    >
      {index >= 0 && width > 0 && (
        <Animated.View style={[{ width: cell, height: tab ? 30 : '100%', alignItems: 'center' }, style]}>
          <View
            style={{
              flex: 1,
              width: tab ? 54 : '100%',
              borderRadius: tab ? tokens.radius.pill : 10,
              backgroundColor: color ?? tokens.colors.selectedContainer,
            }}
          />
        </Animated.View>
      )}
    </View>
  );
}
