import {
  clearPageCache,
  clearSessionCache,
  clearSourceCache,
  clearThumbnailCache,
  getCacheBreakdown,
  getPageCacheLimitMb,
  getSourceCacheLimitMb,
  getThumbnailCacheLimitMb,
  setPageCacheLimitMb,
  setSourceCacheLimitMb,
  setThumbnailCacheLimitMb,
  trimSourceCacheToLimit,
  trimThumbnailCacheToLimit,
  trimCacheToLimit,
} from '../cache';

export type CacheKind = 'page' | 'thumbnail' | 'source' | 'session';

export type CacheBreakdown = {
  page: number;
  thumbnail: number;
  source: number;
  session: number;
  cover: number;
  other: number;
  total: number;
};

export interface CacheManager {
  getBreakdown(): Promise<CacheBreakdown>;
  getPageLimitMb(): Promise<number>;
  setPageLimitMb(value: number): Promise<number>;
  getThumbnailLimitMb(): Promise<number>;
  setThumbnailLimitMb(value: number): Promise<number>;
  getSourceLimitMb(): Promise<number>;
  setSourceLimitMb(value: number): Promise<number>;
  trim(): Promise<void>;
  trimThumbnail(): Promise<void>;
  trimSource(): Promise<void>;
  clear(kind: CacheKind): Promise<void>;
}

export const cacheManager: CacheManager = {
  getBreakdown: getCacheBreakdown,
  getPageLimitMb: getPageCacheLimitMb,
  setPageLimitMb: setPageCacheLimitMb,
  getThumbnailLimitMb: getThumbnailCacheLimitMb,
  setThumbnailLimitMb: setThumbnailCacheLimitMb,
  getSourceLimitMb: getSourceCacheLimitMb,
  setSourceLimitMb: setSourceCacheLimitMb,
  trim: async () => { await trimCacheToLimit(); },
  trimThumbnail: async () => { await trimThumbnailCacheToLimit(); },
  trimSource: async () => { await trimSourceCacheToLimit(); },
  clear: async kind => {
    if (kind === 'page') return clearPageCache();
    if (kind === 'thumbnail') return clearThumbnailCache();
    if (kind === 'source') return clearSourceCache();
    return clearSessionCache();
  },
};
