export type CatalogEntry = {
  kind: 'volume' | 'episode';
  number?: number;
  title: string;
  originalTitle?: string;
};

export type Volume = { type: number; relation: string; name: string; name_cn?: string };
export type Episode = { type: number; ep?: number; sort: number; name: string; name_cn?: string };

function entry(kind: CatalogEntry['kind'], number: number | undefined, item: Volume | Episode) {
  const title = item.name_cn?.trim() || item.name?.trim() || '';
  return { kind, number, title, originalTitle: title !== item.name ? item.name : undefined };
}

export function volumeList(rows: Volume[]) {
  return rows.filter(item => item.type === 1 && item.relation === '单行本' && item.name?.trim())
    .map(item => {
      const text = item.name.normalize('NFKC');
      const n = text.match(/\((\d+)\)|(?:第|巻|卷|vol\.?)\s*(\d+)|(\d+)\s*[卷巻册冊]/i);
      const number = Number(n?.[1] ?? n?.[2] ?? n?.[3]);
      return entry('volume', number > 0 ? number : undefined, item);
    })
    .sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
}

export function episodeList(rows: Episode[]) {
  return rows.filter(item => item.type === 0 && (item.name?.trim() || item.name_cn?.trim()))
    .map(item => entry('episode', item.ep ?? item.sort, item));
}

function normalizeTitle(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/\.(epub|mobi|pdf)$/i, '')
    .replace(/^\[kmoe\]/i, '').replace(/[\s_·:：]/g, '');
}

// The file's index in a folder is not the volume number. A file can span several chapters.
export function catalogTitle(filename: string, catalog: CatalogEntry[]) {
  const name = normalizeTitle(filename);
  if (/\d+[卷巻册冊话話章回]?[-~—–至到]\d+/.test(name)) return undefined;
  const numbered = name.match(/(?:第)?([卷巻册冊话話章回]|vol\.?|ch\.?)(\d+)|(?:第)?(\d+)([卷巻册冊话話章回])/);
  const bareNumber = name.match(/^(?:\d+|\(\d+\))$/);
  const inferred = bareNumber && catalog.every(item => item.kind === catalog[0]?.kind);
  const kind = numbered && /[卷巻册冊]|vol/.test(numbered[1] ?? numbered[4]!) ? 'volume' : 'episode';
  const number = Number(numbered?.[2] ?? numbered?.[3] ?? bareNumber?.[0].replace(/[()]/g, ''));
  const matches = catalog.filter(item => numbered || inferred
    ? (!numbered || item.kind === kind) && item.number === number
    : [item.title, item.originalTitle].some(title => title && normalizeTitle(title) === name));
  return matches.length === 1 ? matches[0]!.title : undefined;
}

export function parseCatalog(json?: string | null): CatalogEntry[] {
  if (!json) return [];
  try {
    const entries = JSON.parse(json);
    return Array.isArray(entries) ? entries.filter(item => typeof item?.title === 'string') : [];
  } catch {
    return [];
  }
}
