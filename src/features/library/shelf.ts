import type { LibrarySeries } from '../../domain/models';

export const sorts = ['默认顺序', '最近阅读', '书名', '卷数最多', '最近添加'] as const;
export const filters = ['全部作品', '未读', '在读', '已读完'] as const;
export type ShelfSort = (typeof sorts)[number];
export type ShelfFilter = (typeof filters)[number];

function status(item: LibrarySeries): ShelfFilter {
  if (item.currentChapterId == null) return '未读';
  return item.currentChapterNumber === item.chapterCount && item.progress >= 1 ? '已读完' : '在读';
}

export function shelfItems(series: LibrarySeries[], query: string, sort: ShelfSort, filter: ShelfFilter) {
  const search = query.trim().toLowerCase();
  const items = series.filter(
    (item) =>
      (filter === '全部作品' || filter === status(item)) &&
      (!search ||
        [
          item.title,
          item.localTitle,
          item.bangumi?.originalTitle,
          item.author,
          item.tags.map((tag) => tag.name).join(' '),
          item.chapterSearchText,
        ]
          .join(' ')
          .toLowerCase()
          .includes(search)),
  );
  switch (sort) {
    case '最近阅读':
      return items.sort(
        (a, b) => (b.currentChapterId ? b.updatedAt : 0) - (a.currentChapterId ? a.updatedAt : 0),
      );
    case '书名':
      return items.sort((a, b) => a.title.localeCompare(b.title, 'zh'));
    case '卷数最多':
      return items.sort((a, b) => b.chapterCount - a.chapterCount);
    case '最近添加':
      return items.sort((a, b) => b.id - a.id);
    default:
      return items;
  }
}

export type ShelfSession = {
  mode?: 'cover' | 'spine';
  query?: string;
  sort?: ShelfSort;
  filter?: ShelfFilter;
  anchor?: { seriesId: number; volumeId?: number };
};
