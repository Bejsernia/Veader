import * as FileSystem from 'expo-file-system';
import {
  applyJacketCrop,
  clearChapterCoverSlot,
  clearSeriesJackets,
  jacketsDirectory,
  saveChapterCoverSlot,
} from './jacket-repository';

const mockRunAsync = jest.fn(async () => ({ changes: 1, lastInsertRowId: 1 }));
const mockGetFirstAsync = jest.fn(async () => null as any);
const mockGetAllAsync = jest.fn(async () => [] as any[]);
const mockSliceJacket = jest.fn(async (input: any) => ({
  frontUri: `${input.outputDir}${input.prefix}-front.jpg`,
  spineUri: `${input.outputDir}${input.prefix}-spine.jpg`,
  backUri: `${input.outputDir}${input.prefix}-back.jpg`,
}));

jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///documents/',
  makeDirectoryAsync: jest.fn(async () => undefined),
  copyAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
}));

jest.mock('./database', () => ({
  getLibraryDatabase: async () => ({
    runAsync: mockRunAsync,
    getFirstAsync: mockGetFirstAsync,
    getAllAsync: mockGetAllAsync,
  }),
}));

jest.mock('../platform/nativeContracts', () => ({
  getDocumentReader: () => ({ sliceJacket: mockSliceJacket }),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

it('stores individual cover/spine/back slots strictly under documentDirectory/covers/jackets/', async () => {
  mockGetFirstAsync.mockResolvedValueOnce({ uri: 'file:///documents/covers/jackets/old-spine.jpg' });
  const saved = await saveChapterCoverSlot(7, 'spine', 'file:///cache/picked.png');

  expect(saved.startsWith(jacketsDirectory())).toBe(true);
  expect(saved.includes('/ch-7-spine-')).toBe(true);
  expect(saved.endsWith('.png')).toBe(true);
  expect(FileSystem.copyAsync).toHaveBeenCalledWith({
    from: 'file:///cache/picked.png',
    to: saved,
  });
  expect(mockRunAsync).toHaveBeenCalledWith(
    'UPDATE chapters SET spine_uri = ? WHERE id = ?',
    saved,
    7,
  );
  expect(FileSystem.deleteAsync).toHaveBeenCalledWith(
    'file:///documents/covers/jackets/old-spine.jpg',
    { idempotent: true },
  );
});

it('clears a single slot without touching unmanaged cover files outside covers/jackets/', async () => {
  mockGetFirstAsync.mockResolvedValueOnce({ uri: 'file:///documents/covers/manual.jpg' });
  await clearChapterCoverSlot(7, 'front');
  expect(mockRunAsync).toHaveBeenCalledWith(
    'UPDATE chapters SET cover_uri = NULL WHERE id = ?',
    7,
  );
  expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
});

it('slices unfolded jacket via native bridge and atomically updates all 3 chapter columns', async () => {
  mockGetFirstAsync.mockResolvedValueOnce({
    cover_uri: 'file:///documents/covers/jackets/old-f.jpg',
    spine_uri: 'file:///documents/covers/jackets/old-s.jpg',
    back_uri: 'file:///documents/covers/jackets/old-b.jpg',
  });

  const result = await applyJacketCrop(9, {
    sourceUri: 'file:///cache/jacket.jpg',
    binding: 'rtl',
    rotation: 90,
    spineLeft: 0.46,
    spineRight: 0.54,
  });

  expect(mockSliceJacket).toHaveBeenCalledWith(
    expect.objectContaining({
      sourceUri: 'file:///cache/jacket.jpg',
      outputDir: jacketsDirectory(),
      binding: 'rtl',
      rotation: 90,
      spineLeft: 0.46,
      spineRight: 0.54,
    }),
  );
  expect(mockRunAsync).toHaveBeenCalledWith(
    'UPDATE chapters SET cover_uri = ?, spine_uri = ?, back_uri = ? WHERE id = ?',
    result.frontUri,
    result.spineUri,
    result.backUri,
    9,
  );
  expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(3);
});

it('clears spine and back assets across a series while keeping front cover intact', async () => {
  mockGetAllAsync.mockResolvedValueOnce([
    { spine_uri: 'file:///documents/covers/jackets/s1.jpg', back_uri: 'file:///documents/covers/jackets/b1.jpg' },
    { spine_uri: null, back_uri: 'file:///documents/covers/external.jpg' },
  ]);
  await clearSeriesJackets(3);
  expect(mockRunAsync).toHaveBeenCalledWith(
    'UPDATE chapters SET spine_uri = NULL, back_uri = NULL WHERE series_id = ?',
    3,
  );
  expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file:///documents/covers/jackets/s1.jpg', { idempotent: true });
  expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file:///documents/covers/jackets/b1.jpg', { idempotent: true });
  expect(FileSystem.deleteAsync).not.toHaveBeenCalledWith('file:///documents/covers/external.jpg', expect.anything());
});
