import React, { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { motionEasing, motionSpring } from '../motion';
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

/** Persistent-stack overlay with spring entrance and left-edge interactive swipe-back. */
export function OverlayScreen({
  children,
  onBack,
  swipeEnabled = true,
}: {
  children: React.ReactNode;
  onBack: () => void;
  swipeEnabled?: boolean;
}) {
  const { tokens, reducedMotion } = useTheme();
  const { width } = useWindowDimensions();
  const safeWidth = Math.max(1, width);
  const startOffset = reducedMotion ? 0 : Math.min(safeWidth * 0.22, 96);
  const translateX = useSharedValue(startOffset);
  const opacity = useSharedValue(reducedMotion ? 1 : 0.9);

  useEffect(() => {
    if (reducedMotion) {
      translateX.value = 0;
      opacity.value = 1;
      return;
    }
    translateX.value = withSpring(0, motionSpring);
    opacity.value = withTiming(1, { duration: tokens.motion.reveal, easing: motionEasing });
  }, [opacity, reducedMotion, tokens.motion.reveal, translateX]);

  const swipe = Gesture.Pan()
    .enabled(swipeEnabled)
    .hitSlop({ left: 0, width: 28 })
    .activeOffsetX(14)
    .failOffsetY([-18, 18])
    .onUpdate((event) => {
      'worklet';
      translateX.value = Math.max(0, event.translationX);
    })
    .onEnd((event) => {
      'worklet';
      const shouldPop = event.translationX > safeWidth * 0.28 || event.velocityX > 650;
      if (shouldPop) {
        if (reducedMotion) {
          runOnJS(onBack)();
          return;
        }
        translateX.value = withTiming(
          safeWidth,
          { duration: tokens.motion.fast, easing: motionEasing },
          (finished) => {
            if (finished) runOnJS(onBack)();
          },
        );
      } else {
        translateX.value = reducedMotion ? 0 : withSpring(0, motionSpring);
      }
    });

  const layerStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: translateX.value }],
    borderRadius: translateX.value > 0.5 ? Math.min(18, translateX.value * 0.16) : 0,
    overflow: translateX.value > 0.5 ? 'hidden' : 'visible',
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, 1 - translateX.value / safeWidth)) * 0.34,
  }));

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 10 }]}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }, backdropStyle]}
      />
      <GestureDetector gesture={swipe}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tokens.colors.background },
            layerStyle,
          ]}
        >
          {children}
        </Animated.View>
      </GestureDetector>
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
      position.value = reducedMotion ? index : withSpring(index, motionSpring);
  }, [position, index, reducedMotion]);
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
