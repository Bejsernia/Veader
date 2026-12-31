import * as FileSystem from 'expo-file-system';
import { acquireCacheLease } from './data/cache-leases';
import { getCacheBreakdown, getPageCacheLimitMb, getSourceCacheLimitMb, getThumbnailCacheLimitMb, clearPageCache, clearSessionCache, clearThumbnailCache, invalidatePageCacheUri, trimCacheToLimit, trimSourceCacheToLimit, trimThumbnailCacheToLimit, withPageCacheWrite } from './cache';

const mockFiles = new Map<string, number>();
jest.mock('expo-file-system', () => ({
  cacheDirectory: 'file:///cache/', documentDirectory: 'file:///documents/',
  readDirectoryAsync: jest.fn(async (uri: string) => {
    const root = uri.endsWith('/') ? uri : uri + '/';
    return [...new Set([...mockFiles.keys()].filter(key => key.startsWith(root)).map(key => key.slice(root.length).split('/')[0]))];
  }),
  getInfoAsync: jest.fn(async (uri: string) => ({ exists: mockFiles.has(uri) || [...mockFiles.keys()].some(key => key.startsWith(uri + '/')), isDirectory: !mockFiles.has(uri), size: mockFiles.get(uri) ?? 0, modificationTime: 1 })),
  deleteAsync: jest.fn(async (uri: string) => { for (const key of mockFiles.keys()) if (key === uri || key.startsWith(uri)) mockFiles.delete(key); }),
  readAsStringAsync: jest.fn(async () => '{}'),
}));
beforeEach(() => { jest.useFakeTimers(); mockFiles.clear(); jest.clearAllMocks(); });
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });

it('defaults page to 512 MB, thumbnail to 256 MB, and source to 1024 MB and honors saved limits independently', async () => {
  expect(await getPageCacheLimitMb()).toBe(512);
  expect(await getThumbnailCacheLimitMb()).toBe(256);
  expect(await getSourceCacheLimitMb()).toBe(1024);
  mockFiles.set('file:///documents/veader-settings.json', 1);
  jest.mocked(FileSystem.readAsStringAsync).mockResolvedValueOnce('{"pageCacheLimitMb":768}');
  expect(await getPageCacheLimitMb()).toBe(768);
  expect(await getSourceCacheLimitMb()).toBe(1024);
  jest.mocked(FileSystem.readAsStringAsync).mockResolvedValueOnce('{"thumbnailCacheLimitMb":128}');
  expect(await getThumbnailCacheLimitMb()).toBe(128);
  jest.mocked(FileSystem.readAsStringAsync).mockResolvedValueOnce('{"sourceCacheLimitMb":2048}');
  expect(await getSourceCacheLimitMb()).toBe(2048);
});

it('manages thumbnail cache separately and protects leased thumbnails', async () => {
  const thumbA = 'file:///cache/thumbnails/a.jpg';
  const glideThumb = 'file:///cache/image_manager_disk_cache/b.0';
  const pageA = 'file:///cache/pdf-pages/p.jpg';
  mockFiles.set(thumbA, 40 * 1024 ** 2);
  mockFiles.set(glideThumb, 2 * 1024 ** 2);
  mockFiles.set(pageA, 10 * 1024 ** 2);
  const breakdown = await getCacheBreakdown();
  expect(breakdown.thumbnail).toBe(42 * 1024 ** 2);
  expect(breakdown.page).toBe(10 * 1024 ** 2);
  const release = acquireCacheLease(thumbA);
  await trimThumbnailCacheToLimit(32);
  expect(mockFiles.has(thumbA)).toBe(true);
  await expect(clearThumbnailCache()).rejects.toThrow('仍在使用');
  release();
  await clearThumbnailCache();
  expect(mockFiles.has(thumbA)).toBe(false);
  expect(mockFiles.has(glideThumb)).toBe(false);
  expect(mockFiles.has(pageA)).toBe(true);
});

it('invalidates broken rendered pages but never deletes the source or a persistent cover', async () => {
  const page = 'file:///cache/pdf-pages/page.png';
  const source = 'file:///cache/remote-books/book.pdf';
  const cover = 'file:///documents/covers/cover.png';
  [page, source, cover].forEach(uri => mockFiles.set(uri, 12));
  await invalidatePageCacheUri(page); await invalidatePageCacheUri(source); await invalidatePageCacheUri(cover);
  expect([...mockFiles.keys()]).toEqual([source, cover]);
});

it('protects an oversized source until every reader releases it', async () => {
  const uri = 'file:///cache/remote-books/large.epub';
  mockFiles.set(uri, 3 * 1024 ** 3);
  const first = acquireCacheLease(uri); const second = acquireCacheLease(uri);
  await trimSourceCacheToLimit(2048);
  expect(mockFiles.has(uri)).toBe(true);
  first(); first();
  await trimSourceCacheToLimit(2048);
  expect(mockFiles.has(uri)).toBe(true);
  second();
  await trimSourceCacheToLimit(2048);
  expect(mockFiles.has(uri)).toBe(false);
});

it('applies one page budget to PDF, native MOBI, crop and EPUB caches', async () => {
  for (const root of ['pdf-pages', 'mobi-pages-native', 'cropped-pages', 'epub-pages/book-1']) mockFiles.set(`file:///cache/${root}/page.jpg`, 20 * 1024 ** 2);
  const current = 'file:///cache/pdf-pages/page.jpg';
  const release = acquireCacheLease(current);
  await trimCacheToLimit(16);
  expect([...mockFiles.keys()]).toEqual([current]);
  await expect(clearPageCache()).rejects.toThrow('仍在使用');
  release();
  await clearPageCache();
  expect(mockFiles.size).toBe(0);
});

it('defers trimming while a native write is pending', async () => {
  mockFiles.set('file:///cache/pdf-pages/new.png', 30 * 1024 ** 2);
  let finish!: () => void;
  const writing = withPageCacheWrite(() => new Promise<void>(resolve => { finish = resolve; }));
  await trimCacheToLimit(16);
  expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
  finish(); await writing;
  await trimCacheToLimit(16);
  expect(mockFiles.size).toBe(0);
});

it('session cleanup preserves persistent extracted pages and cached covers', async () => {
  mockFiles.set('file:///cache/epub-archives/archive-1.zip', 5);
  mockFiles.set('file:///cache/epub-pages/book-1/page.jpg', 5);
  mockFiles.set('file:///cache/epub-pages/cover-1/cover.jpg', 5);
  await clearSessionCache();
  expect(mockFiles.size).toBe(2);
  expect([...mockFiles.keys()].every(key => key.includes('epub-pages'))).toBe(true);
});

it('updates recency without rescanning the page tree on every hit', async () => {
  const hot = 'file:///cache/pdf-pages/hot.png';
  const cold = 'file:///cache/pdf-pages/cold.png';
  mockFiles.set(hot, 300 * 1024 ** 2);
  mockFiles.set(cold, 300 * 1024 ** 2);
  await trimCacheToLimit(1024);
  jest.clearAllMocks();
  await withPageCacheWrite(async () => hot);
  await jest.runAllTimersAsync();
  expect(FileSystem.readDirectoryAsync).not.toHaveBeenCalled();
  expect([...mockFiles.keys()]).toEqual([hot]);
  const next = 'file:///cache/pdf-pages/next.png';
  mockFiles.set(next, 300 * 1024 ** 2);
  await withPageCacheWrite(async () => next);
  await jest.runAllTimersAsync();
  expect([...mockFiles.keys()]).toEqual([next]);
  expect(FileSystem.readDirectoryAsync).not.toHaveBeenCalled();
});

it('refuses a busy clear before removing any unrelated files', async () => {
  const busy = 'file:///cache/pdf-pages/busy.png';
  mockFiles.set('file:///cache/pdf-pages/free.png', 5);
  mockFiles.set(busy, 7);
  const release = acquireCacheLease(busy);
  try {
    await expect(clearPageCache()).rejects.toThrow('仍在使用');
    expect(mockFiles.size).toBe(2);
  } finally { release(); }
});
