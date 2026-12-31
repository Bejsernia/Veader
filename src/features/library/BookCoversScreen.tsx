import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { jacketRepository, type JacketSlot } from '../../data/jacket-repository';
import type { LibrarySeries, StoredChapter } from '../../domain/models';
import { Button } from '../../ui/components/button';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { useTheme } from '../../ui/theme';
import { JacketCropEditor, type JacketEditorResult } from './JacketCropEditor';
import { Book3DModal } from './Book3DViewer';

type CoverFilter = 'todo' | 'complete' | 'all';
type StudioMode = 'single' | 'list';

function isChapterComplete(chapter: StoredChapter) {
  return !!chapter.coverUri && !!chapter.spineUri && !!chapter.backUri;
}

function SlotCard({
  label,
  uri,
  aspectRatio,
  flex,
  onPick,
  onClear,
}: {
  label: string;
  uri?: string | null;
  aspectRatio: number;
  flex: number;
  onPick: () => void;
  onClear: () => void;
}) {
  const { tokens, isDark } = useTheme();
  return (
    <View style={{ flex, alignItems: 'center', gap: 6 }}>
      <View style={{ width: '100%', aspectRatio, position: 'relative' }}>
        <PressableScale
          scale={0.96}
          accessibilityRole="button"
          accessibilityLabel={`选择${label}`}
          onPress={onPick}
          style={{
            flex: 1,
            borderRadius: 6,
            overflow: 'hidden',
            backgroundColor: tokens.colors.surface,
            borderWidth: uri ? StyleSheet.hairlineWidth : 1,
            borderStyle: uri ? 'solid' : 'dashed',
            borderColor: uri ? tokens.colors.divider : isDark ? 'rgba(255,255,255,0.22)' : 'rgba(29,28,34,0.22)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {uri ? (
            <Image source={uri} recyclingKey={uri} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
          ) : (
            <Ionicons name="add-outline" size={20} color={tokens.colors.mutedText} />
          )}
        </PressableScale>
        {!!uri && (
          <PressableScale
            scale={0.9}
            accessibilityRole="button"
            accessibilityLabel={`清除${label}`}
            onPress={onClear}
            style={{
              position: 'absolute',
              top: 4,
              right: 4,
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: 'rgba(12,12,16,0.78)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="close" size={13} color="#FFFFFF" />
          </PressableScale>
        )}
      </View>
      <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>{label}</Text>
    </View>
  );
}

export function BookCoversScreen({
  visible,
  series,
  chapters,
  initialChapterId,
  onClose,
  onChanged,
}: {
  visible: boolean;
  series: LibrarySeries;
  chapters: StoredChapter[];
  initialChapterId?: number;
  onClose: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const { tokens, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<CoverFilter>('all');
  const [mode, setMode] = useState<StudioMode>(initialChapterId ? 'single' : 'list');
  const [activeChapterId, setActiveChapterId] = useState<number | undefined>(initialChapterId ?? chapters[0]?.id);
  const [cropSourceUri, setCropSourceUri] = useState<string>();
  const [preview3DOpen, setPreview3DOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (initialChapterId) {
      setActiveChapterId(initialChapterId);
      setMode('single');
    } else if (!activeChapterId && chapters[0]) {
      setActiveChapterId(chapters[0].id);
    }
  }, [activeChapterId, chapters, initialChapterId, visible]);

  const todoCount = useMemo(() => chapters.filter((c) => !isChapterComplete(c)).length, [chapters]);
  const completeCount = useMemo(() => chapters.filter(isChapterComplete).length, [chapters]);
  const filtered = useMemo(() => {
    if (filter === 'todo') return chapters.filter((c) => !isChapterComplete(c));
    if (filter === 'complete') return chapters.filter(isChapterComplete);
    return chapters;
  }, [chapters, filter]);

  const activeChapter = chapters.find((c) => c.id === activeChapterId) ?? filtered[0] ?? chapters[0];
  const activeFilteredIndex = activeChapter ? filtered.findIndex((c) => c.id === activeChapter.id) : -1;

  if (!visible) return null;

  const pickImage = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
    if (result.canceled || !result.assets?.[0]?.uri) return undefined;
    return result.assets[0].uri;
  };

  const handlePickSlot = async (slot: JacketSlot) => {
    if (!activeChapter || busy) return;
    const uri = await pickImage();
    if (!uri) return;
    setBusy(true);
    try {
      await jacketRepository.saveChapterCoverSlot(activeChapter.id, slot, uri);
      await onChanged();
    } catch (error) {
      Alert.alert('保存失败', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const handleClearSlot = async (slot: JacketSlot) => {
    if (!activeChapter || busy) return;
    setBusy(true);
    try {
      await jacketRepository.clearChapterCoverSlot(activeChapter.id, slot);
      await onChanged();
    } catch (error) {
      Alert.alert('清除失败', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const handleStartJacketCrop = async () => {
    if (!activeChapter || busy) return;
    const uri = await pickImage();
    if (!uri) return;
    setCropSourceUri(uri);
  };

  const handleApplyCrop = async (result: JacketEditorResult) => {
    if (!activeChapter) return;
    try {
      await jacketRepository.applyJacketCrop(activeChapter.id, result);
      setCropSourceUri(undefined);
      await onChanged();
    } catch (error) {
      Alert.alert('裁切失败', error instanceof Error ? error.message : String(error));
    }
  };

  const handleClearSeries = () => {
    Alert.alert('清除自定义书衣', `确定清除「${series.title}」所有卷的自定义书脊与封底吗？主封面与阅读进度会保留。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '清除',
        style: 'destructive',
        onPress: () => {
          void jacketRepository
            .clearSeriesJackets(series.id)
            .then(() => onChanged())
            .catch((error) => Alert.alert('清除失败', String(error)));
        },
      },
    ]);
  };

  const filterTabs: ReadonlyArray<{ key: CoverFilter; label: string }> = [
    { key: 'todo', label: `待补齐 (${todoCount})` },
    { key: 'complete', label: `已完成 (${completeCount})` },
    { key: 'all', label: `全部 (${chapters.length})` },
  ];

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: tokens.colors.background,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 12,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            paddingBottom: 10,
            gap: 8,
          }}
        >
          <IconButton name="chevron-back" label="返回" onPress={onClose} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[tokens.typography.sectionTitle, { color: tokens.colors.text }]}>封面与书衣</Text>
            <Text numberOfLines={1} style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
              {series.title}
            </Text>
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={mode === 'single' ? '切换为列表总览' : '切换为逐卷编辑'}
            onPress={() => setMode((prev) => (prev === 'single' ? 'list' : 'single'))}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 7,
              borderRadius: 999,
              backgroundColor: tokens.colors.surface,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: tokens.colors.divider,
            }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: '600', color: tokens.colors.text }}>
              {mode === 'single' ? '列表总览' : '逐卷编辑'}
            </Text>
          </PressableScale>
        </View>

        {/* Status filter pills */}
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 12 }}>
          {filterTabs.map((item) => {
            const active = filter === item.key;
            return (
              <PressableScale
                key={item.key}
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: active }}
                onPress={() => setFilter(item.key)}
                style={{
                  flex: 1,
                  minHeight: 34,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? tokens.colors.primary : tokens.colors.surface,
                  borderWidth: active ? 0 : StyleSheet.hairlineWidth,
                  borderColor: tokens.colors.divider,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: active ? '600' : '500', color: active ? tokens.colors.onPrimary : tokens.colors.mutedText }}>
                  {item.label}
                </Text>
              </PressableScale>
            );
          })}
        </View>

        {mode === 'single' && activeChapter ? (
          <View style={{ flex: 1, paddingHorizontal: 16, gap: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <IconButton
                name="chevron-back"
                label="上一卷"
                disabled={activeFilteredIndex <= 0}
                onPress={() => {
                  const prev = filtered[activeFilteredIndex - 1];
                  if (prev) setActiveChapterId(prev.id);
                }}
              />
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text numberOfLines={1} style={[tokens.typography.label, { color: tokens.colors.text }]}>
                  {`第 ${activeChapter.chapterNumber} 卷 · ${activeChapter.chapterTitle}`}
                </Text>
                <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
                  {isChapterComplete(activeChapter) ? '封底 · 书脊 · 封面已齐备' : '点击空槽位可分别导入'}
                </Text>
              </View>
              <IconButton
                name="chevron-forward"
                label="下一卷"
                disabled={activeFilteredIndex < 0 || activeFilteredIndex >= filtered.length - 1}
                onPress={() => {
                  const next = filtered[activeFilteredIndex + 1];
                  if (next) setActiveChapterId(next.id);
                }}
              />
            </View>

            {/* 3 tactile slots in book proportion: Back | Spine | Front */}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingVertical: 8 }}>
              <SlotCard
                label="封底"
                uri={activeChapter.backUri}
                aspectRatio={0.7}
                flex={1}
                onPick={() => void handlePickSlot('back')}
                onClear={() => void handleClearSlot('back')}
              />
              <SlotCard
                label="书脊"
                uri={activeChapter.spineUri}
                aspectRatio={0.18}
                flex={0.26}
                onPick={() => void handlePickSlot('spine')}
                onClear={() => void handleClearSlot('spine')}
              />
              <SlotCard
                label="封面"
                uri={activeChapter.coverUri}
                aspectRatio={0.7}
                flex={1}
                onPick={() => void handlePickSlot('front')}
                onClear={() => void handleClearSlot('front')}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Button
                  label="展开书衣一键裁切"
                  icon="cut-outline"
                  disabled={busy}
                  onPress={() => void handleStartJacketCrop()}
                />
              </View>
              <Button
                variant="secondary"
                label="3D 预览"
                icon="cube-outline"
                disabled={busy}
                onPress={() => setPreview3DOpen(true)}
              />
            </View>

            <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText, textAlign: 'center', lineHeight: 19 }]}>
              自定义封面、书脊与封底独立保存于应用文档目录，清理页面缓存不会丢失；源文件始终保持只读。
            </Text>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 10 }}
            ListEmptyComponent={
              <View style={{ paddingVertical: 48, alignItems: 'center' }}>
                <Text style={[tokens.typography.supporting, { color: tokens.colors.mutedText }]}>
                  当前筛选下没有卷册
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const complete = isChapterComplete(item);
              return (
                <PressableScale
                  scale={0.985}
                  accessibilityRole="button"
                  accessibilityLabel={`编辑第 ${item.chapterNumber} 卷封面与书衣`}
                  onPress={() => {
                    setActiveChapterId(item.id);
                    setMode('single');
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    padding: 12,
                    borderRadius: 14,
                    backgroundColor: tokens.colors.surface,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(29,28,34,0.08)',
                  }}
                >
                  <View style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
                    {([
                      { key: '底', uri: item.backUri, width: 22 },
                      { key: '脊', uri: item.spineUri, width: 10 },
                      { key: '封', uri: item.coverUri, width: 22 },
                    ]).map((slot) => (
                      <View
                        key={slot.key}
                        style={{
                          width: slot.width,
                          height: 34,
                          borderRadius: 2,
                          overflow: 'hidden',
                          backgroundColor: tokens.colors.elevated,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: tokens.colors.divider,
                        }}
                      >
                        {slot.uri ? (
                          <Image source={slot.uri} contentFit="cover" style={StyleSheet.absoluteFill} />
                        ) : (
                          <Text style={{ fontSize: 8, color: tokens.colors.mutedText }}>{slot.key}</Text>
                        )}
                      </View>
                    ))}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={[tokens.typography.label, { color: tokens.colors.text }]}>
                      {`第 ${item.chapterNumber} 卷 · ${item.chapterTitle}`}
                    </Text>
                    <Text style={[tokens.typography.caption, { color: complete ? tokens.colors.success : tokens.colors.mutedText }]}>
                      {complete ? '已完成三槽位' : '待补齐书衣槽位'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={tokens.colors.mutedText} />
                </PressableScale>
              );
            }}
            ListFooterComponent={
              chapters.some((c) => !!c.spineUri || !!c.backUri) ? (
                <View style={{ marginTop: 12, alignItems: 'center' }}>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel="清除本系列自定义书脊与封底"
                    onPress={handleClearSeries}
                    style={{ paddingVertical: 10, paddingHorizontal: 16 }}
                  >
                    <Text style={{ fontSize: 13, color: tokens.colors.danger, fontWeight: '500' }}>
                      清除本系列自定义书脊与封底
                    </Text>
                  </PressableScale>
                </View>
              ) : null
            }
          />
        )}

        <JacketCropEditor
          visible={!!cropSourceUri}
          sourceUri={cropSourceUri}
          chapterTitle={activeChapter?.chapterTitle ?? series.title}
          defaultBinding="rtl"
          onCancel={() => setCropSourceUri(undefined)}
          onApply={handleApplyCrop}
        />
        {activeChapter && (
          <Book3DModal
            visible={preview3DOpen}
            title={activeChapter.chapterTitle}
            author={series.author}
            chapterNumber={activeChapter.chapterNumber}
            frontUri={activeChapter.coverUri ?? series.coverUri}
            spineUri={activeChapter.spineUri}
            backUri={activeChapter.backUri}
            pageCount={activeChapter.pageCount}
            onClose={() => setPreview3DOpen(false)}
          />
        )}
      </View>
    </Modal>
  );
}
