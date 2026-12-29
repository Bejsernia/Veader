import { Image } from 'react-native';
import { getChapter, acquireChapterLocal } from '../../library';
import { loadPdfComic, loadMobiComic, loadEpubComic, loadEpubPage, loadPdfPage } from '../../content';
import { clearMobiSession } from '../../content';
import { clearEpubSession } from '../../epub-native';
import { retainSmbChapter } from '../../data/smb-reading';
import { acquireCacheLease } from '../../data/cache-leases';
import { jacketStrip, Strip, Volume } from './spines';

export type Candidate = { uri: string; width: number; height: number; strip: Strip; page?: number };
export async function inspectJacket(uri: string, page?: number): Promise<Candidate | undefined> {
  const { width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) =>
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject),
  );
  const strip = jacketStrip(width, height);
  return strip ? { uri, width, height, strip, page } : undefined;
}

// Hold remote and temporary files until the user finishes previewing. Never open a reader session or write progress.
export async function jacketPages(volume: Volume, requested: number | undefined, stopped: () => boolean) {
  const session = 'jacket-' + volume.id + '-' + Date.now();
  const chapter = await getChapter(volume.seriesId, volume.id);
  if (!chapter) throw new Error('卷册已不存在');
  const acquired = await acquireChapterLocal(chapter);
  const book = acquired.chapter;
  const release = retainSmbChapter(book.localUri);
  const leases: Array<() => void> = [];
  const close = async () => {
    try {
      if (book.format === 'epub') await clearEpubSession(session);
      if (book.format === 'mobi') await clearMobiSession(session);
    } finally {
      leases.forEach((fn) => fn());
      release();
      acquired.release();
    }
  };
  try {
    const comic = await (book.format === 'pdf'
      ? loadPdfComic(book)
      : book.format === 'mobi'
        ? loadMobiComic(book, session)
        : loadEpubComic(book));
    const count = comic.pages.length;
    if (requested !== undefined && (!Number.isInteger(requested) || requested < 1 || requested > count))
      throw new Error('请输入 1 到 ' + count + ' 之间的页码');
    const indexes =
      requested !== undefined
        ? [requested - 1]
        : Array.from(new Set([0, count - 1, 1, count - 2, 2, count - 3, 3, count - 4])).filter(
            (i) => i >= 0 && i < count,
          );
    const matches: Candidate[] = [];
    let failed = 0;
    for (const index of indexes) {
      if (stopped()) break;
      try {
        const page = comic.pages[index]!;
        const uri =
          book.format === 'pdf'
            ? await loadPdfPage(book, page, 1200)
            : await loadEpubPage(book, page, session);
        leases.push(acquireCacheLease(uri));
        const candidate = await inspectJacket(uri, index + 1);
        if (candidate) matches.push(candidate);
      } catch {
        failed++;
      }
    }
    return { matches, close, failed, checked: indexes.length, count };
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
}
