import { getBangumiSubject, identifyBangumi, searchBangumi, searchTitle, subjectId } from './bangumi';
import type { LibrarySeries } from '../domain/models';

const signal = new AbortController().signal;
const manga = {
  id: 1674, type: 1, name: 'DEATH NOTE', name_cn: '死亡笔记', platform: '漫画', series: true,
  tags: [{ name: '大场鸫' }, { name: '推理' }, { name: '推理' }, { name: '漫画' }],
  images: { common: 'https://lain.bgm.tv/r/400/pic/cover/l/a.jpg' },
};
const people = [
  { name: '集英社', relation: '出版社' }, { name: '小畑健', relation: '作画' },
  { name: '大場つぐみ', relation: '原作' }, { name: '译者', relation: '译者' },
];
const fetchMock = jest.fn();
const ok = (value: unknown) => ({ ok: true, json: async () => value });
const originalFetch = global.fetch;
beforeEach(() => { fetchMock.mockReset(); global.fetch = fetchMock; });
afterEach(() => { global.fetch = originalFetch; });

it('uses the public book endpoint and verifies the whole author list, including known aliases', async () => {
  fetchMock.mockResolvedValueOnce(ok({ data: [manga] })).mockResolvedValueOnce(ok(manga)).mockResolvedValueOnce(ok(people));
  const series = { title: '死亡笔记', author: '大場鶇,小畑健', sourceUri: 'smb://private/secret' } as LibrarySeries;
  const subject = await identifyBangumi(series, signal);
  expect(subject).toMatchObject({ id: 1674, author: '大場つぐみ、小畑健', tags: ['推理'] });
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ keyword: '死亡笔记', filter: { type: [1] } });
  expect(fetchMock.mock.calls[0][0]).toBe('https://api.bgm.tv/v0/search/subjects?limit=10');
  expect(fetchMock.mock.calls[0][1].headers['User-Agent']).toContain('Veader');
});

it.each(['[Kmoe][魚]卷02.epub', '魚 - 卷01', '魚 第3卷', '魚話1141-1145.mobi'])('normalizes %s for searching', input => {
  expect(searchTitle(input)).toBe('魚');
});

it('does not auto-apply a same-title novel, an ambiguous series, a collection or a partial author match', async () => {
  const series = { title: '死亡笔记', author: '小畑健' } as LibrarySeries;
  for (const data of [[{ ...manga, platform: '小说' }], [manga, { ...manga, id: 23 }], [{ ...manga, series: false }]]) {
    fetchMock.mockResolvedValueOnce(ok({ data }));
    expect(await identifyBangumi(series, signal)).toBeUndefined();
  }
  fetchMock.mockResolvedValueOnce(ok({ data: [manga] })).mockResolvedValueOnce(ok(manga)).mockResolvedValueOnce(ok(people));
  expect(await identifyBangumi(series, signal)).toBeUndefined();
});

it('accepts supported links and IDs without requesting arbitrary URLs', async () => {
  expect(subjectId('https://bgm.tv/subject/3510?x=1')).toBe(3510);
  expect(subjectId('https://chii.in/subject/6540')).toBe(6540);
  expect(subjectId('13147')).toBe(13147);
  await expect(searchBangumi('https://bgm.tv.example.com/subject/3510', signal)).rejects.toThrow('链接');
  expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockResolvedValueOnce(ok({ ...manga, type: 2 }));
  await expect(getBangumiSubject(1674, signal)).rejects.toThrow('书籍');
});

it('does not fall back to a wrong result on timeout, cancellation or a missing entry', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
  await expect(searchBangumi('3510', signal)).rejects.toThrow('未找到');
  const controller = new AbortController();
  controller.abort();
  await expect(searchBangumi('鱼', controller.signal)).rejects.toThrow('已取消');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('reports an offline search and rejects a server response from the wrong subject', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  await expect(searchBangumi('鱼', signal)).rejects.toThrow('检查网络');
  fetchMock.mockResolvedValueOnce(ok(manga));
  await expect(getBangumiSubject(3510, signal)).rejects.toThrow('条目');
});
