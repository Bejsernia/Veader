import type { LibrarySeries } from '../../domain/models';

export type Volume = {
  id: number;
  seriesId: number;
  title: string;
  filename: string;
  pages?: number;
  progress: number;
  coverUri?: string;
};
export type Spine = {
  volume: Volume;
  series: LibrarySeries;
  width: number;
  gap: number;
  number?: string;
  label: string;
};
export const SPINE_ROW_HEIGHT = 179;
export type SpineRow = { id: string; books: Spine[] };

export function spineHeight(ratio?: number) {
  return ratio && ratio > 0 && Number.isFinite(ratio) ? Math.max(125, Math.min(165, 100 * ratio)) : 150;
}
export function thickness(pages?: number) {
  return pages && pages > 0 && Number.isFinite(pages) ? Math.min(40, Math.max(12, 8 + pages * 0.065)) : 21;
}

function explicit(name: string) {
  const match = name.match(/(?:vol\.?|[巻卷册冊])[\s._-]*(\d{1,4})|(\d{1,4})\s*[卷巻册冊]/i);
  return match?.[1] ?? match?.[2];
}

export function volumeLabel(volume: Volume) {
  const stem = (volume.filename || volume.title)
    .normalize('NFKC')
    .replace(/\.(pdf|mobi|epub)$/i, '')
    .trim();
  const range = /\d+\s*[-~至–—]\s*\d+/.test(stem);
  const number = range
    ? undefined
    : (explicit(volume.title.normalize('NFKC')) ??
      explicit(stem) ??
      stem.match(/(?:^|[_\s-])(\d{1,3})$/)?.[1]);
  return { number: number ? String(Number(number)) : undefined, label: stem || volume.title };
}

export function titleLines(title: string, capacity: number) {
  const vertical = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(title);
  const chars = Array.from(title.replace(/\s+/g, ''));
  return {
    vertical,
    text: !vertical
      ? title
      : (chars.length > capacity ? [...chars.slice(0, capacity - 1), '…'] : chars).join('\n'),
  };
}

export function packRows(series: LibrarySeries[], volumes: Volume[], space: number, scale: number) {
  const groups = new Map<number, Volume[]>();
  for (const v of volumes) {
    if (!groups.has(v.seriesId)) groups.set(v.seriesId, []);
    groups.get(v.seriesId)!.push(v);
  }
  const rows: SpineRow[] = [];
  let used = 0;
  for (const owner of series) {
    for (const volume of groups.get(owner.id) ?? []) {
      const width = Math.ceil(Math.max(26 * Math.min(1.5, scale), thickness(volume.pages)));
      let row = rows[rows.length - 1];
      let gap = row?.books[row.books.length - 1]?.series.id === owner.id ? 1 : 8;
      if (!row || used + width + gap > space) {
        row = { id: 'row-' + volume.id, books: [] };
        rows.push(row);
        used = gap = 0;
      }
      row.books.push({ series: owner, volume, width, gap, ...volumeLabel(volume) });
      used += gap + width;
    }
  }
  return rows;
}

export async function indexedVolumes() {
  const { getLibraryDatabase } = require('../../data/database') as typeof import('../../data/database');
  const db = await getLibraryDatabase();
  return db.getAllAsync<Volume>(
    'SELECT id, series_id AS seriesId, chapter_title AS title, original_name AS filename, page_count AS pages, progress ' +
      'FROM chapters ORDER BY series_id, chapter_number, original_name, id',
  );
}
