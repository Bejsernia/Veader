import React from 'react';
import type { LibrarySeries } from '../../domain/models';
import { BookCard } from '../../ui/components/book-card';

export function compactAuthor(author: string) {
  const names = author
    .split(/[、，,|]+/)
    .map((name) => name.trim())
    .filter(Boolean);
  if (!names.length) return '';
  const joined = names.join('、');
  return names.length > 1 && joined.length > 12 ? names[0] + '等人' : joined;
}
export function formatReadingDuration(value: number) {
  const minutes = Math.round(value / 60000);
  return minutes >= 60 ? Math.floor(minutes / 60) + '小时 ' + (minutes % 60) + '分' : minutes + '分钟';
}
export function readingPosition(series: LibrarySeries) {
  if (series.currentChapterId === null) return '未读';
  return (
    '第 ' +
    (series.currentChapterNumber || 1) +
    '/' +
    series.chapterCount +
    ' 章 · 本章 ' +
    Math.round(series.progress * 100) +
    '%'
  );
}
export function compactPosition(series: LibrarySeries) {
  if (series.currentChapterId === null) return series.chapterCount > 1 ? series.chapterCount + ' 卷' : '未读';
  if (series.currentChapterNumber === series.chapterCount && series.progress >= 1) return '已读完';
  return '第 ' + (series.currentChapterNumber || 1) + '/' + series.chapterCount + ' 卷';
}
/** Shared book entry; callers own grid sizing and navigation. */
export function SeriesCard({
  series,
  index,
  onPress,
  onLongPress,
  naturalCover = false,
  coverFit = 'cover',
}: {
  series: LibrarySeries;
  index: number;
  onPress: () => void;
  onLongPress?: () => void;
  naturalCover?: boolean;
  coverFit?: 'contain' | 'cover';
}) {
  return (
    <BookCard
      naturalCover={naturalCover}
      coverFit={coverFit}
      title={series.title}
      coverUri={series.coverUri}
      index={index}
      onLongPress={onLongPress}
      onPress={onPress}
    />
  );
}
