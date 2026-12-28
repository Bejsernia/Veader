import * as FileSystem from 'expo-file-system';
import type { LibrarySeries } from '../domain/models';
import { loadAutoBangumi } from '../preferences';
import { BANGUMI_AGENT, identifyBangumi, type BangumiSubject } from './bangumi';
import { getLibraryDatabase } from './database';
import { isUnknownAuthor, replaceBangumiTags } from './tag-repository';
import { runTransaction } from './transaction-queue';

export type MatchFields = Record<'title' | 'author' | 'cover' | 'summary' | 'tags', boolean>;

export function defaultFields(series: LibrarySeries, subject: BangumiSubject): MatchFields {
  const previous = series.bangumi;
  return {
    title: (!series.title.trim() || !!previous?.title) && !!subject.title,
    author: (isUnknownAuthor(series.author) || !!previous?.author) && !!subject.author,
    cover: (!series.coverUri || !!previous?.coverUri) && !!subject.coverUri,
    summary: !!subject.summary,
    tags: !series.tags.some(tag => tag.kind === 'general' && tag.sources.some(source => source !== 'bangumi')) && subject.tags.length > 0,
  };
}

const coverRoot = () => FileSystem.documentDirectory + 'bangumi-covers/';

export async function removeBangumiCover(uri?: string | null) {
  if (uri?.startsWith(coverRoot())) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(console.warn);
  }
}

async function downloadCover(id: number, url: string) {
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
};

export async function applyBangumi(
  series: LibrarySeries,
  subject: BangumiSubject | undefined,
  fields?: MatchFields,
  signal?: AbortSignal,
) {
  const db = await getLibraryDatabase();
  const automatic = !!signal;
  if (signal?.aborted) throw new Error('已取消');
  const cover = subject?.coverUri && fields?.cover ? await downloadCover(series.id, subject.coverUri) : null;
  let oldCover: string | null = null;
  try {
    await runTransaction(db, async () => {
      const current = await db.getFirstAsync<Current>(`SELECT s.title, s.author, s.cover_uri,
        b.series_id AS matched, b.subject_id, b.cover_uri AS external_cover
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
      await db.runAsync(`INSERT OR REPLACE INTO bangumi_matches
        (series_id, subject_id, manual, original_title, title, author, cover_uri, summary)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, series.id, subject?.id ?? null, automatic ? 0 : 1,
        subject?.originalTitle ?? null, fields?.title ? subject?.title || null : null,
        fields?.author ? subject?.author || null : null, cover, fields?.summary ? subject?.summary || null : null);
      await replaceBangumiTags(db, series.id, fields?.tags ? subject?.tags ?? [] : []);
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
    if (series.bangumi || series.bangumiPaused || isUnknownAuthor(series.author)) continue;
    const key = JSON.stringify([series.id, series.title, series.author]);
    if (attempted.has(key)) continue;
    try {
      const subject = await identifyBangumi(series, signal);
      if (signal.aborted) return;
      if (subject) {
        await applyBangumi(series, subject, defaultFields(series, subject), signal);
        if (!signal.aborted) await onChanged();
      }
      attempted.add(key);
    } catch (error) {
      if (!signal.aborted) console.warn('Bangumi 自动匹配暂停', error);
      break;
    }
  }
}
