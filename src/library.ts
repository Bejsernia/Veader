import { runTransaction } from './data/transaction-queue';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import { epubEntryFromUri, extractEpubPage, scanEpub } from './epub-native';
import { getDocumentReader, getFolderPicker, getRemoteSource, getSafScanner } from './platform/nativeContracts';
import { createRemoteSourceAdapter } from './protocols';
import { trimSourceCacheToLimit, withPageCacheWrite } from './cache';
import { acquireCacheLease } from './data/cache-leases';
import { acquireOffline, deleteOfflineForSource, offlineName, pruneOfflineForSource } from './data/offline';
import { removeBangumiCover } from './data/bangumi-repository';
import { getLibraryDatabase, initializeDatabase } from './data/database';
import { smbChapterUri, supportsSmbReading, waitForSmbIdle } from './data/smb-reading';
import { downloadRemoteFile } from './data/remote-download';
import { buildRemoteCatalog } from './data/remote-catalog';
import { saveProgressTransaction } from './data/progress-transaction';
import { listSeriesTagsForIds, syncAuthorTag } from './data/tag-repository';
import { catalogTitle, parseCatalog, type CatalogEntry } from './data/bangumi-catalog';
import type { BookFormat, LibrarySeries, StoredChapter, StoredSource } from './domain/models';
export type { BookFormat, LibrarySeries, StoredBook, StoredChapter, StoredSource } from './domain/models';

type SeriesMetadata = { title: string; author: string };
type MetadataCacheEntry = { fingerprint: string; value: Promise<SeriesMetadata> };
const metadataCache = new Map<string, MetadataCacheEntry>();
const MAX_METADATA_CACHE_ENTRIES = 64;

function getDatabase() {
  return getLibraryDatabase();
}

export async function initializeLibrary() {
  await initializeDatabase();
}

export async function listSeries(options: { refreshMetadata?: boolean; fast?: boolean } = {}): Promise<LibrarySeries[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(`SELECT s.*, COUNT(c.id) AS chapter_count, GROUP_CONCAT(c.chapter_title, char(31)) AS chapter_search,
    (SELECT chapter_title FROM chapters current_chapter WHERE current_chapter.id = s.current_chapter_id) AS current_chapter_title,
    (SELECT original_name FROM chapters current_chapter WHERE current_chapter.id = s.current_chapter_id) AS current_original_name,
    (SELECT chapter_number FROM chapters current_chapter WHERE current_chapter.id = s.current_chapter_id) AS current_chapter_number,
    b.series_id AS match_id, b.subject_id, b.manual AS match_manual, b.original_title,
    b.title AS match_title, b.author AS match_author, b.cover_uri AS match_cover, b.summary AS match_summary,
    CASE WHEN s.current_chapter_id IS NOT NULL THEN b.catalog_json END AS reading_catalog
    FROM series s LEFT JOIN chapters c ON c.series_id = s.id
    LEFT JOIN bangumi_matches b ON b.series_id = s.id GROUP BY s.id ORDER BY s.updated_at DESC`);
  if (!options.fast) {
    for (const row of rows) {
      if (/^(smb|ftp|webdavs?|https?):/i.test(String(row.source_uri))) continue;
      await restoreSeriesCover(row, db);
      if (row.author_source !== 'manual' && (options.refreshMetadata || !String(row.author ?? '').trim())) {
        const firstChapter = await db.getFirstAsync<any>('SELECT local_uri, original_name, format FROM chapters WHERE series_id = ? ORDER BY chapter_number, original_name LIMIT 1', row.id);
        if (!firstChapter) continue;
        const metadata = await scanSeriesMetadata(firstChapter.local_uri, firstChapter.original_name, firstChapter.format as BookFormat);
        if (metadata.author.trim() && metadata.author !== String(row.author ?? '')) {
          await syncAuthorTag(Number(row.id), metadata.author);
          row.author = metadata.author;
        }
      }
    }
  }
  const tagMap = await listSeriesTagsForIds(rows.map(row => Number(row.id)));
  const volumeCoverMap = new Map<number, string[]>();
  const volumeSpineMap = new Map<number, Array<{ id: number; chapterNumber: number; title: string; coverUri: string | null; spineUri: string | null; backUri: string | null; pageCount?: number }>>();
  try {
    const coverRows = await db.getAllAsync<{
      id: number;
      series_id: number;
      chapter_number: number;
      chapter_title: string;
      cover_uri: string | null;
      spine_uri: string | null;
      back_uri: string | null;
      page_count: number | null;
    }>(
      'SELECT id, series_id, chapter_number, chapter_title, cover_uri, spine_uri, back_uri, page_count FROM chapters ORDER BY series_id, chapter_number, original_name',
    );
    for (const coverRow of coverRows ?? []) {
      const seriesId = Number(coverRow.series_id);
      const uri = String(coverRow.cover_uri || '').trim();
      if (uri) {
        const list = volumeCoverMap.get(seriesId) ?? [];
        if (list.length < 4 && !list.includes(uri)) {
          list.push(uri);
          volumeCoverMap.set(seriesId, list);
        }
      }
      const spines = volumeSpineMap.get(seriesId) ?? [];
      if (spines.length < 10) {
        spines.push({
          id: Number(coverRow.id),
          chapterNumber: Number(coverRow.chapter_number || spines.length + 1),
          title: String(coverRow.chapter_title || ''),
          coverUri: uri || null,
          spineUri: coverRow.spine_uri ? String(coverRow.spine_uri).trim() || null : null,
          backUri: coverRow.back_uri ? String(coverRow.back_uri).trim() || null : null,
          pageCount: coverRow.page_count ? Number(coverRow.page_count) : undefined,
        });
        volumeSpineMap.set(seriesId, spines);
      }
    }
  } catch { /* Keep shelf usable even if cover rows are unavailable. */ }
  return rows.map(row => {
    const chapterNames = String(row.chapter_search ?? '').split('\x1f');
    const mainNames = chapterNames.filter(name => !/番外|画集|畫集|原画册|設定集|设定集|公式书|公式書|资料集|資料集|特典|画册|畫冊/i.test(name));
    const bangumi = row.subject_id ? {
      id: row.subject_id, originalTitle: row.original_title, manual: !!row.match_manual,
      title: row.match_title ?? undefined, author: row.match_author ?? undefined,
      coverUri: row.match_cover ?? undefined, summary: row.match_summary ?? undefined,
    } : undefined;
    const coverUri = row.cover_source === 'manual' ? row.cover_uri : bangumi?.coverUri ?? row.cover_uri;
    const volumeCovers: string[] = [];
    for (const candidate of [coverUri, ...(volumeCoverMap.get(Number(row.id)) ?? [])]) {
      if (candidate && !volumeCovers.includes(candidate)) volumeCovers.push(candidate);
      if (volumeCovers.length >= 4) break;
    }
    return {
      id: row.id, title: bangumi?.title ?? row.title, author: bangumi?.author ?? row.author,
      coverUri, volumeCovers, volumeSpines: volumeSpineMap.get(Number(row.id)) ?? [],
      coverSource: row.cover_source, bangumi, bangumiPaused: !!row.match_id && !bangumi,
      localTitle: row.title, localAuthor: row.author, localCoverUri: row.cover_uri,
      sourceUri: row.source_uri, sourceId: row.source_id ?? undefined,
      currentChapterTitle: row.reading_catalog && row.current_chapter_title
        ? catalogTitle(row.current_original_name || row.current_chapter_title, parseCatalog(row.reading_catalog)) ?? row.current_chapter_title
        : row.current_chapter_title,
      currentChapterNumber: row.current_chapter_number,
      chapterSearchText: chapterNames.join(' '), mainChapterSearchText: mainNames.join(' '), mainFileCount: mainNames.length, progress: row.progress,
      currentChapterId: row.current_chapter_id, chapterCount: row.chapter_count, updatedAt: row.updated_at,
      tags: tagMap.get(Number(row.id)) ?? [], authorSource: row.author_source === 'manual' ? 'manual' : 'metadata',
    };
  });
}

async function scanSeriesMetadata(uri: string, filename: string, format: BookFormat): Promise<SeriesMetadata> {
  const fallback = { title: filename.replace(/\.(epub|mobi|pdf)$/i, ''), author: '' };
  let fingerprint = 'unknown';
  try {
    const info = await FileSystem.getInfoAsync(uri, { size: true });
    fingerprint = info.exists ? `${(info as any).modificationTime ?? 0}:${(info as any).size ?? 0}` : 'missing';
  } catch { /* Keep the unknown fingerprint and retry when the source becomes available. */ }
  const key = `${format}:${uri}`;
  const cached = metadataCache.get(key);
  if (cached?.fingerprint === fingerprint) return cached.value;
  const value = (async () => {
    if (format === 'epub') {
      try { const scanned = await scanEpub(uri); return { title: scanned.title || fallback.title, author: scanned.author }; } catch { return fallback; }
    }
    return extractMetadata(uri, filename, format);
  })();
  metadataCache.set(key, { fingerprint, value });
  while (metadataCache.size > MAX_METADATA_CACHE_ENTRIES) metadataCache.delete(metadataCache.keys().next().value as string);
  try { return await value; } catch (error) { if (metadataCache.get(key)?.value === value) metadataCache.delete(key); throw error; }
}

export async function listChapters(seriesId: number): Promise<StoredChapter[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>('SELECT * FROM chapters WHERE series_id = ? ORDER BY chapter_number, original_name', seriesId);
  const match = await db.getFirstAsync<{ catalog_json: string }>('SELECT catalog_json FROM bangumi_matches WHERE series_id = ?', seriesId);
  const catalog = parseCatalog(match?.catalog_json);
  return rows.map(row => chapterFromRow(row, catalog));
}

export async function getChapter(seriesId: number, chapterId: number): Promise<StoredChapter | undefined> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<any>(`SELECT c.*, b.catalog_json FROM chapters c
    LEFT JOIN bangumi_matches b ON b.series_id = c.series_id WHERE c.id = ? AND c.series_id = ?`, chapterId, seriesId);
  return row ? chapterFromRow(row, parseCatalog(row.catalog_json)) : undefined;
}

function chapterFromRow(row: any, catalog: CatalogEntry[] = []): StoredChapter {
  const title = catalog.length ? catalogTitle(row.original_name || row.chapter_title, catalog) ?? row.chapter_title : row.chapter_title;
  return { id: row.id, seriesId: row.series_id, chapterNumber: row.chapter_number, chapterTitle: title,
    title, author: '', format: row.format, localUri: row.local_uri, originalName: row.original_name, fileSize: row.file_size,
    coverUri: row.cover_uri ?? null, spineUri: row.spine_uri ?? null, backUri: row.back_uri ?? null, progress: row.progress, currentLocation: row.current_location, addedAt: row.added_at, updatedAt: row.updated_at,
    sourceId: row.remote_path ? Number(row.source_id ?? 0) || undefined : undefined, remotePath: row.remote_path ?? undefined,
    remoteLocator: row.remote_locator ?? undefined, remoteSize: row.remote_size ?? undefined, remoteModifiedAt: row.remote_modified_at ?? undefined,
    contentFingerprint: row.content_fingerprint ?? undefined, pageCount: row.page_count ?? undefined,
    scanStatus: row.scan_status ?? undefined, lastOpenedAt: row.last_opened_at ?? undefined };
}

export async function updateChapterProgress(chapter: StoredChapter, progress: number, location: string) {
  const db = await getDatabase();
  await saveProgressTransaction(db, { chapterId: chapter.id, seriesId: chapter.seriesId, progress, location });
}

export async function clearSeriesHistory(seriesId: number) {
  const db = await getDatabase(); const now = Date.now();
  await runTransaction(db, async () => {
    await db.runAsync('UPDATE chapters SET progress = 0, current_location = NULL, last_opened_at = NULL, updated_at = ? WHERE series_id = ?', now, seriesId);
    await db.runAsync('UPDATE series SET progress = 0, current_chapter_id = NULL, updated_at = ? WHERE id = ?', now, seriesId);
  });
}

export async function recordChapterContentInfo(chapterId: number, pageCount: number, status: 'ready' | 'error' = 'ready') {
  const db = await getDatabase();
  const count = Math.max(0, Math.floor(pageCount));
  await db.runAsync(
    'UPDATE chapters SET page_count = ?, scan_status = ?, updated_at = ? WHERE id = ? AND (page_count IS NOT ? OR scan_status IS NOT ?)',
    count, status, Date.now(), chapterId, count, status,
  );
}

export async function setSeriesCover(seriesId: number, coverUri: string, manual = true) {
  const db = await getDatabase();
  const persistentUri = await persistCoverUri(seriesId, coverUri);
  await db.runAsync(`UPDATE series SET cover_uri = ?, cover_source = ?
    WHERE id = ? AND (? = 1 OR (cover_source = 'local' AND cover_uri IS NULL))`,
    persistentUri, manual ? 'manual' : 'local', seriesId, manual ? 1 : 0);
  return persistentUri;
}

async function persistCoverUri(seriesId: number, coverUri: string) {
  const release = acquireCacheLease(coverUri);
  try {
  const root = `${FileSystem.documentDirectory}covers/`;
  if (coverUri.startsWith(root)) return coverUri;
  await FileSystem.makeDirectoryAsync(root, { intermediates: true });
  const extension = coverUri.split('?')[0]?.split('.').pop()?.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
  const target = `${root}series-${seriesId}-${Date.now()}.${extension}`;
  await FileSystem.copyAsync({ from: coverUri, to: target });
  return target;
  } finally { release(); }
}

async function persistChapterCoverUri(chapterId: number, coverUri: string) {
  if (!FileSystem.documentDirectory) return coverUri;
  const release = acquireCacheLease(coverUri);
  try {
    const root = `${FileSystem.documentDirectory}covers/`;
    if (coverUri.startsWith(root)) return coverUri;
    await FileSystem.makeDirectoryAsync(root, { intermediates: true });
    const extension = coverUri.split('?')[0]?.split('.').pop()?.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
    const target = `${root}chapter-${chapterId}.${extension}`;
    await FileSystem.copyAsync({ from: coverUri, to: target });
    return target;
  } finally { release(); }
}

export async function hydrateSeriesChapterCovers(
  seriesId: number,
  onProgress?: () => void,
  limit = 16,
): Promise<boolean> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{
      id: number;
      series_id: number;
      local_uri: string;
      format: BookFormat;
      remote_path: string | null;
      source_id: number | null;
      content_fingerprint: string | null;
      page_count: number | null;
      cover_uri: string | null;
    }>(
      `SELECT id, series_id, local_uri, format, remote_path, source_id, content_fingerprint, page_count, cover_uri
       FROM chapters
       WHERE series_id = ? AND (cover_uri IS NULL OR cover_uri = '')
       ORDER BY chapter_number, original_name LIMIT ?`,
      seriesId,
      limit,
    );
    if (!rows?.length) return false;
    const localRows = rows.filter((row) => !row.remote_path);
    const remoteRows = rows.filter((row) => !!row.remote_path && !!row.source_id);

    let updated = false;
    let lastNotifyAt = 0;
    let notifyTimer: ReturnType<typeof setTimeout> | undefined;
    const emitProgress = (force = false) => {
      if (!onProgress) return;
      const now = Date.now();
      if (force || now - lastNotifyAt >= 260) {
        if (notifyTimer) { clearTimeout(notifyTimer); notifyTimer = undefined; }
        lastNotifyAt = now;
        onProgress();
      } else if (!notifyTimer) {
        notifyTimer = setTimeout(() => {
          notifyTimer = undefined;
          lastNotifyAt = Date.now();
          onProgress();
        }, 260);
      }
    };

    try {
      if (localRows.length && FileSystem.documentDirectory) {
        let cursor = 0;
        const workers = Array.from({ length: Math.min(2, localRows.length) }, async () => {
          while (true) {
            const index = cursor++;
            if (index >= localRows.length) return;
            const row = localRows[index]!;
            try {
              const firstPage = await firstPageUri(row.local_uri, row.format, seriesId);
              if (!firstPage) continue;
              const persisted = await persistChapterCoverUri(row.id, firstPage);
              await db.runAsync('UPDATE chapters SET cover_uri = ? WHERE id = ?', persisted, row.id);
              updated = true;
              emitProgress(false);
            } catch { /* Keep detail page usable when a local file is unavailable. */ }
          }
        });
        await Promise.all(workers);
      }

      if (remoteRows.length) {
        const native = getRemoteSource();
        if (native?.indexSmbEpub && supportsSmbReading()) {
          const sourceIds = [...new Set(remoteRows.map((row) => Number(row.source_id)))];
          const sourceMap = new Map<number, { type: string; endpoint: string }>();
          for (const sid of sourceIds) {
            const source = await db.getFirstAsync<{ type: string; endpoint: string }>(
              'SELECT type, endpoint FROM sources WHERE id = ?',
              sid,
            );
            if (source) sourceMap.set(sid, source);
          }
          const smbRows = remoteRows.filter((row) => {
            const source = sourceMap.get(Number(row.source_id));
            return source?.type === 'smb' && supportsSmbReading(row.format);
          });
          if (smbRows.length) {
            let cursor = 0;
            const workers = Array.from({ length: Math.min(3, smbRows.length) }, async () => {
              while (true) {
                const index = cursor++;
                if (index >= smbRows.length) return;
                const row = smbRows[index]!;
                const source = sourceMap.get(Number(row.source_id));
                if (!source || !row.remote_path) continue;
                try {
                  await waitForSmbIdle();
                  const uri = smbChapterUri(source.endpoint, row.remote_path, row.content_fingerprint ?? '0:0', row.format);
                  const data = row.format === 'epub'
                    ? await native.indexSmbEpub!(uri, true)
                    : await native.indexSmbDocument!(uri, row.format, true);
                  if (data.pageCount && data.pageCount !== row.page_count) {
                    await db.runAsync(
                      'UPDATE chapters SET page_count = ? WHERE id = ? AND content_fingerprint IS ?',
                      data.pageCount, row.id, row.content_fingerprint,
                    );
                  }
                  if (data.coverUri) {
                    await db.runAsync(
                      'UPDATE chapters SET cover_uri = ? WHERE id = ? AND content_fingerprint IS ?',
                      data.coverUri, row.id, row.content_fingerprint,
                    );
                    updated = true;
                    emitProgress(false);
                  }
                } catch (error) {
                  console.warn('SMB 单卷封面读取失败', String(error));
                }
              }
            });
            await Promise.all(workers);
          }
        }
      }
      if (notifyTimer || updated) emitProgress(true);
      return updated;
    } finally {
      if (notifyTimer) clearTimeout(notifyTimer);
    }
  } catch {
    return false;
  }
}

export async function hydrateLocalChapterCovers(seriesId: number, limit = 12): Promise<boolean> {
  return hydrateSeriesChapterCovers(seriesId, undefined, limit);
}

async function restoreSeriesCover(row: any, db: SQLite.SQLiteDatabase) {
  if (row.cover_source === 'cleared' || row.cover_source === 'manual') return;
  if (row.cover_uri && FileSystem.documentDirectory && String(row.cover_uri).startsWith(FileSystem.documentDirectory)) return;
  const first = await db.getFirstAsync<any>('SELECT local_uri, format FROM chapters WHERE series_id = ? ORDER BY chapter_number, original_name LIMIT 1', row.id);
  if (!first) return;
  if (row.cover_uri) {
    try {
      const info = await FileSystem.getInfoAsync(row.cover_uri);
      if (info.exists) return;
    } catch { /* Regenerate a missing cover below. */ }
  }
  try {
    const firstPage = await firstPageUri(first.local_uri, first.format as BookFormat, row.id);
    if (!firstPage) return;
    const coverUri = await persistCoverUri(row.id, firstPage);
    row.cover_uri = coverUri;
    await db.runAsync("UPDATE series SET cover_uri = ? WHERE id = ? AND cover_source = 'local'", coverUri, row.id);
  } catch { /* A source may be temporarily unavailable; keep the library usable. */ }
}

export async function chooseSeriesCover(seriesId: number): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0]!; const root = `${FileSystem.documentDirectory}covers/`;
  await FileSystem.makeDirectoryAsync(root, { intermediates: true });
  const extension = asset.name.split('.').pop() || 'jpg'; const localUri = `${root}${seriesId}-${Date.now()}.${extension}`;
  await FileSystem.copyAsync({ from: asset.uri, to: localUri }); await setSeriesCover(seriesId, localUri); return localUri;
}

type FolderSelection = { directoryUri: string; files: { name: string; uri: string; path?: string; size?: number }[] };

async function syncIosFolderSelection(selection: FolderSelection, sourceName?: string) {
  const grouped = new Map<string, { name: string; uri: string; path?: string; size?: number }[]>();
  for (const file of selection.files ?? []) {
    const pathParts = (file.path ?? file.name).split('/').filter(Boolean);
    const seriesName = pathParts.length > 1 ? pathParts[0]! : displayName(selection.directoryUri);
    const items = grouped.get(seriesName) ?? [];
    items.push(file);
    grouped.set(seriesName, items);
  }
  const db = await getDatabase(); const now = Date.now(); const seenSeriesUris = new Set<string>(); const seenChapterUris = new Set<string>();
  for (const [seriesName, files] of grouped) {
    const sourceUri = `${selection.directoryUri}#series=${encodeURIComponent(seriesName)}`;
    seenSeriesUris.add(sourceUri);
    const existing = await db.getFirstAsync<any>('SELECT id, cover_uri, cover_source FROM series WHERE source_uri = ?', sourceUri);
    const seriesId = existing ? Number(existing.id) : Number((await db.runAsync('INSERT INTO series(title, source_uri, created_at, updated_at) VALUES(?, ?, ?, ?)', cleanSeriesTitle(seriesName), sourceUri, now, now)).lastInsertRowId);
    if (existing) await db.runAsync('UPDATE series SET title = ?, updated_at = ? WHERE id = ?', cleanSeriesTitle(seriesName), now, seriesId);
    let chapterNumber = 1;
    for (const file of files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const format = formatFromName(file.name); if (!format) continue;
      seenChapterUris.add(file.uri);
      await importChapter(file.uri, file.name, format, seriesId, chapterNumber++);
    }
    if (!existing?.cover_uri && existing?.cover_source !== 'cleared') {
      const first = await db.getFirstAsync<any>('SELECT local_uri, format FROM chapters WHERE series_id = ? ORDER BY chapter_number LIMIT 1', seriesId);
      if (first?.format) { const cover = await firstPageUri(first.local_uri, first.format as BookFormat, seriesId); if (cover) await setSeriesCover(seriesId, cover, false); }
    }
  }
  const oldChapters = await db.getAllAsync<any>('SELECT c.id, c.local_uri, s.source_uri FROM chapters c JOIN series s ON s.id = c.series_id');
  for (const item of oldChapters) if (typeof item.source_uri === 'string' && item.source_uri.startsWith(`${selection.directoryUri}#series=`) && !seenChapterUris.has(item.local_uri)) await db.runAsync('DELETE FROM chapters WHERE id = ?', item.id);
  const oldSeries = await db.getAllAsync<any>('SELECT id, source_uri FROM series');
  for (const item of oldSeries) if (typeof item.source_uri === 'string' && item.source_uri.startsWith(`${selection.directoryUri}#series=`) && !seenSeriesUris.has(item.source_uri)) await db.runAsync('DELETE FROM series WHERE id = ?', item.id);
  const existingSource = await db.getFirstAsync<any>('SELECT name FROM sources WHERE type = ? AND endpoint = ?', 'local', selection.directoryUri);
  const sourceCount = await db.getFirstAsync<any>('SELECT COUNT(*) AS total FROM sources WHERE type = ?', 'local');
  const sourceId = await saveSource('local', sourceName || existingSource?.name || `漫画源${Number(sourceCount?.total || 0) + 1}`, selection.directoryUri, grouped.size);
  await linkSourceRows(sourceId, selection.directoryUri);
  return listSeries({ refreshMetadata: true });
}

// The selected directory is the library root. Its direct children are series; files below each child are chapters.
export async function configureLibraryRoot(): Promise<LibrarySeries[]> {
  await initializeLibrary();
  if (Platform.OS !== 'android') {
    const picker = getFolderPicker();
    if (!picker?.pickFolder) throw new Error('iOS 文件夹选择模块未安装，请使用文件导入或重新构建开发版');
    const selection = await picker.pickFolder() as { directoryUri: string; files: { name: string; uri: string; path?: string; size?: number }[] } | null;
    if (!selection?.directoryUri) return listSeries();
    return syncIosFolderSelection(selection);
  }
  const scanner = getSafScanner();
  if (!scanner?.scan) throw new Error('Android 文件扫描模块未加载，请重新安装当前 APK。');
  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permission.granted) return [];
  const nativeSeries = await scanner.scan(permission.directoryUri) as { name: string; uri: string; chapters: { name: string; uri: string }[] }[];
  const db = await getDatabase(); const now = Date.now(); let seriesCount = 0; const seenSeriesUris = new Set<string>(); const seenChapterUris = new Set<string>();
  for (const native of nativeSeries) {
    const child = native.uri; const folderName = native.name; seenSeriesUris.add(child);
    const candidates = native.chapters;
    if (!candidates.length) continue;
    const existing = await db.getFirstAsync<any>('SELECT id, cover_uri, cover_source FROM series WHERE source_uri = ?', child);
    let seriesId: number;
    if (existing) { seriesId = existing.id; await db.runAsync('UPDATE series SET title = ?, updated_at = ? WHERE id = ?', cleanSeriesTitle(folderName), now, seriesId); }
    else { const created = await db.runAsync('INSERT INTO series(title, source_uri, created_at, updated_at) VALUES(?, ?, ?, ?)', cleanSeriesTitle(folderName), child, now, now); seriesId = Number(created.lastInsertRowId); }
    let chapterNumber = 1;
    for (const candidate of candidates.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const format = formatFromName(candidate.name)!; seenChapterUris.add(candidate.uri);
      let chapter: StoredChapter;
      try { chapter = await importChapter(candidate.uri, candidate.name, format, seriesId, chapterNumber++); } catch { continue; }
      if (!existing?.cover_uri && existing?.cover_source !== 'cleared' && chapterNumber === 2) {
        const firstPage = await firstPageUri(chapter.localUri, format, seriesId); if (firstPage) await setSeriesCover(seriesId, firstPage, false);
      }
    }
    seriesCount++;
  }
  const storedChapters = await db.getAllAsync<any>('SELECT id, local_uri FROM chapters');
  for (const chapter of storedChapters) if (typeof chapter.local_uri === 'string' && isWithinSource(chapter.local_uri, permission.directoryUri) && !seenChapterUris.has(chapter.local_uri)) await db.runAsync('DELETE FROM chapters WHERE id = ?', chapter.id);
  const storedSeries = await db.getAllAsync<any>('SELECT id, source_uri FROM series');
  for (const item of storedSeries) if (typeof item.source_uri === 'string' && isWithinSource(item.source_uri, permission.directoryUri) && !seenSeriesUris.has(item.source_uri)) await db.runAsync('DELETE FROM series WHERE id = ?', item.id);
  const existingSource = await db.getFirstAsync<any>('SELECT name FROM sources WHERE type = ? AND endpoint = ?', 'local', permission.directoryUri);
  const sourceCount = await db.getFirstAsync<any>('SELECT COUNT(*) AS total FROM sources WHERE type = ?', 'local');
  const sourceId = await saveSource('local', existingSource?.name || `漫画源${Number(sourceCount?.total || 0) + 1}`, permission.directoryUri, seriesCount);
  await linkSourceRows(sourceId, permission.directoryUri);
  return listSeries({ refreshMetadata: true });
}

export async function refreshAllLibraries(
  sourceId?: number,
  onRemoteError?: (message: string) => void,
  onMetadata?: () => void,
): Promise<LibrarySeries[]> {
  await initializeLibrary();
  if (Platform.OS !== 'android') {
    const picker = getFolderPicker();
    if (!picker?.refreshFolder) return listSeries();
    const sources = await listSources();
    for (const source of sources.filter(item => item.type === 'local' && item.enabled)) {
      try {
        const selection = await picker.refreshFolder(source.endpoint) as FolderSelection | null;
        if (selection?.directoryUri) await syncIosFolderSelection(selection, source.name);
      } catch (error) {
        console.warn('iOS 漫画源刷新失败', source.endpoint, error);
      }
    }
    return listSeries({ refreshMetadata: true });
  }
  const sources = await listSources();
  const localSources = sources.filter(item => item.type === 'local' && item.enabled && (sourceId === undefined || item.id === sourceId));
  if (localSources.length) {
    const scanner = getSafScanner();
    if (!scanner?.scan) throw new Error('Android 文件扫描模块未加载，请重新安装当前 APK。');
    for (const source of localSources) {
    try {
      const nativeSeries = await scanner.scan(source.endpoint) as { name: string; uri: string; chapters: { name: string; uri: string }[] }[];
      const db = await getDatabase(); const now = Date.now(); let seriesCount = 0;
      const seenSeriesUris = new Set<string>();
      const seenChapterUris = new Set<string>();
      for (const native of nativeSeries) {
        seenSeriesUris.add(native.uri);
        if (!native.chapters.length) continue;
        const existing = await db.getFirstAsync<any>('SELECT id, cover_uri, cover_source FROM series WHERE source_uri = ?', native.uri);
        let seriesId: number;
        if (existing) { seriesId = existing.id; await db.runAsync('UPDATE series SET title = ?, updated_at = ? WHERE id = ?', cleanSeriesTitle(native.name), now, seriesId); }
        else { const created = await db.runAsync('INSERT INTO series(title, source_uri, created_at, updated_at) VALUES(?, ?, ?, ?)', cleanSeriesTitle(native.name), now, now); seriesId = Number(created.lastInsertRowId); }
        let chapterNumber = 1;
        for (const candidate of native.chapters.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
          const format = formatFromName(candidate.name);
          if (!format) continue;
          seenChapterUris.add(candidate.uri);
          let chapter: StoredChapter;
          try { chapter = await importChapter(candidate.uri, candidate.name, format, seriesId, chapterNumber++); } catch { continue; }
          if (!existing?.cover_uri && existing?.cover_source !== 'cleared' && chapterNumber === 2) {
            const firstPage = await firstPageUri(chapter.localUri, format, seriesId); if (firstPage) await setSeriesCover(seriesId, firstPage, false);
          }
        }
        seriesCount++;
      }
      // A refresh must remove database rows for files/folders that no longer
      // exist under this granted source. Keep progress for entries still seen.
      const storedChapters = await db.getAllAsync<any>('SELECT id, local_uri FROM chapters');
      for (const chapter of storedChapters) {
        if (typeof chapter.local_uri === 'string' && isWithinSource(chapter.local_uri, source.endpoint) && !seenChapterUris.has(chapter.local_uri)) {
          await db.runAsync('DELETE FROM chapters WHERE id = ?', chapter.id);
        }
      }
      const storedSeries = await db.getAllAsync<any>('SELECT id, source_uri FROM series');
      for (const item of storedSeries) {
        if (typeof item.source_uri === 'string' && isWithinSource(item.source_uri, source.endpoint) && !seenSeriesUris.has(item.source_uri)) {
          await db.runAsync('DELETE FROM series WHERE id = ?', item.id);
        }
      }
      const sourceId = await saveSource('local', source.name, source.endpoint, seriesCount);
      await linkSourceRows(sourceId, source.endpoint);
    } catch (error) { console.warn('漫画源刷新失败', source.endpoint, error); }
    }
  }
  {
    for (const source of sources.filter(item => (item.type === 'ftp' || item.type === 'smb' || item.type === 'webdav') && item.enabled && (sourceId === undefined || item.id === sourceId))) {
      const adapter = createRemoteSourceAdapter(source.type as 'ftp' | 'smb' | 'webdav');
      try {
        await adapter.connect({ endpoint: source.endpoint });
        const entries = await adapter.list('');
        // Remote refresh creates an index only. The catalog never calls download.
        const catalog = buildRemoteCatalog(source, entries);
        const db = await getDatabase();
        const now = Date.now();
        const seenSeriesUris = new Set<string>();
        const seenChapterUris = new Set<string>();
        const previous = await db.getAllAsync<any>('SELECT * FROM chapters WHERE source_id = ?', source.id);
        const chapters = new Map(previous.map(row => [row.remote_path, row]));
        const prefix = `${source.endpoint}#series=`;
        const stored = await db.getAllAsync<any>('SELECT id, source_uri, source_id FROM series WHERE source_id = ? OR substr(source_uri, 1, ?) = ?', source.id, prefix.length, prefix);
        const byUri = new Map(stored.map(row => [row.source_uri, row]));
        const removedCovers: string[] = [];
        await runTransaction(db, async () => {
          for (const group of catalog.series) {
            const sourceUri = `${source.endpoint}#series=${encodeURIComponent(group.name)}`;
            seenSeriesUris.add(sourceUri);
            const existing = byUri.get(sourceUri);
            const seriesId = existing ? Number(existing.id) : Number((await db.runAsync(
              'INSERT INTO series(title, source_id, source_uri, created_at, updated_at) VALUES(?, ?, ?, ?, ?)',
              cleanSeriesTitle(group.name), source.id, sourceUri, now, now,
            )).lastInsertRowId);
            if (!existing || existing.source_id !== source.id) {
              await db.runAsync('UPDATE series SET source_id = ? WHERE id = ?', source.id, seriesId);
            }
            for (const [index, entry] of group.chapters.entries()) {
              seenChapterUris.add(entry.locator);
              const old = chapters.get(entry.path);
              if (old && old.series_id === seriesId && old.content_fingerprint === entry.fingerprint && old.chapter_number === index + 1) continue;
              if (old && old.content_fingerprint !== entry.fingerprint && index === 0) {
                await db.runAsync("UPDATE series SET cover_uri = NULL WHERE id = ? AND cover_uri LIKE '%/covers/smb-%'", seriesId);
              }
              await importRemoteChapter(source, entry.locator, entry, entry.format, seriesId, index + 1, old);
            }
          }
          for (const item of previous) {
            if (item.remote_path && !seenChapterUris.has(item.remote_locator ?? item.local_uri)) await db.runAsync('DELETE FROM chapters WHERE id = ?', item.id);
          }
          for (const item of stored) {
            if (item.source_uri.startsWith(`${source.endpoint}#series=`) && !seenSeriesUris.has(item.source_uri)) {
              const match = await db.getFirstAsync<{ cover_uri: string | null }>('SELECT cover_uri FROM bangumi_matches WHERE series_id = ?', item.id);
              if (match?.cover_uri) removedCovers.push(match.cover_uri);
              await db.runAsync('DELETE FROM series WHERE id = ?', item.id);
            }
          }
          await saveSource(source.type, source.name, source.endpoint, catalog.series.length);
        });
        for (const cover of removedCovers) await removeBangumiCover(cover);
        const remaining = await db.getAllAsync<{ id: number; source_id: number; remote_size: number | null; remote_modified_at: number | null; format: BookFormat }>(
          'SELECT id, source_id, remote_size, remote_modified_at, format FROM chapters WHERE source_id = ? AND remote_path IS NOT NULL',
          source.id,
        );
        const validNames = new Set(remaining.map(row => offlineName({
          id: row.id,
          sourceId: row.source_id,
          remoteSize: row.remote_size ?? undefined,
          remoteModifiedAt: row.remote_modified_at ?? undefined,
          format: row.format,
        } as StoredChapter)));
        await pruneOfflineForSource(source.id, validNames).catch(() => undefined);
        if (source.type === 'smb' && supportsSmbReading()) {
          void hydrateSmbMetadata(source, onMetadata).catch(console.warn);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        const detail = reason.includes('无法读取已保存的远程凭据') || reason.includes('FTP 登录失败') || reason.startsWith('WebDAV ')
          ? reason
          : reason.includes('STATUS_LOGON_FAILURE')
            ? '登录失败，请检查用户名和密码'
            : reason.includes('STATUS_ACCESS_DENIED')
              ? '没有读取目录的权限'
              : /STATUS_BAD_NETWORK_NAME|STATUS_OBJECT_PATH_NOT_FOUND|STATUS_OBJECT_NAME_NOT_FOUND/.test(reason)
                ? '找不到共享目录，请检查共享名和路径'
                : '刷新失败，请检查网络和服务器目录';
        onRemoteError?.(source.name + ' · ' + detail);
      }
      finally { await adapter.disconnect().catch(() => undefined); }
    }
  }
  return listSeries({ refreshMetadata: true });
}

// The catalog is published first. Enrich the shelf concurrently without blocking opening a book.
// Pass 1 prioritizes chapter 1 of every series so the shelf covers appear fast.
// Pass 2 fills independent per-volume covers (chapters.cover_uri) for detail walls, stacks and spines.
let indexGeneration = 0;
async function hydrateSmbMetadata(source: StoredSource, onMetadata?: () => void) {
  const native = getRemoteSource();
  if (!native?.indexSmbEpub) return;
  const generation = ++indexGeneration;
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(`SELECT c.id, c.series_id, c.remote_path, c.content_fingerprint,
      c.chapter_number, c.page_count, c.format, c.cover_uri AS chapter_cover_uri,
      s.cover_uri, s.cover_source, s.author, s.author_source
    FROM chapters c JOIN series s ON s.id = c.series_id
    WHERE c.source_id = ? ORDER BY c.chapter_number, c.series_id`, source.id);

  const firstPass = rows.filter(row => row.chapter_number === 1);
  const laterPass = rows.filter(row => row.chapter_number !== 1);
  let lastNotifyAt = 0;
  let notifyPending = false;
  const notifyShelf = (force = false) => {
    const now = Date.now();
    if (force || now - lastNotifyAt >= 280) {
      lastNotifyAt = now;
      notifyPending = false;
      onMetadata?.();
    } else if (!notifyPending) {
      notifyPending = true;
      setTimeout(() => {
        if (generation !== indexGeneration || !notifyPending) return;
        lastNotifyAt = Date.now();
        notifyPending = false;
        onMetadata?.();
      }, 280);
    }
  };

  const processRow = async (row: any) => {
    if (generation !== indexGeneration) return;
    const first = row.chapter_number === 1;
    const needSeriesCover = first && row.cover_source === 'local' && (!row.cover_uri || row.cover_uri.includes('/covers/smb-'));
    const needChapterCover = !row.chapter_cover_uri || String(row.chapter_cover_uri).includes('/covers/smb-');
    const withCover = needSeriesCover || needChapterCover;
    if (!supportsSmbReading(row.format)) return;
    if (row.page_count && !needSeriesCover && row.chapter_cover_uri) return;
    await waitForSmbIdle();
    if (generation !== indexGeneration) return;
    try {
      const uri = smbChapterUri(source.endpoint, row.remote_path, row.content_fingerprint, row.format);
      const data = row.format === 'epub'
        ? await native.indexSmbEpub!(uri, withCover)
        : await native.indexSmbDocument!(uri, row.format, withCover);
      if (generation !== indexGeneration) return;
      const current = await db.getFirstAsync<any>('SELECT id FROM chapters WHERE id = ? AND content_fingerprint = ?', row.id, row.content_fingerprint);
      if (!current) return;
      if (data.pageCount !== row.page_count) {
        await db.runAsync('UPDATE chapters SET page_count = ? WHERE id = ? AND content_fingerprint = ?', data.pageCount, row.id, row.content_fingerprint);
      }
      if (data.coverUri && data.coverUri !== row.chapter_cover_uri) {
        await db.runAsync('UPDATE chapters SET cover_uri = ? WHERE id = ? AND content_fingerprint = ?', data.coverUri, row.id, row.content_fingerprint);
      }
      if (first && data.author && row.author_source !== 'manual' && data.author !== row.author) {
        await syncAuthorTag(row.series_id, data.author, false);
      }
      if (needSeriesCover && data.coverUri && data.coverUri !== row.cover_uri) {
        await db.runAsync("UPDATE series SET cover_uri = ? WHERE id = ? AND cover_uri IS ? AND cover_source = 'local'", data.coverUri, row.series_id, row.cover_uri);
      }
      if ((first && (data.coverUri !== row.cover_uri || data.author !== row.author)) || (data.coverUri && data.coverUri !== row.chapter_cover_uri)) {
        notifyShelf(false);
      }
    } catch (error) {
      console.warn('SMB 元数据读取失败', String(error));
    }
  };

  const runPool = async (items: any[], concurrency: number) => {
    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (generation === indexGeneration) {
        const index = cursor++;
        if (index >= items.length) return;
        await processRow(items[index]);
      }
    });
    await Promise.all(workers);
  };

  try {
    await runPool(firstPass, 4);
    if (generation === indexGeneration && notifyPending) notifyShelf(true);
    await runPool(laterPass, 4);
    if (generation === indexGeneration && notifyPending) notifyShelf(true);
  } finally {
    if (generation === indexGeneration) native.finishSmbIndex?.();
  }
}

async function remoteCacheTarget(sourceId: number, remotePath: string, format: BookFormat) {
  const cacheRoot = FileSystem.cacheDirectory;
  if (!cacheRoot) throw new Error('应用缓存目录不可用');
  const root = `${cacheRoot}remote-books/`; await FileSystem.makeDirectoryAsync(root, { intermediates: true });
  return `${root}${sourceId}-${encodeURIComponent(remotePath).replace(/%/g, '_')}.${format}`;
}

async function remoteCacheTargetForFingerprint(sourceId: number, remotePath: string, format: BookFormat, fingerprint: string) {
  const base = await remoteCacheTarget(sourceId, remotePath, format);
  const suffix = '.' + format;
  const safeFingerprint = encodeURIComponent(fingerprint).replace(/%/g, '_');
  return base.slice(0, -suffix.length) + '-' + safeFingerprint + suffix;
}

async function importRemoteChapter(
  source: StoredSource, locator: string, entry: { name: string; path: string; size?: number; modifiedAt?: number },
  format: BookFormat, seriesId: number, chapterNumber: number, existing?: any,
) {
  const db = await getDatabase();
  const now = Date.now();
  const title = entry.name.replace(/\.(epub|mobi|pdf)$/i, '');
  const fingerprint = String(entry.size ?? 0) + ':' + String(entry.modifiedAt ?? 0);
  if (existing) {
    const unchanged = existing.content_fingerprint === fingerprint;
    await db.runAsync("UPDATE chapters SET source_id = ?, chapter_number = ?, chapter_title = ?, format = ?, local_uri = ?, remote_locator = ?, remote_size = ?, remote_modified_at = ?, content_fingerprint = ?, scan_status = 'indexed', page_count = ?, updated_at = ? WHERE id = ?", source.id, chapterNumber, title, format, locator, locator, entry.size ?? null, entry.modifiedAt ?? null, fingerprint, unchanged ? existing.page_count : null, now, existing.id);
    return;
  }
  await db.runAsync(
    "INSERT INTO chapters(series_id, source_id, chapter_number, chapter_title, format, local_uri, remote_locator, remote_path, remote_size, remote_modified_at, content_fingerprint, scan_status, original_name, file_size, added_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'indexed', ?, 0, ?, ?)",
    seriesId, source.id, chapterNumber, title, format, locator, locator, entry.path, entry.size ?? null, entry.modifiedAt ?? null, fingerprint, entry.name, now, now,
  );
}

export async function acquireChapterLocal(chapter: StoredChapter): Promise<{ chapter: StoredChapter; release: () => void }> {
  if (!chapter.remotePath || !chapter.sourceId) return { chapter, release: () => undefined };
  const offline = await acquireOffline(chapter);
  if (offline) return offline;
  const db = await getDatabase();
  const source = await db.getFirstAsync<any>('SELECT type, endpoint FROM sources WHERE id = ?', chapter.sourceId);
  if (!source || (source.type !== 'ftp' && source.type !== 'smb' && source.type !== 'webdav')) throw new Error('远程来源不存在');
  const fingerprint = chapter.contentFingerprint || String(chapter.remoteSize ?? 0) + ':' + String(chapter.remoteModifiedAt ?? 0);
  if (source.type === 'smb' && supportsSmbReading(chapter.format)) {
    const uri = smbChapterUri(source.endpoint, chapter.remotePath, fingerprint, chapter.format);
    return { chapter: { ...chapter, localUri: uri }, release: () => undefined };
  }
  const adapter = createRemoteSourceAdapter(source.type);
  const target = await remoteCacheTargetForFingerprint(chapter.sourceId, chapter.remotePath, chapter.format, fingerprint);
  const releaseTarget = acquireCacheLease(target);
  const releaseTemporary = acquireCacheLease(target + '.part');
  const release = () => { releaseTarget(); void trimSourceCacheToLimit().catch(console.warn); };
  try {
  const info = await FileSystem.getInfoAsync(target, { size: true });
  const validCache = info.exists && Number((info as any).size ?? 0) > 0 && (chapter.remoteSize === undefined || Number((info as any).size ?? -1) === Number(chapter.remoteSize));
  if (!validCache) {
    await downloadRemoteFile({
      adapter,
      endpoint: source.endpoint,
      remotePath: chapter.remotePath,
      targetUri: target,
      expectedSize: chapter.remoteSize,
    });
  }
  const localInfo = validCache ? info : await FileSystem.getInfoAsync(target, { size: true });
  if (!localInfo.exists || Number((localInfo as any).size ?? 0) <= 0) throw new Error('下载文件已失效，请重试');
  const fileSize = Number((localInfo as any).size ?? chapter.remoteSize ?? 0);
  if (validCache && chapter.localUri === target && chapter.fileSize === fileSize && chapter.contentFingerprint === fingerprint && chapter.scanStatus === 'cached') return { chapter, release };
  await db.runAsync("UPDATE chapters SET local_uri = ?, file_size = ?, content_fingerprint = ?, scan_status = 'cached', updated_at = ? WHERE id = ?", target, fileSize, fingerprint, Date.now(), chapter.id);
  return { chapter: { ...chapter, localUri: target, fileSize, contentFingerprint: fingerprint, scanStatus: 'cached' }, release };
  } catch (error) { release(); throw error; }
  finally { releaseTemporary(); }
}

async function importChapter(uri: string, name: string, format: BookFormat, seriesId: number, chapterNumber: number): Promise<StoredChapter> {
  const db = await getDatabase(); const existing = await db.getFirstAsync<any>('SELECT * FROM chapters WHERE original_name = ? AND series_id = ?', name, seriesId);
  const metadata = await sourceFileMetadata(uri);
  if (existing) {
    const changed = existing.local_uri !== uri || existing.format !== format || existing.content_fingerprint !== metadata.fingerprint;
    if (changed || existing.chapter_number !== chapterNumber || Number(existing.file_size ?? 0) !== metadata.size) {
      await db.runAsync('UPDATE chapters SET chapter_number = ?, format = ?, local_uri = ?, file_size = ?, content_fingerprint = ?, scan_status = ?, page_count = ?, updated_at = ? WHERE id = ?', chapterNumber, format, uri, metadata.size, metadata.fingerprint, changed ? 'indexed' : (existing.scan_status || 'indexed'), changed ? null : (existing.page_count ?? null), Date.now(), existing.id);
    }
    return (await listChapters(seriesId)).find(chapter => chapter.id === existing.id)!;
  }
  const now = Date.now(); const title = name.replace(/\.(epub|mobi|pdf)$/i, '');
  // `uri` is an Android SAF content URI. It remains the authoritative source; no original book is copied here.
  const result = await db.runAsync(`INSERT INTO chapters(series_id, chapter_number, chapter_title, format, local_uri, original_name, file_size, content_fingerprint, scan_status, added_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'indexed', ?, ?)`, seriesId, chapterNumber, title, format, uri, name, metadata.size, metadata.fingerprint, now, now);
  return { id: Number(result.lastInsertRowId), seriesId, chapterNumber, chapterTitle: title, title, author: '', format, localUri: uri, originalName: name, fileSize: metadata.size, coverUri: null, progress: 0, currentLocation: null, addedAt: now, updatedAt: now, contentFingerprint: metadata.fingerprint, scanStatus: 'indexed' };
}

async function sourceFileMetadata(uri: string) {
  try {
    const info = await FileSystem.getInfoAsync(uri, { size: true });
    if (!info.exists) return { size: 0, fingerprint: 'missing' };
    const size = Number((info as any).size ?? 0);
    const modified = Number((info as any).modificationTime ?? 0);
    return { size, fingerprint: `${modified}:${size}` };
  } catch {
    return { size: 0, fingerprint: 'unknown' };
  }
}

function displayName(uri: string) { return decodeURIComponent(uri).split('/').filter(Boolean).pop() ?? uri; }
function cleanSeriesTitle(value: string) { return value.replace(/^\[[^\]]+\]\s*/, '').trim(); }
function isWithinSource(value: string, endpoint: string) {
  const base = endpoint.endsWith('/') ? endpoint.slice(0, -1) : endpoint;
  return value === base || value.startsWith(`${base}/`) || value.startsWith(`${base}#`);
}
async function epubFirstPageUri(uri: string, seriesId: number): Promise<string | null> {
  try {
    const scanned = await scanEpub(uri); const page = scanned.pages[0]; if (!page) return null;
    return extractEpubPage(uri, epubEntryFromUri(page.imageUri), `cover-${seriesId}`, scanned.fingerprint);
  } catch { return null; }
}

async function firstPageUri(uri: string, format: BookFormat, seriesId: number): Promise<string | null> {
  if (format === 'epub') return epubFirstPageUri(uri, seriesId);
  const native = getDocumentReader();
  if (!native) return null;
  try {
    if (format === 'pdf' && native?.renderPdfPage) return await withPageCacheWrite(async () => String(await native.renderPdfPage!(uri, 0, 720)));
    if (format === 'mobi' && native?.getMobiInfo && native?.renderMobiPage) {
      const info = await native.getMobiInfo(uri);
      const firstRecord = Array.isArray(info?.imageRecords) ? Number(info.imageRecords[0]) : NaN;
      if (Number.isFinite(firstRecord)) return await withPageCacheWrite(async () => String(await native.renderMobiPage!(uri, firstRecord, 720)));
    }
  } catch { /* The source may be temporarily unavailable; restore will retry later. */ }
  return null;
}

export async function listSources(): Promise<StoredSource[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>('SELECT * FROM sources ORDER BY created_at DESC');
  return rows.map(row => ({ id: row.id, type: row.type, name: row.name, endpoint: row.endpoint, enabled: Boolean(row.enabled), bookCount: row.book_count ?? 0, createdAt: row.created_at, updatedAt: row.updated_at ?? row.created_at }));
}

export async function saveSource(type: StoredSource['type'], name: string, endpoint: string, bookCount = 0): Promise<number> {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<any>('SELECT id FROM sources WHERE type = ? AND endpoint = ?', type, endpoint);
  const now = Date.now();
  if (existing) {
    await db.runAsync('UPDATE sources SET name = ?, book_count = ?, enabled = 1, updated_at = ? WHERE id = ?', name, bookCount, now, existing.id);
    return Number(existing.id);
  }
  const result = await db.runAsync('INSERT INTO sources(type, name, endpoint, enabled, book_count, created_at, updated_at) VALUES(?, ?, ?, 1, ?, ?, ?)', type, name, endpoint, bookCount, now, now);
  return Number(result.lastInsertRowId);
}

async function linkSourceRows(sourceId: number, endpoint: string) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: number; source_uri: string }>('SELECT id, source_uri FROM series');
  for (const row of rows) {
    if (!isWithinSource(row.source_uri, endpoint)) continue;
    await db.runAsync('UPDATE series SET source_id = ? WHERE id = ?', sourceId, row.id);
    await db.runAsync('UPDATE chapters SET source_id = ? WHERE series_id = ?', sourceId, row.id);
  }
}

export async function setSourceEnabled(id: number, enabled: boolean) {
  const db = await getDatabase(); await db.runAsync('UPDATE sources SET enabled = ?, updated_at = ? WHERE id = ?', enabled ? 1 : 0, Date.now(), id);
}

export async function renameSource(id: number, name: string) {
  const db = await getDatabase();
  await db.runAsync('UPDATE sources SET name = ?, updated_at = ? WHERE id = ?', name.trim(), Date.now(), id);
}

export async function updateSource(
  id: number,
  patch: { name: string; endpoint?: string; type?: StoredSource['type'] },
) {
  const db = await getDatabase();
  const existing = await db.getFirstAsync<any>('SELECT type, endpoint FROM sources WHERE id = ?', id);
  if (!existing) throw new Error('漫画源不存在');
  const nextName = patch.name.trim();
  const nextType = existing.type === 'local' ? 'local' : (patch.type ?? existing.type);
  const nextEndpoint = existing.type === 'local' ? String(existing.endpoint) : String(patch.endpoint ?? existing.endpoint).trim();
  const now = Date.now();
  await runTransaction(db, async () => {
    await db.runAsync(
      'UPDATE sources SET name = ?, type = ?, endpoint = ?, updated_at = ? WHERE id = ?',
      nextName, nextType, nextEndpoint, now, id,
    );
    if (existing.type !== 'local' && nextEndpoint !== existing.endpoint) {
      const oldPrefix = `${existing.endpoint}#series=`;
      const newPrefix = `${nextEndpoint}#series=`;
      const rows = await db.getAllAsync<{ id: number; source_uri: string }>(
        'SELECT id, source_uri FROM series WHERE source_id = ? OR substr(source_uri, 1, ?) = ?',
        id, oldPrefix.length, oldPrefix,
      );
      for (const row of rows) {
        if (row.source_uri.startsWith(oldPrefix)) {
          await db.runAsync(
            'UPDATE series SET source_uri = ?, source_id = ?, updated_at = ? WHERE id = ?',
            newPrefix + row.source_uri.slice(oldPrefix.length), id, now, row.id,
          );
        }
      }
      await db.runAsync(
        'UPDATE chapters SET source_id = ? WHERE source_id = ?',
        id, id,
      );
    }
  });
}

export async function deleteSource(id: number) {
  const db = await getDatabase();
  const source = await db.getFirstAsync<any>('SELECT type, endpoint FROM sources WHERE id = ?', id);
  const removedCovers: string[] = [];
  if (source) {
    const rows = await db.getAllAsync<any>('SELECT id, source_uri FROM series');
    for (const row of rows) {
      if (typeof row.source_uri !== 'string') continue;
      const owned = source.type === 'local'
        ? isWithinSource(row.source_uri, source.endpoint)
        : row.source_uri.startsWith(`${source.endpoint}#series=`);
      if (owned) {
        const match = await db.getFirstAsync<{ cover_uri: string | null }>('SELECT cover_uri FROM bangumi_matches WHERE series_id = ?', row.id);
        if (match?.cover_uri) removedCovers.push(match.cover_uri);
        await db.runAsync('DELETE FROM series WHERE id = ?', row.id);
      }
    }
  }
  for (const cover of removedCovers) await removeBangumiCover(cover);
  if (source && (source.type === 'ftp' || source.type === 'smb' || source.type === 'webdav')) {
    await deleteOfflineForSource(id).catch(() => undefined);
    if (FileSystem.cacheDirectory) {
      const root = `${FileSystem.cacheDirectory}remote-books/`;
      try {
        const files = await FileSystem.readDirectoryAsync(root);
        await Promise.all(files.filter(file => file.startsWith(`${id}-`)).map(file => FileSystem.deleteAsync(`${root}${file}`, { idempotent: true }).catch(() => undefined)));
      } catch { /* The remote source may not have downloaded anything. */ }
    }
  }
  if (source?.type === 'local' && Platform.OS === 'ios') await getFolderPicker()?.releaseFolder?.(source.endpoint);
  await db.runAsync('DELETE FROM sources WHERE id = ?', id);
}

function formatFromName(name: string): BookFormat | null {
  const extension = name.split('.').pop()?.toLowerCase();
  return extension === 'epub' || extension === 'mobi' || extension === 'pdf' ? extension : null;
}

async function extractMetadata(uri: string, filename: string, format: BookFormat) {
  const fallback = { title: filename.replace(/\.(epub|mobi|pdf)$/i, ''), author: '' };
  try {
    if (format === 'epub') return await readEpubMetadata(uri, fallback);
    if (format === 'mobi' && Platform.OS === 'android') {
      const native = getDocumentReader();
      if (native?.getMobiInfo) {
        const result = await native.getMobiInfo(uri);
        return { title: String(result?.title || fallback.title), author: String(result?.author || fallback.author) };
      }
    }
    // Expo only limits a Base64 read when both position and length are set.
    // PDF metadata and the MOBI header can be absent from this prefix.
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
      position: 0,
      length: 1024 * 1024,
    });
    const bytes = base64ToBytes(base64);
    if (format === 'mobi') return readMobiMetadata(bytes, fallback);
    return readPdfMetadata(bytes, fallback);
  } catch {
    return fallback;
  }
}

async function readEpubMetadata(uri: string, fallback: { title: string; author: string }) {
  const scanned = await scanEpub(uri);
  return { title: scanned.title || fallback.title, author: scanned.author || fallback.author };
}

function readMobiMetadata(bytes: Uint8Array, fallback: { title: string; author: string }) {
  if (bytes.length < 100) return fallback;
  const record0 = readU32(bytes, 78);
  const mobi = record0 + 16;
  if (ascii(bytes, mobi, 4) !== 'MOBI') return fallback;
  const titleOffset = readU32(bytes, mobi + 84);
  const titleLength = readU32(bytes, mobi + 88);
  const title = decodeText(bytes.slice(record0 + titleOffset, record0 + titleOffset + titleLength)).replace(/\0/g, '').trim();
  let author = '';
  const headerLength = readU32(bytes, mobi + 4);
  const exth = mobi + headerLength;
  if (ascii(bytes, exth, 4) === 'EXTH') {
    const count = readU32(bytes, exth + 8);
    let offset = exth + 12;
    for (let index = 0; index < count && offset + 8 <= bytes.length; index++) {
      const type = readU32(bytes, offset); const size = readU32(bytes, offset + 4);
      if (size < 8 || offset + size > bytes.length) break;
      if (type === 100) author = decodeText(bytes.slice(offset + 8, offset + size)).replace(/\0/g, '').trim();
      offset += size;
    }
  }
  return { title: title || fallback.title, author: author || fallback.author };
}

function readPdfMetadata(bytes: Uint8Array, fallback: { title: string; author: string }) {
  const sample = decodeText(bytes);
  const title = sample.match(/\/Title\s*\(([^)]{1,300})\)/)?.[1];
  const author = sample.match(/\/Author\s*\(([^)]{1,300})\)/)?.[1];
  return { title: unescapePdf(title) || fallback.title, author: unescapePdf(author) || fallback.author };
}

function unescapePdf(value?: string) {
  return value?.replace(/\\([()\\])/g, '$1').trim() ?? '';
}

function readU32(bytes: Uint8Array, offset: number) {
  return (((bytes[offset] ?? 0) << 24) | ((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)) >>> 0;
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

function decodeText(bytes: Uint8Array) {
  try { return new TextDecoder('utf-8').decode(bytes); } catch { return String.fromCharCode(...bytes.slice(0, 100000)); }
}

function base64ToBytes(base64: string) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = base64.replace(/=+$/, '');
  const output = new Uint8Array(Math.floor(clean.length * 3 / 4));
  let buffer = 0, bits = 0, index = 0;
  for (const char of clean) {
    const value = chars.indexOf(char); if (value < 0) continue;
    buffer = (buffer << 6) | value; bits += 6;
    if (bits >= 8) { bits -= 8; output[index++] = (buffer >> bits) & 0xff; }
  }
  return output.subarray(0, index);
}
