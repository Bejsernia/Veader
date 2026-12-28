import type { LibrarySeries } from '../domain/models';
import { episodeList, volumeList, type CatalogEntry, type Episode, type Volume } from './bangumi-catalog';

export type BangumiSubject = {
  id: number;
  title: string;
  originalTitle: string;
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

async function request<T>(path: string, signal: AbortSignal, keyword?: string): Promise<T> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal.aborted) throw new Error('已取消');
  signal.addEventListener('abort', stop);
  const timeout = setTimeout(stop, 12000);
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
    if (!response.ok) throw new Error('Bangumi 暂时不可用，请稍后重试');
    return await response.json() as T;
  } catch (error) {
    if (controller.signal.aborted) throw new Error(signal.aborted ? '已取消' : '查询超时，请稍后重试');
    if (error instanceof TypeError || error instanceof SyntaxError) throw new Error('无法获取作品资料，请检查网络后重试');
    throw error;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', stop);
  }
}

function parseSubject(item: Subject, people: Person[] = []): BangumiSubject {
  if (item.type !== 1 || !Number.isSafeInteger(item.id) || item.id < 1 || !item.name?.trim()) {
    throw new Error('请选择有效的书籍条目');
  }
  const creators = roles.flatMap(role => {
    const names = people.filter(person => person.relation === role).map(person => person.name);
    const value = item.infobox?.find(entry => entry.key === role)?.value;
    return names.length ? names : typeof value === 'string' ? [value] : [];
  });
  const title = item.name_cn?.trim() || item.name.trim();
  const platform = item.platform || '书籍';
  const edition = /小说|小説/.test(platform + title + item.name) ? '小说'
    : /合集|全集|收录|収録|complete|傑作集|短篇集|短編集|总集篇|総集編/i.test(title + item.name) ? '合集'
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
  const subject = await request<Subject>('subjects/' + id, signal);
  if (subject.type !== 1 || subject.id !== id) throw new Error('此条目不是书籍，请选择漫画条目');
  const people = await request<Person[]>('subjects/' + id + '/persons', signal);
  return parseSubject(subject, people);
}

export async function getBangumiCatalog(id: number, signal: AbortSignal) {
  const [volumes, episodes] = await Promise.allSettled([
    request<Volume[]>('subjects/' + id + '/subjects', signal).then(volumeList),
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
    incomplete: volumes.status === 'rejected' || episodes.status === 'rejected',
  };
}

export async function searchBangumi(input: string, signal: AbortSignal, author = '') {
  const id = subjectId(input);
  if (id) return [await getBangumiSubject(id, signal)];
  const keyword = input.trim();
  if (!keyword) throw new Error('请输入作品名、作者或条目 ID');
  const result = await request<{ data: Subject[] }>('search/subjects?limit=10', signal, keyword);
  if (!Array.isArray(result.data)) throw new Error('搜索结果异常，请稍后重试');
  const candidates = result.data.filter(item => item.type === 1).map(item => parseSubject(item));
  const authorNames = authors(author);
  if (!authorNames.length) return candidates;
  const byId = new Map(candidates.map(item => [item.id, item]));
  const authored = new Set<number>();
  const original = normalized(keyword);
  if (!candidates.some(item => [item.title, item.originalTitle].some(name => normalized(name) === original))) {
    try {
      const people = await request<{ data: { id: number; name: string }[] }>('search/persons?limit=5', signal, authorNames[0]);
      const person = people.data.find(item => authors(item.name)[0] === authorNames[0]);
      if (person) {
        const works = await request<Subject[]>('persons/' + person.id + '/subjects', signal);
        for (const work of works) {
          if (work.type !== 1 || !roles.includes(work.staff ?? '')) continue;
          if (work.staff === '作者') authored.add(work.id);
          const item = byId.get(work.id) ?? parseSubject(work);
          byId.set(work.id, { ...item, author: item.author || person.name });
        }
      }
    } catch (error) {
      if (signal.aborted || !candidates.length) throw error;
    }
  }
  const letters = [...new Set(original)];
  const score = (item: BangumiSubject) => {
    const names = [item.title, item.originalTitle].map(normalized);
    const exact = names.includes(original);
    const authorMatch = authors(item.author).some(name => authorNames.includes(name));
    const overlap = letters.filter(ch => names.some(name => name.includes(ch))).length;
    return (exact ? 100 : 0) + (authorMatch ? 30 : 0) + (item.manga ? 4 : 0) + (authored.has(item.id) ? 15 : 0)
      + (names.some(name => name.includes(original)) ? 10 : 0) + 10 * overlap / original.length
      - (item.version.includes('小说') ? 30 : item.version.includes('合集') ? 12 : 0);
  };
  return [...byId.values()].map(item => ({ item, score: score(item) }))
    .sort((a, b) => b.score - a.score).slice(0, 24).map(row => row.item);
}

function normalized(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

function authors(value: string) {
  return normalized(value).split(/[、,|]/).filter(Boolean)
    .map(name => name.replace(/^大場鶇$/, '大場つぐみ').replace(/^伊藤润二$/, '伊藤潤二')).sort();
}

export async function identifyBangumi(series: LibrarySeries, signal: AbortSignal) {
  const title = searchTitle(series.title);
  const localAuthors = authors(series.author);
  if (!title || !localAuthors.length || /[\\/]|https?:/i.test(title)) return;
  const candidates = await searchBangumi(title, signal);
  const exact = candidates.filter(item => item.manga && [item.title, item.originalTitle].some(name => normalized(name) === normalized(title)));
  if (exact.length !== 1) return;
  const subject = await getBangumiSubject(exact[0]!.id, signal);
  if (!subject.manga || ![subject.title, subject.originalTitle].some(name => normalized(name) === normalized(title))) return;
  const names = authors(subject.author);
  if (names.length === localAuthors.length && names.every((name, i) => name === localAuthors[i])) {
    const catalog = await getBangumiCatalog(subject.id, signal);
    return { ...subject, catalog: catalog.entries };
  }
}
