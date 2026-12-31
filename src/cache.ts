import * as FileSystem from 'expo-file-system';
import { selectLruFilesToTrim } from './data/cache-policy';
import { hasCacheLeaseUnder, isCacheLeased } from './data/cache-leases';

const settingsUri = () => `${FileSystem.documentDirectory}veader-settings.json`;
const DEFAULT_PAGE_LIMIT_MB = 512;
const DEFAULT_SOURCE_LIMIT_MB = 1024;
const DEFAULT_THUMBNAIL_LIMIT_MB = 256;

type CacheSettings = { pageCacheLimitMb?: number; sourceCacheLimitMb?: number; thumbnailCacheLimitMb?: number };
type CacheFile = { uri: string; size: number; modified: number };
const PAGE_CACHE_ROOTS = ['epub-pages', 'pdf-pages', 'mobi-pages', 'mobi-pages-native', 'cropped-pages'];
const THUMBNAIL_CACHE_ROOTS = ['thumbnails', 'image_manager_disk_cache', 'image_cache'];
// Disk remains authoritative. Rebuild on the first trim and explicit maintenance.
// While reading, reconcile only the returned page URIs, including cache hits.
let pageIndex: Map<string, CacheFile> | undefined;
const touchedPages = new Map<string, number>();
let pageWriters = 0;
let pageTrimTimer: ReturnType<typeof setTimeout> | undefined;
let maintenance: Promise<unknown> = Promise.resolve();

function maintain<T>(work: () => Promise<T>): Promise<T> {
  const task = maintenance.then(work);
  maintenance = task.catch(() => undefined);
  return task;
}

export function schedulePageCacheTrim() {
  if (pageTrimTimer) clearTimeout(pageTrimTimer);
  pageTrimTimer = setTimeout(() => {
    pageTrimTimer = undefined;
    void trimPages(false).catch(console.warn);
  }, 1000);
}

/** Defer eviction until writers return their URI and the session can retain it. */
export async function withPageCacheWrite<T>(work: () => Promise<T>): Promise<T> {
  pageWriters += 1;
  try {
    const result = await work();
    if (typeof result === 'string' && isPageUri(result) && !result.includes('/cover-')) {
      touchedPages.set(result, Date.now() / 1000);
    }
    return result;
  } catch (error) {
    pageIndex = undefined;
    throw error;
  }
  finally { pageWriters -= 1; if (!pageWriters) schedulePageCacheTrim(); }
}

function isPageUri(uri: string) {
  const root = FileSystem.cacheDirectory;
  return !!root && PAGE_CACHE_ROOTS.some(name => uri.startsWith(root + name + '/'));
}

/** Only disposable page artifacts may be invalidated; never a source document. */
export async function invalidatePageCacheUri(uri: string) {
  if (!isPageUri(uri)) return;
  await withPageCacheWrite(() => FileSystem.deleteAsync(uri, { idempotent: true }));
  pageIndex?.delete(uri);
  touchedPages.delete(uri);
}

async function readSettings(): Promise<CacheSettings> {
  try {
    const info = await FileSystem.getInfoAsync(settingsUri());
    if (!info.exists) return {};
    return JSON.parse(await FileSystem.readAsStringAsync(settingsUri())) as CacheSettings;
  } catch {
    return {};
  }
}

async function writeSettings(settings: CacheSettings) {
  await FileSystem.writeAsStringAsync(settingsUri(), JSON.stringify(settings));
}

async function inspectFile(uri: string): Promise<CacheFile | 'directory' | undefined> {
  const info = await FileSystem.getInfoAsync(uri, { size: true });
  if (!info.exists) return undefined;
  if (info.isDirectory) return 'directory';
  return { uri, size: info.size, modified: info.modificationTime };
}

// Bound native bridge traffic even for directories with thousands of images.
async function listFiles(uri: string): Promise<CacheFile[]> {
  const files: CacheFile[] = [];
  const directories = [uri];
  while (directories.length) {
    const directory = directories.pop()!;
    const root = directory.endsWith('/') ? directory : directory + '/';
    let children: string[];
    try { children = await FileSystem.readDirectoryAsync(root); } catch { continue; }
    for (let i = 0; i < children.length; i += 8) {
      await Promise.all(children.slice(i, i + 8).map(async child => {
        const path = child.startsWith('file://') || child.startsWith('content://') ? child : root + child;
        const file = await inspectFile(path);
        if (file === 'directory') directories.push(path);
        else if (file) files.push(file);
      }));
    }
  }
  return files;
}

export function formatCacheSize(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(0, bytes / 1024).toFixed(1)} KB`;
}

export async function getCacheSizeBytes() {
  if (!FileSystem.cacheDirectory) return 0;
  // The cache screen and its clear action are specifically about rendered
  // comic pages. Keep metadata, source archives, and persistent covers out of
  // this number so clearing page cache does not appear to leave a stale value.
  const files = await listPageCacheFiles();
  return files.reduce((sum, file) => sum + file.size, 0);
}

export async function getPageCacheSizeBytes() {
  return getCacheSizeBytes();
}

export async function getSourceCacheSizeBytes() {
  if (!FileSystem.cacheDirectory) return 0;
  const files = await listFiles(`${FileSystem.cacheDirectory}remote-books/`);
  return files.reduce((sum, file) => sum + file.size, 0);
}

export async function getSourceCacheLimitMb() {
  const settings = await readSettings();
  return Math.max(128, Math.min(8192, Math.round(settings.sourceCacheLimitMb ?? DEFAULT_SOURCE_LIMIT_MB)));
}

export async function getThumbnailCacheLimitMb() {
  const settings = await readSettings();
  return Math.max(32, Math.min(2048, Math.round(settings.thumbnailCacheLimitMb ?? DEFAULT_THUMBNAIL_LIMIT_MB)));
}

export async function setThumbnailCacheLimitMb(value: number) {
  const thumbnailCacheLimitMb = Math.max(32, Math.min(2048, Math.round(value)));
  const settings = await readSettings();
  await writeSettings({ ...settings, thumbnailCacheLimitMb });
  await trimThumbnailCacheToLimit(thumbnailCacheLimitMb);
  return thumbnailCacheLimitMb;
}

export async function trimThumbnailCacheToLimit(limitMb?: number) {
  return maintain(async () => {
    if (!FileSystem.cacheDirectory) return;
    const limit = (limitMb ?? await getThumbnailCacheLimitMb()) * 1024 ** 2;
    const files = await listThumbnailCacheFiles();
    for (const file of selectLruFilesToTrim(files.map(file => ({ ...file, protected: isCacheLeased(file.uri) })), limit)) {
      if (isCacheLeased(file.uri)) continue;
      try { await FileSystem.deleteAsync(file.uri, { idempotent: true }); } catch { /* Ignore active thumbnail. */ }
    }
  });
}

export async function clearThumbnailCache() {
  return maintain(async () => {
    if (!FileSystem.cacheDirectory) return;
    const files = await listThumbnailCacheFiles();
    if (files.some(file => isCacheLeased(file.uri))) throw new Error('缩略图仍在使用，请退出阅读后再清理');
    for (const file of files) {
      if (isCacheLeased(file.uri)) throw new Error('缩略图仍在使用，请退出阅读后再清理');
      await FileSystem.deleteAsync(file.uri, { idempotent: true });
    }
  });
}

export async function setSourceCacheLimitMb(value: number) {
  const sourceCacheLimitMb = Math.max(128, Math.min(8192, Math.round(value)));
  const settings = await readSettings();
  await writeSettings({ ...settings, sourceCacheLimitMb });
  await trimSourceCacheToLimit(sourceCacheLimitMb);
  return sourceCacheLimitMb;
}

export async function trimSourceCacheToLimit(limitMb?: number) {
  return maintain(async () => {
    if (!FileSystem.cacheDirectory) return;
    const limit = (limitMb ?? await getSourceCacheLimitMb()) * 1024 ** 2;
    const files = await listFiles(FileSystem.cacheDirectory + 'remote-books/');
    for (const file of selectLruFilesToTrim(files.map(file => ({ ...file, protected: isCacheLeased(file.uri) })), limit)) {
      if (isCacheLeased(file.uri)) continue;
      try { await FileSystem.deleteAsync(file.uri, { idempotent: true }); } catch { /* Ignore a file that is currently in use. */ }
    }
  });
}

export async function getCacheBreakdown() {
  if (!FileSystem.cacheDirectory) return { page: 0, thumbnail: 0, source: 0, session: 0, cover: 0, other: 0, total: 0 };
  const root = FileSystem.cacheDirectory;
  const files = await listFiles(root);
  let page = 0;
  let thumbnail = 0;
  let source = 0;
  let session = 0;
  let cover = 0;
  let other = 0;
  for (const file of files) {
    const relative = file.uri.startsWith(root) ? file.uri.slice(root.length) : file.uri;
    const top = relative.split('/').filter(Boolean)[0] ?? '';
    if (top === 'remote-books') source += file.size;
    else if (THUMBNAIL_CACHE_ROOTS.includes(top)) thumbnail += file.size;
    else if (top === 'epub-archives') session += file.size;
    else if (PAGE_CACHE_ROOTS.includes(top)) {
      if (file.uri.includes('/cover-')) cover += file.size;
      else page += file.size;
    } else other += file.size;
  }
  return { page, thumbnail, source, session, cover, other, total: page + thumbnail + source + session + cover + other };
}

export async function getPageCacheLimitMb() {
  const settings = await readSettings();
  return Math.max(16, Math.min(4096, Math.round(settings.pageCacheLimitMb ?? DEFAULT_PAGE_LIMIT_MB)));
}

export async function setPageCacheLimitMb(value: number) {
  const pageCacheLimitMb = Math.max(16, Math.min(4096, Math.round(value)));
  const settings = await readSettings();
  await writeSettings({ ...settings, pageCacheLimitMb });
  await trimCacheToLimit(pageCacheLimitMb);
  return pageCacheLimitMb;
}

export function trimCacheToLimit(limitMb?: number) {
  return trimPages(true, limitMb);
}

function trimPages(rebuild: boolean, limitMb?: number) {
  return maintain(async () => {
    if (pageWriters || !FileSystem.cacheDirectory) return;
    const limit = (limitMb ?? await getPageCacheLimitMb()) * 1024 ** 2;
    const changes = [...touchedPages];
    if (rebuild || !pageIndex) {
      const files = await listPageCacheFiles();
      for (const file of files) {
        file.modified = Math.max(file.modified, pageIndex?.get(file.uri)?.modified ?? 0);
      }
      pageIndex = new Map(files.map(file => [file.uri, file]));
    }
    const index = pageIndex;
    for (const [uri, time] of changes) {
      const file = await inspectFile(uri);
      if (file && file !== 'directory') index.set(uri, { ...file, modified: time });
      else index.delete(uri);
      if (touchedPages.get(uri) === time) touchedPages.delete(uri);
    }
    const files = [...index.values()].map(file => ({ ...file, protected: isCacheLeased(file.uri) }));
    for (const file of selectLruFilesToTrim(files, limit)) {
      if (pageWriters) return;
      if (isCacheLeased(file.uri) || touchedPages.has(file.uri)) continue;
      try {
        await FileSystem.deleteAsync(file.uri, { idempotent: true });
        index.delete(file.uri);
      } catch { /* Retry on the next maintenance pass. */ }
    }
  });
}

export async function clearPageCache() {
  return maintain(async () => {
    if (!FileSystem.cacheDirectory) return;
    const files = await listPageCacheFiles();
    if (pageWriters || files.some(file => isCacheLeased(file.uri))) throw new Error('页面仍在使用，请退出阅读后再清理');
    pageIndex = undefined;
    touchedPages.clear();
    for (const file of files) {
      if (pageWriters || isCacheLeased(file.uri)) throw new Error('页面仍在使用，请退出阅读后再清理');
      await FileSystem.deleteAsync(file.uri, { idempotent: true });
    }
  });
}

export async function clearSourceCache() {
  return maintain(async () => {
    if (!FileSystem.cacheDirectory) return;
    const files = await listFiles(`${FileSystem.cacheDirectory}remote-books/`);
    if (files.some(file => isCacheLeased(file.uri))) throw new Error('源文件仍在使用，请退出阅读或等待下载结束后再清理');
    for (const file of files) {
      if (isCacheLeased(file.uri)) throw new Error('源文件仍在使用，请退出阅读或等待下载结束后再清理');
      await FileSystem.deleteAsync(file.uri, { idempotent: true });
    }
  });
}

export async function clearSessionCache() {
  return maintain(async () => {
    if (!FileSystem.cacheDirectory) return;
    if (pageWriters || hasCacheLeaseUnder(FileSystem.cacheDirectory)) throw new Error('阅读会话仍在使用，请退出阅读后再清理');
    await FileSystem.deleteAsync(`${FileSystem.cacheDirectory}epub-archives/`, { idempotent: true });
  });
}

/** Remove session artifacts left by older builds or a forced process stop. */
export async function cleanupStaleSessionCache() {
  if (!FileSystem.cacheDirectory) return;
  const archiveRoot = `${FileSystem.cacheDirectory}epub-archives/`;
  const pageRoot = `${FileSystem.cacheDirectory}epub-pages/`;
  const cleanupChildren = async (root: string, predicate: (name: string) => boolean) => {
    let children: string[];
    try { children = await FileSystem.readDirectoryAsync(root); } catch { return; }
    await Promise.all(children.filter(predicate).map(child => FileSystem.deleteAsync(`${root}${child}`, { idempotent: true }).catch(() => undefined)));
  };
  await cleanupChildren(archiveRoot, child => child.startsWith('archive-') || child.startsWith('reader-') || child.startsWith('prefetch-'));
  await cleanupChildren(pageRoot, child => child.startsWith('reader-') || child.startsWith('prefetch-'));
}

/** Backwards-compatible alias for the old page-cache action. */
export async function clearAppCache() {
  return clearPageCache();
}

async function listThumbnailCacheFiles() {
  if (!FileSystem.cacheDirectory) return [] as CacheFile[];
  const files: CacheFile[] = [];
  for (const root of THUMBNAIL_CACHE_ROOTS) files.push(...await listFiles(`${FileSystem.cacheDirectory}${root}/`));
  return files;
}

async function listPageCacheFiles() {
  if (!FileSystem.cacheDirectory) return [] as CacheFile[];
  const files: CacheFile[] = [];
  for (const root of PAGE_CACHE_ROOTS) files.push(...await listFiles(FileSystem.cacheDirectory + root + '/'));
  return files.filter(file => !file.uri.includes('/cover-'));
}
