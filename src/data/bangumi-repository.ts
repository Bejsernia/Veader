import * as FileSystem from 'expo-file-system';
import type { LibrarySeries } from '../domain/models';
import { loadAutoBangumi } from '../preferences';
import { BANGUMI_AGENT, getBangumiCatalog, getBangumiSubject, identifyBangumi, type BangumiSubject } from './bangumi';
import { parseCatalog, type CatalogEntry } from './bangumi-catalog';
import { getLibraryDatabase } from './database';
import { isUnknownAuthor, replaceBangumiTags } from './tag-repository';
import { runTransaction } from './transaction-queue';

export type MatchFields = Record<'title' | 'author' | 'cover' | 'summary' | 'tags' | 'catalog', boolean>;

export function defaultFields(series?: Pick<LibrarySeries, 'coverSource'>): MatchFields {
  return { title: true, author: true, cover: series?.coverSource !== 'manual', summary: true, tags: true, catalog: true };
}

const coverRoot = () => FileSystem.documentDirectory + 'bangumi-covers/';

export async function removeBangumiCover(uri?: string | null) {
  if (uri?.startsWith(coverRoot())) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(console.warn);
  }
}

export async function downloadBangumiCover(id: number, url: string) {
  if (!FileSystem.documentDirectory) throw new Error('无法保存封面');
  const root = coverRoot();
  await FileSystem.makeDirectoryAsync(root, { intermediates: true });
  const suffix = /\.png(?:\?|$)/i.test(url) ? 'png' : 'jpg';
  const uri = root + id + '-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.' + suffix;
  try {
    const result = await FileSystem.downloadAsync(url, uri, { headers: { 'User-Agent': BANGUMI_AGENT } });
    const info = await FileSystem.getInfoAsync(uri, { size: true });
    if (result.status !== 200 || !info.exists || !info.size || info.size > 5 * 1024 * 1024) throw new Error();
    const prefix = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64, position: 0, length: 12 });
    if (!prefix.startsWith(suffix === 'png' ? 'iVBORw0KGgo' : '/9j/')) throw new Error();
    return uri;
  } catch {
    await removeBangumiCover(uri);
    throw new Error('封面下载失败，请重试或取消勾选封面');
  }
}

type Current = {
  title: string;
  author: string;
  cover_uri: string | null;
  subject_id: number | null;
  matched: number | null;
  external_cover: string | null;
  catalog_json?: string;
};

// Volume and episode lookups finish independently. Replace only the returned kinds.
function mergedCatalog(entries: CatalogEntry[], previous?: string | null) {
  const kinds = new Set(entries.map(item => item.kind));
  const retained = kinds.size === 2 ? [] : parseCatalog(previous).filter(item => !kinds.has(item.kind));
  return JSON.stringify(kinds.has('volume') ? [...entries, ...retained] : [...retained, ...entries]);
}

export async function storeBangumiCatalog(seriesId: number, subjectId: number, entries: CatalogEntry[]) {
  if (!entries.length) return false;
  const db = await getLibraryDatabase();
  let changed = false;
  await runTransaction(db, async () => {
    const current = await db.getFirstAsync<{ catalog_json: string | null }>(
      'SELECT catalog_json FROM bangumi_matches WHERE series_id = ? AND subject_id = ?', seriesId, subjectId);
    const json = mergedCatalog(entries, current?.catalog_json);
    // [] records an explicit opt-out. NULL means the initial lookup has not finished.
    const result = await db.runAsync(`UPDATE bangumi_matches SET catalog_json = ?
      WHERE series_id = ? AND subject_id = ? AND catalog_json IS NOT '[]' AND catalog_json IS NOT ?`,
      json, seriesId, subjectId, json);
    changed = result.changes > 0;
  });
  return changed;
}

export async function applyBangumi(
  series: LibrarySeries,
  subject: BangumiSubject | undefined,
  fields?: MatchFields,
  signal?: AbortSignal,
) {
  const db = await getLibraryDatabase();
  const automatic = !!signal;
  if (signal?.aborted) throw new Error('已取消');
  let cover: string | null = null;
  if (subject?.coverUri && fields?.cover && series.coverSource !== 'manual') {
    try {
      cover = await downloadBangumiCover(series.id, subject.coverUri);
    } catch (error) {
      if (!automatic) throw error;
    }
  }
  let oldCover: string | null = null;
  try {
    await runTransaction(db, async () => {
      const current = await db.getFirstAsync<Current>(`SELECT s.title, s.author, s.cover_uri,
        b.series_id AS matched, b.subject_id, b.cover_uri AS external_cover, b.catalog_json
        FROM series s LEFT JOIN bangumi_matches b ON b.series_id = s.id
        WHERE s.id = ? AND s.source_uri = ?`, series.id, series.sourceUri);
      if (!current) throw new Error('作品已移除，请刷新书架');
      if (signal?.aborted || (automatic && current.matched !== null)) throw new Error('已取消');
      if (current.subject_id !== (series.bangumi?.id ?? null)
        || current.title !== (series.localTitle ?? series.title)
        || current.author !== (series.localAuthor ?? series.author)
        || current.cover_uri !== (series.localCoverUri === undefined ? series.coverUri : series.localCoverUri)) {
        throw new Error('作品信息已更新，请重新打开匹配');
      }
      oldCover = current.external_cover;
      const sameSubject = !!subject && subject.id === current.subject_id;
      let catalog: string | null = null;
      if (subject && fields?.catalog === false) catalog = '[]';
      else if (subject?.catalog?.length) catalog = mergedCatalog(subject.catalog, sameSubject ? current.catalog_json : null);
      else if (sameSubject && current.catalog_json !== '[]') catalog = current.catalog_json ?? null;
      await db.runAsync(`INSERT OR REPLACE INTO bangumi_matches
        (series_id, subject_id, manual, original_title, title, author, cover_uri, summary, catalog_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, series.id, subject?.id ?? null, automatic ? 0 : 1,
        subject?.originalTitle ?? null, fields?.title ? subject?.title || null : null,
        fields?.author ? subject?.author || null : null, cover, fields?.summary ? subject?.summary || null : null,
        catalog);
      await replaceBangumiTags(db, series.id, fields?.tags ? subject?.tags ?? [] : [], fields?.author ? subject?.author : undefined);
      if (signal?.aborted) throw new Error('已取消');
    });
  } catch (error) {
    await removeBangumiCover(cover);
    throw error;
  }
  await removeBangumiCover(oldCover);
}

export async function matchShelf(
  shelf: LibrarySeries[],
  attempted: Set<string>,
  signal: AbortSignal,
  onChanged: () => Promise<void>,
) {
  if (!await loadAutoBangumi()) return;
  for (const series of shelf) {
    if (signal.aborted) return;
    if (series.bangumiPaused) continue;
    const key = JSON.stringify([series.id, series.title, series.author, series.chapterCount, series.mainFileCount]);
    if (attempted.has(key)) continue;
    try {
      if (series.bangumi) {
        if (series.bangumi.manual) continue;
        const needsTitle = !series.bangumi.title;
        const needsCover = !series.bangumi.coverUri && series.coverSource !== 'manual';
        if (!needsTitle && !needsCover) continue;
        attempted.add(key);
        await retryAutoMetadata(series, signal, onChanged, needsTitle, needsCover);
        continue;
      }
      const subject = await identifyBangumi(isUnknownAuthor(series.author) ? { ...series, author: '' } : series, signal);
      if (signal.aborted) return;
      if (subject) {
        await applyBangumi(series, subject, defaultFields(series), signal);
        if (signal.aborted) return;
        // Catalog lookup is independent of the confirmed metadata and can finish after the shelf refresh.
        void getBangumiCatalog(subject.id, new AbortController().signal)
          .then(async result => {
            if (await storeBangumiCatalog(series.id, subject.id, result.entries)) await onChanged();
          }).catch(console.warn);
        if (!signal.aborted) await onChanged();
      }
      attempted.add(key);
    } catch (error) {
      if (!signal.aborted) console.warn('Bangumi 自动匹配失败', error);
      if (!signal.aborted) attempted.add(key);
      if (signal.aborted || (error instanceof Error && /频繁|检查网络|查询超时/.test(error.message))) break;
    }
  }
}

async function retryAutoMetadata(
  series: LibrarySeries,
  signal: AbortSignal,
  onChanged: () => Promise<void>,
  needsTitle: boolean,
  needsCover: boolean,
) {
  const subject = await getBangumiSubject(series.bangumi!.id, signal);
  if (signal.aborted) return;
  const db = await getLibraryDatabase();
  let cover: string | null = null;
  if (needsCover && subject.coverUri) {
    try { cover = await downloadBangumiCover(series.id, subject.coverUri); } catch { /* Retry on a later session. */ }
  }
  const nextTitle = needsTitle && subject.title ? subject.title : null;
  if (!cover && !nextTitle) return;
  let savedCover = false;
  let changed = false;
  try {
    await runTransaction(db, async () => {
      if (signal.aborted) return;
      if (nextTitle) {
        const result = await db.runAsync(
          'UPDATE bangumi_matches SET title = ? WHERE series_id = ? AND subject_id = ? AND manual = 0 AND title IS NULL',
          nextTitle, series.id, subject.id,
        );
        if (result.changes === 1) changed = true;
      }
      if (cover) {
        const result = await db.runAsync(
          'UPDATE bangumi_matches SET cover_uri = ? WHERE series_id = ? AND subject_id = ? AND manual = 0 AND cover_uri IS NULL',
          cover, series.id, subject.id,
        );
        savedCover = result.changes === 1;
        if (savedCover) changed = true;
      }
    });
  } finally {
    if (cover && !savedCover) await removeBangumiCover(cover);
  }
  if (changed && !signal.aborted) await onChanged();
}
