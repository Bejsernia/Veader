import { getBangumiCatalog, getBangumiSubject, identifyBangumi, preferredLanguage, searchBangumi, searchTitle, subjectId } from './bangumi';
import { loadBangumiLanguage } from '../preferences';
jest.mock('../preferences', () => ({ loadBangumiLanguage: jest.fn(async () => 'zh') }));
import { catalogTitle, parseCatalog, volumeList } from './bangumi-catalog';
import type { LibrarySeries } from '../domain/models';

it('maps #316522 single volumes by the number before the subtitle, including pre-fix saved catalogs', () => {
  const names = ['富江 上', '富江 下', '双一の勝手な呪い', '死びとの恋わずらい', '脱走兵のいる家',
    '路地裏', '首のない彫刻', 'うめく排水管', '墓標の町', 'フランケンシュタイン', '潰談'];
  const rows = names.map((subtitle, i) => ({
    type: 1, relation: '单行本', name: '伊藤潤二傑作集 ' + (i + 1) + ' ' + subtitle, name_cn: '',
  }));
  const saved = JSON.stringify(rows.map(row => ({ kind: 'volume', title: row.name })));
  for (const catalog of [volumeList([...rows].reverse()), parseCatalog(saved)]) {
    rows.forEach((row, i) => {
      const local = '[Kmoe][伊藤潤二愛藏版]卷' + String(i + 1).padStart(2, '0') + (i === 0 ? '富江上' : '') + '.epub';
      expect(catalogTitle(local, catalog)).toBe(row.name);
    });
  }
  for (const name of ['漫画 1 2 副题', '漫画 2024 特别篇', '漫画 1-2 合集']) {
    expect(volumeList([{ type: 1, relation: '单行本', name }])[0]?.number).toBeUndefined();
  }
});

it('maps NAS edition suffixes to unique volumes for #8491 without guessing mixed or ambiguous entries', () => {
  const volumes = volumeList(Array.from({ length: 34 }, (_, i) => ({
    type: 1, relation: '单行本', name: '進撃の巨人 (' + (i + 1) + ')',
  })));
  const prefix = '进击的巨人(DongLi电子版)_';
  for (let n = 1; n <= 34; n++) {
    expect(catalogTitle(prefix + String(n).padStart(2, '0') + '.pdf', volumes)).toBe('進撃の巨人 (' + n + ')');
  }
  expect(catalogTitle('巨人前传_０１.PDF', volumes)).toBe('進撃の巨人 (1)');
  expect(catalogTitle('漫画 02.epub', volumes)).toBe('進撃の巨人 (2)');
  expect(catalogTitle('漫画-03.mobi', volumes)).toBe('進撃の巨人 (3)');
  for (const suffix of ['01-03', '01_03', '35', '2024']) {
    expect(catalogTitle(prefix + suffix + '.pdf', volumes)).toBeUndefined();
  }
  expect(catalogTitle(prefix + '01.pdf', [...volumes, volumes[0]!])).toBeUndefined();
  expect(catalogTitle(prefix + '01.pdf', [...volumes, { kind: 'episode', number: 1, title: '第一话' }])).toBeUndefined();
  expect(catalogTitle('第2话_01.pdf', volumes)).toBeUndefined();
});

it('matches numbered single volumes across title formats and repairs cached missing numbers', () => {
  const entries = volumeList([
    { type: 1, relation: '单行本', name: '漫画 ０１', name_cn: '开端' },
    { type: 1, relation: '单行本', name: '続き', name_cn: '漫画 第2卷' },
  ]);
  expect(catalogTitle('[漫画]卷01.epub', entries)).toBe('开端');
  expect(catalogTitle('漫画 Vol-02.pdf', entries)).toBe('漫画 第2卷');
  expect(catalogTitle('第1卷-第2卷.pdf', entries)).toBeUndefined();
  expect(catalogTitle('Vol.1–Vol.2.pdf', entries)).toBeUndefined();
  expect(catalogTitle('卷[01]-卷[02].pdf', entries)).toBeUndefined();
  const cached = parseCatalog(JSON.stringify([{ kind: 'volume', title: '开端', originalTitle: '漫画 01' }]));
  expect(catalogTitle('卷[01].mobi', cached)).toBe('开端');
});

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
  fetchMock.mockResolvedValueOnce(ok({ data: [manga] })).mockResolvedValueOnce(ok(manga)).mockResolvedValueOnce(ok(people))
    .mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok({ data: [], total: 0 }));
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

it('selects the matching volume count among same-title editions regardless of search order', async () => {
  const series = { title: '钢之炼金术师', author: '荒川弘', chapterCount: 27 } as LibrarySeries;
  const book = { ...manga, id: 4923, name: '鋼の錬金術師', name_cn: series.title, volumes: 27,
    infobox: [{ key: '作者', value: series.author }] };
  const other = { ...book, id: 40243, volumes: 6 };
  fetchMock.mockResolvedValueOnce(ok({ data: [other, book] })).mockResolvedValueOnce(ok(book));
  expect((await identifyBangumi(series, signal))?.id).toBe(4923);
  expect(fetchMock.mock.calls[1][0]).toContain('/subjects/4923');
  fetchMock.mockResolvedValueOnce(ok({ data: [book] })).mockResolvedValueOnce(ok(book));
  expect((await identifyBangumi({ ...series, chapterCount: 4 }, signal))?.id).toBe(4923);
});

it('accepts #316522 by its listed alias and volume count, but not unrelated works by the same author', async () => {
  const series = { title: '伊藤润二爱藏版', author: '伊藤润二', chapterCount: 11 } as LibrarySeries;
  const book = { ...manga, id: 316522, name: '伊藤潤二傑作集', name_cn: '伊藤润二杰作集', volumes: 11,
    infobox: [{ key: '作者', value: '伊藤潤二' }, { key: '别名', value: [{ v: series.title }] }] };
  fetchMock.mockResolvedValueOnce(ok({ data: [book] })).mockResolvedValueOnce(ok(book));
  expect((await identifyBangumi(series, signal))?.id).toBe(316522);
  fetchMock.mockResolvedValueOnce(ok({ data: [book] }));
  expect(await identifyBangumi({ ...series, title: '伊藤润二恐怖故事' }, signal)).toBeUndefined();
});

it('requires 75 points, a clear lead and verified details even when the volume count agrees', async () => {
  const series = { title: '死亡笔记', author: '', chapterCount: 12 } as LibrarySeries;
  const book = { ...manga, volumes: 12, infobox: [{ key: '作者', value: '小畑健' }] };
  fetchMock.mockResolvedValueOnce(ok({ data: [book] })).mockResolvedValueOnce(ok(book));
  expect((await identifyBangumi(series, signal))?.id).toBe(book.id);
  expect(await identifyBangumi({ ...series, chapterSearchText: '第01话 第02话' }, signal)).toBeUndefined();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  for (const change of [{ chapterCount: 8 }, { author: '其他作者' }]) {
    fetchMock.mockResolvedValueOnce(ok({ data: [book] }));
    expect(await identifyBangumi({ ...series, ...change }, signal)).toBeUndefined();
  }
  const edition = { ...book, id: 123, name_cn: '死亡笔记完全版' };
  const known = { ...series, author: '小畑健' };
  fetchMock.mockResolvedValueOnce(ok({ data: [edition, { ...book, volumes: 6 }] }));
  expect(await identifyBangumi(known, signal)).toBeUndefined();
  fetchMock.mockResolvedValueOnce(ok({ data: [book] })).mockResolvedValueOnce(ok({ ...book, volumes: 10 }));
  expect(await identifyBangumi(series, signal)).toBeUndefined();
  await expect(searchBangumi('  ', signal)).rejects.toThrow('请输入书名、Bangumi 链接或 ID');
});

it.each(['死神-全彩', '死神（黑白版）', '死神_電子版'])('searches the base title of %s and verifies author variants', async title => {
  const book = { ...manga, name_cn: '死神', name: 'BLEACH', volumes: 74,
    infobox: [{ key: '作者', value: '久保帯人' }] };
  fetchMock.mockResolvedValueOnce(ok({ data: [book] })).mockResolvedValueOnce(ok(book));
  const series = { title, author: '久保帶人', chapterCount: 30 } as LibrarySeries;
  expect((await identifyBangumi(series, signal))?.originalTitle).toBe('BLEACH');
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).keyword).toBe('死神');
});

it('tries another keyword after irrelevant results and deduplicates candidates', async () => {
  const series = { title: '海贼王-黑白', author: '尾田荣一郎', chapterCount: 52, chapterSearchText: '1-7卷' } as LibrarySeries;
  const book = { ...manga, name_cn: '航海王', name: 'ONE PIECE', id: 3510,
    infobox: [{ key: '作者', value: '尾田栄一郎' }] };
  const other = { ...book, id: 9, name_cn: '海贼王的求婚', name: '别的作品' };
  fetchMock.mockResolvedValueOnce(ok({ data: [other] })).mockResolvedValueOnce(ok({ data: [other, book] }))
    .mockResolvedValueOnce(ok(book));
  expect((await identifyBangumi(series, signal))?.id).toBe(3510);
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).keyword).toBe('航海王');
});

it('uses the main file count to distinguish an edition from a plain-title alias', async () => {
  const series = { title: '七龙珠', author: '', chapterCount: 45, mainFileCount: 42 } as LibrarySeries;
  const book = { ...manga, name_cn: '龙珠', name: 'DRAGON BALL', id: 27466, volumes: 42,
    infobox: [{ key: '作者', value: '鳥山明' }] };
  const other = { ...book, id: 26476, name_cn: '龙珠 完全版', name: 'DRAGON BALL 完全版', volumes: 34,
    infobox: [{ key: '别名', value: [{ v: '七龙珠' }] }] };
  fetchMock.mockResolvedValueOnce(ok({ data: [other] })).mockResolvedValueOnce(ok({ data: [other, book] }))
    .mockResolvedValueOnce(ok(book));
  expect((await identifyBangumi(series, signal))?.id).toBe(27466);
});

it('verifies a standalone manga by full title and author or by numbered subtitle and author', async () => {
  const series = { title: '東京都立咒術高等專門學校', author: '芥見下々', chapterCount: 1, chapterSearchText: '前传-卷0' } as LibrarySeries;
  const book = { ...manga, series: false, name_cn: '咒术回战 0 东京都立咒术高等专门学校',
    name: '呪術廻戦 (0) 東京都立呪術高等専門学校', infobox: [{ key: '作者', value: series.author }] };
  fetchMock.mockResolvedValueOnce(ok({ data: [book] })).mockResolvedValueOnce(ok(book));
  expect((await identifyBangumi(series, signal))?.id).toBe(book.id);
  const standalone = { ...book, name: '独立短篇', name_cn: '独立短篇' };
  fetchMock.mockResolvedValueOnce(ok({ data: [standalone] })).mockResolvedValueOnce(ok(standalone));
  expect((await identifyBangumi({ ...series, title: '独立短篇' }, signal))?.id).toBe(book.id);
  for (const change of [{ chapterSearchText: '卷1' }, { chapterCount: 4 }, { author: '另一作者' }]) {
    fetchMock.mockResolvedValueOnce(ok({ data: [book] })).mockResolvedValueOnce(ok({ data: [book] }));
    expect(await identifyBangumi({ ...series, ...change }, signal)).toBeUndefined();
  }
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
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed')).mockRejectedValueOnce(new TypeError('Network request failed'));
  await expect(searchBangumi('鱼', signal)).rejects.toThrow('检查网络');
  fetchMock.mockResolvedValueOnce(ok(manga));
  await expect(getBangumiSubject(3510, signal)).rejects.toThrow('条目');
});

it('adds author-related candidates and ranks the manga ahead of the novel without repeated per-character calls', async () => {
  fetchMock.mockResolvedValueOnce(ok({ data: [{ ...manga, name_cn: '海贼王的求婚' }] }))
    .mockResolvedValueOnce(ok({ data: [{ id: 290, name: '尾田栄一郎' }] }))
    .mockResolvedValueOnce(ok([
      { type: 1, id: 149890, name: 'ONE PIECE', name_cn: '海贼王 小说', staff: '原作' },
      { type: 1, id: 353235, name: 'ONE PIECE学園', name_cn: '航海王学园', staff: '原作' },
      { type: 1, id: 476184, name: 'ONE PIECE 総集編', name_cn: '航海王总集篇', staff: '作者' },
      { type: 1, id: 3510, name: 'ONE PIECE', name_cn: '航海王', staff: '作者' },
    ]));
  const result = await searchBangumi('海贼王', signal, '尾田栄一郎');
  expect(result[0]?.id).toBe(3510);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('reads only book volumes and regular episodes and never converts a chapter range into a volume', async () => {
  fetchMock.mockResolvedValueOnce(ok([
    { type: 1, name: 'DEATH NOTE (2) 合流', relation: '单行本' },
    { type: 1, name: 'DEATH NOTE (1) 退屈', relation: '单行本' },
    { type: 2, name: '动画', relation: '动画' },
    { type: 1, name: '番外', relation: '番外篇' },
  ])).mockResolvedValueOnce(ok({ data: [{ type: 0, ep: 1, name: '第一话', name_cn: '开端' }], total: 2 }))
    .mockResolvedValueOnce(ok({ data: [{ type: 1, ep: 1, name: '特别篇' }], total: 2 }));
  const { entries, incomplete } = await getBangumiCatalog(1674, signal);
  expect(incomplete).toBe(false);
  expect(entries.map(item => item.title)).toEqual(['DEATH NOTE (1) 退屈', 'DEATH NOTE (2) 合流', '开端']);
  expect(catalogTitle('[Kmoe][死亡筆記(全彩版)]卷01.epub', entries)).toBe('DEATH NOTE (1) 退屈');
  expect(catalogTitle('第1话.epub', entries)).toBe('开端');
  expect(catalogTitle('話1141-1145.mobi', entries)).toBeUndefined();
  expect(catalogTitle('第1话-2话.epub', entries)).toBeUndefined();
  expect(catalogTitle('01.epub', entries)).toBeUndefined();
  expect(catalogTitle('02.epub', entries.filter(item => item.kind === 'volume'))).toBe('DEATH NOTE (2) 合流');
  expect(catalogTitle('第1卷.epub', [...entries, entries[0]!])).toBeUndefined();
  expect(catalogTitle('养女.pdf', entries)).toBeUndefined();
});

it('keeps the available volumes when the episode server is unavailable', async () => {
  fetchMock.mockResolvedValueOnce(ok([{ type: 1, name: 'ギョ (1)', relation: '单行本' }]))
    .mockRejectedValueOnce(new TypeError('offline')).mockRejectedValueOnce(new TypeError('offline'));
  const result = await getBangumiCatalog(6540, signal);
  expect(result.incomplete).toBe(true);
  expect(result.entries[0]?.title).toBe('ギョ (1)');
});

it('uses locale preference for display while matching either title', async () => {
  expect(preferredLanguage('system', 'zh-CN')).toBe('zh');
  expect(preferredLanguage('system', 'ja_JP')).toBe('ja');
  jest.mocked(loadBangumiLanguage).mockResolvedValueOnce('ja');
  fetchMock.mockResolvedValueOnce(ok({ data: [manga] }));
  const items = await searchBangumi('死亡笔记', signal);
  expect(items[0]).toMatchObject({ title: 'DEATH NOTE', chineseTitle: '死亡笔记' });
});

it('retries a temporary server failure once without retrying a rate limit', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce(ok({ data: [manga] }));
  expect(await searchBangumi('死亡笔记', signal)).toHaveLength(1);
  fetchMock.mockResolvedValueOnce({ ok: false, status: 429 });
  await expect(searchBangumi('死亡笔记', signal)).rejects.toThrow('频繁');
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('ignores episodic numbering inside extra files when counting main volumes', async () => {
  fetchMock.mockResolvedValueOnce(ok({
    data: [{
      id: 901, type: 1, name: '样本作品', name_cn: '样本作品', series: true, platform: '漫画',
      volumes: 2, infobox: [{ key: '作者', value: '作者甲' }],
    }],
  })).mockResolvedValueOnce(ok({
    id: 901, type: 1, name: '样本作品', name_cn: '样本作品', series: true, platform: '漫画',
    volumes: 2, infobox: [{ key: '作者', value: '作者甲' }],
  }));
  const matched = await identifyBangumi({
    id: 1, title: '样本作品', author: '', chapterCount: 3, mainFileCount: 2,
    chapterSearchText: '样本作品 01 样本作品 02 番外 1-2',
    mainChapterSearchText: '样本作品 01 样本作品 02',
    sourceUri: '', coverUri: null, progress: 0, currentChapterId: null,
    currentChapterTitle: null, currentChapterNumber: null, updatedAt: 0, tags: [],
  }, signal);
  expect(matched?.id).toBe(901);
});
