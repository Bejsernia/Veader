import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { acquireChapterLocal, getChapter, listChapters, listSeries, refreshAllLibraries } from './library';
import { isCacheLeased } from './data/cache-leases';
import { trimSourceCacheToLimit } from './cache';
import type { StoredChapter } from './domain/models';

const mockFiles = new Map<string, number>();
const mockRows = jest.fn();
const mockList = jest.fn();
const mockFirst = jest.fn(async (): Promise<Record<string, unknown>> => ({ type: 'ftp', endpoint: 'ftp://test' }));
const mockRun = jest.fn(async () => undefined);
jest.mock('./data/database', () => ({
  initializeDatabase: async () => undefined,
  getLibraryDatabase: async () => ({ getAllAsync: mockRows, getFirstAsync: mockFirst, runAsync: mockRun,
    withTransactionAsync: async (task: () => Promise<void>) => task() }),
}));
jest.mock('./protocols', () => ({
  createRemoteSourceAdapter: () => ({ connect: async () => {}, list: mockList, disconnect: async () => {} }),
}));
jest.mock('./data/remote-download', () => ({
  downloadRemoteFile: async ({ targetUri }: { targetUri: string }) => { mockFiles.set(targetUri, 3 * 1024 ** 3); },
}));
jest.mock('expo-file-system', () => ({
  cacheDirectory: 'file:///cache/', documentDirectory: 'file:///documents/',
  EncodingType: { Base64: 'base64' },
  makeDirectoryAsync: jest.fn(async () => undefined),
  getInfoAsync: jest.fn(async (uri: string) => ({ exists: mockFiles.has(uri), size: mockFiles.get(uri), modificationTime: 1 })),
  readDirectoryAsync: jest.fn(async (uri: string) => [...mockFiles.keys()].filter(key => key.startsWith(uri)).map(key => key.slice(uri.length))),
  deleteAsync: jest.fn(async (uri: string) => { mockFiles.delete(uri); }),
  readAsStringAsync: jest.fn(async () => '{}'),
}));

it('reports credential and FTP login failures separately when refreshing remote sources', async () => {
  const credentials = '无法读取已保存的远程凭据，请重新保存账号和密码。';
  mockRows.mockResolvedValueOnce([
    { id: 1, type: 'smb', name: 'NAS', endpoint: 'smb://test/share', enabled: 1 },
    { id: 2, type: 'ftp', name: 'FTP', endpoint: 'ftp://test', enabled: 1 },
  ]).mockResolvedValueOnce([]);
  mockList.mockRejectedValueOnce(new Error(credentials)).mockRejectedValueOnce(new Error('FTP 登录失败'));
  const onError = jest.fn();
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  try {
    await refreshAllLibraries(undefined, onError);
  } finally {
    platform.restore();
  }
  expect(onError.mock.calls).toEqual([['NAS · ' + credentials], ['FTP · FTP 登录失败']]);
});

it.each(['pdf', 'mobi'] as const)('limits %s metadata to a 1 MiB prefix on the fallback path', async format => {
  const uri = 'file:///books/large.' + format;
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  mockRows.mockResolvedValueOnce([{
    id: 1, title: '作品', source_uri: 'file:///books/', cover_uri: 'file:///documents/covers/1.jpg',
    author: '', author_source: 'metadata',
  }]).mockResolvedValueOnce([]);
  mockFirst.mockResolvedValueOnce({ local_uri: uri, original_name: 'large.' + format, format });
  mockFiles.set(uri, 500 * 1024 ** 2);
  try {
    await listSeries({ refreshMetadata: true });
    expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith(uri, {
      encoding: FileSystem.EncodingType.Base64, position: 0, length: 1024 * 1024,
    });
  } finally {
    platform.restore();
    mockFiles.delete(uri);
  }
});

it('reads an offline Bangumi match without replacing the original metadata or touching progress', async () => {
  mockRows.mockResolvedValueOnce([{
    id: 7, title: '海贼王', author: '尾田栄一郎', cover_uri: 'file:///manual.jpg',
    match_id: 7, match_manual: 1, subject_id: 3510, original_title: 'ONE PIECE',
    match_title: '航海王', match_summary: '简介', progress: 0.4,
  }, { id: 8, title: '鱼', match_id: 8, subject_id: null }]).mockResolvedValueOnce([]);
  const [book, paused] = await listSeries({ fast: true });
  expect(book).toMatchObject({
    title: '航海王', localTitle: '海贼王', author: '尾田栄一郎', coverUri: 'file:///manual.jpg',
    bangumi: { id: 3510, manual: true, summary: '简介' }, progress: 0.4,
  });
  expect(paused?.bangumiPaused).toBe(true);
  expect(paused?.bangumi).toBeUndefined();
});

it('prefers manual uploads and preserves legacy cleared covers on refresh', async () => {
  const row = { id: 1, title: '鱼', author: '作者', author_source: 'manual', cover_uri: 'file:///manual.jpg', cover_source: 'manual',
    subject_id: 6540, match_cover: 'file:///bangumi.jpg' };
  mockRows.mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
  const [book] = await listSeries({ fast: true });
  expect(book?.coverUri).toBe(row.cover_uri);
  mockRows.mockResolvedValueOnce([
    { ...row, cover_source: 'cleared', cover_uri: null },
    { id: 2, title: '无匹配', cover_source: 'cleared', cover_uri: null, author_source: 'manual' },
  ]).mockResolvedValueOnce([]);
  const [matched, unmatched] = await listSeries({ refreshMetadata: true });
  expect(matched?.coverUri).toBe(row.match_cover);
  expect(unmatched?.coverUri).toBeNull();
});

it('uses persisted volume names offline but leaves original names and chapter identifiers intact', async () => {
  mockRows.mockResolvedValueOnce([{ id: 22, series_id: 7, original_name: '卷02.epub', chapter_title: '卷02', chapter_number: 1 }]);
  mockFirst.mockResolvedValueOnce({ catalog_json: JSON.stringify([{ kind: 'volume', number: 2, title: '合流' }]) });
  const [chapter] = await listChapters(7);
  expect(chapter).toMatchObject({ id: 22, originalName: '卷02.epub', chapterTitle: '合流', chapterNumber: 1 });
});

it('keeps extras searchable while excluding their files from the matching count', async () => {
  const names = ['书名 第01卷', '书名 第02卷', '番外篇', '原画集', '設定集'];
  mockRows.mockResolvedValueOnce([{ id: 7, chapter_count: 5, chapter_search: names.join('\x1f') }])
    .mockResolvedValueOnce([]);
  const [book] = await listSeries({ fast: true });
  expect(book).toMatchObject({
    chapterCount: 5,
    mainFileCount: 2,
    chapterSearchText: names.join(' '),
    mainChapterSearchText: '书名 第01卷 书名 第02卷',
  });
});

it('uses the same original filename for the shelf, chapter list and the reader', async () => {
  const catalog_json = JSON.stringify([{ kind: 'volume', number: 2, title: '合流' }]);
  const row = { id: 22, series_id: 7, original_name: '卷02.epub', chapter_title: '原始标题', chapter_number: 1, catalog_json };
  mockRows.mockResolvedValueOnce([{ id: 7, current_chapter_title: row.chapter_title, current_original_name: row.original_name, reading_catalog: catalog_json }])
    .mockResolvedValueOnce([]);
  mockFirst.mockResolvedValueOnce(row);
  const [book] = await listSeries({ fast: true });
  expect(book?.currentChapterTitle).toBe('合流');
  expect(await getChapter(7, 22)).toMatchObject({ title: '合流', chapterTitle: '合流', originalName: '卷02.epub' });
  mockFirst.mockResolvedValueOnce({ ...row, catalog_json: '[]' });
  expect(await getChapter(7, 22)).toMatchObject({ title: '原始标题', chapterTitle: '原始标题' });
});

it('preserves the manual author and its tag during explicit local metadata refresh', async () => {
  jest.clearAllMocks();
  mockRows
    .mockResolvedValueOnce([{
      id: 1, title: '作品', source_uri: 'file:///books/', cover_uri: 'file:///documents/covers/1.jpg',
      author: '手动作者', author_source: 'manual',
    }])
    .mockResolvedValueOnce([{ series_id: 1, id: 2, name: '手动作者', kind: 'author', source: 'manual' }]);
  const [series] = await listSeries({ refreshMetadata: true });
  expect(series).toMatchObject({
    author: '手动作者', authorSource: 'manual',
    tags: [{ id: 2, name: '手动作者', kind: 'author', sources: ['manual'] }],
  });
  expect(mockFirst).not.toHaveBeenCalled();
  expect(mockRun).not.toHaveBeenCalled();
});

it('returns a readable oversized download and evicts it only after the caller releases it', async () => {
  const chapter = { id: 1, sourceId: 1, remotePath: '/large.epub', remoteSize: 3 * 1024 ** 3, format: 'epub', contentFingerprint: 'large-v1' } as StoredChapter;
  const acquired = await acquireChapterLocal(chapter);
  expect(isCacheLeased(acquired.chapter.localUri)).toBe(true);
  await expect(FileSystem.getInfoAsync(acquired.chapter.localUri)).resolves.toMatchObject({ exists: true, size: chapter.remoteSize });
  expect(mockRun).toHaveBeenCalledWith(expect.stringContaining("scan_status = 'cached'"), acquired.chapter.localUri, chapter.remoteSize, 'large-v1', expect.any(Number), 1);
  acquired.release();
  await trimSourceCacheToLimit();
  expect(mockFiles.has(acquired.chapter.localUri)).toBe(false);
});

it('reopens a verified remote cache hit without updating the chapter or blocking on eviction', async () => {
  const chapter = { id: 2, sourceId: 1, remotePath: '/cached.epub', remoteSize: 3 * 1024 ** 3, format: 'epub', contentFingerprint: 'cached-v1' } as StoredChapter;
  const first = await acquireChapterLocal(chapter);
  jest.clearAllMocks();
  const second = await acquireChapterLocal(first.chapter);
  try {
    expect(second.chapter).toBe(first.chapter);
    expect(mockRun).not.toHaveBeenCalled();
    expect(FileSystem.readDirectoryAsync).not.toHaveBeenCalled();
    expect(FileSystem.getInfoAsync).toHaveBeenCalledTimes(2);
    expect(FileSystem.getInfoAsync).toHaveBeenNthCalledWith(1, expect.stringContaining('/offline-books/'), { size: true });
    expect(FileSystem.getInfoAsync).toHaveBeenNthCalledWith(2, first.chapter.localUri, { size: true });
  } finally { first.release(); second.release(); }
  await trimSourceCacheToLimit();
});
