import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring,
} from 'react-native-reanimated';
import { spreadLayout } from '../../reader/spread-layout';
import { SmoothGradient, withAlpha } from '../../ui/components/smooth-gradient';
import { lightImpact, selectionTick } from '../../ui/haptics';
import { useTheme } from '../../ui/theme';

const SNAP_SPRING = { damping: 22, stiffness: 380, mass: 0.55 };

type Props = {
  layout: ReturnType<typeof spreadLayout>;
  page: number;
  count: number;
  double: boolean;
  color: string;
  surfaceColor?: string;
  dragging: React.MutableRefObject<boolean>;
  preview: (page?: number) => void;
  seek: (page: number) => void;
};

export function PageRuler({
  layout,
  page,
  count,
  double,
  color,
  surfaceColor,
  dragging,
  preview,
  seek,
}: Props) {
  const { tokens, isDark, reducedMotion } = useTheme();
  const fadeBg = surfaceColor ?? (isDark ? '#16161B' : '#FFFFFF');
  const step = double ? 22 : 16;
  const maxGroup = Math.max(0, layout.groupCount - 1);
  const origin = layout.toGroup(page);
  const isLtr = layout.firstPage(0) === 0;
  const [windowCenter, setWindowCenter] = React.useState(origin);
  const dragGroup = useSharedValue(origin);
  const activeDrag = useSharedValue(false);
  const coasting = useSharedValue(false);
  const lastX = useSharedValue(0);
  const lastTick = useSharedValue(origin);
  const finishedRef = React.useRef(false);

  React.useEffect(() => {
    if (!dragging.current && !coasting.value) {
      dragGroup.value = origin;
      lastTick.value = origin;
      setWindowCenter(origin);
    }
  }, [origin, dragGroup, lastTick, coasting, dragging]);

  React.useEffect(() => () => {
    cancelAnimation(dragGroup);
    coasting.value = false;
    dragging.current = false;
  }, [coasting, dragGroup, dragging]);

  const setDragging = React.useCallback((value: boolean) => {
    dragging.current = value;
    if (value) finishedRef.current = false;
  }, [dragging]);

  const onTick = React.useCallback((rounded: number) => {
    setWindowCenter(rounded);
    preview(layout.firstPage(rounded));
    const logical = isLtr ? rounded : layout.groupCount - 1 - rounded;
    if (logical === 0 || logical === layout.groupCount - 1 || logical % 5 === 0) {
      lightImpact();
    } else {
      selectionTick();
    }
  }, [isLtr, layout, preview]);

  const finish = React.useCallback((commit: boolean, targetGroup: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    dragging.current = false;
    preview();
    if (commit && targetGroup !== origin) {
      seek(layout.firstPage(targetGroup));
    } else {
      dragGroup.value = origin;
      lastTick.value = origin;
      setWindowCenter(origin);
    }
  }, [dragGroup, dragging, lastTick, layout, origin, preview, seek]);

  useAnimatedReaction(
    () => Math.round(dragGroup.value),
    (rounded) => {
      if (coasting.value && rounded !== lastTick.value) {
        const clamped = Math.min(maxGroup, Math.max(0, rounded));
        lastTick.value = clamped;
        runOnJS(onTick)(clamped);
      }
    },
    [maxGroup, onTick],
  );

  const snapAndCommit = (value: number) => {
    'worklet';
    const target = Math.min(maxGroup, Math.max(0, Math.round(value)));
    if (target !== lastTick.value) {
      lastTick.value = target;
      runOnJS(onTick)(target);
    }
    dragGroup.value = withSpring(target, SNAP_SPRING, (done) => {
      'worklet';
      if (done) {
        coasting.value = false;
        runOnJS(finish)(true, target);
      }
    });
  };

  const pan = Gesture.Pan()
    .enabled(layout.groupCount > 1)
    .maxPointers(1)
    .onStart((event) => {
      'worklet';
      cancelAnimation(dragGroup);
      const wasMoving = coasting.value;
      activeDrag.value = true;
      coasting.value = false;
      if (!wasMoving) {
        dragGroup.value = origin;
        lastTick.value = origin;
      }
      lastX.value = event.translationX;
      runOnJS(setDragging)(true);
    })
    .onUpdate((event) => {
      'worklet';
      if (!activeDrag.value) return;
      const dx = lastX.value - event.translationX;
      const speed = Math.abs(event.velocityX) / 1000;
      const gain = Math.min(4, Math.max(1, speed * 1.6));
      const next = Math.min(maxGroup, Math.max(0, dragGroup.value + (dx * gain) / step));
      lastX.value = event.translationX;
      dragGroup.value = next;
      const rounded = Math.round(next);
      if (rounded !== lastTick.value) {
        lastTick.value = rounded;
        runOnJS(onTick)(rounded);
      }
    })
    .onEnd((event, success) => {
      'worklet';
      if (!activeDrag.value) return;
      activeDrag.value = false;
      if (!success) {
        cancelAnimation(dragGroup);
        coasting.value = false;
        dragGroup.value = origin;
        lastTick.value = origin;
        runOnJS(finish)(false, origin);
        return;
      }
      if (reducedMotion) {
        const target = Math.min(maxGroup, Math.max(0, Math.round(dragGroup.value)));
        coasting.value = false;
        runOnJS(finish)(true, target);
        return;
      }
      const velocityX = event.velocityX ?? 0;
      if (Math.abs(velocityX) > 120) {
        const speed = Math.abs(velocityX) / 1000;
        const gain = Math.min(4, Math.max(1, speed * 1.6));
        coasting.value = true;
        dragGroup.value = withDecay(
          {
            velocity: (-velocityX / step) * gain,
            deceleration: 0.993,
            clamp: [0, maxGroup],
          },
          (done) => {
            'worklet';
            if (done) snapAndCommit(dragGroup.value);
          },
        );
      } else {
        coasting.value = true;
        snapAndCommit(dragGroup.value);
      }
    })
    .onFinalize((_event, success) => {
      'worklet';
      if (!activeDrag.value) return;
      activeDrag.value = false;
      cancelAnimation(dragGroup);
      coasting.value = false;
      dragGroup.value = origin;
      lastTick.value = origin;
      if (!success) runOnJS(finish)(false, origin);
    });

  const stripStyle = useAnimatedStyle(() => {
    const raw = dragGroup.value;
    let visual = raw;
    if (activeDrag.value) {
      const nearest = Math.round(raw);
      const frac = raw - nearest;
      const sign = frac < 0 ? -1 : 1;
      visual = nearest + sign * (Math.pow(Math.min(1, Math.abs(frac) * 2), 1.32) / 2);
    }
    return {
      transform: [{ translateX: (windowCenter - visual) * step }],
    };
  });

  const currentNow = layout.firstPage(windowCenter) + 1;
  const halfSpan = 20;
  const visibleGroups = Array.from({ length: halfSpan * 2 + 1 }, (_, i) => windowCenter + i - halfSpan);
  const majorInactive = isDark ? 'rgba(255,255,255,0.52)' : 'rgba(29,28,34,0.44)';
  const mediumInactive = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(29,28,34,0.24)';
  const shortColor = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(29,28,34,0.14)';

  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="阅读进度"
        accessibilityValue={{ min: 1, max: count, now: currentNow }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          const sign = isLtr ? 1 : -1;
          const group = origin + (nativeEvent.actionName === 'increment' ? sign : -sign);
          if (group >= 0 && group < layout.groupCount) seek(layout.firstPage(group));
        }}
        style={{ height: 54, overflow: 'hidden', justifyContent: 'center' }}
      >
        <View style={{ height: 28, marginHorizontal: 4, position: 'relative', overflow: 'hidden' }}>
          <Animated.View style={[StyleSheet.absoluteFill, stripStyle]}>
            {visibleGroups.map((group) => {
              if (group < 0 || group >= layout.groupCount) return null;
              const logical = isLtr ? group : maxGroup - group;
              const isMajor = logical === 0 || logical === maxGroup || logical % 5 === 0;
              const active = group === windowCenter;
              return (
                <React.Fragment key={group}>
                  <View
                    style={{
                      position: 'absolute',
                      left: '50%',
                      bottom: 0,
                      width: isMajor ? 2 : 1.5,
                      height: isMajor ? 20 : 12,
                      borderRadius: isMajor ? 1 : 0.75,
                      backgroundColor: active
                        ? tokens.colors.accent
                        : isMajor
                          ? majorInactive
                          : mediumInactive,
                      transform: [{ translateX: (group - windowCenter) * step - (isMajor ? 1 : 0.75) }],
                    }}
                  />
                  {group < maxGroup && (
                    <View
                      style={{
                        position: 'absolute',
                        left: '50%',
                        bottom: 0,
                        width: 1,
                        height: 7,
                        borderRadius: 0.5,
                        backgroundColor: shortColor,
                        transform: [{ translateX: (group - windowCenter + 0.5) * step - 0.5 }],
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </Animated.View>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              alignSelf: 'center',
              top: 0,
              width: 4,
              height: 4,
              borderRadius: 2,
              backgroundColor: tokens.colors.accent,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              alignSelf: 'center',
              top: 5,
              bottom: 0,
              width: 2.5,
              borderRadius: 2,
              backgroundColor: tokens.colors.accent,
            }}
          />
        </View>
        <View style={{ height: 18, marginTop: 5, marginHorizontal: 4, position: 'relative' }}>
          <Animated.View style={[StyleSheet.absoluteFill, stripStyle]}>
            {visibleGroups.map((group) => {
              if (group < 0 || group >= layout.groupCount) return null;
              const logical = isLtr ? group : maxGroup - group;
              const isFirst = logical === 0;
              const isLast = logical === maxGroup;
              const showLabel =
                layout.groupCount <= 6 ||
                isFirst ||
                isLast ||
                (logical % 5 === 0 && maxGroup - logical >= (double ? 3 : 4));
              if (!showLabel) return null;
              const first = layout.firstPage(group) + 1;
              const dist = Math.abs(group - windowCenter);
              const opacity = Math.max(0.18, 1 - dist * 0.08);
              return (
                <Text
                  key={group}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.3}
                  style={{
                    position: 'absolute',
                    left: '50%',
                    width: 48,
                    textAlign: 'center',
                    transform: [{ translateX: (group - windowCenter) * step - 24 }],
                    fontVariant: ['tabular-nums'],
                    fontWeight: group === windowCenter ? '700' : '500',
                    fontSize: 11,
                    opacity,
                    color: group === windowCenter ? tokens.colors.accentText : color,
                  }}
                >
                  {layout.pages(group).length === 1 ? first : first + '–' + (first + 1)}
                </Text>
              );
            })}
          </Animated.View>
        </View>
        <SmoothGradient
          orientation="horizontal"
          colors={[fadeBg, withAlpha(fadeBg, 0)]}
          style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 44 }}
        />
        <SmoothGradient
          orientation="horizontal"
          colors={[withAlpha(fadeBg, 0), fadeBg]}
          style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 44 }}
        />
      </View>
    </GestureDetector>
  );
}
