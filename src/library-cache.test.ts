import * as FileSystem from 'expo-file-system';
import { acquireChapterLocal, listSeries } from './library';
import { isCacheLeased } from './data/cache-leases';
import { trimSourceCacheToLimit } from './cache';
import type { StoredChapter } from './domain/models';

const mockFiles = new Map<string, number>();
const mockRows = jest.fn();
const mockFirst = jest.fn(async () => ({ type: 'ftp', endpoint: 'ftp://test' }));
const mockRun = jest.fn(async () => undefined);
jest.mock('./data/database', () => ({
  getLibraryDatabase: async () => ({ getAllAsync: mockRows, getFirstAsync: mockFirst, runAsync: mockRun }),
}));
jest.mock('./protocols', () => ({ createRemoteSourceAdapter: () => ({}) }));
jest.mock('./data/remote-download', () => ({
  downloadRemoteFile: async ({ targetUri }: { targetUri: string }) => { mockFiles.set(targetUri, 3 * 1024 ** 3); },
}));
jest.mock('expo-file-system', () => ({
  cacheDirectory: 'file:///cache/', documentDirectory: 'file:///documents/',
  makeDirectoryAsync: jest.fn(async () => undefined),
  getInfoAsync: jest.fn(async (uri: string) => ({ exists: mockFiles.has(uri), size: mockFiles.get(uri), modificationTime: 1 })),
  readDirectoryAsync: jest.fn(async (uri: string) => [...mockFiles.keys()].filter(key => key.startsWith(uri)).map(key => key.slice(uri.length))),
  deleteAsync: jest.fn(async (uri: string) => { mockFiles.delete(uri); }),
  readAsStringAsync: jest.fn(async () => '{}'),
}));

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
    expect(FileSystem.getInfoAsync).toHaveBeenCalledTimes(1);
  } finally { first.release(); second.release(); }
  await trimSourceCacheToLimit();
});
