import React from 'react';
import {
  Platform,
  Text,
  UIManager,
  View,
  processColor,
  requireNativeComponent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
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

const SNAP_SPRING = { damping: 30, stiffness: 420, mass: 0.5 };
const PERIODIC_THRESHOLD = 60;
const LABEL_HALF_SPAN = 120;
const LABEL_WIDTH = 48;
const LABEL_HALF = LABEL_WIDTH / 2;
const CURTAIN_WIDTH = 600;
const STALE_HAPTIC_MS = 60;

type NativeRulerProps = {
  style?: ViewStyle;
  groupCount: number;
  currentGroup: number;
  pageCount: number;
  isLtr: boolean;
  doublePage: boolean;
  doubleCoverSolo: boolean;
  showCounter: boolean;
  reducedMotion: boolean;
  isDark: boolean;
  accentColor: number;
  accentTextColor: number;
  textColor: number;
  fadeColor: number;
  onDragStateChange?: (event: NativeSyntheticEvent<{ dragging: boolean }>) => void;
  onPreviewGroup?: (event: NativeSyntheticEvent<{ group: number }>) => void;
  onSeekGroup?: (event: NativeSyntheticEvent<{ group: number }>) => void;
};

let cachedNativeRuler: React.ComponentType<NativeRulerProps> | null = null;

export function hasNativePageRuler(): boolean {
  return Platform.OS === 'android' && Boolean(UIManager.getViewManagerConfig?.('VeaderRuler'));
}

function getNativeVeaderRuler(): React.ComponentType<NativeRulerProps> | null {
  if (!hasNativePageRuler()) return null;
  if (!cachedNativeRuler) {
    cachedNativeRuler = requireNativeComponent<NativeRulerProps>('VeaderRuler');
  }
  return cachedNativeRuler;
}

function computeVisualPx(rawPx: number, isDragging: boolean, step: number) {
  'worklet';
  if (!isDragging) return rawPx;
  const rawGroup = rawPx / step;
  const nearest = Math.round(rawGroup);
  const frac = rawGroup - nearest;
  const sign = frac < 0 ? -1 : 1;
  return (nearest + sign * (Math.pow(Math.min(1, Math.abs(frac) * 2), 1.32) / 2)) * step;
}

type Props = {
  layout: ReturnType<typeof spreadLayout>;
  page: number;
  count: number;
  double: boolean;
  doubleCoverSolo?: boolean;
  showCounter?: boolean;
  color: string;
  surfaceColor?: string;
  dragging: React.MutableRefObject<boolean>;
  preview: (page?: number) => void;
  seek: (page: number) => void;
};

function NativePageRuler({
  layout,
  page,
  count,
  double,
  doubleCoverSolo = true,
  showCounter = false,
  color,
  surfaceColor,
  dragging,
  preview,
  seek,
}: Props) {
  const { tokens, isDark, reducedMotion } = useTheme();
  const NativeVeaderRuler = getNativeVeaderRuler()!;
  const fadeBg = surfaceColor ?? (isDark ? '#16161B' : '#FFFFFF');
  const origin = layout.toGroup(page);
  const isLtr = layout.firstPage(0) === 0;
  const height = showCounter ? 82 : 54;

  React.useEffect(() => () => {
    dragging.current = false;
  }, [dragging]);

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="阅读进度"
      accessibilityValue={{ min: 1, max: count, now: layout.firstPage(origin) + 1 }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        const sign = isLtr ? 1 : -1;
        const group = origin + (nativeEvent.actionName === 'increment' ? sign : -sign);
        if (group >= 0 && group < layout.groupCount) seek(layout.firstPage(group));
      }}
      style={{ height, justifyContent: 'center' }}
    >
      <NativeVeaderRuler
        style={{ width: '100%', height }}
        groupCount={layout.groupCount}
        currentGroup={origin}
        pageCount={count}
        isLtr={isLtr}
        doublePage={double}
        doubleCoverSolo={doubleCoverSolo}
        showCounter={showCounter}
        reducedMotion={reducedMotion}
        isDark={isDark}
        accentColor={Number(processColor(tokens.colors.accent) ?? 0)}
        accentTextColor={Number(processColor(tokens.colors.accentText) ?? 0)}
        textColor={Number(processColor(color) ?? 0)}
        fadeColor={Number(processColor(fadeBg) ?? 0)}
        onDragStateChange={(event) => {
          const isDragging = Boolean(event.nativeEvent?.dragging);
          dragging.current = isDragging;
          if (!isDragging) preview();
        }}
        onPreviewGroup={(event) => {
          const group = event.nativeEvent?.group;
          if (typeof group === 'number') preview(layout.firstPage(group));
        }}
        onSeekGroup={(event) => {
          dragging.current = false;
          preview();
          const group = event.nativeEvent?.group;
          if (typeof group === 'number') seek(layout.firstPage(group));
        }}
      />
    </View>
  );
}

function FallbackPageRuler({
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
  const maxPx = maxGroup * step;
  const origin = layout.toGroup(page);
  const originPx = origin * step;
  const isLtr = layout.firstPage(0) === 0;
  const enabled = layout.groupCount > 1;
  const usePeriodic = layout.groupCount > PERIODIC_THRESHOLD;
  const phase = isLtr ? 9 : (maxGroup + 1) % 10;
  const phasePx = phase * step;
  const periodPx = 10 * step;
  const periodicHalf = 40 * step + 20;

  const [windowCenter, setWindowCenter] = React.useState(origin);
  const windowCenterRef = React.useRef(origin);
  const liveGroupRef = React.useRef(origin);

  const originSv = useSharedValue(origin);
  const originPxSv = useSharedValue(originPx);
  const maxGroupSv = useSharedValue(maxGroup);
  const maxPxSv = useSharedValue(maxPx);
  const isLtrSv = useSharedValue(isLtr);
  const reducedMotionSv = useSharedValue(reducedMotion);
  const offsetPx = useSharedValue(originPx);
  const activeDrag = useSharedValue(false);
  const coasting = useSharedValue(false);
  const gestureId = useSharedValue(0);
  const lastX = useSharedValue(0);
  const lastMoveTime = useSharedValue(0);
  const lastTick = useSharedValue(origin);
  const lastHapticTimeSv = useSharedValue(0);
  const pendingPreviewGroup = useSharedValue(-1);
  const previewScheduled = useSharedValue(false);
  const finishedRef = React.useRef(false);

  React.useEffect(() => {
    originSv.value = origin;
    originPxSv.value = originPx;
    maxGroupSv.value = maxGroup;
    maxPxSv.value = maxPx;
    isLtrSv.value = isLtr;
    reducedMotionSv.value = reducedMotion;
  }, [
    origin,
    originPx,
    maxGroup,
    maxPx,
    isLtr,
    reducedMotion,
    originSv,
    originPxSv,
    maxGroupSv,
    maxPxSv,
    isLtrSv,
    reducedMotionSv,
  ]);

  React.useEffect(() => {
    if (!dragging.current && !coasting.value) {
      offsetPx.value = originPx;
      lastTick.value = origin;
      windowCenterRef.current = origin;
      liveGroupRef.current = origin;
      setWindowCenter(origin);
    }
  }, [origin, originPx, offsetPx, lastTick, coasting, dragging]);

  React.useEffect(() => () => {
    gestureId.value += 1;
    cancelAnimation(offsetPx);
    coasting.value = false;
    previewScheduled.value = false;
    pendingPreviewGroup.value = -1;
    dragging.current = false;
  }, [coasting, dragging, gestureId, offsetPx, pendingPreviewGroup, previewScheduled]);

  const setDragging = React.useCallback((value: boolean) => {
    dragging.current = value;
    if (value) {
      finishedRef.current = false;
    }
  }, [dragging]);

  const onHaptic = React.useCallback((isMajor: boolean, sentAt: number) => {
    if (Date.now() - sentAt > STALE_HAPTIC_MS) return;
    if (isMajor) lightImpact();
    else selectionTick();
  }, []);

  const flushPreview = React.useCallback(() => {
    const group = pendingPreviewGroup.value;
    previewScheduled.value = false;
    if (group < 0 || !dragging.current) return;
    liveGroupRef.current = group;
    preview(layout.firstPage(group));
    if (usePeriodic && Math.abs(group - windowCenterRef.current) >= 50) {
      windowCenterRef.current = group;
      setWindowCenter(group);
    }
  }, [dragging, layout, pendingPreviewGroup, preview, previewScheduled, usePeriodic]);

  const finish = React.useCallback((commit: boolean, targetGroup: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    previewScheduled.value = false;
    pendingPreviewGroup.value = -1;
    dragging.current = false;
    preview();
    const resolved = commit && targetGroup !== origin ? targetGroup : origin;
    offsetPx.value = resolved * step;
    lastTick.value = resolved;
    windowCenterRef.current = resolved;
    liveGroupRef.current = resolved;
    setWindowCenter(resolved);
    if (commit && targetGroup !== origin) {
      seek(layout.firstPage(targetGroup));
    }
  }, [dragging, lastTick, layout, offsetPx, origin, pendingPreviewGroup, preview, previewScheduled, seek, step]);

  const callbacksRef = React.useRef({ setDragging, onHaptic, flushPreview, finish });
  callbacksRef.current = { setDragging, onHaptic, flushPreview, finish };
  const jsSetDragging = React.useCallback((value: boolean) => {
    callbacksRef.current.setDragging(value);
  }, []);
  const jsHaptic = React.useCallback((isMajor: boolean, sentAt: number) => {
    callbacksRef.current.onHaptic(isMajor, sentAt);
  }, []);
  const jsFlushPreview = React.useCallback(() => {
    callbacksRef.current.flushPreview();
  }, []);
  const jsFinish = React.useCallback((commit: boolean, targetGroup: number) => {
    callbacksRef.current.finish(commit, targetGroup);
  }, []);

  const checkTickCrossing = React.useCallback((px: number) => {
    'worklet';
    const pos = px / step;
    const prev = lastTick.value;
    let crossed = prev;
    if (pos >= prev + 0.94) {
      crossed = Math.min(maxGroupSv.value, Math.floor(pos + 0.06));
    } else if (pos <= prev - 0.94) {
      crossed = Math.max(0, Math.ceil(pos - 0.06));
    }
    if (crossed !== prev) {
      lastTick.value = crossed;
      const now = Date.now();
      const logical = isLtrSv.value ? crossed : maxGroupSv.value - crossed;
      const pageNum = logical + 1;
      const isMajor = logical === 0 || logical === maxGroupSv.value || pageNum % 5 === 0;
      const minGap = isMajor ? 22 : 34;
      if (lastHapticTimeSv.value === 0 || now - lastHapticTimeSv.value >= minGap) {
        lastHapticTimeSv.value = now;
        runOnJS(jsHaptic)(isMajor, now);
      }
      pendingPreviewGroup.value = crossed;
      if (!previewScheduled.value) {
        previewScheduled.value = true;
        runOnJS(jsFlushPreview)();
      }
    }
  }, [
    isLtrSv,
    jsFlushPreview,
    jsHaptic,
    lastHapticTimeSv,
    lastTick,
    maxGroupSv,
    pendingPreviewGroup,
    previewScheduled,
    step,
  ]);

  useAnimatedReaction(
    () => offsetPx.value,
    (px) => {
      if (coasting.value) {
        checkTickCrossing(px);
      }
    },
    [checkTickCrossing, coasting, offsetPx],
  );

  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled)
        .maxPointers(1)
        .onStart((event) => {
          'worklet';
          cancelAnimation(offsetPx);
          gestureId.value += 1;
          const wasMoving = coasting.value;
          activeDrag.value = true;
          coasting.value = false;
          if (!wasMoving) {
            offsetPx.value = originPxSv.value;
            lastTick.value = originSv.value;
          }
          lastHapticTimeSv.value = 0;
          previewScheduled.value = false;
          pendingPreviewGroup.value = -1;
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
          const gain = speed < 0.6 ? 1 : Math.min(2.8, 1 + (speed - 0.6) * 0.9);
          const nextPx = Math.min(maxPxSv.value, Math.max(0, offsetPx.value + dx * gain));
          offsetPx.value = nextPx;
          checkTickCrossing(nextPx);
        })
        .onEnd((event, success) => {
          'worklet';
          if (!activeDrag.value) return;
          activeDrag.value = false;
          const id = gestureId.value;
          if (!success) {
            cancelAnimation(offsetPx);
            coasting.value = false;
            offsetPx.value = originPxSv.value;
            lastTick.value = originSv.value;
            runOnJS(jsFinish)(false, originSv.value);
            return;
          }
          if (reducedMotionSv.value) {
            const target = Math.min(maxGroupSv.value, Math.max(0, Math.round(offsetPx.value / step)));
            coasting.value = false;
            runOnJS(jsFinish)(true, target);
            return;
          }
          const velocityX = event.velocityX ?? 0;
          const idleMs = Date.now() - lastMoveTime.value;
          const shouldCoast = idleMs < 80 && Math.abs(velocityX) > 420;
          const snapTo = (px: number) => {
            'worklet';
            const target = Math.min(maxGroupSv.value, Math.max(0, Math.round(px / step)));
            const targetPx = target * step;
            if (Math.abs(offsetPx.value - targetPx) < 0.5) {
              if (target !== lastTick.value) {
                lastTick.value = target;
                const now = Date.now();
                const logical = isLtrSv.value ? target : maxGroupSv.value - target;
                const pageNum = logical + 1;
                const isMajor = logical === 0 || logical === maxGroupSv.value || pageNum % 5 === 0;
                const minGap = isMajor ? 22 : 34;
                if (lastHapticTimeSv.value === 0 || now - lastHapticTimeSv.value >= minGap) {
                  lastHapticTimeSv.value = now;
                  runOnJS(jsHaptic)(isMajor, now);
                }
              }
              offsetPx.value = targetPx;
              coasting.value = false;
              runOnJS(jsFinish)(true, target);
              return;
            }
            offsetPx.value = withSpring(targetPx, SNAP_SPRING, (done) => {
              'worklet';
              if (gestureId.value !== id) return;
              if (done) {
                coasting.value = false;
                runOnJS(jsFinish)(true, target);
              }
            });
          };
          if (shouldCoast) {
            const coastGain = Math.min(1.6, Math.max(1, (Math.abs(velocityX) / 1000) * 0.75));
            coasting.value = true;
            offsetPx.value = withDecay(
              {
                velocity: -velocityX * coastGain,
                deceleration: 0.997,
                clamp: [0, maxPxSv.value],
              },
              (done) => {
                'worklet';
                if (gestureId.value !== id) return;
                if (done) snapTo(offsetPx.value);
              },
            );
          } else {
            coasting.value = true;
            snapTo(offsetPx.value);
          }
        })
        .onFinalize((_event, success) => {
          'worklet';
          if (!activeDrag.value) return;
          activeDrag.value = false;
          gestureId.value += 1;
          cancelAnimation(offsetPx);
          coasting.value = false;
          offsetPx.value = originPxSv.value;
          lastTick.value = originSv.value;
          if (!success) runOnJS(jsFinish)(false, originSv.value);
        }),
    [
      activeDrag,
      checkTickCrossing,
      coasting,
      enabled,
      gestureId,
      isLtrSv,
      jsFinish,
      jsHaptic,
      jsSetDragging,
      lastHapticTimeSv,
      lastMoveTime,
      lastTick,
      lastX,
      maxGroupSv,
      maxPxSv,
      offsetPx,
      originPxSv,
      originSv,
      pendingPreviewGroup,
      previewScheduled,
      reducedMotionSv,
      step,
    ],
  );

  const stripStyle = useAnimatedStyle(() => {
    'worklet';
    const visualPx = computeVisualPx(offsetPx.value, activeDrag.value, step);
    return {
      transform: [{ translateX: -visualPx }],
    };
  }, [step]);

  const periodicStyle = useAnimatedStyle(() => {
    'worklet';
    const visualPx = computeVisualPx(offsetPx.value, activeDrag.value, step);
    const shift = (((visualPx - phasePx) % periodPx) + periodPx) % periodPx;
    return {
      transform: [{ translateX: -shift }],
    };
  }, [phasePx, periodPx, step]);

  const leftMaskStyle = useAnimatedStyle(() => {
    'worklet';
    const visualPx = computeVisualPx(offsetPx.value, activeDrag.value, step);
    return {
      transform: [{ translateX: -visualPx - 1.5 }],
    };
  }, [step]);

  const rightMaskStyle = useAnimatedStyle(() => {
    'worklet';
    const visualPx = computeVisualPx(offsetPx.value, activeDrag.value, step);
    return {
      transform: [{ translateX: maxPx - visualPx + 1.5 }],
    };
  }, [maxPx, step]);

  const tallColor = isDark ? 'rgba(255,255,255,0.54)' : 'rgba(29,28,34,0.46)';
  const mediumColor = isDark ? 'rgba(255,255,255,0.34)' : 'rgba(29,28,34,0.30)';
  const shortColor = isDark ? 'rgba(255,255,255,0.20)' : 'rgba(29,28,34,0.18)';

  const periodicTicks = React.useMemo(() => {
    if (!usePeriodic) return null;
    const nodes: React.ReactNode[] = [];
    for (let k = -30; k <= 39; k += 1) {
      const mod = ((k % 10) + 10) % 10;
      const isTall = mod === 0;
      const isMedium = mod === 5;
      const tickWidth = isTall ? 2 : isMedium ? 1.5 : 1;
      const tickHeight = isTall ? 20 : isMedium ? 14 : 8;
      const tickColor = isTall ? tallColor : isMedium ? mediumColor : shortColor;
      nodes.push(
        <View
          key={k}
          testID={`ruler-periodic-tick-${k}`}
          style={{
            position: 'absolute',
            top: 28 - tickHeight,
            left: periodicHalf + k * step - tickWidth / 2,
            width: tickWidth,
            height: tickHeight,
            borderRadius: tickWidth / 2,
            backgroundColor: tickColor,
          }}
        />,
      );
    }
    return nodes;
  }, [mediumColor, periodicHalf, shortColor, step, tallColor, usePeriodic]);

  const currentNow = layout.firstPage(liveGroupRef.current) + 1;
  const startGroup = usePeriodic ? Math.max(0, windowCenter - LABEL_HALF_SPAN) : 0;
  const endGroup = usePeriodic ? Math.min(maxGroup, windowCenter + LABEL_HALF_SPAN) : maxGroup;
  const visibleGroups: number[] = [];
  for (let g = startGroup; g <= endGroup; g += 1) {
    visibleGroups.push(g);
  }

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
        {usePeriodic && (
          <>
            <Animated.View
              testID="ruler-periodic-ticks"
              pointerEvents="none"
              style={[
                {
                  position: 'absolute',
                  left: '50%',
                  marginLeft: -periodicHalf,
                  top: 0,
                  height: 28,
                  width: periodicHalf * 2,
                },
                periodicStyle,
              ]}
            >
              {periodicTicks}
            </Animated.View>
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: 'absolute',
                  right: '50%',
                  top: 0,
                  height: 28,
                  width: CURTAIN_WIDTH,
                  backgroundColor: fadeBg,
                },
                leftMaskStyle,
              ]}
            />
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: 'absolute',
                  left: '50%',
                  top: 0,
                  height: 28,
                  width: CURTAIN_WIDTH,
                  backgroundColor: fadeBg,
                },
                rightMaskStyle,
              ]}
            />
          </>
        )}
        <Animated.View
          testID="ruler-strip"
          style={[
            {
              position: 'absolute',
              left: '50%',
              marginLeft: -LABEL_HALF,
              top: 0,
              bottom: 0,
              width: maxPx + LABEL_WIDTH,
            },
            stripStyle,
          ]}
        >
          {usePeriodic && (
            <>
              <View
                testID="ruler-endpoint-start"
                style={{
                  position: 'absolute',
                  top: 8,
                  left: LABEL_HALF - 1,
                  width: 2,
                  height: 20,
                  borderRadius: 1,
                  backgroundColor: tallColor,
                }}
              />
              <View
                testID="ruler-endpoint-end"
                style={{
                  position: 'absolute',
                  top: 8,
                  left: LABEL_HALF + maxPx - 1,
                  width: 2,
                  height: 20,
                  borderRadius: 1,
                  backgroundColor: tallColor,
                }}
              />
            </>
          )}
          {visibleGroups.map((group) => {
            const logical = isLtr ? group : maxGroup - group;
            const pageNum = logical + 1;
            const isFirst = logical === 0;
            const isLast = logical === maxGroup;
            const isTall = isFirst || isLast || pageNum % 10 === 0;
            const isMedium = !isTall && pageNum % 5 === 0;
            const tickWidth = isTall ? 2 : isMedium ? 1.5 : 1;
            const tickHeight = isTall ? 20 : isMedium ? 14 : 8;
            const tickColor = isTall ? tallColor : isMedium ? mediumColor : shortColor;
            const showLabel =
              layout.groupCount <= 6 ||
              isFirst ||
              isLast ||
              ((layout.groupCount <= 25 ? pageNum % 5 === 0 : pageNum % 10 === 0) &&
                logical >= (double ? 2 : 4) &&
                maxGroup - logical >= (double ? 3 : 5));
            if (usePeriodic && !showLabel) return null;
            const first = layout.firstPage(group) + 1;
            return (
              <React.Fragment key={group}>
                {!usePeriodic && (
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
                )}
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
                      fontWeight: '500',
                      fontSize: 11,
                      opacity: 0.72,
                      color,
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

export const PageRuler = React.memo(function PageRuler(props: Props) {
  if (hasNativePageRuler()) {
    return <NativePageRuler {...props} />;
  }
  return <FallbackPageRuler {...props} />;
});
