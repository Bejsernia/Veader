import React from 'react';
import { Text, View } from 'react-native';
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

const SNAP_SPRING = { damping: 20, stiffness: 420, mass: 0.5 };
const HALF_SPAN = 26;
const LABEL_WIDTH = 48;
const LABEL_HALF = LABEL_WIDTH / 2;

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
  const step = double ? 14 : 10;
  const maxGroup = Math.max(0, layout.groupCount - 1);
  const origin = layout.toGroup(page);
  const isLtr = layout.firstPage(0) === 0;
  const enabled = layout.groupCount > 1;
  const [windowCenter, setWindowCenter] = React.useState(origin);

  const originSv = useSharedValue(origin);
  const maxGroupSv = useSharedValue(maxGroup);
  const reducedMotionSv = useSharedValue(reducedMotion);
  const dragGroup = useSharedValue(origin);
  const activeDrag = useSharedValue(false);
  const coasting = useSharedValue(false);
  const gestureId = useSharedValue(0);
  const lastX = useSharedValue(0);
  const lastMoveTime = useSharedValue(0);
  const lastTick = useSharedValue(origin);
  const finishedRef = React.useRef(false);
  const lastHapticRef = React.useRef(0);

  React.useEffect(() => {
    originSv.value = origin;
    maxGroupSv.value = maxGroup;
    reducedMotionSv.value = reducedMotion;
  }, [origin, maxGroup, reducedMotion, originSv, maxGroupSv, reducedMotionSv]);

  React.useEffect(() => {
    if (!dragging.current && !coasting.value) {
      dragGroup.value = origin;
      lastTick.value = origin;
      setWindowCenter(origin);
    }
  }, [origin, dragGroup, lastTick, coasting, dragging]);

  React.useEffect(() => () => {
    gestureId.value += 1;
    cancelAnimation(dragGroup);
    coasting.value = false;
    dragging.current = false;
  }, [coasting, dragGroup, dragging, gestureId]);

  const setDragging = React.useCallback((value: boolean) => {
    dragging.current = value;
    if (value) {
      finishedRef.current = false;
      lastHapticRef.current = 0;
    }
  }, [dragging]);

  const onTick = React.useCallback((rounded: number) => {
    setWindowCenter(rounded);
    preview(layout.firstPage(rounded));
    const logical = isLtr ? rounded : layout.groupCount - 1 - rounded;
    const pageNum = logical + 1;
    const isMajor = logical === 0 || logical === maxGroup || pageNum % 5 === 0;
    const now = Date.now();
    if (isMajor && now - lastHapticRef.current >= 18) {
      lastHapticRef.current = now;
      lightImpact();
    } else if (!isMajor && now - lastHapticRef.current >= 32) {
      lastHapticRef.current = now;
      selectionTick();
    }
  }, [isLtr, layout, maxGroup, preview]);

  const finish = React.useCallback((commit: boolean, targetGroup: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    dragging.current = false;
    preview();
    if (commit && targetGroup !== origin) {
      dragGroup.value = targetGroup;
      lastTick.value = targetGroup;
      setWindowCenter(targetGroup);
      seek(layout.firstPage(targetGroup));
    } else {
      dragGroup.value = origin;
      lastTick.value = origin;
      setWindowCenter(origin);
    }
  }, [dragGroup, dragging, lastTick, layout, origin, preview, seek]);

  const callbacksRef = React.useRef({ setDragging, onTick, finish });
  callbacksRef.current = { setDragging, onTick, finish };
  const jsSetDragging = React.useCallback((value: boolean) => {
    callbacksRef.current.setDragging(value);
  }, []);
  const jsOnTick = React.useCallback((rounded: number) => {
    callbacksRef.current.onTick(rounded);
  }, []);
  const jsFinish = React.useCallback((commit: boolean, targetGroup: number) => {
    callbacksRef.current.finish(commit, targetGroup);
  }, []);

  useAnimatedReaction(
    () => Math.round(dragGroup.value),
    (rounded) => {
      if (coasting.value && rounded !== lastTick.value) {
        const clamped = Math.min(maxGroupSv.value, Math.max(0, rounded));
        lastTick.value = clamped;
        runOnJS(jsOnTick)(clamped);
      }
    },
    [coasting, dragGroup, jsOnTick, lastTick, maxGroupSv],
  );

  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled)
        .maxPointers(1)
        .onStart((event) => {
          'worklet';
          cancelAnimation(dragGroup);
          gestureId.value += 1;
          const wasMoving = coasting.value;
          activeDrag.value = true;
          coasting.value = false;
          if (!wasMoving) {
            dragGroup.value = originSv.value;
            lastTick.value = originSv.value;
          }
          lastX.value = event.translationX;
          lastMoveTime.value = Date.now();
          runOnJS(jsSetDragging)(true);
        })
        .onUpdate((event) => {
          'worklet';
          if (!activeDrag.value) return;
          const dx = lastX.value - event.translationX;
          lastX.value = event.translationX;
          if (Math.abs(dx) >= 0.75) {
            lastMoveTime.value = Date.now();
          }
          const speed = Math.abs(event.velocityX ?? 0) / 1000;
          const gain = speed < 0.6 ? 1 : Math.min(3.2, 1 + (speed - 0.6) * 1.1);
          const next = Math.min(maxGroupSv.value, Math.max(0, dragGroup.value + (dx * gain) / step));
          dragGroup.value = next;
          const rounded = Math.round(next);
          if (rounded !== lastTick.value) {
            lastTick.value = rounded;
            runOnJS(jsOnTick)(rounded);
          }
        })
        .onEnd((event, success) => {
          'worklet';
          if (!activeDrag.value) return;
          activeDrag.value = false;
          const id = gestureId.value;
          if (!success) {
            cancelAnimation(dragGroup);
            coasting.value = false;
            dragGroup.value = originSv.value;
            lastTick.value = originSv.value;
            runOnJS(jsFinish)(false, originSv.value);
            return;
          }
          if (reducedMotionSv.value) {
            const target = Math.min(maxGroupSv.value, Math.max(0, Math.round(dragGroup.value)));
            coasting.value = false;
            runOnJS(jsFinish)(true, target);
            return;
          }
          const velocityX = event.velocityX ?? 0;
          const idleMs = Date.now() - lastMoveTime.value;
          const shouldCoast = idleMs < 80 && Math.abs(velocityX) > 550;
          const snapTo = (value: number) => {
            'worklet';
            const target = Math.min(maxGroupSv.value, Math.max(0, Math.round(value)));
            if (target !== lastTick.value) {
              lastTick.value = target;
              runOnJS(jsOnTick)(target);
            }
            if (Math.abs(dragGroup.value - target) < 0.02) {
              dragGroup.value = target;
              coasting.value = false;
              runOnJS(jsFinish)(true, target);
              return;
            }
            dragGroup.value = withSpring(target, SNAP_SPRING, (done) => {
              'worklet';
              if (gestureId.value !== id) return;
              if (done) {
                coasting.value = false;
                runOnJS(jsFinish)(true, target);
              }
            });
          };
          if (shouldCoast) {
            const coastGain = Math.min(2.0, Math.max(1, (Math.abs(velocityX) / 1000) * 0.9));
            coasting.value = true;
            dragGroup.value = withDecay(
              {
                velocity: (-velocityX / step) * coastGain,
                deceleration: 0.988,
                clamp: [0, maxGroupSv.value],
              },
              (done) => {
                'worklet';
                if (gestureId.value !== id) return;
                if (done) snapTo(dragGroup.value);
              },
            );
          } else {
            coasting.value = true;
            snapTo(dragGroup.value);
          }
        })
        .onFinalize((_event, success) => {
          'worklet';
          if (!activeDrag.value) return;
          activeDrag.value = false;
          gestureId.value += 1;
          cancelAnimation(dragGroup);
          coasting.value = false;
          dragGroup.value = originSv.value;
          lastTick.value = originSv.value;
          if (!success) runOnJS(jsFinish)(false, originSv.value);
        }),
    [
      activeDrag,
      coasting,
      dragGroup,
      enabled,
      gestureId,
      jsFinish,
      jsOnTick,
      jsSetDragging,
      lastMoveTime,
      lastTick,
      lastX,
      maxGroupSv,
      originSv,
      reducedMotionSv,
      step,
    ],
  );

  const stripStyle = useAnimatedStyle(() => {
    'worklet';
    const raw = dragGroup.value;
    let visual = raw;
    if (activeDrag.value) {
      const nearest = Math.round(raw);
      const frac = raw - nearest;
      const sign = frac < 0 ? -1 : 1;
      visual = nearest + sign * (Math.pow(Math.min(1, Math.abs(frac) * 2), 1.32) / 2);
    }
    return {
      transform: [{ translateX: -visual * step }],
    };
  }, [step]);

  const currentNow = layout.firstPage(windowCenter) + 1;
  const startGroup = Math.max(0, windowCenter - HALF_SPAN);
  const endGroup = Math.min(maxGroup, windowCenter + HALF_SPAN);
  const visibleGroups: number[] = [];
  for (let g = startGroup; g <= endGroup; g += 1) {
    visibleGroups.push(g);
  }

  const tallColor = isDark ? 'rgba(255,255,255,0.54)' : 'rgba(29,28,34,0.46)';
  const mediumColor = isDark ? 'rgba(255,255,255,0.34)' : 'rgba(29,28,34,0.30)';
  const shortColor = isDark ? 'rgba(255,255,255,0.20)' : 'rgba(29,28,34,0.18)';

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
        style={{ height: 54, overflow: 'hidden', position: 'relative' }}
      >
        <Animated.View
          testID="ruler-strip"
          style={[
            {
              position: 'absolute',
              left: '50%',
              marginLeft: -LABEL_HALF,
              top: 0,
              bottom: 0,
              width: maxGroup * step + LABEL_WIDTH,
            },
            stripStyle,
          ]}
        >
          {visibleGroups.map((group) => {
            const logical = isLtr ? group : maxGroup - group;
            const pageNum = logical + 1;
            const isFirst = logical === 0;
            const isLast = logical === maxGroup;
            const isTall = isFirst || isLast || pageNum % 10 === 0;
            const isMedium = !isTall && pageNum % 5 === 0;
            const active = group === windowCenter;
            const tickWidth = isTall ? 2 : isMedium ? 1.5 : 1;
            const tickHeight = isTall ? 20 : isMedium ? 14 : 8;
            const tickColor = active
              ? tokens.colors.accent
              : isTall
                ? tallColor
                : isMedium
                  ? mediumColor
                  : shortColor;
            const showLabel =
              layout.groupCount <= 6 ||
              isFirst ||
              isLast ||
              ((layout.groupCount <= 25 ? pageNum % 5 === 0 : pageNum % 10 === 0) &&
                logical >= (double ? 2 : 4) &&
                maxGroup - logical >= (double ? 3 : 5));
            const first = layout.firstPage(group) + 1;
            const dist = Math.abs(group - windowCenter);
            const opacity = Math.max(0.2, 1 - dist * 0.055);
            return (
              <React.Fragment key={group}>
                <View
                  testID={`ruler-tick-${group}`}
                  style={{
                    position: 'absolute',
                    top: 28 - tickHeight,
                    left: LABEL_HALF + group * step - tickWidth / 2,
                    width: tickWidth,
                    height: tickHeight,
                    borderRadius: tickWidth / 2,
                    backgroundColor: tickColor,
                  }}
                />
                {showLabel && (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={1.3}
                    style={{
                      position: 'absolute',
                      top: 33,
                      left: group * step,
                      width: LABEL_WIDTH,
                      height: 18,
                      textAlign: 'center',
                      fontVariant: ['tabular-nums'],
                      fontWeight: active ? '700' : '500',
                      fontSize: 11,
                      opacity,
                      color: active ? tokens.colors.accentText : color,
                    }}
                  >
                    {layout.pages(group).length === 1 ? first : first + '–' + (first + 1)}
                  </Text>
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
            height: 23,
            width: 2.5,
            borderRadius: 2,
            backgroundColor: tokens.colors.accent,
          }}
        />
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
