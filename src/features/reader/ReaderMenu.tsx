import React, { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NativeSlider from '@react-native-community/slider';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { EpubComic } from '../../content';
import type { ReaderDirection } from '../../reader/chapter-boundary';
import { IconButton } from '../../ui/components/icon-button';
import { motionEasing } from '../../ui/motion';
import { useScreenStyles } from '../../ui/screen-styles';
import { useTheme, readerAppearance } from '../../ui/theme';

type Props = {
  comic: EpubComic;
  currentPage: number;
  readingDirection: ReaderDirection;
  notch: boolean;
  sliderDraggingRef: React.MutableRefObject<boolean>;
  back: () => void;
  openDirectory: () => void;
  openSettings: () => void;
  onSeek: (page: number) => void;
};
export function ReaderMenu({
  comic,
  currentPage,
  readingDirection,
  notch,
  sliderDraggingRef,
  back,
  openDirectory,
  openSettings,
  onSeek,
}: Props) {
  const [sliderPage, setSliderPage] = useState<number>();
  const { styles } = useScreenStyles();
  const { tokens, reducedMotion, isDark: menuDark } = useTheme();
  const { fontScale } = useWindowDimensions();
  const opacity = useSharedValue(reducedMotion ? 1 : 0);
  React.useEffect(() => {
    opacity.value = withTiming(1, { duration: reducedMotion ? 0 : tokens.motion.fast, easing: motionEasing });
  }, [opacity, reducedMotion, tokens.motion.fast]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const insets = useSafeAreaInsets();
  const {
    text: menuPrimary,
    muted: menuMuted,
    overlay: menuBackground,
    track: menuTrack,
  } = readerAppearance[menuDark ? 'dark' : 'light'];
  return (
    <>
      <Animated.View
        style={[
          fade,
          styles.readerTop,
          styles.readerMenuSurface,
          styles.readerOverlay,
          {
            paddingTop: notch ? Math.min(insets.top, 12) : 0,
            height: (notch ? 76 : 66) * Math.max(1, fontScale),
            backgroundColor: menuBackground,
          },
        ]}
      >
        <IconButton name="chevron-back" label="返回作品" onPress={back} color={menuPrimary} />
        <View style={styles.readerTopTitle}>
          <Text numberOfLines={1} style={[styles.readerBook, { color: menuPrimary }]}>
            {comic.title}
          </Text>
          <Text numberOfLines={1} style={[styles.readerChapter, { color: menuMuted }]}>
            {[
              comic.author,
              readingDirection === 'rtl'
                ? '从右到左'
                : readingDirection === 'vertical'
                  ? '从上到下'
                  : '从左到右',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </Animated.View>
      <Animated.View
        style={[
          fade,
          styles.epubBottom,
          styles.readerMenuSurface,
          styles.readerOverlay,
          { backgroundColor: menuBackground },
        ]}
      >
        <Text numberOfLines={1} style={[styles.chapterLabel, { color: menuMuted }]}>
          阅读进度
        </Text>
        <NativeSlider
          accessibilityLabel="阅读进度"
          inverted={readingDirection === 'rtl'}
          style={styles.readerSlider}
          minimumValue={0}
          maximumValue={Math.max(1, comic.pages.length - 1)}
          step={1}
          value={currentPage}
          disabled={comic.pages.length < 2}
          minimumTrackTintColor={readerAppearance[menuDark ? 'dark' : 'light'].accent}
          maximumTrackTintColor={menuTrack}
          thumbTintColor={menuPrimary}
          onSlidingStart={() => {
            sliderDraggingRef.current = true;
          }}
          onValueChange={(value) => {
            if (sliderDraggingRef.current) setSliderPage(Math.round(value));
          }}
          onSlidingComplete={(value) => {
            sliderDraggingRef.current = false;
            const target = Math.round(value);
            setSliderPage(undefined);
            onSeek(target);
          }}
        />
        <View style={styles.quickActions}>
          <IconButton
            name="list-outline"
            label="章节目录"
            color={menuPrimary}
            onPress={() => openDirectory()}
          />
          <Text numberOfLines={1} style={[styles.epubCounter, { color: menuPrimary }]}>
            第 {(sliderPage ?? currentPage) + 1} / {comic.pages.length} 页
          </Text>
          <IconButton name="options-outline" label="详细设置" color={menuPrimary} onPress={openSettings} />
        </View>
      </Animated.View>
    </>
  );
}
