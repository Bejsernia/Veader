import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCacheSize } from '../../cache';
import { deleteOffline, downloadChapters, offlineFiles, offlineName, pauseDownloads, queued, watchDownloads } from '../../data/offline';
import type { StoredChapter } from '../../domain/models';
import { IconButton } from '../../ui/components/icon-button';
import { PressableScale } from '../../ui/components/pressable-scale';
import { SettingsRow } from '../../ui/components/settings-row';
import { withAlpha } from '../../ui/components/smooth-gradient';
import { useTheme } from '../../ui/theme';

function report(reason: unknown) {
  Alert.alert('离线副本', reason instanceof Error ? reason.message : '操作失败，请重试');
}

function remove(chapters?: StoredChapter[]) {
  Alert.alert('删除离线副本？', '仅删除本机下载和续传文件。保留源文件和阅读进度，跳过正在使用的副本。', [
    { text: '取消', style: 'cancel' },
    { text: '删除', style: 'destructive', onPress: () => void deleteOffline(chapters).catch(report) },
  ]);
}

export function useOfflineFiles(enabled: boolean) {
  const [files, setFiles] = useState(new Map<string, number>());
  useEffect(() => {
    if (!enabled) return;
    let generation = 0;
    const refresh = () => {
      const ticket = ++generation;
      void offlineFiles().then(items => { if (ticket === generation) setFiles(items); }).catch(report);
    };
    refresh();
    const unsubscribe = watchDownloads(refresh);
    return () => { generation++; unsubscribe(); };
  }, [enabled]);
  return files;
}

export function OfflineStorage() {
  const files = useOfflineFiles(true);
  const bytes = [...files.values()].reduce((sum, size) => sum + size, 0);
  return <SettingsRow title="离线副本" description="含续传文件，清理缓存不会删除。"
    value={formatCacheSize(bytes)} onPress={bytes ? () => remove() : undefined} />;
}

type Files = Map<string, number>;
export function downloadState(item: StoredChapter, files: Files) {
  if (queued(item)) return '下载中';
  const key = offlineName(item);
  if (files.has(key) && (!item.remoteSize || files.get(key) === item.remoteSize)) return '已下载';
  if (files.has(key + '.part')) return '待续传';
  return '';
}

export function ChapterDownload({ item, files }: { item: StoredChapter; files: Files }) {
  const { tokens } = useTheme();
  const state = downloadState(item, files);
  const done = state === '已下载';
  const busy = queued(item);
  const start = () => void downloadChapters([item]).catch(report);
  const action = done ? '删除离线副本' : busy ? '暂停下载' : state ? '继续下载' : '下载';
  return <IconButton name={done ? 'checkmark-circle' : busy ? 'pause-circle-outline' : 'download-outline'}
    color={done ? tokens.colors.accentText : tokens.colors.mutedText} size={20}
    label={action + '第 ' + item.chapterNumber + ' 章'} onPress={() => {
      if (done) remove([item]);
      else if (busy) pauseDownloads([item]);
      else if (state) Alert.alert(item.chapterTitle, '已有续传文件', [
        { text: '取消', style: 'cancel' }, { text: '删除', onPress: () => remove([item]) }, { text: '继续下载', onPress: start },
      ]);
      else start();
    }} />;
}

export function SeriesDownload({ chapters, files }: { chapters: StoredChapter[]; files: Files }) {
  const { tokens, isDark } = useTheme();
  const remote = chapters.filter(item => item.remotePath);
  const missing = remote.filter(item => downloadState(item, files) !== '已下载');
  const used = remote.reduce((sum, item) => sum + (files.get(offlineName(item)) ?? 0) + (files.get(offlineName(item) + '.part') ?? 0), 0);
  const busy = remote.some(queued);
  const done = remote.length > 0 && missing.length === 0;
  const total = missing.reduce((sum, item) => sum + (item.remoteSize ?? 0), 0);
  const estimate = missing.some(item => !item.remoteSize) ? '部分文件大小未知' : '约 ' + formatCacheSize(total);
  const iconName = busy ? 'pause-outline' : done ? 'checkmark-done-outline' : 'cloud-download-outline';
  const iconTint = done ? tokens.colors.success : tokens.colors.primary;
  return (
    <PressableScale
      scale={0.985}
      accessibilityRole="button"
      accessibilityLabel={busy ? '暂停下载' : '离线下载'}
      onPress={() => {
        if (busy) return pauseDownloads(remote);
        Alert.alert('离线下载', missing.length ? '剩余 ' + missing.length + ' 章，' + estimate + '。请保持应用运行。' : '已全部下载。', [
          { text: '取消', style: 'cancel' },
          ...(used ? [{ text: '删除副本', onPress: () => remove(remote) }] : []),
          ...(missing.length ? [{ text: '下载全部', onPress: () => void downloadChapters(missing).catch(report) }] : []),
        ]);
      }}
      style={{
        backgroundColor: tokens.colors.surface,
        borderRadius: tokens.radius.lg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(29,28,34,0.06)',
        paddingHorizontal: 14,
        paddingVertical: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: withAlpha(iconTint, isDark ? 0.16 : 0.12),
        }}
      >
        <Ionicons name={iconName} size={18} color={iconTint} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={[tokens.typography.label, { color: tokens.colors.text }]}>
          {busy ? '暂停下载' : '离线下载'}
        </Text>
        <Text style={[tokens.typography.caption, { color: tokens.colors.mutedText }]}>
          {(remote.length - missing.length) + ' / ' + remote.length + ' 章已下载 · ' + formatCacheSize(used)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={tokens.colors.mutedText} />
    </PressableScale>
  );
}
