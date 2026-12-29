import { SpineEditor } from './SpineEditor';
import { SpineStrip } from './SpineStrip';
import { SPINE_ROW_HEIGHT, indexedVolumes, packRows, Spine, SpineRow, Volume } from './spines';
import { shelfItems, sorts, filters, ShelfSort, ShelfFilter, ShelfSession } from './shelf';
import { useTabLayout } from '../../ui/tab-layout';
import { FeaturedCover, CoverBackdrop } from '../../ui/components/featured-cover';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActionMenu } from '../../ui/components/action-menu';
import { FlashList } from '@shopify/flash-list';
import { DailyBars } from '../stats/daily-bars';
import { currentWeekRows } from '../stats/chart-utils';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Platform,
  FlatList,
  ScrollView,
  SectionList,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { tagRepository } from '../../data/tag-repository';
import type { LibrarySeries, LibraryTag, ReadingStatsSummary, StoredChapter } from '../../domain/models';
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
import { SeriesCard, compactAuthor, formatReadingDuration } from '../shared/library-ui';
import { BangumiPanel } from './BangumiPanel';
import { ChapterDownload, downloadState, SeriesDownload, useOfflineFiles } from './offline-controls';

function SeriesLibrary({
  session,
  openVolume,
  series,
  importing,
  refreshError,
  refreshLibraries,
  openSeries,
  continueSeries,
  openSources,
}: {
  session?: ShelfSession;
  openVolume?: (series: LibrarySeries, id: number) => void;
  series: LibrarySeries[];
  importing: boolean;
  refreshError?: string;
  refreshLibraries: () => void;
  openSeries: (value: LibrarySeries, manage?: boolean) => void;
  continueSeries: (value: LibrarySeries) => void;
  openSources: () => void;
}) {
  const [query, setQuery] = useState(session?.query ?? '');
  const [searching, setSearching] = useState(!!session?.query);
  const { tokens } = useTheme();
  const { width, height, fontScale, rail } = useTabLayout();
  const grid = getGridLayout(width, fontScale);
  const compactSearch = searching && rail;
  const [sort, setSort] = useState<ShelfSort>(session?.sort ?? '默认顺序');
  const [filter, setFilter] = useState<ShelfFilter>(session?.filter ?? '全部作品');
  const [options, setOptions] = useState(false);
  const [selected, select] = useState<LibrarySeries>();
  const visible = useMemo(() => shelfItems(series, query, sort, filter), [query, series, sort, filter]);
  const [mode, setMode] = useState(session?.mode ?? 'cover');
  const [volumes, setVolumes] = useState<Volume[]>();
  const [loadError, setLoadError] = useState(false);
  const [editingSpine, setEditingSpine] = useState(false);
  const [target, setTarget] = useState<Spine>();
  const spine = mode === 'spine';
  useEffect(() => {
    if (session) Object.assign(session, { query, sort, filter });
  }, [session, query, sort, filter]);
  useEffect(() => {
    if (!spine) {
      setVolumes(undefined);
      return;
    }
    let active = true;
    setLoadError(false);
    indexedVolumes()
      .then((rows) => {
        if (active) setVolumes(rows);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [spine, series]);
  function toggleMode() {
    const next = spine ? 'cover' : 'spine';
    if (session) session.mode = next;
    setMode(next);
    const prefs = require('../../preferences') as typeof import('../../preferences');
    prefs.saveShelfMode(next).catch(() => Alert.alert('无法保存书架模式'));
  }
  const rows = useMemo(
    () => (spine && volumes ? packRows(visible, volumes, width - grid.pageInset * 2, fontScale) : []),
    [visible, volumes, width, grid.pageInset, fontScale, spine],
  );
  const list = React.useRef<FlashList<LibrarySeries | SpineRow>>(null);
  // A rotation can emit several intermediate layouts. Only a user scroll
  // can replace the saved volume, never the recycled rows during restoration.
  const dragged = React.useRef(false);
  const listKey = spine ? 'spine-' + width + '-' + fontScale + '-' + !!volumes : 'cover-' + grid.columns;
  React.useLayoutEffect(() => {
    dragged.current = false;
  }, [listKey]);
  const anchor = session?.anchor;
  const anchorIndex = !anchor
    ? 0
    : spine
      ? rows.findIndex((row) =>
          row.books.some((book) =>
            anchor.volumeId != null ? book.volume.id === anchor.volumeId : book.series.id === anchor.seriesId,
          ),
        )
      : visible.findIndex((book) => book.id === anchor.seriesId);
  const remember = React.useCallback(
    ({ viewableItems }: { viewableItems: { item: LibrarySeries | SpineRow }[] }) => {
      const top = viewableItems[0]?.item;
      if (!session || !top || !dragged.current || 'books' in top) return;
      session.anchor = { seriesId: top.id };
    },
    [session],
  );
  const open = React.useCallback((book: Spine) => openVolume?.(book.series, book.volume.id), [openVolume]);
  const manage = React.useCallback((book: Spine) => {
    setTarget(book);
    select(book.series);
  }, []);
  const featured = series
    .filter((item) => item.currentChapterId !== null)
    .reduce<
      LibrarySeries | undefined
    >((latest, item) => (!latest || item.updatedAt > latest.updatedAt ? item : latest), undefined);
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
      <FlashList<LibrarySeries | SpineRow>
        key={listKey}
        onScrollBeginDrag={() => {
          dragged.current = true;
        }}
        onScroll={
          spine
            ? (event) => {
                if (!session || !dragged.current) return;
                const offset = event.nativeEvent.contentOffset.y - (list.current?.firstItemOffset ?? 0);
                const first = rows[Math.max(0, Math.floor(offset / SPINE_ROW_HEIGHT))]?.books[0];
                if (first) session.anchor = { seriesId: first.series.id, volumeId: first.volume.id };
              }
            : undefined
        }
        ref={list}
        initialScrollIndex={anchorIndex > 0 ? anchorIndex : undefined}
        onLoad={() => {
          if (anchorIndex <= 0) return;
          const mounted = list.current;
          requestAnimationFrame(() => {
            if (!mounted || list.current !== mounted || dragged.current) return;
            if (spine)
              mounted.scrollToOffset({
                offset: mounted.firstItemOffset + anchorIndex * SPINE_ROW_HEIGHT,
                animated: false,
              });
            else mounted.scrollToIndex({ index: anchorIndex, animated: false });
          });
        }}
        drawDistance={spine ? 160 : undefined}
        onViewableItemsChanged={remember}
        estimatedListSize={{ width, height }}
        estimatedItemSize={spine ? SPINE_ROW_HEIGHT : grid.cardWidth * 1.5 + 80 * fontScale}
        extraData={`${width}:${fontScale}`}
        data={spine ? rows : visible}
        numColumns={spine ? 1 : grid.columns}
        keyExtractor={(item) => String(item.id)}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: compactSearch ? 4 : 16, paddingHorizontal: grid.pageInset }}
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
                  trailing={
                    <View style={{ flexDirection: 'row' }}>
                      <IconButton
                        name={searching ? 'close' : 'search'}
                        label={searching ? '关闭搜索' : '搜索作品'}
                        onPress={() => {
                          setSearching(!searching);
                          setQuery('');
                        }}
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
                  <TextField
                    label="搜索作品"
                    value={query}
                    onChangeText={setQuery}
                    autoFocus
                    placeholder="作品名、作者或标签"
                  />
                )}
              </>
            )}
            {!searching && !!refreshError && <Notice message={refreshError} error />}
            {!searching && featured && (
              <ContinueReading series={featured} onPress={() => continueSeries(featured)} />
            )}
            <SectionHeader
              title={searching ? '搜索结果' : filter}
              trailing={
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
                    {visible.length} 部
                  </Text>
                  <IconButton
                    name={spine ? 'grid-outline' : 'library-outline'}
                    label={spine ? '切换封面模式' : '切换书脊模式'}
                    onPress={toggleMode}
                  />
                  <IconButton name="options-outline" label="排序和筛选" onPress={() => setOptions(true)} />
                </View>
              }
            />
          </View>
        }
        ListEmptyComponent={
          spine && loadError ? (
            <Notice message="无法读取卷册索引，请切换视图重试" error />
          ) : spine && !volumes ? (
            <ActivityIndicator />
          ) : series.length === 0 ? (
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
          'books' in item ? (
            <SpineStrip row={item} open={open} manage={manage} />
          ) : (
            <View
              style={{
                paddingLeft: (grid.gutter * (index % grid.columns)) / grid.columns,
                paddingRight: (grid.gutter * (grid.columns - 1 - (index % grid.columns))) / grid.columns,
              }}
            >
              <SeriesCard
                coverFit="cover"
                onLongPress={() => {
                  setTarget(undefined);
                  select(item);
                }}
                series={item}
                index={index}
                onPress={() => openSeries(item)}
              />
            </View>
          )
        }
      />
      <FloatingPanel visible={options} onClose={() => setOptions(false)} maxHeight="85%">
        <PanelHeader
          title="排序和筛选"
          trailing={<IconButton name="checkmark" label="完成" onPress={() => setOptions(false)} />}
        />
        <ScrollView style={{ flexShrink: 1 }}>
          <SectionHeader compact title="排序方式" />
          {sorts.map((value) => (
            <SettingsRow
              key={value}
              title={value}
              onPress={() => setSort(value)}
              control={
                sort === value ? <Ionicons name="checkmark" size={22} color={tokens.colors.primary} /> : false
              }
            />
          ))}
          <SectionHeader compact title="阅读状态" />
          {filters.map((value) => (
            <SettingsRow
              key={value}
              title={value}
              onPress={() => setFilter(value)}
              control={
                filter === value ? (
                  <Ionicons name="checkmark" size={22} color={tokens.colors.primary} />
                ) : (
                  false
                )
              }
            />
          ))}
        </ScrollView>
      </FloatingPanel>
      <FloatingPanel
        visible={!!selected}
        onClose={() => {
          setEditingSpine(false);
          select(undefined);
        }}
      >
        {editingSpine && target ? (
          <SpineEditor
            book={target}
            close={() => {
              setEditingSpine(false);
              select(undefined);
            }}
            saved={(spineUri) => {
              setVolumes((old) => old?.map((v) => (v.id === target.volume.id ? { ...v, spineUri } : v)));
              setEditingSpine(false);
              select(undefined);
            }}
          />
        ) : (
          selected && (
            <ScrollView style={{ flexShrink: 1 }}>
              <PanelHeader
                title={selected.title}
                trailing={<IconButton name="close" label="关闭操作" onPress={() => select(undefined)} />}
              />
              {target ? (
                <SettingsRow
                  title="打开此卷"
                  description={target.label}
                  onPress={() => {
                    select(undefined);
                    open(target);
                  }}
                />
              ) : (
                <SettingsRow
                  title={selected.currentChapterId ? '继续阅读' : '开始阅读'}
                  onPress={() => {
                    select(undefined);
                    continueSeries(selected);
                  }}
                />
              )}
              {target && Platform.OS === 'android' && (
                <SettingsRow
                  title="原版书脊"
                  description={
                    target.volume.spineUri ? '已设置 · 查看或更换' : '当前为默认样式 · 从本卷查找或导入'
                  }
                  onPress={() => setEditingSpine(true)}
                />
              )}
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
          )
        )}
      </FloatingPanel>
    </>
  );
}

// Preserve virtualization while joining adjacent rows into a single surface.
function groupRow(index: number, count: number, tokens: ReturnType<typeof useTheme>['tokens']) {
  const top = index === 0 ? tokens.radius.group : 0;
  const bottom = index === count - 1 ? tokens.radius.group : 0;
  return {
    backgroundColor: tokens.colors.surface,
    paddingHorizontal: 14,
    borderTopLeftRadius: top,
    borderTopRightRadius: top,
    borderBottomLeftRadius: bottom,
    borderBottomRightRadius: bottom,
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
  const { styles, layoutStyles } = useScreenStyles();
  const { tokens } = useTheme();
  const hasHistory = series.currentChapterId !== null;
  const remote = seriesChapters.some(item => item.remotePath);
  const files = useOfflineFiles(remote);
  const [seriesActions, setSeriesActions] = useState(!!manage);
  const [editingInfo, setEditingInfo] = useState(false);
  const [tagSheet, setTagSheet] = useState<'author' | 'general'>();
  const [tagName, setTagName] = useState('');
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
  const coverWidth = Math.min(wide ? 104 : 150, Math.round(width * (compact ? 0.26 : 0.3)));
  const chapter = seriesChapters.find((item) => item.id === series.currentChapterId);
  const location = chapter?.currentLocation?.match(/^(?:epub|mobi|pdf):(\d+)$/);
  const page = location ? Number(location[1]) + 1 : undefined;
  const position =
    page && chapter?.pageCount && page <= chapter.pageCount
      ? '第 ' + page + ' / ' + chapter.pageCount + ' 页'
      : '本章 ' + Math.round(series.progress * 100) + '%';
  const formats = [...new Set(seriesChapters.map((item) => item.format.toUpperCase()))].join(' / ');
  const readButton = (
    <Button
      label={hasHistory ? '继续阅读' : '开始阅读'}
      icon="book-outline"
      onPress={continueReading}
      disabled={!seriesChapters.length}
      style={{ paddingHorizontal: 12 }}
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

  const header = (
    <View>
      <View style={[styles.detailTop, layoutStyles.detailTopAligned]}>
        <IconButton name="chevron-back" label="返回作品" onPress={back} />
        <IconButton name="settings-outline" label="作品设置" onPress={() => setSeriesActions(true)} />
      </View>
      <View style={{ marginTop: 8, padding: 16, gap: 16 }}>
        <CoverBackdrop uri={series.coverUri} radius={tokens.radius.group} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <FeaturedCover uri={series.coverUri} title={series.title} width={coverWidth} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[tokens.typography.workTitle, { color: tokens.colors.text }]}>{series.title}</Text>
            {!!series.author && (
              <Text style={[tokens.typography.row, { color: tokens.colors.mutedText }]}>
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
            <Text style={[tokens.typography.supporting, { color: tokens.colors.mutedText }]}>
              {[formats, '共 ' + seriesChapters.length + ' 章'].filter(Boolean).join('   ·   ')}
            </Text>
            {!compact && <View style={{ marginTop: 10 }}>{readButton}</View>}
          </View>
        </View>
        {compact && readButton}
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
            <Text style={[tokens.typography.supporting, { color: tokens.colors.mutedText }]}
              numberOfLines={showSummary ? undefined : 3}>{series.bangumi.summary}</Text>
          </PressableScale>
        )}
        {hasHistory && (
          <View style={{ gap: 8 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 4,
              }}
            >
              <Text style={[tokens.typography.supporting, { color: tokens.colors.text }]}>
                {chapter?.chapterTitle || '第 ' + (series.currentChapterNumber || 1) + ' 章'}
              </Text>
              <Text
                style={[
                  tokens.typography.supporting,
                  { color: tokens.colors.mutedText, fontVariant: ['tabular-nums'] },
                ]}
              >
                {position}
              </Text>
            </View>
            <ProgressBar value={series.progress} color={tokens.colors.accent} height={6} />
          </View>
        )}
      </View>
      {tags.some((tag) => tag.kind === 'general') && (
        <View style={[styles.tagList, { marginTop: 16 }]}>
          {tags.filter((tag) => tag.kind === 'general').map(renderTag)}
        </View>
      )}
    </View>
  );

  return (
    <Screen>
      <View
        style={{
          flex: 1,
          flexDirection: wide ? 'row' : 'column',
          width: '100%',
          maxWidth: 1000,
          alignSelf: 'center',
          paddingHorizontal: getGridLayout(Math.min(900, width)).pageInset,
          gap: wide ? 24 : 0,
        }}
      >
        {wide && (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 12 }}>
            {header}
          </ScrollView>
        )}
        <FlatList
          style={{ flex: 1 }}
          data={seriesChapters}
          keyExtractor={(chapter) => String(chapter.id)}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ paddingVertical: wide ? 4 : 16 }}
          ListHeaderComponent={
            <>
              {!wide && header}
              {remote && <SeriesDownload chapters={seriesChapters} files={files} />}
              <SectionHeader title="目录" compact={remote} />
            </>
          }
          ListEmptyComponent={<EmptyState title="尚未找到章节" />}
          renderItem={({ item: chapter, index }) => (
            <View style={[groupRow(index, seriesChapters.length, tokens), { flexDirection: 'row', alignItems: 'center' }]}>
              <View style={{ flex: 1 }}>
              <ChapterRow
                number={chapter.chapterNumber}
                title={chapter.chapterTitle}
                meta={[chapter.format.toUpperCase(), chapter.remotePath && downloadState(chapter, files)].filter(Boolean).join(' · ')}
                progress={chapter.progress}
                current={chapter.id === series.currentChapterId}
                onPress={() => openChapter(chapter)}
              />
              </View>
              {!!chapter.remotePath && <ChapterDownload item={chapter} files={files} />}
            </View>
          )}
        />
      </View>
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
      renderItem={({ item, index, section }) => (
        <View
          style={[
            groupRow(index, section.data.length, tokens),
            { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
          ]}
        >
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={'打开 ' + item.title}
            onPress={() => openSeries(item)}
            style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}
          >
            <BookCover uri={item.coverUri} title={item.title} style={{ width: 50 }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={2} style={[tokens.typography.label, { color: tokens.colors.text }]}>
                {item.title}
              </Text>
              {!!item.author && (
                <Text
                  numberOfLines={1}
                  style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}
                >
                  {compactAuthor(item.author)}
                </Text>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
                <Text
                  numberOfLines={1}
                  style={[tokens.typography.caption, { color: tokens.colors.mutedText, flex: 1 }]}
                >
                  {item.currentChapterTitle || '章节'}
                </Text>
                <Text
                  style={[tokens.typography.caption, { color: tokens.colors.accentText, textAlign: 'right' }]}
                >
                  {Math.round(item.progress * 100)}%
                </Text>
              </View>
              <View style={{ marginTop: 6 }}>
                <ProgressBar value={item.progress} height={3} color={tokens.colors.accent} />
              </View>
            </View>
          </PressableScale>
          <View style={{ marginRight: -12 }}>
            <ActionMenu
              title={item.title}
              label={'管理 ' + item.title + ' 的阅读记录'}
              actions={[
                {
                  title: '删除阅读记录',
                  icon: 'trash-outline',
                  danger: true,
                  run: () =>
                    Alert.alert('删除阅读记录', item.title, [
                      { text: '取消', style: 'cancel' },
                      { text: '删除', style: 'destructive', onPress: () => clearHistory(item.id) },
                    ]),
                },
              ]}
            />
          </View>
        </View>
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
