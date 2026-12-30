import {
  acquireOffline,
  deleteOffline,
  deleteOfflineForSource,
  downloadChapters,
  offlineFiles,
  offlineName,
  pauseDownloads,
  pruneOfflineForSource,
  queued,
} from './offline';
import type { StoredChapter } from '../domain/models';

const mockFiles = new Map<string, number>();
const mockSave = jest.fn();
const mockCancel = jest.fn();
const root = 'file:///docs/offline-books/';
jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///docs/',
  getInfoAsync: async (uri: string) => ({ exists: uri.endsWith('/') || mockFiles.has(uri), size: mockFiles.get(uri) ?? 0 }),
  readDirectoryAsync: async (uri: string) => [...mockFiles.keys()].filter(key => key.startsWith(uri)).map(key => key.slice(uri.length)),
  deleteAsync: async (uri: string) => mockFiles.delete(uri),
}));
jest.mock('../platform/nativeContracts', () => ({
  getRemoteSource: () => ({ saveOffline: mockSave, cancelOffline: mockCancel }),
}));
jest.mock('./database', () => ({ getLibraryDatabase: async () => ({
  getFirstAsync: async () => ({ type: 'smb', endpoint: 'smb://test' }),
}) }));
const item = { id: 7, sourceId: 3, remoteSize: 150, remoteModifiedAt: 88, remotePath: '/vol 1.pdf', format: 'pdf' } as StoredChapter;
const path = root + offlineName(item);
beforeEach(() => {
  mockFiles.clear();
  mockSave.mockReset().mockImplementation(async () => { mockFiles.set(path, 150); });
});

it('coalesces downloads, rejects incomplete copies and prefers verified local files until the source changes', async () => {
  mockFiles.set(path + '.part', 22);
  expect(await acquireOffline(item)).toBeUndefined();
  mockFiles.set(path, 149);
  expect(await acquireOffline(item)).toBeUndefined();
  await Promise.all([downloadChapters([item, item]), downloadChapters([item])]);
  expect(mockSave).toHaveBeenCalledTimes(1);
  const local = await acquireOffline(item);
  expect(local?.chapter.localUri).toBe(path);
  expect(await acquireOffline({ ...item, remoteModifiedAt: 89 })).toBeUndefined();
  await deleteOffline();
  expect(mockFiles.has(path)).toBe(true);
  local!.release();
  mockFiles.set(root + 'not-a-book', 24);
  await deleteOffline([item]);
  expect(mockFiles.has(path)).toBe(false);
  expect(mockFiles.has(root + 'not-a-book')).toBe(true);
});

it('stops batches on failure and lets a later retry resume', async () => {
  mockSave.mockRejectedValueOnce(new Error('interrupted'));
  const next = { ...item, id: 8 };
  await expect(downloadChapters([item, next])).rejects.toThrow('interrupted');
  expect(queued(next)).toBe(false);
  expect(await acquireOffline(item)).toBeUndefined();
  await downloadChapters([item]);
  expect((await offlineFiles()).get(offlineName(item))).toBe(150);
});

it('cancels queued chapters and pauses the active transfer', async () => {
  const next = { ...item, id: 8 };
  let ready!: () => void;
  const started = new Promise<void>(resolve => { ready = resolve; });
  mockSave.mockImplementationOnce(() => new Promise((_, reject) => {
    mockCancel.mockImplementationOnce(() => reject(new Error('paused')));
    ready();
  }));
  const work = downloadChapters([item, next]);
  await started;
  pauseDownloads([item, next]);
  await work;
  expect(mockCancel).toHaveBeenCalledTimes(1);
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(queued(item)).toBe(false);
});

it('tracks negative timestamps and cleans orphan offline files per source while respecting leases', async () => {
  const negItem = { ...item, id: 9, remoteModifiedAt: -12000 };
  const negName = offlineName(negItem);
  const keepName = offlineName({ ...item, id: 10, remoteModifiedAt: 500 });
  const otherSourceName = offlineName({ ...item, sourceId: 9, id: 11, remoteModifiedAt: 500 });
  const leasedName = offlineName({ ...item, id: 12, remoteModifiedAt: 500 });
  mockFiles.set(root + negName, 150);
  mockFiles.set(root + keepName, 150);
  mockFiles.set(root + otherSourceName, 150);
  mockFiles.set(root + leasedName, 150);

  const tracked = await offlineFiles();
  expect(tracked.has(negName)).toBe(true);

  const leased = await acquireOffline({ ...item, id: 12, remoteModifiedAt: 500 });
  await pruneOfflineForSource(3, new Set([keepName]));
  expect(mockFiles.has(root + negName)).toBe(false);
  expect(mockFiles.has(root + keepName)).toBe(true);
  expect(mockFiles.has(root + otherSourceName)).toBe(true);
  expect(mockFiles.has(root + leasedName)).toBe(true);

  leased!.release();
  await deleteOfflineForSource(3);
  expect(mockFiles.has(root + keepName)).toBe(false);
  expect(mockFiles.has(root + leasedName)).toBe(false);
  expect(mockFiles.has(root + otherSourceName)).toBe(true);
});
