import React, { useEffect } from 'react';
import { Gesture, GestureDetector, type GestureTouchEvent, type GestureStateManager } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming,
} from 'react-native-reanimated';
import { motionEasing } from '../../ui/motion';
import { useTheme } from '../../ui/theme';

function limit(size: number, scale: number) {
  'worklet';
  return (size * (scale - 1)) / 2;
}
function clamp(value: number, extent: number) {
  'worklet';
  return Math.min(extent, Math.max(-extent, value));
}

type Props = {
  width: number;
  height: number;
  active: boolean;
  zoomed: boolean;
  doubleTapZoom?: boolean;
  first: boolean;
  last: boolean;
  vertical: boolean;
  onTap: (x: number, y: number) => void;
  onEdge: (movement: number) => void;
  onZoomChange: (zoomed: boolean) => void;
  children: React.ReactNode;
};

export function ZoomablePage({
  width,
  height,
  active,
  zoomed,
  doubleTapZoom = true,
  first,
  last,
  vertical,
  onTap,
  onEdge,
  onZoomChange,
  children,
}: Props) {
  const { tokens, reducedMotion } = useTheme();
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const origin = useSharedValue({ x: 0, y: 0, scale: 1 });
  const panStart = useSharedValue({ x: 0, y: 0 });
  const duration = reducedMotion ? 0 : tokens.motion.fast;

  useEffect(() => {
    if (!active || !zoomed) {
      scale.value = 1;
      x.value = 0;
      y.value = 0;
    }
  }, [active, zoomed, scale, x, y]);

  const resetZoom = () => {
    'worklet';
    if (reducedMotion) {
      x.value = 0;
      y.value = 0;
      scale.value = 1;
      runOnJS(onZoomChange)(false);
      return;
    }
    const config = { duration, easing: motionEasing };
    x.value = withTiming(0, config);
    y.value = withTiming(0, config);
    scale.value = withTiming(1, config, finished => {
      if (finished) runOnJS(onZoomChange)(false);
    });
  };

  // The detector stays in viewport coordinates while the image transforms.
  const pinching = useSharedValue(false);
  const pinch = Gesture.Pinch()
    .enabled(active)
    .onStart((event) => {
      'worklet';
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(scale);
      pinching.value = true;
      origin.value = {
        x: (event.focalX - width / 2 - x.value) / scale.value,
        y: (event.focalY - height / 2 - y.value) / scale.value,
        scale: scale.value,
      };
      runOnJS(onZoomChange)(true);
    })
    .onUpdate((event) => {
      'worklet';
      const next = Math.max(1, Math.min(4, origin.value.scale * event.scale));
      scale.value = next;
      x.value = clamp(event.focalX - width / 2 - origin.value.x * next, limit(width, next));
      y.value = clamp(event.focalY - height / 2 - origin.value.y * next, limit(height, next));
    })
    .onFinalize(() => {
      'worklet';
      if (!pinching.value) return;
      pinching.value = false;
      if (scale.value < 1.04) resetZoom();
    });
  const rejectMultipleTouches = (event: GestureTouchEvent, manager: GestureStateManager) => {
    'worklet';
    if (event.numberOfTouches > 1) manager.fail();
  };
  const doubleTap = Gesture.Tap()
    .maxDuration(350)
    .maxDistance(10)
    .onTouchesDown(rejectMultipleTouches)
    .enabled(active && doubleTapZoom)
    .numberOfTaps(2)
    .maxDelay(160)
    .onEnd((event, success) => {
      'worklet';
      if (!success || pinching.value) return;
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(scale);
      if (scale.value >= 1.04) {
        resetZoom();
        return;
      }
      const nextX = clamp(width / 2 - event.x, limit(width, 2));
      const nextY = clamp(height / 2 - event.y, limit(height, 2));
      const config = { duration, easing: motionEasing };
      x.value = reducedMotion ? nextX : withTiming(nextX, config);
      y.value = reducedMotion ? nextY : withTiming(nextY, config);
      scale.value = reducedMotion ? 2 : withTiming(2, config);
      runOnJS(onZoomChange)(true);
    });
  const singleTap = Gesture.Tap()
    .maxDuration(350)
    .maxDistance(10)
    .onTouchesDown(rejectMultipleTouches)
    .enabled(active && !zoomed)
    .onEnd((event, success) => {
      'worklet';
      if (success && !pinching.value) runOnJS(onTap)(event.x, event.y);
    });
  const taps = doubleTapZoom ? Gesture.Exclusive(doubleTap, singleTap) : singleTap;
  const pan = Gesture.Pan()
    .enabled(active && zoomed)
    .maxPointers(1)
    .onStart(() => {
      'worklet';
      cancelAnimation(x);
      cancelAnimation(y);
      panStart.value = { x: x.value, y: y.value };
    })
    .onUpdate((event) => {
      'worklet';
      if (event.numberOfPointers !== 1) return;
      x.value = clamp(panStart.value.x + event.translationX, limit(width, scale.value));
      y.value = clamp(panStart.value.y + event.translationY, limit(height, scale.value));
    })
    .onEnd((event) => {
      'worklet';
      if (reducedMotion || event.numberOfPointers > 1) return;
      const dx = limit(width, scale.value),
        dy = limit(height, scale.value);
      x.value = withDecay({ velocity: event.velocityX, deceleration: 0.992, clamp: [-dx, dx] });
      y.value = withDecay({ velocity: event.velocityY, deceleration: 0.992, clamp: [-dy, dy] });
    });
  // At the first/last physical item Android may cancel the list's touch
  // stream before JS sees release. Recognize only the outward direction.
  const edge = Gesture.Pan()
    .enabled(active && !zoomed && (first || last))
    .maxPointers(1);
  const offset: number | [number, number] = first && last ? [-5, 5] : first ? 5 : -5;
  if (vertical) edge.activeOffsetY(offset).failOffsetX([-14, 14]);
  else edge.activeOffsetX(offset).failOffsetY([-14, 14]);
  edge.onEnd((event) => {
    'worklet';
    const movement = vertical ? event.translationY : event.translationX;
    const cross = vertical ? event.translationX : event.translationY;
    if (Math.abs(movement) >= 24 && Math.abs(movement) > Math.abs(cross) && (movement > 0 ? first : last))
      runOnJS(onEdge)(movement);
  });
  const transform = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));
  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, edge, taps)}>
      <Animated.View style={{ width, height, overflow: 'hidden' }}>
        <Animated.View style={[{ width, height, alignItems: 'center', justifyContent: 'center' }, transform]}>
          {children}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}
