import { shelfItems, sorts, filters, ShelfSort, ShelfFilter } from './shelf';
import {
  getCachedDetailViewMode,
  getCachedShelfColumns,
  loadDetailViewMode,
  loadShelfColumns,
  saveDetailViewMode,
  saveShelfColumns,
  type DetailViewMode,
} from '../../preferences';
import { ShelfAppearanceSheet, ShelfBookItem, ShelfRowLedge } from './ShelfComponents';
import { DetailSpineShowcase, ShelfSpineSeriesGroup } from './SpineShelfComponents';
import { BookCoversScreen } from './BookCoversScreen';
import { Book3DModal } from './Book3DViewer';
import { libraryRepository } from '../../data/library-repository';
import { lightImpact } from '../../ui/haptics';
import { useCoverTone } from '../../ui/cover-tone';
import { SmoothGradient, withAlpha } from '../../ui/components/smooth-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabLayout } from '../../ui/tab-layout';
import { FeaturedCover } from '../../ui/components/featured-cover';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActionMenu } from '../../ui/components/action-menu';
import { FlashList } from '@shopify/flash-list';
import { DailyBars } from '../stats/daily-bars';
import { currentWeekRows } from '../stats/chart-utils';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { motionSpring } from '../../ui/motion';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { tagRepository } from '../../data/tag-repository';
import type { LibrarySeries, LibraryTag, ReadingStatsSummary, StoredChapter, StoredSource } from '../../domain/models';
import { BookCover } from '../../ui/components/book-cover';
import { FloatingPanel, PanelHeader } from '../../ui/components/floating-panel';
import { Notice } from '../../ui/components/notice';
import { Button } from '../../ui/components/button';
import { ChapterRow } from '../../ui/components/chapter-row';
import { EmptyState } from '../../ui/components/empty-state';
import { PressableScale } from '../../ui/components/pressable-scale';
import { Screen } from '../../ui/components/screen';
import { ScreenHeader } from '../../ui/components/screen-header';
import { SectionHeader } from '../../ui/components/section-header';
import { SettingsGroup } from '../../ui/components/settings-group';
import { SettingsRow } from '../../ui/components/settings-row';
import { TagChip } from '../../ui/components/tag-chip';
import { TextField } from '../../ui/components/text-field';
import { getGridLayout } from '../../ui/layout';
import { useScreenStyles } from '../../ui/screen-styles';
import { useTheme } from '../../ui/theme';
import { ContinueReading } from '../shared/continue-reading';
import { IconButton } from '../../ui/components/icon-button';
import { ProgressBar } from '../../ui/components/progress-bar';
import { compactAuthor, formatReadingDuration } from '../shared/library-ui';
import { BangumiPanel } from './BangumiPanel';
import { chapterOfflineActions, downloadState, SeriesDownload, useOfflineFiles } from './offline-controls';

function matchesSource(item: LibrarySeries, source: StoredSource) {
  return item.sourceId === source.id || (!!source.endpoint && item.sourceUri.startsWith(source.endpoint));
}

function sourceTypeLabel(type: StoredSource['type']) {
  if (type === 'smb') return 'SMB';
  if (type === 'webdav') return 'WebDAV';
  if (type === 'ftp') return 'FTP';
  return '本地';
}

const sortIcons: Record<ShelfSort, keyof typeof Ionicons.glyphMap> = {
  默认顺序: 'sparkles-outline',
  最近阅读: 'time-outline',
  书名: 'text-outline',
  卷数最多: 'layers-outline',
  最近添加: 'calendar-outline',
};

function SeriesLibrary({
  series,
  sources,
  importing,
  refreshError,
  refreshLibraries,
  openSeries,
  continueSeries,
  openSources,
}: {
  series: LibrarySeries[];
  sources?: StoredSource[];
  importing: boolean;
  refreshError?: string;
  refreshLibraries: () => void;
  openSeries: (value: LibrarySeries, manage?: boolean) => void;
  continueSeries: (value: LibrarySeries) => void;
  openSources: () => void;
}) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const {
    tokens,
    isDark,
    shelfStyle = 'wood',
    shelfViewMode = 'cover',
    collectionStyle = 'stack',
    shelfShowTitles = true,
  } = useTheme();
  const { width, height, fontScale, rail } = useTabLayout();
  const [shelfColumns, setShelfColumns] = useState<2 | 3>(() => getCachedShelfColumns?.() ?? 3);
  const editedColumns = React.useRef(false);
  useEffect(() => {
    let active = true;
    void loadShelfColumns().then((value) => {
      if (active && !editedColumns.current) setShelfColumns((prev) => (prev === value ? prev : value));
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const grid = getGridLayout(width, fontScale, shelfColumns);
  const compactSearch = searching && rail;
  const [sort, setSort] = useState<ShelfSort>('默认顺序');
  const [filter, setFilter] = useState<ShelfFilter>('全部作品');
  const [selectedSourceId, setSelectedSourceId] = useState<number | 'all'>('all');
  const [sourceSheetOpen, setSourceSheetOpen] = useState(false);
  const [options, setOptions] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [selected, select] = useState<LibrarySeries>();
  const enabledSources = useMemo(() => (sources ?? []).filter((item) => item.enabled), [sources]);
  const activeSource = useMemo(
    () => (selectedSourceId === 'all' ? undefined : enabledSources.find((item) => item.id === selectedSourceId)),
    [enabledSources, selectedSourceId],
  );
  useEffect(() => {
    if (selectedSourceId !== 'all' && !enabledSources.some((item) => item.id === selectedSourceId)) {
      setSelectedSourceId('all');
    }
  }, [enabledSources, selectedSourceId]);
  const sourceFilteredSeries = useMemo(
    () => (activeSource ? series.filter((item) => matchesSource(item, activeSource)) : series),
    [activeSource, series],
  );
  const visible = useMemo(
    () => shelfItems(sourceFilteredSeries, query, sort, filter),
    [query, sourceFilteredSeries, sort, filter],
  );
  const recentReading = useMemo(
    () =>
      series
        .filter((item) => item.currentChapterId !== null)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 3),
    [series],
  );
  const isSpineShelf = shelfViewMode === 'spine';
  const activeColumns = isSpineShelf ? (width >= 760 ? 3 : 2) : grid.columns;
  const shelfGutter = Math.max(grid.gutter, 12);
  const handleChangeColumns = (value: 2 | 3) => {
    editedColumns.current = true;
    setShelfColumns(value);
    void saveShelfColumns(value).catch(console.warn);
  };
  useEffect(() => {
    if (!searching) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSearching(false);
      setQuery('');
      return true;
    });
    return () => sub.remove();
  }, [searching]);

  return (
    <>
      <FlashList
        key={`${shelfViewMode}-${activeColumns}`}
        estimatedListSize={{ width, height }}
        estimatedItemSize={isSpineShelf ? 196 : grid.cardWidth * 1.48 + (shelfShowTitles ? 34 : 18)}
        extraData={`${width}:${fontScale}:${shelfStyle}:${shelfViewMode}:${collectionStyle}:${shelfShowTitles}:${visible.length}:${isDark}`}
        data={visible}
        numColumns={activeColumns}
        keyExtractor={(item) => String(item.id)}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          padding: compactSearch ? 4 : 16,
          paddingHorizontal: grid.pageInset,
          paddingBottom: 28,
        }}
        ListHeaderComponent={
          <View>
            {compactSearch ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <TextField
                    hideLabel
                    label="搜索作品"
                    value={query}
                    onChangeText={setQuery}
                    autoFocus
                    placeholder="作品名、作者或标签"
                  />
                </View>
                <IconButton
                  name="close"
                  label="关闭搜索"
                  onPress={() => {
                    setSearching(false);
                    setQuery('');
                  }}
                />
              </View>
            ) : (
              <>
                <ScreenHeader
                  primary
                  title="书架"
                  style={{ marginBottom: 10 }}
                  trailing={
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <IconButton
                        name={searching ? 'close' : 'search'}
                        label={searching ? '关闭搜索' : '搜索作品'}
                        onPress={() => {
                          setSearching(!searching);
                          setQuery('');
                        }}
                      />
                      <IconButton
                        name="color-palette-outline"
                        label="书架外观"
                        onPress={() => setAppearanceOpen(true)}
                      />
                      <ActionMenu
                        title="书架管理"
                        actions={[
                          {
                            title: importing ? '正在刷新漫画源…' : '刷新漫画源',
                            icon: 'refresh-outline',
                            run: importing ? undefined : refreshLibraries,
                          },
                          { title: '管理漫画源', icon: 'folder-open-outline', run: openSources },
                        ]}
                      />
                    </View>
                  }
                />
                {searching && (
                  <View style={{ marginBottom: 8 }}>
                    <TextField
                      label="搜索作品"
                      value={query}
                      onChangeText={setQuery}
                      autoFocus
                      placeholder="作品名、作者或标签"
                    />
                  </View>
                )}
              </>
            )}
            {!searching && !!refreshError && <Notice message={refreshError} error />}
            {!searching && recentReading.length > 0 && (
              <ContinueReading
                items={recentReading}
                onSelect={continueSeries}
                pageInset={grid.pageInset}
              />
            )}
            {searching ? (
              <SectionHeader
                title="搜索结果"
                trailing={
                  <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
                    {visible.length} 部
                  </Text>
                }
              />
            ) : (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginTop: 12,
                  marginBottom: 12,
                  gap: 8,
                }}
              >
                {enabledSources.length > 0 && (
                  <PressableScale
                    scale={0.96}
                    accessibilityRole="button"
                    accessibilityLabel="切换漫画源"
                    accessibilityState={{ selected: !!activeSource }}
                    onPress={() => setSourceSheetOpen(true)}
                    style={{
                      height: 32,
                      paddingHorizontal: 11,
                      borderRadius: tokens.radius.pill,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      backgroundColor: activeSource ? tokens.colors.primary : tokens.colors.surface,
                      borderWidth: activeSource ? 0 : StyleSheet.hairlineWidth,
                      borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(29,28,34,0.12)',
                    }}
                  >
                    <Ionicons
                      name={
                        activeSource
                          ? activeSource.type === 'local'
                            ? 'folder-outline'
                            : 'server-outline'
                          : 'layers-outline'
                      }
                      size={13.5}
                      color={activeSource ? tokens.colors.onPrimary : tokens.colors.text}
                    />
                    <Text
                      numberOfLines={1}
                      style={{
                        maxWidth: 120,
                        fontSize: 12.5,
                        lineHeight: 16,
                        fontWeight: '600',
                        color: activeSource ? tokens.colors.onPrimary : tokens.colors.text,
                      }}
                    >
                      {activeSource ? activeSource.name : '全部来源'}
                    </Text>
                    <Ionicons
                      name="chevron-down"
                      size={13.5}
                      color={activeSource ? tokens.colors.onPrimary : tokens.colors.mutedText}
                    />
                  </PressableScale>
                )}
                <View style={{ flex: 1 }} />
                <Text
                  style={[
                    tokens.typography.caption,
                    { color: tokens.colors.mutedText, marginRight: -4 },
                  ]}
                >
                  {visible.length} 部
                </Text>
                <IconButton name="options-outline" label="排序和筛选" onPress={() => setOptions(true)} />
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          series.length === 0 ? (
            <EmptyState
              title="尚未设置漫画库"
              description="选择漫画源，每个一级子文件夹会作为一本作品，其中的文件按章节整理。"
              actionLabel="添加漫画源"
              onAction={openSources}
            />
          ) : (
            <EmptyState
              icon="search-outline"
              title="没有匹配的作品"
              description="试试其他作品名、作者或标签。"
            />
          )
        }
        renderItem={({ item, index }) =>
          isSpineShelf ? (
            <ShelfSpineSeriesGroup
              series={item}
              collectionStyle={collectionStyle}
              shelfStyle={shelfStyle}
              showTitle={shelfShowTitles}
              columnIndex={index % activeColumns}
              columnCount={activeColumns}
              isFirstInRow={index % activeColumns === 0}
              isLastInRow={index % activeColumns === activeColumns - 1}
              isLastItem={index === visible.length - 1}
              gutter={shelfGutter}
              onPress={() => openSeries(item)}
              onLongPress={() => {
                lightImpact();
                select(item);
              }}
            />
          ) : (
            <ShelfBookItem
              series={item}
              collectionStyle={collectionStyle}
              shelfStyle={shelfStyle}
              showTitle={shelfShowTitles}
              columnIndex={index % activeColumns}
              columnCount={activeColumns}
              isFirstInRow={index % activeColumns === 0}
              isLastInRow={index % activeColumns === activeColumns - 1}
              isLastItem={index === visible.length - 1}
              gutter={shelfGutter}
              onPress={() => openSeries(item)}
              onLongPress={() => {
                lightImpact();
                select(item);
              }}
            />
          )
        }
      />
      <ShelfAppearanceSheet
        visible={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
        columns={width < 600 && width >= 360 ? shelfColumns : undefined}
        onChangeColumns={width < 600 && width >= 360 ? handleChangeColumns : undefined}
      />
      <FloatingPanel visible={sourceSheetOpen} onClose={() => setSourceSheetOpen(false)} maxHeight="75%">
        <PanelHeader
          title="切换漫画源"
          trailing={<IconButton name="close" label="关闭漫画源切换" onPress={() => setSourceSheetOpen(false)} />}
        />
        <ScrollView style={{ flexShrink: 1 }}>
          <SettingsGroup>
            <SettingsRow
              title="全部来源"
              value={series.length + ' 部'}
              onPress={() => {
                setSelectedSourceId('all');
                setSourceSheetOpen(false);
              }}
              control={selectedSourceId === 'all' ? <Ionicons name="checkmark-circle" size={20} color={tokens.colors.accent} /> : false}
            />
            {enabledSources.map((source) => {
              const count = series.filter((item) => matchesSource(item, source)).length;
              const selectedItem = selectedSourceId === source.id;
              return (
                <SettingsRow
                  key={source.id}
                  title={source.name}
                  value={`${sourceTypeLabel(source.type)} · ${count} 部`}
                  onPress={() => {
                    setSelectedSourceId(source.id);
                    setSourceSheetOpen(false);
                  }}
                  control={selectedItem ? <Ionicons name="checkmark-circle" size={20} color={tokens.colors.accent} /> : false}
                />
              );
            })}
            <SettingsRow
              title="管理漫画源"
              icon={<Ionicons name="folder-open-outline" size={19} color={tokens.colors.mutedText} />}
              onPress={() => {
                setSourceSheetOpen(false);
                openSources();
              }}
            />
          </SettingsGroup>
        </ScrollView>
      </FloatingPanel>
      <FloatingPanel visible={options} onClose={() => setOptions(false)} maxHeight="85%">
        <PanelHeader
          title="排序和筛选"
          trailing={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {(sort !== '默认顺序' || filter !== '全部作品') && (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="重置排序和筛选"
                  onPress={() => {
                    setSort('默认顺序');
                    setFilter('全部作品');
                  }}
                  style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '600', color: tokens.colors.accentText }}>重置</Text>
                </PressableScale>
              )}
              <IconButton name="checkmark" label="完成" onPress={() => setOptions(false)} />
            </View>
          }
        />
        <ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false}>
          <SectionHeader compact title="阅读状态" />
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4, marginBottom: 8 }}>
            {filters.map((value) => {
              const active = filter === value;
              const shortLabel = value === '全部作品' ? '全部' : value;
              return (
                <PressableScale
                  key={value}
                  scale={0.96}
                  accessibilityRole="radio"
                  accessibilityLabel={'状态筛选：' + value}
                  accessibilityState={{ checked: active }}
                  onPress={() => setFilter(value)}
                  style={{
                    flex: 1,
                    height: 36,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? tokens.colors.primary : tokens.colors.elevated,
                    borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                    borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(29,28,34,0.08)',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: active ? '600' : '500',
                      color: active ? tokens.colors.onPrimary : tokens.colors.text,
                    }}
                  >
                    {shortLabel}
                  </Text>
                </PressableScale>
              );
            })}
          </View>

          <SectionHeader compact title="排序方式" />
          <View
            style={{
              borderRadius: 16,
              overflow: 'hidden',
              backgroundColor: tokens.colors.surface,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(29,28,34,0.08)',
              marginBottom: 8,
            }}
          >
            {sorts.map((value, idx) => {
              const active = sort === value;
              return (
                <PressableScale
                  key={value}
                  scale={0.985}
                  accessibilityRole="radio"
                  accessibilityLabel={value}
                  accessibilityState={{ checked: active }}
                  onPress={() => setSort(value)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingHorizontal: 14,
                    minHeight: 50,
                    backgroundColor: active
                      ? withAlpha(tokens.colors.accent, isDark ? 0.14 : 0.09)
                      : 'transparent',
                    borderTopWidth: idx > 0 ? StyleSheet.hairlineWidth : 0,
                    borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(29,28,34,0.06)',
                  }}
                >
                  <Ionicons
                    name={sortIcons[value]}
                    size={18}
                    color={active ? tokens.colors.accentText : tokens.colors.mutedText}
                  />
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 14.5,
                      fontWeight: active ? '600' : '500',
                      color: active ? tokens.colors.text : withAlpha(tokens.colors.text, 0.86),
                    }}
                  >
                    {value}
                  </Text>
                  {active && (
                    <Ionicons name="checkmark-circle" size={20} color={tokens.colors.accent} />
                  )}
                </PressableScale>
              );
            })}
          </View>
        </ScrollView>
      </FloatingPanel>
      <FloatingPanel visible={!!selected} onClose={() => select(undefined)}>
        {selected && (
          <ScrollView style={{ flexShrink: 1 }}>
            <PanelHeader title={selected.title} trailing={<IconButton name="close" label="关闭操作" onPress={() => select(undefined)} />} />
            <SettingsRow
              title={selected.currentChapterId ? '继续阅读' : '开始阅读'}
              onPress={() => {
                select(undefined);
                continueSeries(selected);
              }}
            />
            <SettingsRow
              title="作品详情"
              onPress={() => {
                select(undefined);
                openSeries(selected);
              }}
            />
            <SettingsRow
              title="作品设置"
              onPress={() => {
                select(undefined);
                openSeries(selected, true);
              }}
            />
          </ScrollView>
        )}
      </FloatingPanel>
    </>
  );
}

// Preserve virtualization while joining adjacent rows into a single surface.
function groupRow(index: number, count: number, tokens: ReturnType<typeof useTheme>['tokens'], isDark = false) {
  const top = index === 0 ? tokens.radius.group : 0;
  const bottom = index === count - 1 ? tokens.radius.group : 0;
  const borderColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(29,28,34,0.06)';
  return {
    backgroundColor: tokens.colors.surface,
    overflow: 'hidden' as const,
    borderTopLeftRadius: top,
    borderTopRightRadius: top,
    borderBottomLeftRadius: bottom,
    borderBottomRightRadius: bottom,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderTopWidth: index === 0 ? StyleSheet.hairlineWidth : 0,
    borderBottomWidth: index === count - 1 ? StyleSheet.hairlineWidth : 0,
    borderColor,
  };
}

function SeriesDetail({
  manage,
  series,
  chapters: seriesChapters,
  back,
  openChapter,
  continueReading,
  uploadCover,
  openCategory,
  onSeriesChanged,
}: {
  series: LibrarySeries;
  manage?: boolean;
  chapters: StoredChapter[];
  back: () => void;
  openChapter: (chapter: StoredChapter) => void;
  continueReading: () => void;
  uploadCover: () => void;
  openCategory: (tag: LibraryTag) => void;
  onSeriesChanged?: () => void | Promise<void>;
}) {
  const { styles } = useScreenStyles();
  const { tokens, isDark, shelfStyle = 'wood' } = useTheme();
  const insets = useSafeAreaInsets();
  const hasHistory = series.currentChapterId !== null;
  const chapter = seriesChapters.find((item) => item.id === series.currentChapterId);
  const heroCoverUri = chapter?.coverUri ?? series.coverUri;
  const tone = useCoverTone(heroCoverUri);
  const remote = seriesChapters.some(item => item.remotePath);
  const files = useOfflineFiles(remote);
  const [seriesActions, setSeriesActions] = useState(!!manage);
  const [chapterMenu, setChapterMenu] = useState<StoredChapter>();
  const [editingInfo, setEditingInfo] = useState(false);
  const [tagSheet, setTagSheet] = useState<'author' | 'general'>();
  const [tagName, setTagName] = useState('');
  const [viewMode, setViewMode] = useState<DetailViewMode>(() => getCachedDetailViewMode?.() ?? 'grid');
  const [coverStudioOpen, setCoverStudioOpen] = useState(false);
  const [coverStudioChapterId, setCoverStudioChapterId] = useState<number>();
  const [preview3DChapter, setPreview3DChapter] = useState<StoredChapter>();
  const editedViewMode = useRef(false);
  const hydratedSeries = useRef<Set<number>>(new Set());
  const scrollY = useSharedValue(0);
  const [scrolled, setScrolled] = useState(false);
  const scrolledRef = useRef(false);

  useEffect(() => {
    let active = true;
    void loadDetailViewMode()
      .then((value) => {
        if (active && !editedViewMode.current) setViewMode(value);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const needsChapterCovers = seriesChapters.some((item) => !item.coverUri);
    if (!needsChapterCovers || hydratedSeries.current.has(series.id)) return;
    hydratedSeries.current.add(series.id);
    let active = true;
    void libraryRepository
      .hydrateLocalCovers?.(series.id, () => {
        if (active) void onSeriesChanged?.();
      })
      .then((updated) => {
        if (active && updated) void onSeriesChanged?.();
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [series.id, seriesChapters, onSeriesChanged]);

  const toggleViewMode = () => {
    const next: DetailViewMode = viewMode === 'grid' ? 'spine' : viewMode === 'spine' ? 'list' : 'grid';
    editedViewMode.current = true;
    setViewMode(next);
    void saveDetailViewMode(next).catch(console.warn);
  };

  const stickyBarStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [110, 185], [0, 1], Extrapolation.CLAMP),
  }));

  const closeActions = () => {
    setSeriesActions(false);
    setEditingInfo(false);
    setTagSheet(undefined);
    setTagName('');
  };
  const [matching, setMatching] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const openMatch = () => {
    setSeriesActions(false);
    setMatching(true);
  };
  const [tagSaving, setTagSaving] = useState(false);
  const tags = series.tags ?? [];
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width > height && width >= 640;
  const compact = width / fontScale < 335;
  const pageInset = getGridLayout(Math.min(900, width)).pageInset;
  const coverWidth = Math.min(wide ? 112 : 118, Math.round(width * (compact ? 0.27 : 0.30)));
  const volColumns = viewMode === 'grid' ? (wide ? 3 : width < 340 || fontScale >= 1.6 ? 2 : 3) : 1;
  const volGutter = 14;
  const volRowInset = wide ? 0 : pageInset;
  const volRowWidth = wide ? Math.max(240, (Math.min(1000, width) - pageInset * 2 - 24) / 2) : width;
  const volSlotWidth = volRowWidth / volColumns;
  const volBookWidth = Math.max(60, (volRowWidth - volRowInset * 2 - volGutter * (volColumns - 1)) / volColumns);
  const location = chapter?.currentLocation?.match(/^(?:epub|mobi|pdf):(\d+)$/);
  const page = location ? Number(location[1]) + 1 : undefined;
  const position =
    page && chapter?.pageCount && page <= chapter.pageCount
      ? '第 ' + page + ' / ' + chapter.pageCount + ' 页'
      : '本章 ' + Math.round(series.progress * 100) + '%';
  const formats = [...new Set(seriesChapters.map((item) => item.format.toUpperCase()))].join(' / ');
  const mixedFormats = new Set(seriesChapters.map((item) => item.format)).size > 1;
  const downloadedCount = remote ? seriesChapters.filter((item) => downloadState(item, files) === '已下载').length : 0;
  const glassBg = isDark ? 'rgba(22,22,28,0.68)' : 'rgba(255,255,255,0.84)';
  const glassBorder = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(29,28,34,0.10)';
  const glassIconColor = tokens.colors.text;

  const readButton = (
    <Button
      label={hasHistory ? '继续阅读' : '开始阅读'}
      icon="book-outline"
      onPress={continueReading}
      disabled={!seriesChapters.length}
      style={
        compact
          ? { borderRadius: tokens.radius.pill, minHeight: 38 }
          : { alignSelf: 'flex-start', paddingHorizontal: 18, minHeight: 38, borderRadius: tokens.radius.pill }
      }
    />
  );

  const saveTag = async () => {
    setTagSaving(true);
    try {
      await tagRepository.addSeriesTag(series.id, tagName, tagSheet);
      setTagName('');
      setTagSheet(undefined);
      onSeriesChanged?.();
    } catch (error) {
      Alert.alert('添加失败', error instanceof Error ? error.message : String(error));
    } finally {
      setTagSaving(false);
    }
  };

  const removeTag = async (tag: LibraryTag) => {
    if (!tag.sources.includes('manual')) return;
    try {
      await tagRepository.removeSeriesTag(series.id, tag.id, 'manual');
      onSeriesChanged?.();
    } catch (error) {
      Alert.alert('删除失败', error instanceof Error ? error.message : String(error));
    }
  };

  const renderTag = (tag: LibraryTag) => (
    <TagChip key={tag.id} label={tag.name} author={tag.kind === 'author'} link onPress={() => openCategory(tag)} />
  );
  const authorTags = tags.filter(tag => tag.kind === 'author');
  const authors = authorTags.filter(tag => series.author?.includes(tag.name));

  const heroMinHeight = wide ? 220 : Math.min(340, Math.max(255, Math.round(height * 0.34)));

  const header = (
    <View style={{ marginBottom: 4 }}>
      <View
        style={{
          position: 'relative',
          overflow: 'hidden',
          borderRadius: wide ? tokens.radius.xl : 0,
          minHeight: heroMinHeight,
          justifyContent: 'flex-end',
        }}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {heroCoverUri ? (
            <Image
              source={heroCoverUri}
              recyclingKey={heroCoverUri}
              contentFit="cover"
              blurRadius={10}
              cachePolicy="memory-disk"
              style={[StyleSheet.absoluteFill, { opacity: isDark ? 0.62 : 0.36 }]}
            />
          ) : null}
          {tone && (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: tone.color, opacity: isDark ? 0.24 : 0.14 },
              ]}
            />
          )}
          <SmoothGradient
            orientation="vertical"
            colors={[
              withAlpha(tokens.colors.background, isDark ? 0.16 : 0.22),
              withAlpha(tokens.colors.background, isDark ? 0.62 : 0.68),
              withAlpha(tokens.colors.background, isDark ? 0.94 : 0.94),
              tokens.colors.background,
            ]}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View
          style={{
            paddingHorizontal: wide ? 16 : pageInset,
            paddingTop: wide ? 20 : insets.top + 60,
            paddingBottom: 18,
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 17,
          }}
        >
          <PressableScale
            cover
            scale={0.97}
            accessibilityRole="button"
            accessibilityLabel="3D 查看实体书"
            onPress={() => {
              const target = chapter ?? seriesChapters[0];
              if (target) setPreview3DChapter(target);
            }}
          >
            <FeaturedCover uri={heroCoverUri} title={series.title} width={coverWidth} />
          </PressableScale>
          <View style={{ flex: 1, minWidth: 0, gap: 5, paddingBottom: 2 }}>
            <Text style={{ fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, color: tokens.colors.text }}>
              {series.title}
            </Text>
            {!!series.author && (
              <Text numberOfLines={2} style={{ fontSize: 13.5, lineHeight: 19, color: withAlpha(tokens.colors.text, 0.78) }}>
                {authors.length ? authors.map((tag, index) => (
                  <Text key={tag.id} accessibilityRole="link" onPress={() => openCategory(tag)}>
                    {index ? '、' : ''}{tag.name}
                  </Text>
                )) : (
                  <Text accessibilityRole="link" onPress={() => openCategory({
                    id: 0, name: series.author, kind: 'author', sources: [],
                  })}>{series.author}</Text>
                )}
              </Text>
            )}
            <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
              {[formats, '共 ' + seriesChapters.length + ' 卷'].filter(Boolean).join(' · ')}
            </Text>
            {hasHistory && (
              <View style={{ gap: 4, marginTop: 4 }}>
                <Text numberOfLines={1} style={[tokens.typography.caption, { color: tokens.colors.accentText, fontWeight: '600' }]}>
                  {'正读 · 第 ' + (series.currentChapterNumber || 1) + ' 卷 · ' + position}
                </Text>
                <ProgressBar value={series.progress} color={tokens.colors.accent} height={2.5} />
              </View>
            )}
            {!compact && <View style={{ marginTop: 8 }}>{readButton}</View>}
          </View>
        </View>
        {compact && (
          <View style={{ paddingHorizontal: wide ? 16 : pageInset, paddingBottom: 14 }}>
            {readButton}
          </View>
        )}
      </View>
      {(!series.bangumi || !!series.bangumi?.summary || tags.some((tag) => tag.kind === 'general')) && (
        <View style={{ paddingHorizontal: wide ? 4 : pageInset, gap: 10, paddingTop: 2 }}>
          {!series.bangumi && (
            <Text style={[tokens.typography.supporting, { color: tokens.colors.mutedText }]}>
              {series.bangumiPaused ? '已暂停自动匹配' : '无法自动匹配书籍数据'}{'  '}
              <Text accessibilityRole="button" onPress={openMatch} style={{ color: tokens.colors.accentText }}>
                搜索匹配
              </Text>
            </Text>
          )}
          {!!series.bangumi?.summary && (
            <PressableScale accessibilityRole="button" accessibilityLabel={showSummary ? '收起简介' : '展开简介'}
              onPress={() => setShowSummary(!showSummary)}>
              <Text style={[tokens.typography.supporting, { color: tokens.colors.mutedText, lineHeight: 20 }]}
                numberOfLines={showSummary ? undefined : 3}>{series.bangumi.summary}</Text>
            </PressableScale>
          )}
          {tags.some((tag) => tag.kind === 'general') && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: wide ? -4 : -pageInset }}
              contentContainerStyle={{
                gap: 8,
                paddingHorizontal: wide ? 4 : pageInset,
                alignItems: 'center',
              }}
            >
              {tags.filter((tag) => tag.kind === 'general').map(renderTag)}
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );

  const floatingTopBar = (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 12,
      }}
    >
      {!wide && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: withAlpha(tokens.colors.background, isDark ? 0.94 : 0.96),
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(29,28,34,0.08)',
            },
            stickyBarStyle,
          ]}
        />
      )}
      <View
        pointerEvents="box-none"
        style={{
          paddingTop: insets.top + 6,
          paddingBottom: 8,
          paddingHorizontal: pageInset,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <PressableScale
          scale={0.92}
          accessibilityRole="button"
          accessibilityLabel="返回作品"
          onPress={back}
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
          <Ionicons name="chevron-back" size={22} color={glassIconColor} />
        </PressableScale>

        {!wide && (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                flex: 1,
                minWidth: 0,
                alignItems: 'center',
                justifyContent: 'center',
              },
              stickyBarStyle,
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: 15.5,
                lineHeight: 20,
                fontWeight: '600',
                color: tokens.colors.text,
              }}
            >
              {series.title}
            </Text>
          </Animated.View>
        )}

        <PressableScale
          scale={0.92}
          accessibilityRole="button"
          accessibilityLabel="作品设置"
          onPress={() => setSeriesActions(true)}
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
          <Ionicons name="ellipsis-horizontal" size={20} color={glassIconColor} />
        </PressableScale>
      </View>
    </View>
  );

  return (
    <Screen safeArea={false}>
      <View
        style={{
          flex: 1,
          flexDirection: wide ? 'row' : 'column',
          width: '100%',
          maxWidth: 1000,
          alignSelf: 'center',
          paddingHorizontal: wide ? pageInset : 0,
          gap: wide ? 24 : 0,
        }}
      >
        {wide && (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: insets.top + 58, paddingBottom: 24 }}>
            {header}
          </ScrollView>
        )}
        <FlatList
          key={`${viewMode}-${volColumns}`}
          style={{ flex: 1 }}
          data={viewMode === 'spine' ? [] : seriesChapters}
          numColumns={volColumns}
          keyExtractor={(chapterItem) => String(chapterItem.id)}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(event) => {
            const y = event.nativeEvent.contentOffset.y;
            scrollY.value = y;
            const isPast = y > 135;
            if (isPast !== scrolledRef.current) {
              scrolledRef.current = isPast;
              setScrolled(isPast);
            }
          }}
          contentContainerStyle={{
            paddingTop: wide ? insets.top + 58 : 0,
            paddingBottom: insets.bottom + 28,
          }}
          ListHeaderComponent={
            <>
              {!wide && header}
              <View style={{ paddingHorizontal: wide ? 0 : pageInset }}>
                <SectionHeader
                  title="目录"
                  trailing={
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
                        {downloadedCount > 0
                          ? seriesChapters.length + ' 卷 · 已离线 ' + downloadedCount
                          : seriesChapters.length + ' 卷'}
                      </Text>
                      <PressableScale
                        scale={0.92}
                        accessibilityRole="button"
                        accessibilityLabel="切换目录视图"
                        onPress={toggleViewMode}
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 8,
                          backgroundColor: tokens.colors.surface,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(29,28,34,0.10)',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Ionicons
                          name={
                            viewMode === 'grid'
                              ? 'albums-outline'
                              : viewMode === 'spine'
                                ? 'list-outline'
                                : 'grid-outline'
                          }
                          size={16}
                          color={tokens.colors.text}
                        />
                      </PressableScale>
                    </View>
                  }
                />
              </View>
              {viewMode === 'spine' && seriesChapters.length > 0 && (
                <DetailSpineShowcase
                  chapters={seriesChapters}
                  fallbackCoverUri={series.coverUri}
                  currentChapterId={series.currentChapterId}
                  shelfStyle={shelfStyle}
                  pageInset={wide ? 0 : pageInset}
                  onPressChapter={openChapter}
                  onLongPressChapter={(vol) => {
                    lightImpact();
                    setChapterMenu(vol);
                  }}
                />
              )}
            </>
          }
          ListEmptyComponent={viewMode === 'spine' && seriesChapters.length > 0 ? null : <EmptyState title="尚未找到章节" />}
          renderItem={({ item: vol, index }) => {
            const isCurrent = vol.id === series.currentChapterId;
            if (viewMode === 'list') {
              return (
                <ChapterRow
                  inset={wide ? 0 : pageInset}
                  number={vol.chapterNumber}
                  title={vol.chapterTitle}
                  meta={[mixedFormats ? vol.format.toUpperCase() : '', vol.remotePath && downloadState(vol, files)].filter(Boolean).join(' · ')}
                  progress={vol.progress}
                  current={isCurrent}
                  divider={index < seriesChapters.length - 1}
                  onPress={() => openChapter(vol)}
                  onLongPress={() => { lightImpact(); setChapterMenu(vol); }}
                />
              );
            }

            const colIndex = index % volColumns;
            const isFirstInRow = colIndex === 0;
            const isLastInRow = colIndex === volColumns - 1;
            const isLastItem = index === seriesChapters.length - 1;
            // Exact slot offsets keep every volume cover the exact same width & height across all columns.
            const sidePadLeft = Math.max(0, volRowInset + colIndex * (volBookWidth + volGutter) - colIndex * volSlotWidth);
            const sidePadRight = Math.max(0, volSlotWidth - sidePadLeft - volBookWidth);
            const completed = vol.progress >= 1;
            const volTone = undefined;

            return (
              <View
                style={{
                  flex: 1 / volColumns,
                  minWidth: 0,
                  marginBottom: 18,
                }}
              >
                <View
                  style={{
                    paddingLeft: sidePadLeft,
                    paddingRight: sidePadRight,
                    position: 'relative',
                    zIndex: 3,
                  }}
                >
                  <PressableScale
                    cover
                    scale={0.97}
                    accessibilityRole="button"
                    accessibilityLabel={'打开第 ' + vol.chapterNumber + ' 章：' + vol.chapterTitle}
                    accessibilityState={{ selected: isCurrent }}
                    onPress={() => openChapter(vol)}
                    onLongPress={() => { lightImpact(); setChapterMenu(vol); }}
                    style={{ width: '100%' }}
                  >
                    <BookCover
                      uri={vol.coverUri ?? series.coverUri}
                      title={vol.chapterTitle}
                      coverFit="cover"
                      showBookmarkRibbon={isCurrent}
                      style={{ width: '100%' }}
                    />
                  </PressableScale>
                  {shelfStyle !== 'standard' && (
                    <View
                      pointerEvents="none"
                      style={{
                        height: 3,
                        marginHorizontal: 1,
                        marginTop: -1.5,
                        borderRadius: 3,
                        backgroundColor: isDark ? 'rgba(0,0,0,0.72)' : 'rgba(44,32,20,0.28)',
                        zIndex: 2,
                      }}
                    />
                  )}
                </View>

                <View
                  style={{
                    paddingLeft: isFirstInRow ? (wide ? 0 : Math.max(0, pageInset - 4)) : 0,
                    paddingRight: isLastInRow ? (wide ? 0 : Math.max(0, pageInset - 4)) : 0,
                  }}
                >
                  <ShelfRowLedge
                    compact
                    shelfStyle={shelfStyle}
                    isFirstInRow={isFirstInRow}
                    isLastInRow={isLastInRow}
                    isLastItem={isLastItem}
                    reflectionColor={volTone}
                    extendLeft={isFirstInRow ? 0 : 0.5}
                    extendRight={isLastInRow || isLastItem ? 0 : 0.5}
                  />
                </View>

                <View
                  style={{
                    paddingLeft: sidePadLeft,
                    paddingRight: sidePadRight,
                    paddingTop: isCurrent ? 12 : 7,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                  }}
                >
                  {completed && !isCurrent && (
                    <Ionicons name="checkmark" size={11} color={tokens.colors.success} />
                  )}
                  <Text
                    numberOfLines={2}
                    ellipsizeMode="tail"
                    style={{
                      flexShrink: 1,
                      fontSize: 11,
                      lineHeight: 14.5,
                      fontWeight: isCurrent ? '600' : '500',
                      textAlign: 'center',
                      color: isCurrent
                        ? tokens.colors.accentText
                        : withAlpha(tokens.colors.text, isDark ? 0.72 : 0.78),
                    }}
                  >
                    {vol.chapterTitle}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      </View>
      {floatingTopBar}
      <FloatingPanel visible={!!chapterMenu} onClose={() => setChapterMenu(undefined)}>
        {chapterMenu && (
          <ScrollView style={{ flexShrink: 1 }}>
            <PanelHeader
              title={chapterMenu.chapterTitle}
              trailing={<IconButton name="close" label="关闭操作" onPress={() => setChapterMenu(undefined)} />}
            />
            <SettingsGroup>
              <SettingsRow
                title={chapterMenu.id === series.currentChapterId ? '继续阅读' : '开始阅读'}
                onPress={() => {
                  const target = chapterMenu;
                  setChapterMenu(undefined);
                  openChapter(target);
                }}
              />
              <SettingsRow
                title="3D 实体书预览"
                onPress={() => {
                  const target = chapterMenu;
                  setChapterMenu(undefined);
                  setPreview3DChapter(target);
                }}
              />
              <SettingsRow
                title="自定义本卷书衣 / 书脊"
                onPress={() => {
                  const targetId = chapterMenu.id;
                  setChapterMenu(undefined);
                  setCoverStudioChapterId(targetId);
                  setCoverStudioOpen(true);
                }}
              />
              {chapterOfflineActions(chapterMenu, files).map((action) => (
                <SettingsRow
                  key={action.key}
                  title={action.title}
                  titleStyle={action.destructive ? { color: tokens.colors.danger } : undefined}
                  onPress={() => {
                    setChapterMenu(undefined);
                    action.onPress();
                  }}
                />
              ))}
            </SettingsGroup>
          </ScrollView>
        )}
      </FloatingPanel>
      <FloatingPanel visible={seriesActions} onClose={closeActions} maxHeight="80%">
        <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
          <PanelHeader
            title={editingInfo ? '修改作品信息' : '作品设置'}
            trailing={
              <IconButton name="close" label="关闭作品设置" onPress={closeActions} />
            }
          />
          <SettingsGroup>
            {!editingInfo ? (
              <>
                <SettingsRow
                  title={series.bangumi ? '重新匹配作品信息' : '匹配作品信息'}
                  titleStyle={{ color: tokens.colors.accentText }}
                  value={series.bangumi ? 'Bangumi #' + series.bangumi.id : 'Bangumi'}
                  onPress={openMatch}
                />
                <SettingsRow title="修改作品信息" onPress={() => setEditingInfo(true)} />
                <SettingsRow
                  title="3D 实体书预览"
                  onPress={() => {
                    closeActions();
                    const target = chapter ?? seriesChapters[0];
                    if (target) setPreview3DChapter(target);
                  }}
                />
                <SettingsRow
                  title="封面与书衣工坊"
                  description="管理每卷封面、书脊、封底与展开书衣裁切"
                  onPress={() => {
                    closeActions();
                    setCoverStudioChapterId(undefined);
                    setCoverStudioOpen(true);
                  }}
                />
                {remote && <SeriesDownload chapters={seriesChapters} files={files} />}
              </>
            ) : (
              <>
                <View style={styles.tagList}>
                  {tags.map(tag => (
                    <TagChip key={tag.id} label={tag.name} author={tag.kind === 'author'}
                      locked={!tag.sources.includes('manual')}
                      onRemove={tag.sources.includes('manual') ? () => void removeTag(tag) : undefined} />
                  ))}
                </View>
                <SettingsRow title="上传封面" onPress={() => { closeActions(); uploadCover(); }} />
                <SettingsRow title="添加作者" onPress={() => { setTagName(''); setTagSheet('author'); }} />
                <SettingsRow title="添加标签" onPress={() => { setTagName(''); setTagSheet('general'); }} />
                {tagSheet && (
                  <>
                    <TextField label={tagSheet === 'author' ? '作者名称' : '标签名称'} value={tagName} onChangeText={setTagName} />
                    <Button label="保存标签" loading={tagSaving} disabled={!tagName.trim()} onPress={saveTag} />
                  </>
                )}
              </>
            )}
          </SettingsGroup>
          {editingInfo && <Button label="返回作品设置" variant="ghost" onPress={() => {
            setTagSheet(undefined);
            setTagName('');
            setEditingInfo(false);
          }} />}
        </ScrollView>
      </FloatingPanel>
      {matching && <BangumiPanel series={series} onClose={() => setMatching(false)} onChanged={() => onSeriesChanged?.()} />}
      <BookCoversScreen
        visible={coverStudioOpen}
        series={series}
        chapters={seriesChapters}
        initialChapterId={coverStudioChapterId}
        onClose={() => {
          setCoverStudioOpen(false);
          setCoverStudioChapterId(undefined);
        }}
        onChanged={() => onSeriesChanged?.()}
      />
      {preview3DChapter && (
        <Book3DModal
          visible
          title={preview3DChapter.chapterTitle || series.title}
          author={series.author}
          chapterNumber={preview3DChapter.chapterNumber}
          frontUri={preview3DChapter.coverUri ?? series.coverUri}
          spineUri={preview3DChapter.spineUri}
          backUri={preview3DChapter.backUri}
          pageCount={preview3DChapter.pageCount}
          onClose={() => setPreview3DChapter(undefined)}
        />
      )}
    </Screen>
  );
}

const formatMinutes = formatReadingDuration;

function StatsSummaryCard({
  summary,
  onPress,
  width,
}: {
  summary: ReadingStatsSummary;
  onPress: () => void;
  width: number;
}) {
  const { tokens } = useTheme();
  const total = currentWeekRows(summary.daily).reduce((sum, row) => sum + row.durationMs, 0);
  const { fontScale } = useWindowDimensions();
  const compact = fontScale > 1.3 || width < 360;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={'阅读统计，本周阅读' + formatMinutes(total)}
      scale={0.99}
      style={{
        padding: 18,
        gap: 16,
        borderRadius: tokens.radius.xl,
        backgroundColor: tokens.colors.selectedContainer,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[tokens.typography.row, { color: tokens.colors.onSelectedContainer }]}>本周阅读</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {width > 152 * fontScale + 64 && (
            <Text style={[tokens.typography.supporting, { color: tokens.colors.onSelectedContainer }]}>
              阅读统计
            </Text>
          )}
          <Ionicons name="arrow-forward" color={tokens.colors.onSelectedContainer} size={18} />
        </View>
      </View>
      <View
        style={{
          flexDirection: compact ? 'column' : 'row',
          gap: 14,
          alignItems: compact ? 'stretch' : 'center',
        }}
      >
        <View style={{ maxWidth: compact ? '100%' : '40%' }}>
          <Text
            style={[tokens.typography.figure, { fontSize: 36, lineHeight: 44, color: tokens.colors.text }]}
          >
            {Math.round(total / 60000)}
          </Text>
          <Text style={[tokens.typography.supporting, { color: tokens.colors.onSelectedContainer }]}>
            分钟
          </Text>
        </View>
        <View style={{ flex: compact ? undefined : 1 }}>
          <DailyBars summary={summary} compact />
        </View>
      </View>
    </PressableScale>
  );
}

const RECENT_DELETE_WIDTH = 84;

function RecentSwipeRow({
  item,
  onOpen,
  onDelete,
}: {
  item: LibrarySeries;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const { tokens, isDark, reducedMotion } = useTheme();
  const translateX = useSharedValue(0);
  const origin = useSharedValue(0);
  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-12, 12])
    .onStart(() => {
      origin.value = translateX.value;
    })
    .onUpdate((event) => {
      translateX.value = Math.max(-RECENT_DELETE_WIDTH, Math.min(0, origin.value + event.translationX));
    })
    .onEnd(() => {
      const target = translateX.value < -36 ? -RECENT_DELETE_WIDTH : 0;
      translateX.value = reducedMotion ? target : withSpring(target, motionSpring);
    });

  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.value }] }));
  const deletePillStyle = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.max(0, -translateX.value / RECENT_DELETE_WIDTH));
    return {
      opacity: interpolate(progress, [0, 0.25, 1], [0.2, 0.78, 1]),
      transform: [{ scale: interpolate(progress, [0, 1], [0.86, 1]) }],
    };
  });

  const closeRow = () => {
    translateX.value = reducedMotion ? 0 : withSpring(0, motionSpring);
  };

  return (
    <View style={{ position: 'relative', marginBottom: 10 }}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            right: 4,
            top: 4,
            bottom: 4,
            width: 72,
            borderRadius: 14,
            overflow: 'hidden',
          },
          deletePillStyle,
        ]}
      >
        <PressableScale
          scale={0.94}
          accessibilityRole="button"
          accessibilityLabel={'删除 ' + item.title + ' 的阅读记录'}
          onPress={() => {
            closeRow();
            Alert.alert('删除阅读记录', item.title, [
              { text: '取消', style: 'cancel' },
              { text: '删除', style: 'destructive', onPress: onDelete },
            ]);
          }}
          style={{
            flex: 1,
            borderRadius: 14,
            backgroundColor: tokens.colors.dangerContainer,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: withAlpha(tokens.colors.danger, isDark ? 0.34 : 0.22),
            alignItems: 'center',
            justifyContent: 'center',
            gap: 3,
          }}
        >
          <Ionicons name="trash-outline" size={18} color={tokens.colors.danger} />
          <Text
            style={{
              fontSize: 11.5,
              lineHeight: 15,
              fontWeight: '600',
              color: tokens.colors.danger,
            }}
          >
            删除
          </Text>
        </PressableScale>
      </Animated.View>

      <GestureDetector gesture={pan}>
        <Animated.View
          style={[
            {
              borderRadius: 16,
              backgroundColor: tokens.colors.surface,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(29,28,34,0.08)',
              overflow: 'hidden',
            },
            cardStyle,
          ]}
        >
          <PressableScale
            scale={0.985}
            accessibilityRole="button"
            accessibilityLabel={'打开 ' + item.title}
            onPress={() => {
              if (translateX.value < -12) {
                closeRow();
                return;
              }
              onOpen();
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 14,
              paddingVertical: 12,
              gap: 14,
            }}
          >
            <BookCover uri={item.coverUri} title={item.title} coverFit="cover" style={{ width: 52 }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 15,
                  lineHeight: 20,
                  fontWeight: '600',
                  color: tokens.colors.text,
                }}
              >
                {item.title}
              </Text>
              {!!item.author && (
                <Text
                  numberOfLines={1}
                  style={[tokens.typography.caption, { color: tokens.colors.mutedText, marginTop: 2 }]}
                >
                  {compactAuthor(item.author)}
                </Text>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7 }}>
                <Text
                  numberOfLines={1}
                  style={[tokens.typography.caption, { color: tokens.colors.mutedText, flex: 1 }]}
                >
                  {item.currentChapterTitle || '章节'}
                </Text>
                <Text
                  style={[
                    tokens.typography.caption,
                    { color: tokens.colors.accentText, fontWeight: '600', fontVariant: ['tabular-nums'] },
                  ]}
                >
                  {Math.round(item.progress * 100)}%
                </Text>
              </View>
              <View style={{ marginTop: 6 }}>
                <ProgressBar value={item.progress} height={3} color={tokens.colors.accent} />
              </View>
            </View>
          </PressableScale>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

function Recent({
  series,
  openSeries,
  clearHistory,
  statsSummary,
  statsFailed,
  openStats,
}: {
  series: LibrarySeries[];
  openSeries: (value: LibrarySeries) => void;
  clearHistory: (id: number) => void;
  statsSummary?: ReadingStatsSummary;
  statsFailed?: boolean;
  openStats: () => void;
}) {
  const { tokens } = useTheme();
  const { width } = useTabLayout();
  const readSeries = series.filter((item) => item.currentChapterId !== null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const week = new Date(today);
  week.setDate(week.getDate() - 6);
  const sections = [
    { title: '今天', data: readSeries.filter((item) => item.updatedAt >= today.getTime()) },
    {
      title: '一周内',
      data: readSeries.filter((item) => item.updatedAt < today.getTime() && item.updatedAt >= week.getTime()),
    },
    { title: '更早', data: readSeries.filter((item) => item.updatedAt < week.getTime()) },
  ].filter((section) => section.data.length > 0);
  return (
    <SectionList
      sections={sections}
      keyExtractor={(item) => String(item.id)}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ padding: 16, paddingHorizontal: getGridLayout(width).pageInset }}
      ListHeaderComponent={
        <View>
          <ScreenHeader primary title="最近阅读" />
          {statsSummary ? <StatsSummaryCard summary={statsSummary} onPress={openStats} width={width} /> :
            statsFailed ? <Notice error message="本周阅读统计加载失败，请重新打开最近阅读" /> :
            <View style={{ minHeight: 126, alignItems: 'center', justifyContent: 'center',
              borderRadius: tokens.radius.xl, backgroundColor: tokens.colors.surface }}>
              <ActivityIndicator accessibilityLabel="正在加载本周阅读统计" color={tokens.colors.primary} />
            </View>}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <SectionHeader
          title={section.title}
          trailing={
            <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
              {section.data.length} 部
            </Text>
          }
        />
      )}
      renderItem={({ item }) => (
        <RecentSwipeRow
          item={item}
          onOpen={() => openSeries(item)}
          onDelete={() => clearHistory(item.id)}
        />
      )}
      ListEmptyComponent={
        <EmptyState
          icon="time-outline"
          title="还没有阅读记录"
          description="开始阅读一个章节后，它会出现在这里。"
        />
      }
    />
  );
}
export { Recent, SeriesDetail, SeriesLibrary };
