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
const DECK_HEIGHT = 92;

function CardBody({
  series,
  onPress,
  interactive = true,
}: {
  series: LibrarySeries;
  onPress?: () => void;
  interactive?: boolean;
}) {
  const { tokens, isDark } = useTheme();
  const tone = useCoverTone(series.coverUri);
  const borderColor = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(29,28,34,0.09)';
  const subtitle = [series.currentChapterTitle, readingPosition(series)].filter(Boolean).join(' · ');

  const inner = (
    <>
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
    </>
  );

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
              { backgroundColor: tone.color, opacity: isDark ? 0.22 : 0.11 },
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

      {interactive ? (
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
          {inner}
        </PressableScale>
      ) : (
        <View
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
          {inner}
        </View>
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
  const list = (items?.length ? items : series ? [series] : []).slice(0, 3);
  const count = list.length;
  const multiple = count > 1;
  const cardSpan = Math.max(240, Math.min(width - 32, 960));

  const [activeIndex, setActiveIndex] = useState(0);
  const [dragDir, setDragDir] = useState<1 | -1>(1);
  const safeIndex = count > 0 ? activeIndex % count : 0;

  useEffect(() => {
    if (activeIndex >= count && count > 0) setActiveIndex(0);
  }, [activeIndex, count]);

  const frontX = useSharedValue(0);
  const frontOpacity = useSharedValue(1);
  const revealProgress = useSharedValue(0);
  const transitionLock = useSharedValue(0);
  const dragDirRef = useRef<1 | -1>(1);
  const lastDirSV = useSharedValue<1 | -1>(1);

  const updateDragDir = useCallback((dir: 1 | -1) => {
    if (dragDirRef.current !== dir) {
      dragDirRef.current = dir;
      setDragDir(dir);
    }
  }, []);

  const commitDirectSwap = useCallback(
    (delta: 1 | -1) => {
      if (count > 1) {
        setActiveIndex((prev) => (prev + delta + count) % count);
      }
      frontX.value = 0;
      frontOpacity.value = 1;
      revealProgress.value = 0;
      transitionLock.value = 0;
    },
    [count, frontOpacity, frontX, revealProgress, transitionLock],
  );

  useEffect(() => {
    transitionLock.value = 0;
    return () => {
      transitionLock.value = 0;
    };
  }, [count, transitionLock]);

  const settleOut = useCallback(
    (delta: 1 | -1) => {
      if (count <= 1 || transitionLock.value === 1) return;
      if (reducedMotion) {
        setActiveIndex((prev) => (prev + delta + count) % count);
        return;
      }
      transitionLock.value = 1;
      updateDragDir(delta);
      lastDirSV.value = delta;
      cancelAnimation(frontX);
      cancelAnimation(frontOpacity);
      cancelAnimation(revealProgress);
      const exitX = delta === 1 ? -cardSpan * 0.78 : cardSpan * 0.78;
      frontX.value = withTiming(exitX, { duration: 165, easing: Easing.out(Easing.cubic) });
      revealProgress.value = withTiming(1, { duration: 165, easing: Easing.out(Easing.cubic) });
      frontOpacity.value = withTiming(
        0,
        { duration: 160, easing: Easing.in(Easing.quad) },
        (finished) => {
          if (finished) {
            runOnJS(commitDirectSwap)(delta);
          } else {
            frontX.value = 0;
            frontOpacity.value = 1;
            revealProgress.value = 0;
            transitionLock.value = 0;
          }
        },
      );
    },
    [cardSpan, commitDirectSwap, count, frontOpacity, frontX, lastDirSV, reducedMotion, revealProgress, transitionLock, updateDragDir],
  );

  const pan = Gesture.Pan()
    .enabled(multiple)
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onUpdate((event) => {
      if (transitionLock.value === 1) return;
      const dx = Math.max(-cardSpan * 0.85, Math.min(cardSpan * 0.85, event.translationX));
      if (Math.abs(dx) > 4) {
        const nextDir: 1 | -1 = dx < 0 ? 1 : -1;
        if (lastDirSV.value !== nextDir) {
          lastDirSV.value = nextDir;
          runOnJS(updateDragDir)(nextDir);
        }
      }
      frontX.value = dx;
      const p = Math.min(1, Math.abs(dx) / Math.max(120, cardSpan * 0.42));
      revealProgress.value = p;
      frontOpacity.value = interpolate(Math.abs(dx), [0, cardSpan * 0.32, cardSpan * 0.8], [1, 0.92, 0.32]);
    })
    .onEnd((event) => {
      if (transitionLock.value === 1) return;
      if (event.translationX < -48 || event.velocityX < -340) {
        runOnJS(settleOut)(1);
      } else if (event.translationX > 48 || event.velocityX > 340) {
        runOnJS(settleOut)(-1);
      } else {
        frontX.value = withTiming(0, { duration: 160, easing: Easing.out(Easing.cubic) });
        frontOpacity.value = withTiming(1, { duration: 160 });
        revealProgress.value = withTiming(0, { duration: 160, easing: Easing.out(Easing.cubic) });
      }
    });

  const frontStyle = useAnimatedStyle(() => {
    const deg = interpolate(frontX.value, [-cardSpan, cardSpan], [-3.2, 3.2]);
    return {
      opacity: frontOpacity.value,
      transform: [{ translateX: frontX.value }, { rotate: `${deg}deg` }],
    };
  });

  const nextStyle = useAnimatedStyle(() => ({
    opacity: interpolate(revealProgress.value, [0, 1], [0.88, 1]),
    transform: [
      { translateY: interpolate(revealProgress.value, [0, 1], [7, 0]) },
      { scale: interpolate(revealProgress.value, [0, 1], [0.96, 1]) },
    ],
  }));

  const thirdStyle = useAnimatedStyle(() => ({
    opacity: interpolate(revealProgress.value, [0, 1], [0.54, 0.88]),
    transform: [
      { translateY: interpolate(revealProgress.value, [0, 1], [13, 7]) },
      { scale: interpolate(revealProgress.value, [0, 1], [0.92, 0.96]) },
    ],
  }));

  if (!count) return null;
  const active = list[safeIndex]!;
  const incomingIndex = (safeIndex + dragDir + count) % count;
  const incoming = multiple ? list[incomingIndex] : undefined;
  const thirdIndex = count === 3 ? [0, 1, 2].find((i) => i !== safeIndex && i !== incomingIndex) : undefined;
  const third = thirdIndex !== undefined ? list[thirdIndex] : undefined;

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
          {third && (
            <Animated.View
              testID="continue-third-card"
              pointerEvents="none"
              style={[{ position: 'absolute', left: 0, right: 0, top: 0, zIndex: 1 }, thirdStyle]}
            >
              <CardBody series={third} interactive={false} />
            </Animated.View>
          )}
          {incoming && (
            <Animated.View
              testID="continue-incoming-card"
              pointerEvents="none"
              style={[{ position: 'absolute', left: 0, right: 0, top: 0, zIndex: 2 }, nextStyle]}
            >
              <CardBody series={incoming} interactive={false} />
            </Animated.View>
          )}
          <Animated.View style={[{ position: 'relative', zIndex: 3 }, frontStyle]}>
            <CardBody series={active} onPress={() => handleSelect(active)} />
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}
