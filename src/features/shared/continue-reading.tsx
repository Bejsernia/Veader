import React, { useCallback, useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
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
const ENTER_MS = 230;
const EXIT_MS = 140;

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
  hasMultiple,
  onPress,
  onNext,
  activeIndex,
  total,
}: {
  series: LibrarySeries;
  hasMultiple: boolean;
  onPress: () => void;
  onNext: () => void;
  activeIndex: number;
  total: number;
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
          paddingLeft: 12,
          paddingRight: hasMultiple ? 8 : 12,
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
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: tokens.colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Ionicons name="play" color={tokens.colors.onPrimary} size={13} style={{ marginLeft: 1.5 }} />
        </View>
      </PressableScale>

      {hasMultiple && (
        <PressableScale
          scale={0.9}
          accessibilityRole="button"
          accessibilityLabel="切换下一本继续阅读"
          onPress={onNext}
          style={{
            width: 24,
            height: '100%',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            paddingRight: 5,
          }}
        >
          {Array.from({ length: Math.min(total, 5) }, (_, idx) => {
            const visibleCount = Math.min(total, 5);
            const activeDot = total <= 5 ? activeIndex : activeIndex % visibleCount;
            const active = idx === activeDot;
            return (
              <View
                key={idx}
                style={{
                  width: 3.5,
                  height: active ? 10 : 3.5,
                  borderRadius: 2,
                  backgroundColor: active
                    ? tokens.colors.accent
                    : isDark
                      ? 'rgba(255,255,255,0.22)'
                      : 'rgba(29,28,34,0.18)',
                }}
              />
            );
          })}
        </PressableScale>
      )}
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

  const frontY = useSharedValue(0);
  const frontOpacity = useSharedValue(1);
  const frontScale = useSharedValue(1);
  // liftProgress goes 0 (rest) -> 1 (incoming card risen fully into front slot)
  const liftProgress = useSharedValue(0);
  const transitioningRef = useRef(false);

  const commitSwitch = useCallback(
    (delta: 1 | -1) => {
      if (count <= 1) return;
      setActiveIndex((prev) => (prev + delta + count) % count);
      if (reducedMotion) {
        frontY.value = 0;
        frontOpacity.value = 1;
        frontScale.value = 1;
        liftProgress.value = 0;
        transitioningRef.current = false;
        return;
      }
      // Incoming card rises smoothly from below while fading in
      frontY.value = delta === 1 ? 22 : -18;
      frontOpacity.value = 0;
      frontScale.value = 0.945;
      liftProgress.value = 0;
      frontY.value = withTiming(0, { duration: ENTER_MS, easing: Easing.out(Easing.cubic) });
      frontScale.value = withTiming(1, { duration: ENTER_MS, easing: Easing.out(Easing.cubic) });
      frontOpacity.value = withTiming(
        1,
        { duration: ENTER_MS, easing: Easing.out(Easing.quad) },
        () => {
          transitioningRef.current = false;
        },
      );
    },
    [count, frontOpacity, frontScale, frontY, liftProgress, reducedMotion],
  );

  const cycleCard = useCallback(
    (delta: 1 | -1) => {
      if (count <= 1 || transitioningRef.current) return;
      if (reducedMotion) {
        setActiveIndex((prev) => (prev + delta + count) % count);
        return;
      }
      transitioningRef.current = true;
      cancelAnimation(frontY);
      cancelAnimation(frontOpacity);
      cancelAnimation(frontScale);
      cancelAnimation(liftProgress);
      const exitY = delta === 1 ? -22 : 20;
      frontY.value = withTiming(exitY, { duration: EXIT_MS, easing: Easing.in(Easing.quad) });
      frontScale.value = withTiming(0.96, { duration: EXIT_MS, easing: Easing.in(Easing.quad) });
      liftProgress.value = withTiming(1, { duration: EXIT_MS, easing: Easing.out(Easing.quad) });
      frontOpacity.value = withTiming(
        0,
        { duration: EXIT_MS, easing: Easing.in(Easing.quad) },
        (finished) => {
          if (finished) runOnJS(commitSwitch)(delta);
          else transitioningRef.current = false;
        },
      );
    },
    [commitSwitch, count, frontOpacity, frontScale, frontY, liftProgress, reducedMotion],
  );

  const pan = Gesture.Pan()
    .enabled(multiple)
    .activeOffsetY([-10, 10])
    .failOffsetX([-20, 20])
    .onUpdate((event) => {
      if (transitioningRef.current) return;
      const clamped = Math.max(-44, Math.min(44, event.translationY));
      frontY.value = clamped * 0.65;
      frontOpacity.value = interpolate(Math.abs(clamped), [0, 44], [1, 0.42]);
      frontScale.value = interpolate(Math.abs(clamped), [0, 44], [1, 0.96]);
      liftProgress.value = Math.min(1, Math.abs(clamped) / 36);
    })
    .onEnd((event) => {
      if (transitioningRef.current) return;
      if (event.translationY < -24 || event.velocityY < -360) {
        runOnJS(cycleCard)(1);
      } else if (event.translationY > 24 || event.velocityY > 360) {
        runOnJS(cycleCard)(-1);
      } else {
        frontY.value = withTiming(0, { duration: 150, easing: Easing.out(Easing.cubic) });
        frontOpacity.value = withTiming(1, { duration: 150 });
        frontScale.value = withTiming(1, { duration: 150 });
        liftProgress.value = withTiming(0, { duration: 150 });
      }
    });

  const frontStyle = useAnimatedStyle(() => ({
    opacity: frontOpacity.value,
    transform: [{ translateY: frontY.value }, { scale: frontScale.value }],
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
        {multiple && (
          <Text
            style={{
              fontSize: 11.5,
              lineHeight: 15,
              color: tokens.colors.mutedText,
              fontVariant: ['tabular-nums'],
            }}
          >
            {`${safeIndex + 1} / ${count} · 上滑切换`}
          </Text>
        )}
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
              hasMultiple={multiple}
              activeIndex={safeIndex}
              total={count}
              onPress={() => handleSelect(active)}
              onNext={() => cycleCard(1)}
            />
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}
