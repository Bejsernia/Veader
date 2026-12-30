import type { LibrarySeries } from '../domain/models';
import { loadBangumiLanguage, type BangumiLanguage } from '../preferences';
import { episodeList, volumeList, type CatalogEntry, type Episode, type Volume } from './bangumi-catalog';

export type BangumiSubject = {
  id: number;
  title: string;
  originalTitle: string;
  chineseTitle?: string;
  volumeCount?: number;
  aliases?: string[];
  mangaCollection?: boolean;
  singleManga?: boolean;
  author: string;
  version: string;
  manga: boolean;
  summary: string;
  coverUri?: string;
  tags: string[];
  details?: string;
  catalog?: CatalogEntry[];
};

type Subject = {
  id: number;
  type: number;
  name: string;
  name_cn?: string;
  series?: boolean;
  platform?: string;
  summary?: string;
  images?: { common?: string };
  tags?: { name: string }[];
  infobox?: { key: string; value: unknown }[];
  image?: string;
  date?: string;
  rating?: { score?: number };
  volumes?: number;
  eps?: number;
  staff?: string;
};

type Person = { name: string; relation: string };
export const BANGUMI_AGENT = 'Bejsernia/Veader/0.1.0 (Android)';
const roles = ['作者', '原作', '作画'];
const genres = new Set('冒险 热血 战斗 奇幻 科幻 魔法 恋爱 爱情 校园 青春 日常 搞笑 喜剧 治愈 温馨 亲情 友情 运动 体育 竞技 音乐 美食 历史 战争 机甲 推理 悬疑 惊悚 恐怖 猎奇 超自然 心理 犯罪 黑暗 末世 末日 异世界 穿越 少年漫画 少女漫画 青年漫画 百合 耽美'.split(' '));

export function searchTitle(value: string) {
  return value.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, '').trim()
    .replace(/^\[Kmoe\]\s*/i, '')
    .replace(/\.(epub|mobi|pdf)$/i, '')
    .replace(/[\s_-]*(?:第?[卷話话]\s*\d+(?:-\d+)?|第?\d+[卷話话])$/, '')
    .replace(/^\[([^\]]+)\]$/, '$1').trim();
}

export function subjectId(input: string) {
  const value = input.trim();
  const link = value.match(/^https?:\/\/(?:bgm\.tv|bangumi\.tv|chii\.in)\/subject\/(\d+)\/?(?:[?#].*)?$/i);
  if (!link && !/^\d+$/.test(value)) {
    if (/^https?:|^www\.|^(?:bgm\.tv|bangumi\.tv|chii\.in)\//i.test(value)) throw new Error('请输入有效的 Bangumi 条目链接或数字 ID');
    return undefined;
  }
  const id = Number(link?.[1] ?? value);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('条目 ID 无效');
  return id;
}

export function preferredLanguage(value: BangumiLanguage, locale = Intl.DateTimeFormat().resolvedOptions().locale) {
  return value === 'system' ? (/^ja(?:[-_]|$)/i.test(locale) ? 'ja' : 'zh') : value;
}

class TemporaryFailure extends Error {}

async function request<T>(path: string, signal: AbortSignal, keyword?: string): Promise<T> {
  for (const timeout of [7000, 5000]) {
    try {
      return await requestOnce<T>(path, signal, timeout, keyword);
    } catch (error) {
      if (signal.aborted || !(error instanceof TemporaryFailure) || timeout === 5000) throw error;
    }
  }
  throw new Error('查询失败，请稍后重试');
}

async function requestOnce<T>(path: string, signal: AbortSignal, timeoutMs: number, keyword?: string): Promise<T> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal.aborted) throw new Error('已取消');
  signal.addEventListener('abort', stop);
  const timeout = setTimeout(stop, timeoutMs);
  try {
    const response = await fetch('https://api.bgm.tv/v0/' + path, {
      method: keyword ? 'POST' : 'GET',
      headers: {
        'User-Agent': BANGUMI_AGENT,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: keyword ? JSON.stringify(path.startsWith('search/persons') ? { keyword } : { keyword, filter: { type: [1] } }) : undefined,
      signal: controller.signal,
    });
    if (response.status === 404) throw new Error('未找到该条目，请检查链接或 ID');
    if (response.status === 429) throw new Error('查询过于频繁，请稍后再试');
    if (response.status === 408 || response.status >= 500) throw new TemporaryFailure('Bangumi 暂时不可用，请稍后重试');
    if (!response.ok) throw new Error('Bangumi 暂时不可用，请稍后重试');
    return await response.json() as T;
  } catch (error) {
    if (signal.aborted) throw new Error('已取消');
    if (controller.signal.aborted) throw new TemporaryFailure('查询超时，请稍后重试');
    if (error instanceof TypeError) throw new TemporaryFailure('无法获取作品资料，请检查网络后重试');
    if (error instanceof SyntaxError) throw new Error('Bangumi 返回的资料格式异常');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', stop);
  }
}

function parseSubject(item: Subject, language: 'zh' | 'ja', people: Person[] = []): BangumiSubject {
  if (item.type !== 1 || !Number.isSafeInteger(item.id) || item.id < 1 || !item.name?.trim()) {
    throw new Error('请选择有效的书籍条目');
  }
  const creators = roles.flatMap(role => {
    const names = people.filter(person => person.relation === role).map(person => person.name);
    const value = item.infobox?.find(entry => entry.key === role)?.value;
    return names.length ? names : typeof value === 'string' ? [value] : [];
  });
  const chineseTitle = item.name_cn?.trim();
  const aliases = item.infobox?.find(field => field.key === '别名')?.value;
  const title = language === 'zh' && chineseTitle ? chineseTitle : item.name.trim();
  const platform = item.platform || '书籍';
  const edition = /小说|小説/.test(platform + chineseTitle + item.name) ? '小说'
    : /合集|全集|收录|収録|complete|傑作集|短篇集|短編集|总集篇|総集編/i.test(chineseTitle + item.name) ? '合集'
    : item.series ? '系列' : '单行本或分册';
  const cover = item.images?.common ?? item.image;
  const publisher = item.infobox?.find(field => field.key === '出版社')?.value;
  const details = [
    typeof publisher === 'string' && publisher, item.date,
    item.volumes && item.volumes + ' 卷', item.eps && item.eps + ' 话',
    item.rating?.score && '评分 ' + item.rating.score,
  ].filter(Boolean).join(' · ');
  return {
    id: item.id,
    title,
    originalTitle: item.name.trim(),
    chineseTitle, volumeCount: item.volumes,
    aliases: Array.isArray(aliases) ? aliases.flatMap(alias =>
      typeof alias?.v === 'string' && alias.v.trim() ? [alias.v.trim()] : []) : [],
    mangaCollection: platform === '漫画' && edition === '合集' && item.series === true,
    singleManga: platform === '漫画' && edition === '单行本或分册' && item.series === false,
    details,
    author: [...new Set(creators.map(name => name.trim()).filter(Boolean))].join('、'),
    version: platform + ' · ' + edition,
    manga: platform === '漫画' && edition === '系列',
    summary: item.summary?.trim() ?? '',
    coverUri: cover && /^https:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/cover\/[a-z0-9_./-]+\.(?:jpg|jpeg|png)(?:\?\S*)?$/i.test(cover) ? cover : undefined,
    tags: [...new Set((item.tags ?? []).map(tag => tag.name).filter(name => genres.has(name)))].slice(0, 6),
  };
}

export async function getBangumiSubject(id: number, signal: AbortSignal) {
  const [subject, language] = await Promise.all([request<Subject>('subjects/' + id, signal), loadBangumiLanguage()]);
  if (subject.type !== 1 || subject.id !== id) throw new Error('此条目不是书籍，请选择漫画条目');
  const preferred = preferredLanguage(language);
  const detail = parseSubject(subject, preferred);
  // Most manga already carry the author roles in the infobox. Only collections can lack them.
  if (detail.author) return detail;
  try {
    const people = await request<Person[]>('subjects/' + id + '/persons', signal);
    return parseSubject(subject, preferred, people);
  } catch (error) {
    if (signal.aborted) throw error;
    return detail;
  }
}

export async function getBangumiCatalog(id: number, signal: AbortSignal, onVolumes?: (entries: CatalogEntry[]) => void) {
  const [volumes, episodes] = await Promise.allSettled([
    request<Volume[]>('subjects/' + id + '/subjects', signal).then(volumeList).then(entries => {
      if (!signal.aborted) onVolumes?.(entries);
      return entries;
    }),
    (async () => {
      const entries: CatalogEntry[] = [];
      let offset = 0;
      for (;;) {
        const page = await request<{ data: Episode[]; total: number }>(
          'episodes?subject_id=' + id + '&limit=200&offset=' + offset, signal,
        );
        if (!Array.isArray(page.data)) throw new Error('章节数据异常');
        entries.push(...episodeList(page.data));
        offset += page.data.length;
        if (!page.data.length || offset >= page.total || !Number.isFinite(page.total)) return entries;
      }
    })(),
  ]);
  if (signal.aborted) throw new Error('已取消');
  return {
    entries: [...(volumes.status === 'fulfilled' ? volumes.value : []), ...(episodes.status === 'fulfilled' ? episodes.value : [])],
    volumeError: volumes.status === 'rejected',
    episodeError: episodes.status === 'rejected',
    incomplete: volumes.status === 'rejected' || episodes.status === 'rejected',
  };
}

export async function searchBangumi(input: string, signal: AbortSignal, author = '', onInitial?: (items: BangumiSubject[]) => void) {
  const id = subjectId(input);
  if (id) return [await getBangumiSubject(id, signal)];
  const keyword = input.trim();
  if (!keyword) throw new Error('请输入书名、Bangumi 链接或 ID');
  const result = await request<{ data: Subject[] }>('search/subjects?limit=10', signal, keyword);
  if (!Array.isArray(result.data)) throw new Error('搜索结果异常，请稍后重试');
  const language = preferredLanguage(await loadBangumiLanguage());
  const candidates = result.data.filter(item => item.type === 1).map(item => parseSubject(item, language));
  const authorNames = authors(author);
  const byId = new Map(candidates.map(item => [item.id, item]));
  const authored = new Set<number>();
  const original = normalized(keyword);
  if (authorNames.length && !candidates.some(item => namesOf(item).includes(original))) {
    if (!signal.aborted && candidates.length) onInitial?.(candidates);
    try {
      const spelling = author.split(/[、,，|]/).find(name => authors(name)[0] === authorNames[0])?.trim();
      const people = await request<{ data: { id: number; name: string }[] }>('search/persons?limit=5', signal, spelling ?? authorNames[0]);
      const person = people.data.find(item => authors(item.name)[0] === authorNames[0]);
      if (person) {
        const works = await request<Subject[]>('persons/' + person.id + '/subjects', signal);
        for (const work of works) {
          if (work.type !== 1 || !roles.includes(work.staff ?? '')) continue;
          if (work.staff === '作者') authored.add(work.id);
          const item = byId.get(work.id) ?? parseSubject(work, language);
          byId.set(work.id, { ...item, author: item.author || person.name });
        }
      }
    } catch (error) {
      if (signal.aborted || !candidates.length) throw error;
    }
  }
  const letters = [...new Set(original)];
  const score = (item: BangumiSubject) => {
    const names = namesOf(item);
    const exact = names.includes(original);
    const authorMatch = authors(item.author).some(name => authorNames.includes(name));
    const overlap = letters.filter(ch => names.some(name => name.includes(ch))).length;
    return (exact ? 100 : 0) + (authorMatch ? 30 : 0) + (item.manga ? 4 : 0) + (authored.has(item.id) ? 15 : 0)
      + (language === 'zh' && item.chineseTitle ? 3 : 0)
      + (names.some(name => name.includes(original)) ? 10 : 0) + 10 * overlap / original.length
      - (item.version.includes('小说') ? 30 : item.version.includes('合集') ? 12 : 0);
  };
  return [...byId.values()].map(item => ({ item, score: score(item) }))
    .sort((a, b) => b.score - a.score).slice(0, 24).map(row => row.item);
}

// Fold common variants for comparisons only. Keep source and display names intact.
const variants: Record<string, string> = {
  帶: '带', 帯: '带', 榮: '荣', 栄: '荣', 潤: '润', 場: '场', 學: '学', 専: '专', 專: '专',
  門: '门', 術: '术', 呪: '咒', 東: '东', 戰: '战', 戦: '战', 進: '进', 擊: '击', 撃: '击',
  賊: '贼', 龍: '龙', 魚: '鱼', 筆: '笔', 記: '记', 獸: '兽', 獣: '兽', 劍: '剑', 剣: '剑',
  愛: '爱', 蔵: '藏', 鋼: '钢', 煉: '炼', 師: '师', 銀: '银', 裝: '装', 電: '电',
};
function fold(value: string) {
  return value.normalize('NFKC').replace(/[\u3400-\u9fff]/g, ch => variants[ch] ?? ch);
}

function normalized(value: string) {
  return fold(value).toLowerCase().replace(/\s+/g, '');
}

function namesOf(item: BangumiSubject) {
  return [item.title, item.originalTitle, item.chineseTitle ?? '', ...(item.aliases ?? [])].map(normalized);
}

function authors(value: string) {
  return normalized(value).split(/[、,|]/).filter(Boolean)
    .map(name => name.replace(/^大场[鶇鸫]$/, '大场つぐみ')).sort();
}

const MIN_AUTO_SCORE = 75;
const MIN_AUTO_LEAD = 10;

function editionBase(title: string) {
  return title.replace(/[-_·]?[(【\[]?(?:完全版|爱藏版|新装版)[)】\]]?$/, '');
}

const alternateTitles = [
  ['海贼王', '航海王', 'ONE PIECE'],
  ['七龙珠', '龙珠', 'DRAGON BALL'],
  ['死神', 'BLEACH'],
  ['火影忍者', 'NARUTO'],
  ['死亡笔记', 'DEATH NOTE'],
];

function plainTitle(title: string) {
  return title.replace(/[\s_·-]*[(【\[]?(?:全彩版?|彩色版|黑白版?|电子版|電子版)[)】\]]?$/, '').trim() || title;
}

export async function identifyBangumi(series: LibrarySeries, signal: AbortSignal) {
  const title = searchTitle(series.title);
  if (!title || /[\\/]|https?:/i.test(title)) return;
  const query = plainTitle(title);
  const key = normalized(query);
  const alternatives = alternateTitles.find(group => group.some(name => normalized(name) === key)) ?? [];
  const keys = new Set([key, ...alternatives.map(normalized)]);
  const base = editionBase(key);
  const localAuthors = authors(series.author);
  // The index counts files. Explicit episode files must not vote for a volume count.
  const episodic = /(?:[话話回章]|\bch\.?)\s*\d|\d\s*[话話回章]|\d\s*[-~～至]\s*\d/i;
  const count = episodic.test(series.mainChapterSearchText ?? series.chapterSearchText ?? '') ? 0 : series.mainFileCount ?? series.chapterCount;
  if (!localAuthors.length && !(count > 1)) return;

  function score(item: BangumiSubject, preview: boolean) {
    const sameCount = count > 1 && count === item.volumeCount;
    const names = namesOf(item);
    const credits = authors(item.author);
    if (localAuthors.length && credits.length &&
        (credits.length !== localAuthors.length || credits.some((name, i) => name !== localAuthors[i]))) return 0;
    if (item.singleManga) {
      // A volume subtitle is evidence only when its explicit number also agrees.
      if (series.chapterCount !== 1 || !localAuthors.length || !credits.length) return 0;
      const local = normalized(series.chapterSearchText ?? '').match(/(?:卷|巻|vol\.?)(\d+)|(\d+)[卷巻]/);
      const volume = normalized(item.originalTitle).match(/\((\d+)\)(.+)$/);
      const subtitle = local && volume && Number(local[1] ?? local[2]) === Number(volume[1]) &&
        key.length >= 4 && volume[2] === key;
      return names.includes(key) || subtitle ? 85 : 0;
    }
    if (!item.manga && !(item.mangaCollection && sameCount)) return 0;
    // An unqualified alias must not hide an explicitly different edition.
    const primary = [item.originalTitle, item.chineseTitle ?? ''].map(normalized);
    const edition = primary.some(name => editionBase(name) !== name);
    const exact = primary.includes(key) || (!edition && names.some(name => keys.has(name)));
    if (!exact && !(base.length >= 2 && names.some(name =>
      (key === base || name === base) && editionBase(name) === base))) return 0;
    // Search results may omit credits. Verify the winning entry against its full details.
    const authorPoints = localAuthors.length && (credits.length || preview) ? 25 : 0;
    return (exact ? 60 : 45) + authorPoints + (sameCount ? 15 : 0);
  }

  const candidates = new Map<number, BangumiSubject>();
  const queries = new Set([query, fold(query), ...alternatives]);
  for (const term of queries) {
    for (const item of await searchBangumi(term, signal)) candidates.set(item.id, item);
    if ([...candidates.values()].some(item => score(item, true) >= MIN_AUTO_SCORE ||
      [item.originalTitle, item.chineseTitle ?? ''].some(name => normalized(name) === key))) break;
  }
  const [best, second] = [...candidates.values()].map(item => ({ item, score: score(item, true) }))
    .sort((a, b) => b.score - a.score);
  const required = Math.max(MIN_AUTO_SCORE, (second?.score ?? 0) + MIN_AUTO_LEAD);
  if (!best || best.score < required) return;
  const subject = await getBangumiSubject(best.item.id, signal);
  if (score(subject, false) >= required) return subject;
}
