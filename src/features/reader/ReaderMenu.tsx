import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PageRuler, hasNativePageRuler } from './PageRuler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import type { EpubComic } from '../../content';
import type { ReaderDirection } from '../../reader/chapter-boundary';
import type { PageLoader } from '../../reader/page-loader';
import { spreadLayout } from '../../reader/spread-layout';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { withAlpha } from '../../ui/components/smooth-gradient';
import { motionEasing, motionSpring } from '../../ui/motion';
import { useScreenStyles } from '../../ui/screen-styles';
import { useTheme, readerAppearance } from '../../ui/theme';
import type { OverviewTab } from './PageOverviewSheet';

function RulerPeekCard({
  pageIndex,
  label,
  pageCount,
  pageLoader,
  bottomOffset,
}: {
  pageIndex: number;
  label: string;
  pageCount: number;
  pageLoader?: PageLoader;
  bottomOffset: number;
}) {
  const { tokens, isDark } = useTheme();
  const [uri, setUri] = useState<string | undefined>(() => pageLoader?.getState(pageIndex).uri);

  useEffect(() => {
    if (!pageLoader) return;
    let active = true;
    const cached = pageLoader.getState(pageIndex).uri;
    setUri(cached);
    const unsubscribe = pageLoader.subscribe((state) => {
      if (active && state.index === pageIndex && state.status === 'ready' && state.uri) {
        setUri(state.uri);
      }
    });
    if (!cached) {
      // Debounce thumbnail loads so native 120Hz ruler flings never stall.
      const timer = setTimeout(() => {
        if (!active) return;
        void pageLoader.load(pageIndex).catch(() => undefined);
      }, 120);
      return () => {
        active = false;
        clearTimeout(timer);
        unsubscribe();
      };
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, [pageIndex, pageLoader]);

  return (
    <View
      testID="ruler-peek-card"
      pointerEvents="none"
      style={{
        position: 'absolute',
        alignSelf: 'center',
        bottom: bottomOffset,
        width: 82,
        borderRadius: 3,
        overflow: 'hidden',
        backgroundColor: isDark ? '#18181F' : '#FFFFFF',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(29,28,34,0.16)',
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.42,
        shadowRadius: 12,
        elevation: 16,
        zIndex: 26,
      }}
    >
      <View
        style={{
          width: 82,
          height: 114,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isDark ? '#121216' : '#F3EFE6',
        }}
      >
        {uri ? (
          <Image
            source={uri}
            recyclingKey={uri}
            contentFit="cover"
            cachePolicy="memory-disk"
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <Text style={{ fontSize: 16, fontWeight: '700', color: tokens.colors.mutedText, fontVariant: ['tabular-nums'] }}>
            {pageIndex + 1}
          </Text>
        )}
      </View>
      <View
        style={{
          paddingVertical: 3,
          paddingHorizontal: 6,
          backgroundColor: isDark ? 'rgba(18,18,22,0.94)' : 'rgba(255,255,255,0.94)',
          alignItems: 'center',
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            fontSize: 10.5,
            lineHeight: 13,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
            color: tokens.colors.accentText,
          }}
        >
          {label} / {pageCount}
        </Text>
      </View>
    </View>
  );
}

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
  coverUri?: string | null;
  pageLoader?: PageLoader;
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
  onTogglePageMode?: () => void;
  openOverview?: (tab: OverviewTab) => void;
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
  coverUri,
  pageLoader,
  isBookmarked = false,
  onToggleBookmark,
  onTogglePageMode,
  openOverview,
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
  const sideCapsuleStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: (1 - opacity.value) * 12 }],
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
  const capsuleBorder = menuDark ? 'rgba(255,255,255,0.10)' : 'rgba(29,28,34,0.09)';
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
  const showSideCapsule = !!(onToggleBookmark || onTogglePageMode);
  const peekBottom = Math.max(12, insets.bottom + 4) + (wide ? 80 : nativePortraitCounter ? 156 : 148);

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
            justifyContent: 'space-between',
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
        {openOverview && (
          <PressableScale
            scale={0.92}
            accessibilityRole="button"
            accessibilityLabel="全书页面预览"
            onPress={() => openOverview('grid')}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              overflow: 'hidden',
              backgroundColor: menuDark ? 'rgba(255,255,255,0.09)' : 'rgba(29,28,34,0.07)',
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: capsuleBorder,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {coverUri ? (
              <Image
                source={coverUri}
                recyclingKey={coverUri}
                contentFit="cover"
                cachePolicy="memory-disk"
                style={StyleSheet.absoluteFill}
              />
            ) : (
              <Ionicons name="grid-outline" size={18} color={menuPrimary} />
            )}
          </PressableScale>
        )}
      </Animated.View>

      {showSideCapsule && (
        <Animated.View
          testID="reader-thumb-capsule"
          pointerEvents={visible ? 'auto' : 'none'}
          accessibilityElementsHidden={!visible}
          importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
          style={[
            sideCapsuleStyle,
            {
              position: 'absolute',
              right: wide ? marginHorizontal : 14,
              bottom: (wide ? 96 : nativePortraitCounter ? 186 : 176) + insets.bottom,
              width: 46,
              borderRadius: 23,
              paddingVertical: 4,
              backgroundColor: menuBackground,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: capsuleBorder,
              alignItems: 'center',
              gap: 2,
              zIndex: 22,
              elevation: 18,
            },
          ]}
        >
          {onToggleBookmark && (
            <PressableScale
              scale={0.9}
              accessibilityRole="button"
              accessibilityLabel={isBookmarked ? '取消当前页书签' : '添加当前页书签'}
              accessibilityState={{ selected: isBookmarked }}
              onPress={onToggleBookmark}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons
                name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
                size={20}
                color={isBookmarked ? tokens.colors.accent : menuPrimary}
              />
            </PressableScale>
          )}
          {onTogglePageMode && (
            <PressableScale
              scale={0.9}
              accessibilityRole="button"
              accessibilityLabel={pageMode === 'double' ? '切换为单页模式' : '切换为双页模式'}
              accessibilityState={{ selected: pageMode === 'double' }}
              onPress={onTogglePageMode}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons
                name={pageMode === 'double' ? 'book' : 'book-outline'}
                size={20}
                color={pageMode === 'double' ? tokens.colors.accent : menuPrimary}
              />
            </PressableScale>
          )}
          <PressableScale
            scale={0.9}
            accessibilityRole="button"
            accessibilityLabel="快捷阅读设置"
            onPress={openSettings}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="options-outline" size={20} color={menuPrimary} />
          </PressableScale>
        </Animated.View>
      )}

      {visible && sliderPage !== undefined && pageLoader && (
        <RulerPeekCard
          pageIndex={sliderPage}
          label={spreadLabel}
          pageCount={comic.pages.length}
          pageLoader={pageLoader}
          bottomOffset={peekBottom}
        />
      )}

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
