import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { LibrarySeries } from '../../domain/models';
import { useCoverTone } from '../../ui/cover-tone';
import { BookCover } from '../../ui/components/book-cover';
import { PressableScale } from '../../ui/components/pressable-scale';
import { ProgressBar } from '../../ui/components/progress-bar';
import { SmoothGradient, withAlpha } from '../../ui/components/smooth-gradient';
import { useTheme } from '../../ui/theme';
import { readingPosition } from './library-ui';

const CARD_HEIGHT = 78;
const DECK_HEIGHT = 94;

function DeckBackingCard({
  series,
  depth,
  progressStyle,
}: {
  series: LibrarySeries;
  depth: 1 | 2;
  progressStyle: ReturnType<typeof useAnimatedStyle>;
}) {
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(series.coverUri);
  const borderColor = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(29,28,34,0.08)';
  const bgColor = depth === 1
    ? isDark ? '#1A1A21' : '#ECE7DE'
    : isDark ? '#15151B' : '#E5DFD5';

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: CARD_HEIGHT,
          borderRadius: 15,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor,
          backgroundColor: bgColor,
          overflow: 'hidden',
        },
        progressStyle,
      ]}
    >
      {tone && (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tone.color, opacity: isDark ? (depth === 1 ? 0.12 : 0.06) : (depth === 1 ? 0.08 : 0.04) },
          ]}
        />
      )}
    </Animated.View>
  );
}

function FrontCardContent({
  series,
  onPress,
}: {
  series: LibrarySeries;
  onPress: () => void;
}) {
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(series.coverUri);
  const borderColor = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(29,28,34,0.09)';
  const subtitle = [series.currentChapterTitle, readingPosition(series)].filter(Boolean).join(' · ');

  return (
    <View
      style={{
        height: CARD_HEIGHT,
        width: '100%',
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 15,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: tokens.colors.surface,
      }}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {tone && (
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: tone.color, opacity: isDark ? 0.20 : 0.11 },
            ]}
          />
        )}
        <SmoothGradient
          orientation="horizontal"
          colors={[
            withAlpha(tokens.colors.surface, isDark ? 0.42 : 0.36),
            withAlpha(tokens.colors.surface, isDark ? 0.86 : 0.88),
            withAlpha(tokens.colors.surface, isDark ? 0.96 : 0.97),
          ]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <PressableScale
        cover
        scale={0.985}
        accessibilityRole="button"
        accessibilityLabel={'继续阅读 ' + series.title + ' ' + readingPosition(series)}
        onPress={onPress}
        style={{
          flex: 1,
          minWidth: 0,
          height: '100%',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 14,
        }}
      >
        <View
          style={{
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: isDark ? 0.48 : 0.18,
            shadowRadius: 5,
            elevation: 3,
          }}
        >
          <BookCover
            uri={series.coverUri}
            title={series.title}
            coverFit="cover"
            pageEdge={false}
            style={{ width: 40 }}
          />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 15,
              lineHeight: 19.5,
              fontWeight: '600',
              color: tokens.colors.text,
            }}
          >
            {series.title}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              fontSize: 11.5,
              lineHeight: 15,
              color: tokens.colors.mutedText,
              fontVariant: ['tabular-nums'],
            }}
          >
            {subtitle}
          </Text>
          <View style={{ marginTop: 2.5 }}>
            <ProgressBar value={series.progress} color={tokens.colors.accent} height={2.5} />
          </View>
        </View>
      </PressableScale>
    </View>
  );
}

export function ContinueReading({
  series,
  items,
  onPress,
  onSelect,
}: {
  series?: LibrarySeries;
  items?: LibrarySeries[];
  onPress?: () => void;
  onSelect?: (series: LibrarySeries) => void;
  pageInset?: number;
}) {
  const { width } = useWindowDimensions();
  const { tokens, reducedMotion } = useTheme();
  const list = items?.length ? items : series ? [series] : [];
  const count = list.length;
  const multiple = count > 1;
  const [activeIndex, setActiveIndex] = useState(0);
  const safeIndex = count > 0 ? activeIndex % count : 0;

  useEffect(() => {
    if (activeIndex >= count && count > 0) setActiveIndex(0);
  }, [activeIndex, count]);

  const frontX = useSharedValue(0);
  const frontOpacity = useSharedValue(1);
  const frontScale = useSharedValue(1);
  // liftProgress goes 0 (rest) -> 1 (incoming card lifted into front slot)
  const liftProgress = useSharedValue(0);
  const transitionLock = useSharedValue(0);
  const transitioningRef = useRef(false);

  const finishTransition = useCallback(() => {
    transitioningRef.current = false;
  }, []);

  useEffect(() => {
    transitionLock.value = 0;
    transitioningRef.current = false;
    return () => {
      transitionLock.value = 0;
      transitioningRef.current = false;
    };
  }, [count, transitionLock]);

  const commitSwitch = useCallback(
    (delta: 1 | -1) => {
      if (count <= 1) {
        transitionLock.value = 0;
        transitioningRef.current = false;
        return;
      }
      setActiveIndex((prev) => (prev + delta + count) % count);
      if (reducedMotion) {
        frontX.value = 0;
        frontOpacity.value = 1;
        frontScale.value = 1;
        liftProgress.value = 0;
        transitionLock.value = 0;
        transitioningRef.current = false;
        return;
      }
      // Incoming card flies in from the opposite side while fading in
      frontX.value = delta === 1 ? 58 : -58;
      frontOpacity.value = 0;
      frontScale.value = 0.95;
      liftProgress.value = 0;
      frontX.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) });
      frontScale.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) });
      frontOpacity.value = withTiming(
        1,
        { duration: 220, easing: Easing.out(Easing.quad) },
        () => {
          transitionLock.value = 0;
          runOnJS(finishTransition)();
        },
      );
    },
    [count, finishTransition, frontOpacity, frontScale, frontX, liftProgress, reducedMotion, transitionLock],
  );

  const cycleCard = useCallback(
    (delta: 1 | -1) => {
      if (count <= 1 || transitioningRef.current || transitionLock.value === 1) return;
      if (reducedMotion) {
        setActiveIndex((prev) => (prev + delta + count) % count);
        return;
      }
      transitioningRef.current = true;
      transitionLock.value = 1;
      cancelAnimation(frontX);
      cancelAnimation(frontOpacity);
      cancelAnimation(frontScale);
      cancelAnimation(liftProgress);
      const exitX = delta === 1 ? -68 : 68;
      frontX.value = withTiming(exitX, { duration: 135, easing: Easing.in(Easing.quad) });
      frontScale.value = withTiming(0.94, { duration: 135, easing: Easing.in(Easing.quad) });
      liftProgress.value = withTiming(1, { duration: 135, easing: Easing.out(Easing.quad) });
      frontOpacity.value = withTiming(
        0,
        { duration: 135, easing: Easing.in(Easing.quad) },
        (finished) => {
          if (finished) runOnJS(commitSwitch)(delta);
          else {
            transitionLock.value = 0;
            runOnJS(finishTransition)();
          }
        },
      );
    },
    [commitSwitch, count, finishTransition, frontOpacity, frontScale, frontX, liftProgress, reducedMotion, transitionLock],
  );

  const pan = Gesture.Pan()
    .enabled(multiple)
    .activeOffsetX([-10, 10])
    .failOffsetY([-12, 12])
    .onUpdate((event) => {
      if (transitionLock.value === 1) return;
      const clamped = Math.max(-72, Math.min(72, event.translationX));
      frontX.value = clamped * 0.72;
      frontOpacity.value = interpolate(Math.abs(clamped), [0, 72], [1, 0.35]);
      frontScale.value = interpolate(Math.abs(clamped), [0, 72], [1, 0.94]);
      liftProgress.value = Math.min(1, Math.abs(clamped) / 56);
    })
    .onEnd((event) => {
      if (transitionLock.value === 1) return;
      if (event.translationX < -32 || event.velocityX < -280) {
        runOnJS(cycleCard)(1);
      } else if (event.translationX > 32 || event.velocityX > 280) {
        runOnJS(cycleCard)(-1);
      } else {
        frontX.value = withTiming(0, { duration: 150, easing: Easing.out(Easing.cubic) });
        frontOpacity.value = withTiming(1, { duration: 150 });
        frontScale.value = withTiming(1, { duration: 150 });
        liftProgress.value = withTiming(0, { duration: 150 });
      }
    });

  const frontStyle = useAnimatedStyle(() => ({
    opacity: frontOpacity.value,
    transform: [{ translateX: frontX.value }, { scale: frontScale.value }],
  }));

  const back1Style = useAnimatedStyle(() => ({
    opacity: interpolate(liftProgress.value, [0, 1], [0.72, 0.98]),
    transform: [
      { translateY: interpolate(liftProgress.value, [0, 1], [7, 0]) },
      { scale: interpolate(liftProgress.value, [0, 1], [0.955, 1]) },
    ],
  }));

  const back2Style = useAnimatedStyle(() => ({
    opacity: interpolate(liftProgress.value, [0, 1], [0.38, 0.72]),
    transform: [
      { translateY: interpolate(liftProgress.value, [0, 1], [14, 7]) },
      { scale: interpolate(liftProgress.value, [0, 1], [0.91, 0.955]) },
    ],
  }));

  if (!count) return null;
  const active = list[safeIndex]!;
  const next1 = multiple ? list[(safeIndex + 1) % count] : undefined;
  const next2 = count >= 3 ? list[(safeIndex + 2) % count] : undefined;
  const handleSelect = (item: LibrarySeries) => {
    if (onSelect) onSelect(item);
    else onPress?.();
  };

  return (
    <View style={{ marginBottom: 6, width: '100%', maxWidth: Math.min(width, 1100) }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
        }}
      >
        <Text
          style={{
            fontSize: 12,
            lineHeight: 16,
            fontWeight: '600',
            letterSpacing: 0.4,
            color: tokens.colors.mutedText,
          }}
        >
          继续阅读
        </Text>
      </View>

      <GestureDetector gesture={pan}>
        <View
          testID="continue-stacked-deck"
          style={{
            position: 'relative',
            height: multiple ? DECK_HEIGHT : CARD_HEIGHT,
            width: '100%',
          }}
        >
          {next2 && (
            <DeckBackingCard series={next2} depth={2} progressStyle={back2Style} />
          )}
          {next1 && (
            <DeckBackingCard series={next1} depth={1} progressStyle={back1Style} />
          )}
          <Animated.View
            style={[
              {
                position: 'relative',
                zIndex: 3,
              },
              frontStyle,
            ]}
          >
            <FrontCardContent
              series={active}
              onPress={() => handleSelect(active)}
            />
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}
