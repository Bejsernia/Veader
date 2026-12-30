import React, { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { formatCacheSize } from '../../cache';
import { deleteOffline, downloadChapters, offlineFiles, offlineName, pauseDownloads, queued, watchDownloads } from '../../data/offline';
import type { StoredChapter } from '../../domain/models';
import { IconButton } from '../../ui/components/icon-button';
import { SettingsRow } from '../../ui/components/settings-row';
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

export type ChapterOfflineAction = {
  key: string;
  title: string;
  destructive?: boolean;
  onPress: () => void;
};

export function chapterOfflineActions(item: StoredChapter, files: Files): ChapterOfflineAction[] {
  if (!item.remotePath) return [];
  const state = downloadState(item, files);
  const busy = queued(item);
  const start = () => void downloadChapters([item]).catch(report);
  if (state === '已下载') {
    return [{
      key: 'delete',
      title: '删除离线副本',
      destructive: true,
      onPress: () => remove([item]),
    }];
  }
  if (busy) {
    return [{
      key: 'pause',
      title: '暂停下载',
      onPress: () => pauseDownloads([item]),
    }];
  }
  if (state === '待续传') {
    return [
      { key: 'resume', title: '继续下载', onPress: start },
      { key: 'delete', title: '删除续传文件', destructive: true, onPress: () => remove([item]) },
    ];
  }
  return [{
    key: 'download',
    title: '下载到本地',
    onPress: start,
  }];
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
  const remote = chapters.filter(item => item.remotePath);
  const missing = remote.filter(item => downloadState(item, files) !== '已下载');
  const used = remote.reduce((sum, item) => sum + (files.get(offlineName(item)) ?? 0) + (files.get(offlineName(item) + '.part') ?? 0), 0);
  const busy = remote.some(queued);
  const total = missing.reduce((sum, item) => sum + (item.remoteSize ?? 0), 0);
  const estimate = missing.some(item => !item.remoteSize) ? '部分文件大小未知' : '约 ' + formatCacheSize(total);
  return (
    <SettingsRow
      title={busy ? '暂停下载' : '离线下载'}
      description={(remote.length - missing.length) + ' / ' + remote.length + ' 章已下载 · ' + formatCacheSize(used)}
      onPress={() => {
        if (busy) return pauseDownloads(remote);
        Alert.alert('离线下载', missing.length ? '剩余 ' + missing.length + ' 章，' + estimate + '。请保持应用运行。' : '已全部下载。', [
          { text: '取消', style: 'cancel' },
          ...(used ? [{ text: '删除副本', onPress: () => remove(remote) }] : []),
          ...(missing.length ? [{ text: '下载全部', onPress: () => void downloadChapters(missing).catch(report) }] : []),
        ]);
      }}
    />
  );
}
