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

function volumeNumber(title?: string) {
  const text = title?.normalize('NFKC').trim();
  if (!text || isRange(normalizeTitle(text))) return undefined;
  const match = text.match(/(?:巻|卷|册|冊|vol\.?)\s*(\d+)|(\d+)\s*[卷巻册冊]/i)
    ?? text.match(/[\[(]\s*(\d+)\s*[\])]/)
    ?? text.match(/第\s*(\d+)$/);
  // Bangumi also uses “series 1 subtitle”. Reject ambiguous numeric tokens and years.
  const tokens = match ? [] : text.split(/\s+/).filter(token => /^\d+$/.test(token));
  const standalone = tokens.length === 1 && tokens[0]!.length <= 3 && !/^\d+\s/.test(text) ? tokens[0] : undefined;
  const number = Number(match?.[1] ?? match?.[2] ?? standalone);
  return number > 0 ? number : undefined;
}

export function volumeList(rows: Volume[]) {
  return rows.filter(item => item.type === 1 && item.relation === '单行本' && (item.name?.trim() || item.name_cn?.trim()))
    .map(item => {
      const number = volumeNumber(item.name) ?? volumeNumber(item.name_cn);
      return entry('volume', number, item);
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

function isRange(name: string) {
  return /\d+[\])]?([卷巻册冊话話章回])?[-~〜—–至到](?:第|[卷巻册冊话話章回]|vol\.?|ch\.?)?[.\-]?[\[(]?\d+/.test(name);
}

// The file's index in a folder is not the volume number. A file can span several chapters.
export function catalogTitle(filename: string, catalog: CatalogEntry[]) {
  const name = normalizeTitle(filename);
  if (isRange(name)) return undefined;
  const numbered = name.match(/(?:第)?([卷巻册冊话話章回]|vol\.?|ch\.?)[.\-]?[\[(]?(\d+)|(?:第)?(\d+)([卷巻册冊话話章回])/);
  const bareNumber = name.match(/^(?:\d+|\(\d+\))$/);
  const inferred = bareNumber && catalog.every(item => item.kind === catalog[0]?.kind);
  const kind = numbered && /[卷巻册冊]|vol/.test(numbered[1] ?? numbered[4]!) ? 'volume' : 'episode';
  const number = Number(numbered?.[2] ?? numbered?.[3] ?? bareNumber?.[0].replace(/[()]/g, ''));
  const matches = catalog.filter(item => numbered || inferred
    ? (!numbered || item.kind === kind) && item.number === number
    : [item.title, item.originalTitle].some(title => title && normalizeTitle(title) === name));
  if (matches.length || numbered || bareNumber) return matches.length === 1 ? matches[0]!.title : undefined;

  // Keep separators here: normalization for title comparison strips the "_" in "Series_01".
  const stem = filename.normalize('NFKC').trim().replace(/\.(epub|mobi|pdf)$/i, '');
  const suffix = stem.match(/^(.+?)[_\s-]+(\d{1,3})$/);
  if (!suffix || /(?:^|[_\s-])\d+$/.test(suffix[1]!) || !catalog.every(item => item.kind === 'volume')) return undefined;
  const volumes = catalog.filter(item => item.number === Number(suffix[2]));
  return volumes.length === 1 ? volumes[0]!.title : undefined;
}

export function parseCatalog(json?: string | null): CatalogEntry[] {
  if (!json) return [];
  try {
    const entries = JSON.parse(json);
    return Array.isArray(entries) ? entries.filter(item => typeof item?.title === 'string').map(item =>
      item.kind === 'volume' && item.number == null
        ? { ...item, number: volumeNumber(item.originalTitle) ?? volumeNumber(item.title) }
        : item) : [];
  } catch {
    return [];
  }
}
