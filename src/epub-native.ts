import * as FileSystem from 'expo-file-system';
import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { Platform } from 'react-native';
import { withPageCacheWrite } from './cache';
import { isSmbEpub } from './data/smb-reading';
import { getRemoteSource, getSafScanner } from './platform/nativeContracts';

export type ScannedEpub = {
  fingerprint?: string;
  title: string;
  author: string;
  direction: 'ltr' | 'rtl';
  pages: { index: number; imageUri: string }[];
};

type ScanCacheEntry = { fingerprint: string; value: Promise<ScannedEpub> };
const scanCache = new Map<string, ScanCacheEntry>();
const fingerprintCache = new Map<string, { value: string; checkedAt: number }>();
const MAX_SCAN_CACHE_ENTRIES = 256;
const ENTRY_PREFIX = 'epub-entry://';
type PendingPage = { fingerprint: string; queueKey: string; sourceUri: string; entry: string; sessionId: string; targetUri: string; fileName: string; resolve: (value: string) => void; reject: (reason: unknown) => void };
const pendingPages = new Map<string, PendingPage>();
const pendingScheduled = new Set<string>();
const activePages = new Map<string, Promise<string>>();

const archiveSessions = new Map<string, Promise<string>>();
const sessionArchiveKeys = new Map<string, string>();
const archiveRefs = new Map<string, number>();
const cancelledSessions = new Set<string>();
const runningBatches = new Map<string, Set<Promise<void>>>();

export function clearEpubMetadataCache() {
  jsArchive = undefined;
  scanCache.clear();
  fingerprintCache.clear();
}

export async function scanEpub(sourceUri: string): Promise<ScannedEpub> {
  const fingerprint = await sourceFingerprint(sourceUri, true);
  const cached = scanCache.get(sourceUri);
  if (cached?.fingerprint === fingerprint) {
    scanCache.delete(sourceUri);
    scanCache.set(sourceUri, cached);
    return cached.value;
  }
  const value = loadEpubIndex(sourceUri, fingerprint);
  scanCache.set(sourceUri, { fingerprint, value });
  while (scanCache.size > MAX_SCAN_CACHE_ENTRIES) scanCache.delete(scanCache.keys().next().value as string);
  try {
    return await value;
  } catch (error) {
    const current = scanCache.get(sourceUri);
    if (current?.value === value) scanCache.delete(sourceUri);
    throw error;
  }
}

// Page tables are small, versioned metadata. Keep them outside the rendered
// page budget, and never persist an index when the provider has no timestamp.
async function loadEpubIndex(sourceUri: string, fingerprint: string): Promise<ScannedEpub> {
  const root = FileSystem.cacheDirectory;
  const version = sourceUri.startsWith('smb-epub://') ? sourceUri.match(/[?&]version=(\d+)%3A([1-9]\d*)$/i) : undefined;
  const persistent = Platform.OS === 'android' && root && (version || /^[1-9]\d*(?:\.\d+)?:\d+$/.test(fingerprint));
  const directory = root + 'epub-index/';
  const path = directory + stableKey(sourceUri) + '.json';
  if (persistent) {
    try {
      const saved = JSON.parse(await FileSystem.readAsStringAsync(path));
      if (saved.source === sourceUri && saved.fingerprint === fingerprint && typeof saved.title === 'string'
        && typeof saved.author === 'string' && ['rtl', 'ltr'].includes(saved.direction)
        && Array.isArray(saved.pages) && saved.pages.length
        && saved.pages.every((entry: unknown) => typeof entry === 'string' && entry.startsWith(ENTRY_PREFIX))) {
        const { title, author, direction } = saved;
        return { fingerprint, title, author, direction, pages: saved.pages.map((imageUri: string, index: number) => ({ imageUri, index })) };
      }
    } catch { /* A missing or incomplete index is rebuilt from the source. */ }
  }
  const scan = await scanEpubSource(sourceUri, fingerprint);
  if (persistent && scan.pages.length) {
    const data = JSON.stringify({ source: sourceUri, fingerprint, title: scan.title, author: scan.author,
      direction: scan.direction, pages: scan.pages.map(page => page.imageUri) });
    if (data.length <= 512 * 1024) void saveEpubIndex(directory, path, data).catch(() => undefined);
  }
  return { ...scan, fingerprint };
}

let indexWrites = Promise.resolve();
function saveEpubIndex(directory: string, path: string, data: string) {
  const task = indexWrites.then(async () => {
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    await FileSystem.writeAsStringAsync(path, data);
    const files = (await FileSystem.readDirectoryAsync(directory)).filter(name => /^book-[a-f0-9]+\.json$/.test(name));
    if (files.length <= MAX_SCAN_CACHE_ENTRIES) return;
    const candidates = await Promise.all(files.filter(name => directory + name !== path).map(async name => {
      const info = await FileSystem.getInfoAsync(directory + name);
      return { name, time: info.exists ? info.modificationTime : 0 };
    }));
    candidates.sort((a, b) => a.time - b.time);
    for (const file of candidates.slice(0, files.length - MAX_SCAN_CACHE_ENTRIES))
      await FileSystem.deleteAsync(directory + file.name, { idempotent: true });
  });
  indexWrites = task.catch(() => undefined);
  return task;
}

async function sourceFingerprint(sourceUri: string, refresh = false) {
  if (isSmbEpub(sourceUri)) return sourceUri;
  const cached = fingerprintCache.get(sourceUri);
  if (!refresh && cached && Date.now() - cached.checkedAt < 2000) return cached.value;
  // An unversioned provider must not reuse pages from an earlier open.
  const unknown = 'volatile-' + Date.now() + '-' + Math.random();
  let value = unknown;
  try {
    const scanner = getSafScanner();
    if (sourceUri.startsWith('content://') && scanner?.epubVersion) {
      value = await scanner.epubVersion(sourceUri) || unknown;
    } else {
      const info = await FileSystem.getInfoAsync(sourceUri, { size: true });
      if (info.exists && info.modificationTime) value = info.modificationTime + ':' + info.size;
    }
  } catch { /* The scanner can still read providers without stat support. */ }
  fingerprintCache.set(sourceUri, { value, checkedAt: Date.now() });
  while (fingerprintCache.size > MAX_SCAN_CACHE_ENTRIES) fingerprintCache.delete(fingerprintCache.keys().next().value as string);
  return value;
}

async function extractEpubPageInternal(sourceUri: string, entry: string, sessionId: string, version?: string) {
  if (cancelledSessions.has(sessionId)) return Promise.reject(new Error('Reader session closed'));
  const cacheRoot = FileSystem.cacheDirectory;
  if (!cacheRoot) throw new Error('应用缓存目录不可用');
  const fingerprint = version ?? await sourceFingerprint(sourceUri);
  if (cancelledSessions.has(sessionId)) throw new Error('Reader session closed');
  const targetUri = pageTargetUri(cacheRoot, sourceUri, entry, sessionId, fingerprint);
  const active = activePages.get(targetUri);
  if (active) {
    try { return await active; } catch (error) {
      if (cancelledSessions.has(sessionId) || !(error instanceof Error) || error.message !== 'Reader session closed') throw error;
      return extractEpubPage(sourceUri, entry, sessionId, fingerprint);
    }
  }
  const queueKey = fingerprint + '\n' + sourceUri + '\n' + sessionId;
  const promise = new Promise<string>((resolve, reject) => {
    pendingPages.set(targetUri, { fingerprint, queueKey, sourceUri, entry, sessionId, targetUri, fileName: targetUri.split('/').pop()!, resolve, reject });
    if (!pendingScheduled.has(queueKey)) {
      pendingScheduled.add(queueKey);
      const schedule = typeof queueMicrotask === 'function' ? queueMicrotask : (fn: () => void) => { void Promise.resolve().then(fn); };
      schedule(() => {
        if (!pendingScheduled.delete(queueKey)) return;
        const batches = runningBatches.get(sessionId) ?? new Set<Promise<void>>();
        runningBatches.set(sessionId, batches);
        const batch = flushPageQueue(queueKey).finally(() => {
          batches.delete(batch);
          if (!batches.size && runningBatches.get(sessionId) === batches) runningBatches.delete(sessionId);
        });
        batches.add(batch);
      });
    }
  });
  const task = promise.finally(() => { if (activePages.get(targetUri) === task) activePages.delete(targetUri); });
  activePages.set(targetUri, task);
  return task;
}

function pageTargetUri(cacheRoot: string, sourceUri: string, entry: string, sessionId: string, fingerprint: string) {
  const key = stableKey(sourceUri + '\n' + fingerprint + '\n' + entry);
  const extension = entry.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'img';
  // Cover extraction remains series-scoped. Reader and prefetch sessions use
  // a stable book/fingerprint directory so pages survive session handoff and
  // can be reused after reopening the same unchanged EPUB.
  const scope = sessionId.startsWith('cover-')
    ? sessionId
    : 'book-' + stableKey(sourceUri + '\n' + fingerprint);
  return cacheRoot + 'epub-pages/' + scope + '/' + key + '.' + extension;
}

async function flushPageQueue(queueKey: string) {
  const requests = [...pendingPages.entries()].filter(([, request]) => request.queueKey === queueKey).map(([targetUri, request]) => { pendingPages.delete(targetUri); return request; });
  if (!requests.length) return;
  try {
    const sessionId = requests[0]!.sessionId;
    if (cancelledSessions.has(sessionId)) throw new Error('Reader session closed');
    const cacheRoot = FileSystem.cacheDirectory;
    if (!cacheRoot) throw new Error('cache directory unavailable');
    const firstTarget = requests[0]!.targetUri;
    const targetDir = firstTarget.slice(0, firstTarget.lastIndexOf('/') + 1);
    const missing: PendingPage[] = [];
    await Promise.all(requests.map(async request => {
      const info = await FileSystem.getInfoAsync(request.targetUri, { size: true });
      if (cancelledSessions.has(sessionId)) throw new Error('Reader session closed');
      if (info.exists && info.size > 0) request.resolve(request.targetUri);
      else missing.push(request);
    }));
    let verifiedByNative = false;
    if (missing.length) {
      if (cancelledSessions.has(sessionId)) throw new Error('Reader session closed');
      await FileSystem.makeDirectoryAsync(targetDir, { intermediates: true });
      const scanner = getSafScanner();
      const remote = isSmbEpub(missing[0]!.sourceUri) ? getRemoteSource() : undefined;
      if (isSmbEpub(missing[0]!.sourceUri) && remote?.extractSmbPages) {
        await remote.extractSmbPages(missing[0]!.sourceUri, missing.map(item => item.entry), targetDir, missing.map(item => item.fileName));
        verifiedByNative = true;
      } else if (Platform.OS === 'android' && scanner?.prepareEpubSession && scanner?.extractEpubEntriesFromSession && (sessionId.startsWith('reader-') || sessionId.startsWith('prefetch-'))) {
        const archiveKey = 'archive-' + stableKey(missing[0]!.sourceUri + '\n' + missing[0]!.fingerprint);
        let archive = archiveSessions.get(archiveKey);
        if (!archive) {
          const pendingArchive = Promise.resolve(scanner.prepareEpubSession(missing[0]!.sourceUri, archiveKey));
          archive = pendingArchive.catch(error => {
            if (archiveSessions.get(archiveKey) === archive) archiveSessions.delete(archiveKey);
            throw error;
          });
          archiveSessions.set(archiveKey, archive);
        }
        if (!sessionArchiveKeys.has(sessionId)) {
          sessionArchiveKeys.set(sessionId, archiveKey);
          archiveRefs.set(archiveKey, (archiveRefs.get(archiveKey) ?? 0) + 1);
        }
        await scanner.extractEpubEntriesFromSession(await archive, missing.map(item => item.entry), targetDir, missing.map(item => item.fileName));
        verifiedByNative = true;
      } else if (Platform.OS === 'android' && scanner?.extractEpubEntries) {
        await scanner.extractEpubEntries(missing[0]!.sourceUri, missing.map(item => item.entry), targetDir, missing.map(item => item.fileName));
        verifiedByNative = true;
      } else if (Platform.OS === 'android' && scanner?.extractEpubEntry) {
        for (const item of missing) {
          const base64 = await scanner.extractEpubEntry(item.sourceUri, item.entry);
          await FileSystem.writeAsStringAsync(item.targetUri, base64, { encoding: FileSystem.EncodingType.Base64 });
        }
      } else {
        await extractEpubEntriesWithJsZip(missing[0]!.sourceUri, missing[0]!.fingerprint, missing.map(item => item.entry), missing.map(item => item.targetUri));
      }
    }
    if (cancelledSessions.has(sessionId)) {
      throw new Error('Reader session closed');
    }
    for (const request of missing) {
      if (!verifiedByNative) {
        const info = await FileSystem.getInfoAsync(request.targetUri, { size: true });
        if (!info.exists || !info.size) throw new Error('EPUB page extraction failed');
      }
      request.resolve(request.targetUri);
    }
  } catch (error) {
    requests.forEach(request => request.reject(error));
  }
}
export async function clearEpubSession(sessionId: string) {
  cancelledSessions.add(sessionId);
  // Closed IDs only guard late callers. Active batches are drained below.
  if (cancelledSessions.size > 256) cancelledSessions.delete(cancelledSessions.values().next().value as string);

  const sessionError = new Error('Reader session closed');
  for (const queueKey of [...pendingScheduled]) {
    if (!queueKey.endsWith('\n' + sessionId)) continue;
    pendingScheduled.delete(queueKey);
  }
  for (const [targetUri, request] of pendingPages) {
    if (request.sessionId !== sessionId) continue;
    pendingPages.delete(targetUri);
    request.reject(sessionError);
  }
  // Wait before releasing an archive still used by prepare/extract.
  await Promise.allSettled([...(runningBatches.get(sessionId) ?? [])]);
  const archiveKey = sessionArchiveKeys.get(sessionId);
  sessionArchiveKeys.delete(sessionId);
  const scanner = getSafScanner();
  if (archiveKey) {
    const nextRefs = (archiveRefs.get(archiveKey) ?? 1) - 1;
    if (nextRefs <= 0) {
      archiveRefs.delete(archiveKey);
      archiveSessions.delete(archiveKey);
      if (Platform.OS === 'android' && scanner?.releaseEpubSession) await scanner.releaseEpubSession(archiveKey).catch(() => undefined);
    } else archiveRefs.set(archiveKey, nextRefs);
  }
}

export function isEpubEntryUri(value: string) {
  return value.startsWith(ENTRY_PREFIX);
}

export function epubEntryFromUri(value: string) {
  return decodeURIComponent(value.slice(ENTRY_PREFIX.length));
}

async function scanEpubSource(sourceUri: string, fingerprint: string): Promise<ScannedEpub> {
  const scanner = getSafScanner();
  const remote = isSmbEpub(sourceUri) ? getRemoteSource() : undefined;
  if (isSmbEpub(sourceUri) || (Platform.OS === 'android' && scanner?.scanEpub)) {
    const result = isSmbEpub(sourceUri) ? await remote!.readSmbEpub!(sourceUri) : await scanner!.scanEpub!(sourceUri);
    const pages = Array.isArray(result.pages) ? result.pages : [];
    return {
      title: String(result.title ?? ''),
      author: String(result.author ?? ''),
      direction: result.direction === 'rtl' ? 'rtl' : 'ltr',
      pages: pages.map((entry: string, index: number) => ({ index, imageUri: ENTRY_PREFIX + encodeURIComponent(entry) })),
    };
  }
  return scanEpubWithJsZip(sourceUri, fingerprint);
}

// JSZip retains the source bytes. Share just the latest archive, never all
// books in the metadata cache, and drop failed reads so retries can recover.
let jsArchive: { uri: string; version: string; zip: Promise<JSZip> } | undefined;
function openJsArchive(uri: string, version: string) {
  if (jsArchive?.uri === uri && jsArchive.version === version) return jsArchive.zip;
  const zip = FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 })
    .then(data => JSZip.loadAsync(data, { base64: true }));
  jsArchive = { uri, version, zip };
  void zip.catch(() => { if (jsArchive?.zip === zip) jsArchive = undefined; });
  return zip;
}

async function scanEpubWithJsZip(sourceUri: string, fingerprint: string): Promise<ScannedEpub> {
  const zip = await openJsArchive(sourceUri, fingerprint);
  const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true });
  const containerText = await zip.file('META-INF/container.xml')?.async('text');
  if (!containerText) throw new Error('EPUB 缺少 container.xml');
  const rootfiles = parser.parse(containerText)?.container?.rootfiles?.rootfile;
  const packagePath = normalizePath((Array.isArray(rootfiles) ? rootfiles[0] : rootfiles)?.['@_full-path'] ?? '');
  const packageText = await zip.file(packagePath)?.async('text');
  if (!packageText) throw new Error('EPUB 缺少 OPF 文件');
  const opf = parser.parse(packageText)?.package;
  const items = asArray<any>(opf?.manifest?.item); const refs = asArray<any>(opf?.spine?.itemref);
  const manifest = new Map(items.map(item => [item['@_id'], item['@_href']]));
  const basePath = packagePath.includes('/') ? packagePath.slice(0, packagePath.lastIndexOf('/') + 1) : '';
  const pages: { index: number; imageUri: string }[] = [];
  for (const ref of refs) {
    const href = manifest.get(ref?.['@_idref']); if (!href) continue;
    const chapterPath = normalizePath(basePath + href);
    const chapter = await zip.file(chapterPath)?.async('text'); if (!chapter) continue;
    const chapterDir = chapterPath.includes('/') ? chapterPath.slice(0, chapterPath.lastIndexOf('/') + 1) : '';
    for (const match of chapter.matchAll(/<(?:img|image)[^>]+(?:src|href)=[\"']([^\"']+)[\"']/gi)) {
      const source = match[1];
      if (!source) continue;
      const imagePath = normalizePath(chapterDir + decodeURIComponent(source.split('#')[0]!));
      if (zip.file(imagePath)) pages.push({ index: pages.length, imageUri: ENTRY_PREFIX + encodeURIComponent(imagePath) });
    }
  }
  if (!pages.length) throw new Error('EPUB 中没有找到漫画页面');
  const metadata = opf?.metadata ?? {};
  const creators = asArray<any>(metadata.creator).map(item => textValue(item)).filter(Boolean);
  const writingMode = String(asArray<any>(metadata.meta).find(meta => meta?.['@_name'] === 'primary-writing-mode')?.['@_content'] ?? '');
  return { title: textValue(metadata.title), author: [...new Set(creators)].join('、'), direction: writingMode.endsWith('-rl') ? 'rtl' : 'ltr', pages };
}

async function extractEpubEntriesWithJsZip(sourceUri: string, fingerprint: string, entries: string[], targetUris: string[]) {
  const zip = await openJsArchive(sourceUri, fingerprint);
  for (let index = 0; index < entries.length; index++) {
    const page = zip.file(entries[index]!);
    if (!page) throw new Error('EPUB page missing');
    await FileSystem.writeAsStringAsync(targetUris[index]!, await page.async('base64'), { encoding: FileSystem.EncodingType.Base64 });
  }
}

function asArray<T>(value: T | T[] | undefined): T[] { return value === undefined ? [] : Array.isArray(value) ? value : [value]; }
function textValue(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first === 'string') return first.trim();
  if (first && typeof first === 'object' && '#text' in first) return String((first as any)['#text']).trim();
  return '';
}

function stableKey(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `book-${(hash >>> 0).toString(16)}`;
}

export function normalizePath(path: string) {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

export function extractEpubPage(sourceUri: string, entry: string, sessionId: string, version?: string): Promise<string> {
  return withPageCacheWrite(() => extractEpubPageInternal(sourceUri, entry, sessionId, version));
}
