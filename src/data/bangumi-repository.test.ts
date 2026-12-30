import * as FileSystem from 'expo-file-system';
import { applyBangumi, defaultFields, matchShelf, storeBangumiCatalog } from './bangumi-repository';
import { getBangumiCatalog, identifyBangumi } from './bangumi';
import { listTagsWithSources } from './tag-repository';
import { loadAutoBangumi } from '../preferences';
import type { LibrarySeries } from '../domain/models';

const mockRun = jest.fn();
const mockAll = jest.fn();
const mockFirst = jest.fn();
const mockDownload = jest.fn();
const mockDelete = jest.fn();
const mockDb = {
  runAsync: mockRun,
  getAllAsync: mockAll,
  getFirstAsync: mockFirst,
  withTransactionAsync: async (task: () => Promise<void>) => task(),
};
jest.mock('./database', () => ({ getLibraryDatabase: async () => mockDb }));
jest.mock('../preferences', () => ({ loadAutoBangumi: jest.fn() }));
jest.mock('./bangumi', () => ({ ...jest.requireActual('./bangumi'), identifyBangumi: jest.fn(), getBangumiCatalog: jest.fn() }));
jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///docs/',
  EncodingType: { Base64: 'base64' },
  downloadAsync: (...args: unknown[]) => mockDownload(...args),
  deleteAsync: (...args: unknown[]) => mockDelete(...args),
  readAsStringAsync: jest.fn(async () => '/9j/AA=='),
  getInfoAsync: async () => ({ exists: true, size: 345 }),
  makeDirectoryAsync: async () => undefined,
}));

const series = {
  id: 7, title: '海贼王', author: '手动作者', sourceUri: 'file:///source', coverUri: 'file:///docs/covers/my.jpg',
  tags: [{ id: 42, kind: 'general', name: '收藏', sources: ['manual'] }],
} as LibrarySeries;
const subject = {
  id: 3510, title: '航海王', author: '尾田栄一郎', originalTitle: 'ONE PIECE',
  summary: '简介', tags: ['热血'], coverUri: 'https://lain.bgm.tv/pic/cover/test.jpg',
  version: '漫画 · 系列', manga: true,
};
const current = { title: series.title, author: series.author, cover_uri: series.coverUri, matched: null, subject_id: null };
beforeEach(() => {
  jest.clearAllMocks();
  mockFirst.mockResolvedValue(current);
  mockRun.mockResolvedValue({ changes: 1, lastInsertRowId: 55 });
  mockDownload.mockResolvedValue({ status: 200 });
  mockDelete.mockResolvedValue(undefined);
});

it('uses Bangumi fields but does not rewrite local series, progress or manual tags', async () => {
  const fields = defaultFields();
  expect(fields).toEqual({ title: true, author: true, cover: true, summary: true, tags: true, catalog: true });
  await applyBangumi(series, subject, fields);
  expect(mockRun.mock.calls[0].slice(1)).toEqual([7, 3510, 1, 'ONE PIECE', '航海王', '尾田栄一郎', expect.stringContaining('bangumi-covers/'), '简介', null]);
  expect(mockRun.mock.calls[1][0]).toContain("source = 'bangumi'");
  expect(mockRun.mock.calls.some(args => args[0].includes('DELETE') && args[0].includes('manual'))).toBe(false);
});

it('preserves local title when the title option is unchecked and clears it on unlink', async () => {
  await applyBangumi(series, subject, { ...defaultFields(), title: false });
  expect(mockRun.mock.calls[0][5]).toBeNull();
  const matched = { ...series, bangumi: { id: 3510, originalTitle: 'ONE PIECE', title: '航海王', manual: true } };
  mockFirst.mockResolvedValueOnce({ ...current, matched: 7, subject_id: 3510 });
  await applyBangumi(matched, undefined);
  const inserts = mockRun.mock.calls.filter(args => String(args[0]).includes('INSERT OR REPLACE INTO bangumi_matches'));
  expect(inserts[1]![5]).toBeNull();
});

it('keeps the old match on a failed cover download and removes the incomplete copy', async () => {
  mockDownload.mockResolvedValueOnce({ status: 500 });
  await expect(applyBangumi(series, subject, { ...defaultFields(), cover: true })).rejects.toThrow('封面下载失败');
  expect(mockRun).not.toHaveBeenCalled();
  expect(mockDelete).toHaveBeenCalledWith(mockDownload.mock.calls[0][1], { idempotent: true });
});

it('saves a requested cover separately and rolls back its file on stale data', async () => {
  const fields = { ...defaultFields(), cover: true };
  await applyBangumi(series, subject, fields);
  expect(mockRun.mock.calls[0][7]).toContain('file:///docs/bangumi-covers/');
  expect(FileSystem.readAsStringAsync).toHaveBeenCalled();
  mockFirst.mockResolvedValueOnce({ ...current, author: '新作者' });
  await expect(applyBangumi(series, subject, fields)).rejects.toThrow('作品信息已更新');
  expect(mockDelete).toHaveBeenCalledWith(mockDownload.mock.calls[1][1], { idempotent: true });
});

it('persists an opt-out on unlink and prevents an in-flight auto match from overriding it', async () => {
  const old = { ...series, bangumi: { id: 3510, originalTitle: 'ONE PIECE', manual: true } };
  mockFirst.mockResolvedValueOnce({ ...current, matched: 7, subject_id: 3510 });
  await applyBangumi(old, undefined);
  expect(mockRun.mock.calls[0].slice(1, 4)).toEqual([7, null, 1]);
  mockFirst.mockResolvedValueOnce({ ...current, matched: 7 });
  await expect(applyBangumi(series, subject, defaultFields(), new AbortController().signal)).rejects.toThrow('已取消');
  expect(mockRun).toHaveBeenCalledTimes(2);
});

it('requires opt-in, skips paused books and does not repeat requests for unchanged candidates', async () => {
  const attempted = new Set<string>();
  const run = () => matchShelf([{ ...series, bangumiPaused: true }, series], attempted, new AbortController().signal, jest.fn());
  jest.mocked(loadAutoBangumi).mockResolvedValueOnce(false).mockResolvedValue(true);
  await run();
  expect(identifyBangumi).not.toHaveBeenCalled();
  await run();
  await run();
  expect(identifyBangumi).toHaveBeenCalledTimes(1);
  await matchShelf([{ ...series, chapterCount: 12 }], attempted, new AbortController().signal, jest.fn());
  expect(identifyBangumi).toHaveBeenCalledTimes(2);
  await matchShelf([{ ...series, author: '未知作者', chapterCount: 12 }], attempted, new AbortController().signal, jest.fn());
  expect(identifyBangumi).toHaveBeenLastCalledWith(expect.objectContaining({ author: '', chapterCount: 12 }), expect.anything());
});

it('replaces only previous Bangumi fields and cover on a confirmed rematch', async () => {
  const coverUri = 'file:///docs/bangumi-covers/old.jpg';
  const old = { ...series, coverUri, localCoverUri: series.coverUri, bangumi: { id: 1, originalTitle: 'old', manual: true, coverUri } };
  mockFirst.mockResolvedValueOnce({ ...current, matched: 7, subject_id: 1, external_cover: coverUri });
  const fields = defaultFields();
  expect(fields.cover).toBe(true);
  await applyBangumi(old, subject, fields);
  expect(mockRun.mock.calls[0][2]).toBe(3510);
  expect(mockDelete).toHaveBeenCalledWith(coverUri, { idempotent: true });
  expect(mockDelete).not.toHaveBeenCalledWith(series.coverUri, expect.anything());
});

it('applies all available automatic fields before any pending catalog and keeps the local cover on unlink', async () => {
  jest.mocked(loadAutoBangumi).mockResolvedValueOnce(true);
  jest.mocked(identifyBangumi).mockResolvedValueOnce(subject);
  jest.mocked(getBangumiCatalog).mockReturnValueOnce(new Promise(() => {}));
  const refresh = jest.fn();
  await matchShelf([series], new Set(), new AbortController().signal, refresh);
  expect(refresh).toHaveBeenCalledTimes(1);
  const saved = mockRun.mock.calls[0];
  expect(saved.slice(1, 9)).toEqual([7, 3510, 0, 'ONE PIECE', '航海王', '尾田栄一郎', expect.stringContaining('bangumi-covers/'), '简介']);
  const matched = { ...series, bangumi: { id: 3510, manual: false, originalTitle: 'ONE PIECE' } };
  mockFirst.mockResolvedValueOnce({ ...current, matched: 7, subject_id: 3510, external_cover: saved[7] });
  await applyBangumi(matched, undefined);
  expect(mockDelete).toHaveBeenCalledWith(saved[7], { idempotent: true });
  expect(mockDelete).not.toHaveBeenCalledWith(series.coverUri, expect.anything());
});

it('keeps same-subject volume titles when only episodes arrive, including late writes', async () => {
  const old = { ...series, bangumi: { id: 3510, originalTitle: 'ONE PIECE', manual: true } };
  const volume = { kind: 'volume', number: 1, title: '第一卷' };
  const episode = { kind: 'episode' as const, number: 1, title: '第一话' };
  const row = { ...current, matched: 7, subject_id: 3510, catalog_json: JSON.stringify([volume]) };
  mockFirst.mockResolvedValueOnce(row);
  await applyBangumi(old, { ...subject, catalog: [episode] }, defaultFields());
  expect(JSON.parse(mockRun.mock.calls[0][9])).toEqual([volume, episode]);
  mockFirst.mockResolvedValueOnce(row);
  await storeBangumiCatalog(7, 3510, [episode]);
  expect(JSON.parse(mockRun.mock.calls.at(-1)[1])).toEqual([volume, episode]);
});

it('clears a previous catalog when disabled and prevents a late response from restoring it', async () => {
  const old = { ...series, bangumi: { id: 3510, originalTitle: 'ONE PIECE', manual: true } };
  const entries = [{ kind: 'volume' as const, title: '第一册', number: 1 }];
  mockFirst.mockResolvedValueOnce({ ...current, matched: 7, subject_id: 3510, catalog_json: JSON.stringify(entries) });
  await applyBangumi(old, { ...subject, catalog: entries }, { ...defaultFields(), catalog: false });
  expect(mockRun.mock.calls[0][9]).toBe('[]');
  mockRun.mockResolvedValueOnce({ changes: 0 });
  expect(await storeBangumiCatalog(7, 3510, entries)).toBe(false);
  expect(mockRun).toHaveBeenLastCalledWith(expect.stringContaining("catalog_json IS NOT '[]'"), JSON.stringify(entries), 7, 3510, JSON.stringify(entries));
});

it('does not carry old volume titles across different candidates', async () => {
  const old = { ...series, bangumi: { id: 123, originalTitle: 'old', manual: true } };
  mockFirst.mockResolvedValueOnce({ ...current, matched: 7, subject_id: 123, catalog_json: '[{"title":"旧卷名"}]' });
  await applyBangumi(old, subject, defaultFields());
  expect(mockRun.mock.calls[0][9]).toBeNull();
});

it('excludes metadata author tags overridden by Bangumi when listing tags with sources', async () => {
  mockAll.mockResolvedValueOnce([{ id: 1, name: '久保带人', kind: 'author', sources: '' }]);
  const tags = await listTagsWithSources();
  expect(mockAll).toHaveBeenCalledWith(expect.stringContaining('LEFT JOIN bangumi_matches b ON b.series_id = st.series_id'));
  expect(mockAll).toHaveBeenCalledWith(expect.stringContaining("WHEN st.source = 'metadata' AND t.kind = 'author' AND b.author IS NOT NULL THEN NULL"));
  expect(tags[0]?.sources).toEqual([]);
});

it('skips Bangumi cover download when the series already uses a manual cover', async () => {
  const manual = { ...series, coverSource: 'manual' as const };
  expect(defaultFields(manual).cover).toBe(false);
  mockDownload.mockRejectedValueOnce(new Error('CDN down'));
  await applyBangumi(manual, subject, { ...defaultFields(), cover: true });
  expect(mockDownload).not.toHaveBeenCalled();
  expect(mockRun.mock.calls[0][7]).toBeNull();
});

it('refreshes the shelf again when an automatic match stores a late catalog', async () => {
  jest.mocked(loadAutoBangumi).mockResolvedValueOnce(true);
  jest.mocked(identifyBangumi).mockResolvedValueOnce(subject);
  jest.mocked(getBangumiCatalog).mockResolvedValueOnce({
    entries: [{ kind: 'volume', number: 1, title: 'ROMANCE DAWN' }],
    incomplete: false, volumeError: false, episodeError: false,
  });
  mockFirst.mockResolvedValueOnce(current).mockResolvedValueOnce({ catalog_json: null });
  const refresh = jest.fn();
  await matchShelf([series], new Set(), new AbortController().signal, refresh);
  await waitForAsync();
  expect(refresh).toHaveBeenCalledTimes(2);
});

it('backfills missing title on legacy auto-matched rows', async () => {
  jest.mocked(loadAutoBangumi).mockResolvedValueOnce(true);
  const spy = jest.spyOn(require('./bangumi'), 'getBangumiSubject').mockResolvedValueOnce(subject);
  const legacy = {
    ...series,
    coverSource: 'manual' as const,
    bangumi: { id: 3510, originalTitle: 'ONE PIECE', manual: false },
  };
  const refresh = jest.fn();
  try {
    await matchShelf([legacy], new Set(), new AbortController().signal, refresh);
    expect(mockRun).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE bangumi_matches SET title = ?'),
      '航海王', 7, 3510,
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally {
    spy.mockRestore();
  }
});

async function waitForAsync() {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}
