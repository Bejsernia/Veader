import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EpubComic } from '../../content';
import type { StoredBook, StoredChapter } from '../../domain/models';
import type { ReaderDirection } from '../../reader/chapter-boundary';
import type { PageLoader } from '../../reader/page-loader';
import { spreadLayout } from '../../reader/spread-layout';
import { ChapterRow } from '../../ui/components/chapter-row';
import { EmptyState } from '../../ui/components/empty-state';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { useTheme } from '../../ui/theme';

export type OverviewTab = 'grid' | 'chapters' | 'bookmarks';

function LazyPageThumb({
  pageIndex,
  pageLoader,
  style,
}: {
  pageIndex: number;
  pageLoader?: PageLoader;
  style?: object;
}) {
  const { isDark } = useTheme();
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
      // Short defer avoids flooding SMB/SAF while rapidly flinging through 380+ pages.
      const timer = setTimeout(() => {
        if (!active) return;
        void pageLoader.load(pageIndex).catch(() => undefined);
      }, 90);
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
      style={[
        {
          flex: 1,
          backgroundColor: isDark ? '#1B1B22' : '#ECE6DC',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        style,
      ]}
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
        <Text
          style={{
            fontSize: 10,
            color: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(29,28,34,0.22)',
            fontVariant: ['tabular-nums'],
          }}
        >
          {pageIndex + 1}
        </Text>
      )}
    </View>
  );
}

export function PageOverviewSheet({
  visible,
  initialTab = 'grid',
  pageMode = 'single',
  comic,
  book,
  chapters,
  currentPage,
  readingDirection,
  doubleCoverSolo,
  pageLoader,
  bookmarks,
  onClose,
  onSelectPage,
  onSelectChapter,
  onRemoveBookmark,
}: {
  visible: boolean;
  initialTab?: OverviewTab;
  pageMode?: 'single' | 'double';
  comic: EpubComic;
  book: StoredBook;
  chapters: StoredChapter[];
  currentPage: number;
  readingDirection: ReaderDirection;
  doubleCoverSolo: boolean;
  pageLoader?: PageLoader;
  bookmarks: number[];
  onClose: () => void;
  onSelectPage: (pageIndex: number) => void;
  onSelectChapter?: (chapter: StoredChapter) => void;
  onRemoveBookmark?: (pageIndex: number) => void;
}) {
  const { tokens, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const hasMultipleChapters = chapters.length > 1;
  const resolvedInitial: OverviewTab =
    initialTab === 'chapters' && !hasMultipleChapters ? 'grid' : initialTab;
  const [tab, setTab] = useState<OverviewTab>(resolvedInitial);

  useEffect(() => {
    if (visible) {
      setTab(initialTab === 'chapters' && !hasMultipleChapters ? 'grid' : initialTab);
    }
  }, [hasMultipleChapters, initialTab, visible]);

  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);
  const sortedBookmarks = useMemo(() => [...bookmarkSet].sort((a, b) => a - b), [bookmarkSet]);

  const layout = useMemo(
    () => spreadLayout(comic.pages.length, readingDirection, true, doubleCoverSolo),
    [comic.pages.length, readingDirection, doubleCoverSolo],
  );
  const spreadGroups = useMemo(() => {
    const groups = Array.from({ length: layout.groupCount }, (_, group) => layout.pages(group));
    return readingDirection === 'rtl' ? groups.reverse() : groups;
  }, [layout, readingDirection]);
  const singlePageIndices = useMemo(
    () => Array.from({ length: comic.pages.length }, (_, index) => index),
    [comic.pages.length],
  );

  if (!visible) return null;

  const sidePad = 14;
  const isSingle = pageMode === 'single';
  const gridGap = isSingle ? 10 : 12;
  const singleCols = 3;
  const singleCardWidth = Math.max(88, (width - sidePad * 2 - gridGap * (singleCols - 1)) / singleCols);
  const singleCardHeight = Math.round(singleCardWidth / 0.70);
  const singleRowStride = singleCardHeight + 10;

  const doubleCardWidth = Math.max(120, (width - sidePad * 2 - gridGap) / 2);
  const doubleCardHeight = Math.round(doubleCardWidth * 0.72);
  const doubleRowStride = doubleCardHeight + 12;

  const safeTop = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight ?? 32) : 20);
  const topBarHeight = safeTop + 60;
  const glassBg = isDark ? 'rgba(28,28,35,0.94)' : 'rgba(255,255,255,0.95)';
  const glassBorder = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(29,28,34,0.12)';
  const backdropBg = isDark ? '#0B0B0E' : '#F5F2EC';

  const tabs: ReadonlyArray<{ key: OverviewTab; icon: keyof typeof Ionicons.glyphMap; label: string }> = [
    { key: 'grid', icon: 'grid-outline', label: '全书缩略图网格' },
    ...(hasMultipleChapters
      ? [{ key: 'chapters' as const, icon: 'list-outline' as const, label: '章节目录' }]
      : []),
    { key: 'bookmarks', icon: 'bookmark-outline', label: '书签列表' },
  ];

  const currentChapterIndex = Math.max(0, chapters.findIndex((item) => item.id === book.id));
  const chapterRowHeight = Math.max(66, Math.ceil(58 * fontScale + 18));
  const currentSingleRow = Math.max(0, Math.floor(currentPage / singleCols) - 1);
  const maxSingleRow = Math.max(0, Math.ceil(singlePageIndices.length / singleCols) - 1);
  const currentSpreadIndex = Math.max(0, spreadGroups.findIndex((pages) => pages.includes(currentPage)));
  const currentSpreadRow = Math.max(0, Math.floor(currentSpreadIndex / 2) - 1);
  const maxSpreadRow = Math.max(0, Math.ceil(spreadGroups.length / 2) - 1);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[StyleSheet.absoluteFill, { backgroundColor: backdropBg }]}>
        {tab === 'grid' && isSingle && (
          <FlatList
            key="single-3"
            testID="overview-single-grid"
            data={singlePageIndices}
            numColumns={singleCols}
            keyExtractor={(idx) => String(idx)}
            initialScrollIndex={Math.min(currentSingleRow, maxSingleRow)}
            getItemLayout={(_, index) => ({
              length: singleRowStride,
              offset: singleRowStride * index,
              index,
            })}
            windowSize={5}
            initialNumToRender={15}
            maxToRenderPerBatch={12}
            removeClippedSubviews
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingTop: topBarHeight + 10,
              paddingBottom: insets.bottom + 28,
              paddingHorizontal: sidePad,
            }}
            columnWrapperStyle={{ gap: gridGap, marginBottom: 10 }}
            renderItem={({ item: pageIndex }) => {
              const isCurrent = pageIndex === currentPage;
              const isBookmarked = bookmarkSet.has(pageIndex);
              return (
                <PressableScale
                  scale={0.96}
                  accessibilityRole="button"
                  accessibilityLabel={`跳转到第 ${pageIndex + 1} 页`}
                  onPress={() => {
                    onSelectPage(pageIndex);
                    onClose();
                  }}
                  style={{
                    width: singleCardWidth,
                    height: singleCardHeight,
                    borderRadius: 2.5,
                    overflow: 'hidden',
                    position: 'relative',
                    backgroundColor: isDark ? '#141418' : '#FFFFFF',
                    borderWidth: isCurrent ? 2 : StyleSheet.hairlineWidth,
                    borderColor: isCurrent
                      ? tokens.colors.accent
                      : isDark
                        ? 'rgba(255,255,255,0.12)'
                        : 'rgba(29,28,34,0.10)',
                  }}
                >
                  <LazyPageThumb pageIndex={pageIndex} pageLoader={pageLoader} />
                  {isBookmarked && (
                    <View
                      pointerEvents="none"
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        backgroundColor: 'rgba(18,18,22,0.74)',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons name="bookmark" size={11} color={tokens.colors.accent} />
                    </View>
                  )}
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      bottom: 4,
                      right: 4,
                      paddingHorizontal: 5,
                      paddingVertical: 1.5,
                      borderRadius: 3,
                      backgroundColor: isCurrent
                        ? tokens.colors.accent
                        : 'rgba(12,12,15,0.74)',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10.5,
                        lineHeight: 13,
                        fontWeight: '700',
                        fontVariant: ['tabular-nums'],
                        color: isCurrent ? '#121216' : '#F4F3F7',
                      }}
                    >
                      {pageIndex + 1}
                    </Text>
                  </View>
                </PressableScale>
              );
            }}
          />
        )}

        {tab === 'grid' && !isSingle && (
          <FlatList
            key="double-2"
            testID="overview-spread-grid"
            data={spreadGroups}
            numColumns={2}
            keyExtractor={(pages) => pages.join('-')}
            initialScrollIndex={Math.min(currentSpreadRow, maxSpreadRow)}
            getItemLayout={(_, index) => ({
              length: doubleRowStride,
              offset: doubleRowStride * index,
              index,
            })}
            windowSize={5}
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            removeClippedSubviews
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingTop: topBarHeight + 10,
              paddingBottom: insets.bottom + 28,
              paddingHorizontal: sidePad,
            }}
            columnWrapperStyle={{ gap: gridGap, marginBottom: 12 }}
            renderItem={({ item: pages }) => {
              const hasCurrent = pages.includes(currentPage);
              return (
                <View
                  style={{
                    width: doubleCardWidth,
                    height: doubleCardHeight,
                    borderRadius: 3,
                    overflow: 'hidden',
                    flexDirection: 'row',
                    backgroundColor: isDark ? '#141418' : '#FFFFFF',
                    borderWidth: hasCurrent ? 2 : StyleSheet.hairlineWidth,
                    borderColor: hasCurrent
                      ? tokens.colors.accent
                      : isDark
                        ? 'rgba(255,255,255,0.12)'
                        : 'rgba(29,28,34,0.10)',
                  }}
                >
                  {pages.map((pageIndex, halfIndex) => {
                    const isCurrentHalf = pageIndex === currentPage;
                    const isBookmarked = bookmarkSet.has(pageIndex);
                    return (
                      <PressableScale
                        key={pageIndex}
                        scale={0.97}
                        accessibilityRole="button"
                        accessibilityLabel={`跳转到第 ${pageIndex + 1} 页`}
                        onPress={() => {
                          onSelectPage(pageIndex);
                          onClose();
                        }}
                        style={{
                          flex: 1,
                          height: '100%',
                          position: 'relative',
                          borderLeftWidth: halfIndex > 0 ? StyleSheet.hairlineWidth : 0,
                          borderLeftColor: isDark ? 'rgba(0,0,0,0.65)' : 'rgba(29,28,34,0.18)',
                        }}
                      >
                        <LazyPageThumb pageIndex={pageIndex} pageLoader={pageLoader} />
                        {isBookmarked && (
                          <View
                            pointerEvents="none"
                            style={{
                              position: 'absolute',
                              top: 4,
                              right: 4,
                              width: 18,
                              height: 18,
                              borderRadius: 9,
                              backgroundColor: 'rgba(18,18,22,0.72)',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Ionicons name="bookmark" size={11} color={tokens.colors.accent} />
                          </View>
                        )}
                        <View
                          pointerEvents="none"
                          style={{
                            position: 'absolute',
                            bottom: 4,
                            [halfIndex === 0 ? 'left' : 'right']: 4,
                            paddingHorizontal: 5,
                            paddingVertical: 1.5,
                            borderRadius: 3,
                            backgroundColor: isCurrentHalf
                              ? tokens.colors.accent
                              : 'rgba(12,12,15,0.74)',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10.5,
                              lineHeight: 13,
                              fontWeight: '700',
                              fontVariant: ['tabular-nums'],
                              color: isCurrentHalf ? '#121216' : '#F4F3F7',
                            }}
                          >
                            {pageIndex + 1}
                          </Text>
                        </View>
                      </PressableScale>
                    );
                  })}
                </View>
              );
            }}
          />
        )}

        {tab === 'chapters' && hasMultipleChapters && (
          <FlatList
            testID="overview-chapter-list"
            data={chapters}
            keyExtractor={(item) => String(item.id)}
            initialScrollIndex={Math.max(0, currentChapterIndex - 2)}
            getItemLayout={(_, index) => ({
              length: chapterRowHeight,
              offset: chapterRowHeight * index,
              index,
            })}
            contentContainerStyle={{
              paddingTop: topBarHeight + 8,
              paddingBottom: insets.bottom + 28,
            }}
            renderItem={({ item, index }) => (
              <ChapterRow
                rowHeight={chapterRowHeight}
                number={item.chapterNumber}
                title={item.chapterTitle}
                meta={item.format.toUpperCase()}
                progress={item.progress}
                current={item.id === book.id}
                divider={index < chapters.length - 1}
                onPress={() => {
                  onClose();
                  onSelectChapter?.(item);
                }}
              />
            )}
          />
        )}

        {tab === 'bookmarks' && (
          sortedBookmarks.length ? (
            <FlatList
              testID="overview-bookmark-list"
              data={sortedBookmarks}
              keyExtractor={(idx) => String(idx)}
              contentContainerStyle={{
                paddingTop: topBarHeight + 12,
                paddingBottom: insets.bottom + 28,
                paddingHorizontal: sidePad,
                gap: 10,
              }}
              renderItem={({ item: pageIndex }) => (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    padding: 10,
                    borderRadius: 12,
                    backgroundColor: tokens.colors.surface,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: glassBorder,
                  }}
                >
                  <PressableScale
                    scale={0.985}
                    accessibilityRole="button"
                    accessibilityLabel={`跳转到书签第 ${pageIndex + 1} 页`}
                    onPress={() => {
                      onSelectPage(pageIndex);
                      onClose();
                    }}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  >
                    <View style={{ width: 42, height: 60, borderRadius: 2, overflow: 'hidden' }}>
                      <LazyPageThumb pageIndex={pageIndex} pageLoader={pageLoader} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={{
                          fontSize: 15,
                          fontWeight: '600',
                          color: tokens.colors.text,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        第 {pageIndex + 1} 页
                      </Text>
                      <Text
                        style={{
                          fontSize: 12,
                          color: tokens.colors.mutedText,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        共 {comic.pages.length} 页 · {Math.round((pageIndex / Math.max(1, comic.pages.length - 1)) * 100)}%
                      </Text>
                    </View>
                  </PressableScale>
                  {onRemoveBookmark && (
                    <IconButton
                      name="trash-outline"
                      label={`删除第 ${pageIndex + 1} 页书签`}
                      color={tokens.colors.danger}
                      size={18}
                      onPress={() => onRemoveBookmark(pageIndex)}
                    />
                  )}
                </View>
              )}
            />
          ) : (
            <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 28 }}>
              <EmptyState
                icon="bookmark-outline"
                title="暂无书签"
                description="阅读时轻点屏幕唤出菜单，点击底部书签按钮即可收藏当前页。"
              />
            </View>
          )
        )}

        {/* Floating top glass segmented capsule + close button */}
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            paddingTop: safeTop + 8,
            paddingHorizontal: sidePad,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              height: 44,
              padding: 4,
              borderRadius: 999,
              backgroundColor: glassBg,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: glassBorder,
              gap: 4,
            }}
          >
            {tabs.map((item) => {
              const active = tab === item.key;
              return (
                <PressableScale
                  key={item.key}
                  scale={0.94}
                  accessibilityRole="tab"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => setTab(item.key)}
                  style={{
                    width: 50,
                    height: 36,
                    borderRadius: 999,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? tokens.colors.primary : 'transparent',
                  }}
                >
                  <Ionicons
                    name={active ? (item.icon.replace(/-outline$/, '') as keyof typeof Ionicons.glyphMap) : item.icon}
                    size={19}
                    color={active ? tokens.colors.onPrimary : tokens.colors.mutedText}
                  />
                </PressableScale>
              );
            })}
          </View>
          <View style={{ position: 'absolute', right: sidePad, top: safeTop + 8 }}>
            <PressableScale
              scale={0.92}
              accessibilityRole="button"
              accessibilityLabel="关闭全书预览"
              onPress={onClose}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: glassBg,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: glassBorder,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="close" size={21} color={tokens.colors.text} />
            </PressableScale>
          </View>
        </View>
      </View>
    </Modal>
  );
}
