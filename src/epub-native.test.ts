import * as FileSystem from 'expo-file-system';
import { scanEpub, extractEpubPage, clearEpubSession, clearEpubMetadataCache } from './epub-native';

const mockVersion = jest.fn(async () => '100:12');
const mockScan = jest.fn(async () => ({ pages: ['a.jpg'] }));
const mockEmpty = new Set<string>();
const mockFiles = new Set<string>();
const mockIndexes = new Map<string, string>();
const mockPrepare = jest.fn(async () => 'file:///cache/archive.zip');
const mockExtract = jest.fn();
const mockRelease = jest.fn(async () => undefined);
const mockRemoteRead = jest.fn(async () => ({ pages: ['remote.jpg'] }));
const mockRemoteExtract = jest.fn(async (_uri: string, _entries: string[], directory: string, filenames: string[]) => {
  filenames.forEach(name => mockFiles.add(directory + name));
});
jest.mock('./platform/nativeContracts', () => ({
  getRemoteSource: () => ({readSmbEpub: mockRemoteRead, extractSmbPages: mockRemoteExtract}),
  getSafScanner: () => ({ epubVersion: mockVersion, scanEpub: mockScan, prepareEpubSession: mockPrepare, extractEpubEntriesFromSession: mockExtract, releaseEpubSession: mockRelease }),
}));
jest.mock('./cache', () => ({ trimCacheToLimit: jest.fn(async () => undefined), withPageCacheWrite: (work: () => Promise<unknown>) => work() }));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-file-system', () => ({
  cacheDirectory: 'file:///cache/',
  readAsStringAsync: jest.fn(async (uri: string) => mockIndexes.get(uri) ?? ''),
  writeAsStringAsync: jest.fn(async (uri: string, data: string) => { mockIndexes.set(uri, data); }),
  readDirectoryAsync: jest.fn(async () => []),
  getInfoAsync: jest.fn(async (uri: string) => ({ exists: uri === 'file:///book.epub' || mockFiles.has(uri), size: mockEmpty.has(uri) ? 0 : 12, modificationTime: 1 })),
  makeDirectoryAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
}));

it('keeps shared pages and holds the archive until a cancelled extraction finishes', async () => {
  jest.useFakeTimers();
  clearEpubMetadataCache();
  let finish!: () => void;
  mockExtract.mockImplementation(async (_archive: string, _entries: string[], root: string, names: string[]) => {
    await new Promise<void>(resolve => { finish = resolve; });
    names.forEach(name => mockFiles.add(root + name));
  });
  const old = extractEpubPage('file:///book.epub', 'page.jpg', 'reader-old');
  const oldResult = old.catch(error => error.message);
  await jest.runAllTimersAsync();
  expect(mockExtract).toHaveBeenCalledTimes(1);
  const closing = clearEpubSession('reader-old');
  const next = extractEpubPage('file:///book.epub', 'page.jpg', 'reader-new');
  expect(mockRelease).not.toHaveBeenCalled();
  finish();
  await closing;
  await expect(oldResult).resolves.toBe('Reader session closed');
  await jest.runAllTimersAsync();
  await expect(next).resolves.toMatch(/epub-pages\/book-.*\.jpg$/);
  expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
  expect(mockExtract).toHaveBeenCalledTimes(1);
  expect(mockRelease).toHaveBeenCalledTimes(1);
  await clearEpubSession('reader-new');
  jest.useRealTimers();
});

it('rechecks SAF timestamps on reopen even when the file size is unchanged', async () => {
  const source = 'content://test/book';
  const first = await scanEpub(source);
  expect(await scanEpub(source)).toBe(first);
  mockVersion.mockResolvedValueOnce('101:12');
  const changed = await scanEpub(source);
  expect(changed.fingerprint).not.toEqual(first.fingerprint);
  expect(mockScan).toHaveBeenCalledTimes(2);
});

it('reuses a nonempty page across sessions and repairs zero-byte hits', async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockExtract.mockImplementation(async (_archive: string, _entries: string[], root: string, names: string[]) => {
    names.forEach(name => { mockFiles.add(root + name); mockEmpty.delete(root + name); });
  });
  const open = async (session: string) => {
    const page = extractEpubPage('file:///book.epub', 'reopen.jpg', session, '42:12');
    await jest.runAllTimersAsync();
    const uri = await page;
    await clearEpubSession(session);
    return uri;
  };
  try {
    const uri = await open('reader-cold');
    expect(await open('reader-hot')).toBe(uri);
    expect(mockPrepare).toHaveBeenCalledTimes(1);
    mockEmpty.add(uri);
    expect(await open('reader-repair')).toBe(uri);
    expect(mockExtract).toHaveBeenCalledTimes(2);
  } finally { jest.useRealTimers(); }
});

it('reads a remote page once across sessions without preparing a full local archive', async () => {
  jest.useFakeTimers();
  try {
    const uri = 'smb-epub://archive?version=1';
    const index = await scanEpub(uri);
    expect(index.pages).toHaveLength(1);
    const request = extractEpubPage(uri, 'remote.jpg', 'reader-smb');
    await jest.runAllTimersAsync();
    const target = await request;
    await clearEpubSession('reader-smb');
    const next = extractEpubPage(uri, 'remote.jpg', 'reader-smb-next');
    await jest.runAllTimersAsync();
    expect(await next).toBe(target);
    expect(mockRemoteExtract).toHaveBeenCalledTimes(1);
    await clearEpubSession('reader-smb-next');
  } finally { jest.useRealTimers(); }
});

it('reuses a persisted index after restart and rebuilds changed or corrupt metadata', async () => {
  const uri = 'content://test/restart';
  clearEpubMetadataCache();
  mockScan.mockClear();
  const expected = await scanEpub(uri);
  await new Promise(resolve => setTimeout(resolve, 0));
  clearEpubMetadataCache();
  expect(await scanEpub(uri)).toEqual(expected);
  expect(mockScan).toHaveBeenCalledTimes(1);
  clearEpubMetadataCache();
  mockVersion.mockResolvedValueOnce('105:12');
  expect((await scanEpub(uri)).fingerprint).toBe('105:12');
  expect(mockScan).toHaveBeenCalledTimes(2);
  await new Promise(resolve => setTimeout(resolve, 0));
  for (const key of mockIndexes.keys()) mockIndexes.set(key, '{');
  clearEpubMetadataCache();
  expect(await scanEpub(uri)).toEqual(expected);
  expect(mockScan).toHaveBeenCalledTimes(3);
});
