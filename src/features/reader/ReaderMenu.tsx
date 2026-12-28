import React, { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NativeSlider from '@react-native-community/slider';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { EpubComic } from '../../content';
import type { ReaderDirection } from '../../reader/chapter-boundary';
import { controlTrack } from '../../ui/components/control-track';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { motionEasing } from '../../ui/motion';
import { useScreenStyles } from '../../ui/screen-styles';
import { useTheme, readerAppearance } from '../../ui/theme';

type Props = {
  visible: boolean;
  comic: EpubComic;
  currentPage: number;
  readingDirection: ReaderDirection;
  notch: boolean;
  pageMode?: 'single' | 'double';
  doubleCoverSolo?: boolean;
  onToggleDoubleCoverSolo?: () => void;
  sliderDraggingRef: React.MutableRefObject<boolean>;
  back: () => void;
  openDirectory: () => void;
  openSettings: () => void;
  onSeek: (page: number) => void;
};
export function ReaderMenu({
  visible,
  comic,
  currentPage,
  readingDirection,
  notch,
  pageMode,
  doubleCoverSolo = true,
  onToggleDoubleCoverSolo,
  sliderDraggingRef,
  back,
  openDirectory,
  openSettings,
  onSeek,
}: Props) {
  const [sliderPage, setSliderPage] = useState<number>();
  const { styles } = useScreenStyles();
  const { tokens, reducedMotion, isDark: menuDark } = useTheme();
  const { fontScale, width, height } = useWindowDimensions();
  const [present, setPresent] = useState(visible);
  const opacity = useSharedValue(visible && reducedMotion ? 1 : 0);
  const active = React.useRef(visible);
  active.current = visible;
  const finishHide = React.useCallback(() => {
    if (!active.current) setPresent(false);
  }, []);
  React.useEffect(() => {
    if (visible && !present) {
      setPresent(true);
      if (!reducedMotion) return;
    }
    if (!visible) setSliderPage(undefined);
    if (reducedMotion) {
      opacity.value = visible ? 1 : 0;
      setPresent(visible);
      return;
    }
    if (!present && !visible) return;
    opacity.value = withTiming(
      visible ? 1 : 0,
      { duration: tokens.motion.reveal, easing: motionEasing },
      (finished) => {
        if (finished && !visible) runOnJS(finishHide)();
      },
    );
  }, [visible, opacity, reducedMotion, tokens.motion.reveal, finishHide, present]);
  const top = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: (opacity.value - 1) * 8 }],
  }));
  const bottom = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: (1 - opacity.value) * 8 }],
  }));
  const insets = useSafeAreaInsets();
  const wide = width > height && width >= 600;
  const marginHorizontal = wide ? Math.max(16, insets.left, insets.right, (width - 480) / 2) : 12;
  const {
    text: menuPrimary,
    muted: menuMuted,
    overlay: menuBackground,
    track: menuTrack,
  } = readerAppearance[menuDark ? 'dark' : 'light'];
  if (!visible && !present) return null;
  const page = sliderPage ?? currentPage;
  const last = Math.max(1, comic.pages.length - 1);
  const inverted = readingDirection === 'rtl';
  const showPairing = pageMode === 'double' && !!onToggleDoubleCoverSolo;
  return (
    <>
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        accessibilityElementsHidden={!visible}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
        style={[
          top,
          styles.readerTop,
          styles.readerMenuSurface,
          styles.readerOverlay,
          {
            marginHorizontal,
            paddingTop: notch ? Math.min(insets.top, 12) : 0,
            height: (wide ? 56 : notch ? 76 : 66) * Math.max(1, fontScale),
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
        pointerEvents={visible ? 'auto' : 'none'}
        accessibilityElementsHidden={!visible}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
        style={[
          bottom,
          styles.epubBottom,
          styles.readerMenuSurface,
          styles.readerOverlay,
          {
            backgroundColor: menuBackground,
            marginHorizontal,
            bottom: 10,
            flexDirection: wide ? 'row' : 'column',
            alignItems: wide ? 'center' : 'stretch',
            paddingBottom: 6,
            paddingTop: 8,
          },
        ]}
      >
        <View style={{ flex: wide ? 1 : undefined, height: 48, justifyContent: 'center' }}>
          <View
            pointerEvents="none"
            style={[
              controlTrack.rail,
              {
                backgroundColor: menuTrack,
                flexDirection: inverted ? 'row-reverse' : 'row',
              },
            ]}
          >
            <View
              style={[
                controlTrack.rail,
                {
                  flexGrow: page / last,
                  flexBasis: 30,
                  padding: 4,
                  alignItems: inverted ? 'flex-start' : 'flex-end',
                  backgroundColor: comic.pages.length > 1 ? tokens.colors.accent : menuTrack,
                },
              ]}
            >
              <View style={controlTrack.thumb} />
            </View>
          </View>
          <NativeSlider
            accessibilityLabel="阅读进度"
            inverted={inverted}
            style={{ position: 'absolute', width: '100%', height: 48, opacity: 0.01 }}
            minimumValue={0}
            maximumValue={last}
            step={1}
            value={currentPage}
            disabled={comic.pages.length < 2}
            accessibilityValue={{ min: 1, max: comic.pages.length, now: page + 1 }}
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
        </View>
        <View
          style={[
            styles.quickActions,
            wide && { width: showPairing ? Math.min(296, 248 * Math.max(1, fontScale)) : Math.min(248, 192 * Math.max(1, fontScale)), marginLeft: 8 },
          ]}
        >
          <IconButton
            name="list-outline"
            label="章节目录"
            color={menuPrimary}
            onPress={() => openDirectory()}
          />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityLabel={`第 ${page + 1} 页，共 ${comic.pages.length} 页`}
            style={[styles.epubCounter, { color: menuPrimary, fontVariant: ['tabular-nums'] }]}
          >
            <Text style={{ color: tokens.colors.accentText }}>{page + 1}</Text>
            <Text style={{ color: menuMuted }}>
              {'   /   '}
              {comic.pages.length}
            </Text>
          </Text>
          {showPairing && (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={doubleCoverSolo
                ? '双页配对，封面单独成页，切换为第 1、2 页配对'
                : '双页配对，第 1、2 页配对，切换为封面单独成页'}
              accessibilityState={{ selected: doubleCoverSolo }}
              onPress={onToggleDoubleCoverSolo}
              style={{ width: 68, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 22 }}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.25}
                style={{ fontSize: 13, fontWeight: '600', color: doubleCoverSolo ? tokens.colors.accentText : menuPrimary }}
              >
                {doubleCoverSolo ? '1|2-3' : '1-2|3-4'}
              </Text>
            </PressableScale>
          )}
          <IconButton name="options-outline" label="详细设置" color={menuPrimary} onPress={openSettings} />
        </View>
      </Animated.View>
    </>
  );
}
