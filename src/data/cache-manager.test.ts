jest.mock('../cache', () => ({
  clearPageCache: jest.fn(async () => undefined),
  clearSessionCache: jest.fn(async () => undefined),
  clearSourceCache: jest.fn(async () => undefined),
  clearThumbnailCache: jest.fn(async () => undefined),
  getCacheBreakdown: jest.fn(async () => ({ page: 10, thumbnail: 6, source: 20, session: 3, cover: 4, other: 5, total: 48 })),
  getPageCacheLimitMb: jest.fn(async () => 512),
  setPageCacheLimitMb: jest.fn(async (value: number) => value),
  getThumbnailCacheLimitMb: jest.fn(async () => 256),
  setThumbnailCacheLimitMb: jest.fn(async (value: number) => value),
  getSourceCacheLimitMb: jest.fn(async () => 2048),
  setSourceCacheLimitMb: jest.fn(async (value: number) => value),
  trimCacheToLimit: jest.fn(async () => undefined),
  trimThumbnailCacheToLimit: jest.fn(async () => undefined),
  trimSourceCacheToLimit: jest.fn(async () => undefined),
}));

import { cacheManager } from './cache-manager';
import { clearPageCache, clearSessionCache, clearSourceCache, clearThumbnailCache } from '../cache';

describe('CacheManager', () => {
  it('keeps page, thumbnail, source, and session cleanup separate', async () => {
    await cacheManager.clear('page');
    await cacheManager.clear('thumbnail');
    await cacheManager.clear('source');
    await cacheManager.clear('session');

    expect(clearPageCache).toHaveBeenCalledTimes(1);
    expect(clearThumbnailCache).toHaveBeenCalledTimes(1);
    expect(clearSourceCache).toHaveBeenCalledTimes(1);
    expect(clearSessionCache).toHaveBeenCalledTimes(1);
  });

  it('exposes the bounded page cache settings through one boundary', async () => {
    await expect(cacheManager.getBreakdown()).resolves.toEqual({ page: 10, thumbnail: 6, source: 20, session: 3, cover: 4, other: 5, total: 48 });
    await expect(cacheManager.getPageLimitMb()).resolves.toBe(512);
    await expect(cacheManager.getThumbnailLimitMb()).resolves.toBe(256);
    await expect(cacheManager.setPageLimitMb(256)).resolves.toBe(256);
  });
});
