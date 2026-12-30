import React, { useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PageRuler, hasNativePageRuler } from './PageRuler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import type { EpubComic } from '../../content';
import type { ReaderDirection } from '../../reader/chapter-boundary';
import { spreadLayout } from '../../reader/spread-layout';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { withAlpha } from '../../ui/components/smooth-gradient';
import { motionEasing, motionSpring } from '../../ui/motion';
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
    opacity.value = visible
      ? withSpring(1, motionSpring)
      : withTiming(
          0,
          { duration: tokens.motion.reveal, easing: motionEasing },
          (finished) => {
            if (finished) runOnJS(finishHide)();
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
  } = readerAppearance[menuDark ? 'dark' : 'light'];
  const surfaceHex = menuDark ? '#16161B' : '#FFFFFF';
  const capsuleBorder = menuDark ? 'rgba(255,255,255,0.09)' : 'rgba(29,28,34,0.08)';
  const layout = React.useMemo(
    () => spreadLayout(comic.pages.length, readingDirection, pageMode === 'double', doubleCoverSolo),
    [comic.pages.length, readingDirection, pageMode, doubleCoverSolo],
  );
  const onSeekRef = React.useRef(onSeek);
  onSeekRef.current = onSeek;
  const stableSeek = React.useCallback((target: number) => {
    onSeekRef.current(target);
  }, []);
  React.useEffect(() => setSliderPage(undefined), [width, pageMode, readingDirection, doubleCoverSolo, comic.pages.length]);
  if (!visible && !present) return null;
  const page = sliderPage ?? currentPage;
  const currentGroup = layout.toGroup(page);
  const spreadLabel =
    pageMode === 'double' && layout.pages(currentGroup).length > 1
      ? (layout.firstPage(currentGroup) + 1) + '–' + (layout.firstPage(currentGroup) + 2)
      : String(page + 1);
  const showPairing = pageMode === 'double' && !!onToggleDoubleCoverSolo;
  const nativePortraitCounter = !wide && hasNativePageRuler();

  const counterText = (centered: boolean) => (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      accessibilityLabel={`第 ${page + 1} 页，共 ${comic.pages.length} 页`}
      style={[
        centered
          ? { fontSize: 15, lineHeight: 20, fontWeight: '600', textAlign: 'center', marginBottom: 8 }
          : styles.epubCounter,
        { color: menuPrimary, fontVariant: ['tabular-nums'] },
      ]}
    >
      <Text style={{ color: tokens.colors.accentText }}>{spreadLabel}</Text>
      <Text style={{ color: menuMuted }}>
        {' / '}
        {comic.pages.length}
      </Text>
    </Text>
  );

  const pairingButton = showPairing && (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={doubleCoverSolo
        ? '双页配对，封面单独成页，切换为第 1、2 页配对'
        : '双页配对，第 1、2 页配对，切换为封面单独成页'}
      accessibilityState={{ selected: doubleCoverSolo }}
      onPress={onToggleDoubleCoverSolo}
      style={{
        minWidth: 68,
        height: 36,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 18,
        backgroundColor: doubleCoverSolo
          ? withAlpha(tokens.colors.accent, menuDark ? 0.16 : 0.12)
          : (menuDark ? 'rgba(255,255,255,0.07)' : 'rgba(29,28,34,0.06)'),
      }}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.25}
        style={{ fontSize: 12.5, fontWeight: '600', color: doubleCoverSolo ? tokens.colors.accentText : menuPrimary }}
      >
        {doubleCoverSolo ? '1|2-3' : '1-2|3-4'}
      </Text>
    </PressableScale>
  );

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
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: capsuleBorder,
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
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: capsuleBorder,
            marginHorizontal,
            bottom: Math.max(12, insets.bottom + 4),
            flexDirection: wide ? 'row' : 'column',
            alignItems: wide ? 'center' : 'stretch',
            paddingBottom: wide ? 8 : 6,
            paddingTop: wide ? 8 : 12,
          },
        ]}
      >
        {!wide && !nativePortraitCounter && counterText(true)}
        <View style={{ flex: wide ? 1 : undefined, height: nativePortraitCounter ? 82 : 54, justifyContent: 'center' }}>
          {visible && comic.pages.length > 0 && (
            <PageRuler
              key={readingDirection + pageMode + doubleCoverSolo + comic.pages.length + ':' + width}
              layout={layout}
              page={currentPage}
              count={comic.pages.length}
              double={pageMode === 'double'}
              doubleCoverSolo={doubleCoverSolo}
              showCounter={nativePortraitCounter}
              color={menuMuted}
              surfaceColor={surfaceHex}
              dragging={sliderDraggingRef}
              preview={setSliderPage}
              seek={stableSeek}
            />
          )}
        </View>
        <View
          style={[
            styles.quickActions,
            wide && {
              width: showPairing ? Math.min(296, 248 * Math.max(1, fontScale)) : Math.min(248, 192 * Math.max(1, fontScale)),
              marginLeft: 8,
            },
          ]}
        >
          <IconButton
            name="list-outline"
            label="章节目录"
            color={menuPrimary}
            onPress={() => openDirectory()}
          />
          {wide ? counterText(false) : pairingButton || <View style={{ flex: 1 }} />}
          {wide && pairingButton}
          <IconButton name="options-outline" label="详细设置" color={menuPrimary} onPress={openSettings} />
        </View>
      </Animated.View>
    </>
  );
}
