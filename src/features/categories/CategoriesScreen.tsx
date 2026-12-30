import { useTabLayout } from '../../ui/tab-layout';
import { FeaturedCover, CoverBackdrop } from '../../ui/components/featured-cover';
import { PageTransition } from '../../ui/components/motion-views';
import { ActionMenu } from '../../ui/components/action-menu';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, FlatList, ScrollView, Text, View } from 'react-native';
import { categoryRepository } from '../../data/category-repository';
import { tagRepository } from '../../data/tag-repository';
import type { Category, LibrarySeries, LibraryTag } from '../../domain/models';
import { BookCover } from '../../ui/components/book-cover';
import { FloatingPanel, PanelHeader } from '../../ui/components/floating-panel';
import { Button } from '../../ui/components/button';
import { EmptyState } from '../../ui/components/empty-state';
import { PressableScale } from '../../ui/components/pressable-scale';
import { Screen } from '../../ui/components/screen';
import { ScreenHeader } from '../../ui/components/screen-header';
import { SectionHeader } from '../../ui/components/section-header';
import { TagChip as BaseTagChip } from '../../ui/components/tag-chip';
import { TextField } from '../../ui/components/text-field';
import { getGridLayout } from '../../ui/layout';
import { useScreenStyles } from '../../ui/screen-styles';
import { useTheme } from '../../ui/theme';
import { IconButton } from '../../ui/components/icon-button';
import { SeriesCard } from '../shared/library-ui';

type Props = {
  series: LibrarySeries[];
  openSeries: (series: LibrarySeries) => void;
  initialTag?: LibraryTag;
  onExitTag?: () => void;
};
type DisplayCategory = Category & { automatic?: boolean };

function TagChip({ tag, selected, onPress }: { tag: LibraryTag; selected?: boolean; onPress?: () => void }) {
  return (
    <BaseTagChip label={tag.name} author={tag.kind === 'author'} selected={selected} onPress={onPress} />
  );
}

function CategoryCovers({ category, series }: { category: DisplayCategory; series: LibrarySeries[] }) {
  const matches = series
    .filter((item) => category.tags.some((tag) => item.tags.some((t) => t.id === tag.id)))
    .slice(0, 3);
  return (
    <View style={{ flexDirection: 'row', width: 52, height: 64, alignItems: 'center' }}>
      {matches.length ? (
        matches.map((item, index) => (
          <BookCover
            key={item.id}
            uri={item.coverUri}
            title={item.title}
            style={{ width: 40, marginLeft: index ? -34 : 0 }}
          />
        ))
      ) : (
        <BookCover title={category.name} style={{ width: 40 }} />
      )}
    </View>
  );
}
function CollectionTile({
  category,
  series,
  onPress,
  cardWidth,
}: {
  category: DisplayCategory;
  series: LibrarySeries[];
  onPress: () => void;
  cardWidth: number;
}) {
  const { tokens } = useTheme();
  const books = series
    .filter((item) => category.tags.some((tag) => item.tags.some((t) => t.id === tag.id)))
    .slice(0, 3);
  const tileHeight = Math.min(136, cardWidth * 0.73);
  const coverWidth = tileHeight * 0.54;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={'打开分类' + category.name}
      onPress={onPress}
      style={{ width: cardWidth, minWidth: 0 }}
    >
      <View
        style={{
          height: tileHeight,
          borderRadius: tokens.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <CoverBackdrop uri={books[0]?.coverUri} radius={tokens.radius.md} />
        {books.length ? (
          books
            .slice()
            .reverse()
            .map((book, i) => {
              const offset = books.length - 1 - i;
              return (
                <View
                  key={book.id}
                  style={{
                    position: 'absolute',
                    transform: [{ translateX: (offset - (books.length - 1) / 2) * coverWidth * 0.38 }],
                  }}
                >
                  <FeaturedCover title={book.title} uri={book.coverUri} width={coverWidth} />
                </View>
              );
            })
        ) : (
          <Ionicons name="albums-outline" size={24} color={tokens.colors.primary} />
        )}
      </View>
      <Text
        numberOfLines={2}
        style={[tokens.typography.bookTitle, { marginTop: 9, color: tokens.colors.text }]}
      >
        {category.name}
      </Text>
      <Text style={[tokens.typography.caption, { marginTop: 2, color: tokens.colors.mutedText }]}>
        {category.bookCount} 部作品
      </Text>
    </PressableScale>
  );
}
export function CategoriesScreen({ series, openSeries, initialTag, onExitTag }: Props) {
  const { styles, categoryStyles, pageLayoutStyles, categoryUiStyles } = useScreenStyles();
  const { width, fontScale } = useTabLayout();
  const grid = getGridLayout(width, fontScale);
  const { tokens } = useTheme();
  const contentWidth = width - 2 * grid.pageInset;
  const columns = Math.max(1, Math.min(6, Math.floor((contentWidth + 12) / (116 * Math.max(1, fontScale)))));
  const tileWidth = Math.floor((contentWidth - 12 * (columns - 1)) / columns);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tags, setTags] = useState<LibraryTag[]>([]);
  const [selected, setSelected] = useState<DisplayCategory | undefined>(() => initialTag ? {
    id: -initialTag.id, name: initialTag.name, tags: [initialTag], bookCount: 0,
    createdAt: 0, updatedAt: 0, automatic: true,
  } : undefined);
  const closeCategory = () => {
    setSelected(undefined);
    onExitTag?.();
  };
  useEffect(() => {
    if (!initialTag) return;
    setSelected({
      id: -initialTag.id,
      name: initialTag.name,
      tags: [initialTag],
      bookCount: 0,
      createdAt: 0,
      updatedAt: 0,
      automatic: true,
    });
  }, [initialTag]);
  useEffect(() => {
    if (!selected) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeCategory();
      return true;
    });
    return () => subscription.remove();
  }, [selected]);
  const [editor, setEditor] = useState<Category | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  const reload = async () => {
    const [nextCategories, nextTags] = await Promise.all([
      categoryRepository.listCategories(),
      tagRepository.listTags(),
    ]);
    setCategories(nextCategories);
    setTags(nextTags.filter((tag) => tag.sources.length > 0));
    setLoadState('ready');
    if (selected && !selected.automatic) setSelected(nextCategories.find((item) => item.id === selected.id));
  };

  useEffect(() => {
    void reload().catch(() => setLoadState('error'));
  }, [series]);

  const automaticCategories = useMemo<DisplayCategory[]>(
    () =>
      tags
        .map((tag) => ({
          id: -tag.id,
          name: tag.name,
          tags: [tag],
          bookCount: series.filter((item) => item.tags.some((itemTag) => itemTag.id === tag.id)).length,
          createdAt: 0,
          updatedAt: 0,
          automatic: true,
        }))
        .filter((category) => category.bookCount > 0)
        .sort(
          (left, right) => right.bookCount - left.bookCount || left.name.localeCompare(right.name, 'zh-CN'),
        ),
    [series, tags],
  );

  const automaticAuthors = automaticCategories.filter((category) => category.tags[0]?.kind === 'author');
  const automaticTags = automaticCategories.filter((category) => category.tags[0]?.kind !== 'author');

  const openEditor = (category?: Category) => {
    setEditor(category ?? null);
    setName(category?.name ?? '');
    setSelectedTagIds(category?.tags.map((tag) => tag.id) ?? []);
  };

  const save = async () => {
    setSaving(true);
    try {
      if (editor?.id) await categoryRepository.updateCategory(editor.id, name, selectedTagIds);
      else await categoryRepository.createCategory(name, selectedTagIds);
      setEditor(undefined);
      await reload();
    } catch (error) {
      Alert.alert('保存失败', error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = (category: Category) =>
    Alert.alert('删除分类', `确定删除“${category.name}”吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () =>
          categoryRepository
            .deleteCategory(category.id)
            .then(reload)
            .catch((error) => Alert.alert('删除失败', String(error))),
      },
    ]);

  const selectedSeries = useMemo(
    () =>
      selected
        ? series.filter((item) =>
            selected.tags.some((tag) => tag.id === 0
              ? item.author === tag.name
              : item.tags.some((itemTag) => itemTag.id === tag.id)),
          )
        : [],
    [selected, series],
  );

  const renderCustomCategory = (category: Category) => (
    <View key={category.id} style={categoryStyles.customCategoryCard}>
      <View style={styles.categoryCardTop}>
        <PressableScale
          onPress={() => setSelected(category)}
          accessibilityRole="button"
          accessibilityLabel={`打开分类${category.name}`}
          style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          <CategoryCovers category={category} series={series} />
          <View style={pageLayoutStyles.rowContent}>
            <Text numberOfLines={1} style={styles.rowTitle}>
              {category.name}
            </Text>
            <Text style={styles.meta}>{category.bookCount} 部作品</Text>
          </View>
        </PressableScale>
        <ActionMenu
          title={category.name}
          label={'管理分类' + category.name}
          actions={[
            { title: '编辑分类', icon: 'create-outline', run: () => openEditor(category) },
            { title: '删除分类', icon: 'trash-outline', danger: true, run: () => remove(category) },
          ]}
        />
      </View>
      <View style={styles.tagList}>
        {category.tags.length ? (
          category.tags.map((tag) => <TagChip key={tag.id} tag={tag} />)
        ) : (
          <Text style={styles.meta}>未绑定标签</Text>
        )}
      </View>
    </View>
  );

  const selectedContent = selected ? (
    <Screen safeArea={false}>
      <FlatList
        key={grid.columns}
        data={selectedSeries}
        numColumns={grid.columns}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={[styles.page, { paddingHorizontal: grid.pageInset }]}
        columnWrapperStyle={grid.columns > 1 ? { gap: grid.gutter } : undefined}
        ListHeaderComponent={
          <View>
            <ScreenHeader
              title={selected.name}
              back={closeCategory}
              trailing={
                !selected.automatic && (
                  <IconButton name="create-outline" label="编辑分类" onPress={() => openEditor(selected)} />
                )
              }
            />
            <Text style={[styles.meta, categoryUiStyles.categoryDetailCount]}>
              {selectedSeries.length} 部作品
            </Text>
          </View>
        }
        renderItem={({ item, index }) => (
          <View style={{ width: grid.cardWidth }}>
            <SeriesCard series={item} index={index} onPress={() => openSeries(item)} />
          </View>
        )}
        ListEmptyComponent={<EmptyState icon="albums-outline" title="这个分类还没有作品" />}
      />
    </Screen>
  ) : null;

  const hasAnyCategory = categories.length > 0 || automaticCategories.length > 0;

  return (
    <Screen safeArea={false}>
      {selected ? (
        <PageTransition kind="enter">{selectedContent}</PageTransition>
      ) : (
        <ScrollView contentContainerStyle={[styles.page, { paddingHorizontal: grid.pageInset }]}>
          <ScreenHeader
            primary
            title="分类"
            style={{ marginBottom: 0 }}
            trailing={<IconButton name="add" label="添加分类" onPress={() => openEditor()} />}
          />

          {categories.length > 0 && <SectionHeader title="自定义分类" />}
          {categories.map(renderCustomCategory)}

          {!!automaticAuthors.length && (
            <>
              <SectionHeader
                title="作者"
                trailing={<Text style={styles.meta}>{automaticAuthors.length} 位</Text>}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 18 }}>
                {automaticAuthors.map((category) => (
                  <CollectionTile
                    key={category.id}
                    cardWidth={tileWidth}
                    category={category}
                    series={series}
                    onPress={() => setSelected(category)}
                  />
                ))}
              </View>
            </>
          )}
          {!!automaticTags.length && (
            <>
              <SectionHeader title="标签" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {automaticTags.map((category) => (
                  <PressableScale
                    key={category.id}
                    accessibilityLabel={'打开分类' + category.name}
                    accessibilityRole="button"
                    onPress={() => setSelected(category)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 9,
                      borderRadius: tokens.radius.pill,
                      backgroundColor: tokens.colors.surface,
                      minHeight: 48,
                      paddingHorizontal: 15,
                      maxWidth: '100%',
                    }}
                  >
                    <Text style={[tokens.typography.label, { color: tokens.colors.primary }]}>#</Text>
                    <Text
                      numberOfLines={2}
                      style={[tokens.typography.row, { color: tokens.colors.text, flexShrink: 1 }]}
                    >
                      {category.name}
                    </Text>
                    <Text style={styles.meta}>{category.bookCount}</Text>
                  </PressableScale>
                ))}
              </View>
            </>
          )}
          {!hasAnyCategory && loadState === 'loading' && (
            <ActivityIndicator accessibilityLabel="正在加载分类" style={{ padding: 32 }} color={tokens.colors.primary} />
          )}
          {loadState === 'error' && <Button label="重新加载分类" onPress={() => {
            setLoadState('loading');
            void reload().catch(() => setLoadState('error'));
          }} />}
          {!hasAnyCategory && loadState === 'ready' && (
            <EmptyState
              icon="albums-outline"
              title="还没有分类"
              actionLabel="新建分类"
              onAction={() => openEditor()}
              description="创建分类，或先给作品添加作者和标签。"
            />
          )}
        </ScrollView>
      )}

      <FloatingPanel visible={editor !== undefined} onClose={() => setEditor(undefined)} maxHeight="82%">
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
          <PanelHeader
            title={editor?.id ? '编辑分类' : '新建分类'}
            trailing={<IconButton name="close" label="关闭分类编辑" onPress={() => setEditor(undefined)} />}
          />
          <TextField label="分类名称" value={name} onChangeText={setName} placeholder="例如：正在阅读" />
          <SectionHeader compact title="绑定标签（命中任意一个即可）" />
          <View style={styles.tagList}>
            {tags.map((tag) => (
              <TagChip
                key={tag.id}
                tag={tag}
                selected={selectedTagIds.includes(tag.id)}
                onPress={() =>
                  setSelectedTagIds((current) =>
                    current.includes(tag.id) ? current.filter((id) => id !== tag.id) : [...current, tag.id],
                  )
                }
              />
            ))}
          </View>
          {tags.length === 0 && <Text style={styles.meta}>先在作品详情中添加标签</Text>}
          <Button
            label="保存分类"
            loading={saving}
            disabled={!name.trim()}
            onPress={save}
            style={{ marginTop: 16 }}
          />
        </ScrollView>
      </FloatingPanel>
    </Screen>
  );
}
