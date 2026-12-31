import { useTabLayout } from '../../ui/tab-layout';
import { PageTransition } from '../../ui/components/motion-views';
import { ActionMenu } from '../../ui/components/action-menu';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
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
function AuthorChip({
  category,
  series,
  onPress,
}: {
  category: DisplayCategory;
  series: LibrarySeries[];
  onPress: () => void;
}) {
  const { tokens, isDark } = useTheme();
  const coverUri = series.find((item) =>
    category.tags.some((tag) => item.tags.some((t) => t.id === tag.id)) && item.coverUri,
  )?.coverUri;
  return (
    <PressableScale
      scale={0.97}
      accessibilityRole="button"
      accessibilityLabel={'打开分类' + category.name}
      onPress={onPress}
      style={{
        height: 44,
        borderRadius: 12,
        paddingLeft: 5,
        paddingRight: 11,
        gap: 8,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: tokens.colors.surface,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(29,28,34,0.08)',
      }}
    >
      {coverUri ? (
        <BookCover
          uri={coverUri}
          title={category.name}
          coverFit="cover"
          pageEdge={false}
          style={{ width: 22, borderRadius: 2 }}
        />
      ) : (
        <View
          style={{
            width: 22,
            height: 31,
            borderRadius: 3,
            backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(29,28,34,0.06)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="person-outline" size={13} color={tokens.colors.mutedText} />
        </View>
      )}
      <Text
        numberOfLines={1}
        style={{
          fontSize: 13.5,
          lineHeight: 18,
          fontWeight: '600',
          color: tokens.colors.text,
          maxWidth: 140,
        }}
      >
        {category.name}
      </Text>
      <Text
        style={{
          fontSize: 11.5,
          lineHeight: 15,
          color: tokens.colors.mutedText,
          fontVariant: ['tabular-nums'],
        }}
      >
        {category.bookCount} 部
      </Text>
    </PressableScale>
  );
}
export function CategoriesScreen({ series, openSeries, initialTag, onExitTag }: Props) {
  const { styles, categoryStyles, pageLayoutStyles, categoryUiStyles } = useScreenStyles();
  const { width, fontScale } = useTabLayout();
  const grid = getGridLayout(width, fontScale);
  const { tokens } = useTheme();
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
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -grid.pageInset }}
                contentContainerStyle={{ paddingHorizontal: grid.pageInset }}
              >
                <View style={{ gap: 8 }}>
                  {(automaticAuthors.length <= 4
                    ? [automaticAuthors]
                    : [
                        automaticAuthors.filter((_, idx) => idx % 2 === 0),
                        automaticAuthors.filter((_, idx) => idx % 2 === 1),
                      ]
                  ).map((row, rowIndex) => (
                    <View key={rowIndex} style={{ flexDirection: 'row', gap: 8 }}>
                      {row.map((category) => (
                        <AuthorChip
                          key={category.id}
                          category={category}
                          series={series}
                          onPress={() => setSelected(category)}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            </>
          )}
          {!!automaticTags.length && (
            <>
              <SectionHeader title="标签" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {automaticTags.map((category) => (
                  <PressableScale
                    key={category.id}
                    accessibilityLabel={'打开分类' + category.name}
                    accessibilityRole="button"
                    onPress={() => setSelected(category)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      borderRadius: tokens.radius.pill,
                      backgroundColor: tokens.colors.surface,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: tokens.colors.divider,
                      minHeight: 34,
                      paddingHorizontal: 11,
                      paddingVertical: 6,
                      maxWidth: '100%',
                    }}
                  >
                    <Text style={{ fontSize: 12.5, lineHeight: 16, fontWeight: '600', color: tokens.colors.primary }}>#</Text>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 13, lineHeight: 17, fontWeight: '500', color: tokens.colors.text, flexShrink: 1 }}
                    >
                      {category.name}
                    </Text>
                    <Text style={{ fontSize: 11.5, lineHeight: 15, color: tokens.colors.mutedText, fontVariant: ['tabular-nums'] }}>
                      {category.bookCount}
                    </Text>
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
