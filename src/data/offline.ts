import * as fs from 'expo-file-system';
import type { StoredChapter } from '../domain/models';
import { getRemoteSource } from '../platform/nativeContracts';
import { acquireCacheLease, isCacheLeased } from './cache-leases';

const root = () => fs.documentDirectory + 'offline-books/';
const managed = /^\d+_\d+_\d+_-?\d+\.(pdf|epub|mobi)(\.part)?$/;
export function offlineName(chapter: StoredChapter) {
  return [chapter.sourceId, chapter.id, chapter.remoteSize ?? 0, chapter.remoteModifiedAt ?? 0].join('_') + '.' + chapter.format;
}

async function bytes(uri: string) {
  const info = await fs.getInfoAsync(uri, { size: true });
  return info.exists ? info.size : 0;
}

export async function acquireOffline(chapter: StoredChapter) {
  const localUri = root() + offlineName(chapter);
  const release = acquireCacheLease(localUri);
  try {
    const fileSize = await bytes(localUri);
    if (fileSize > 0 && (!chapter.remoteSize || fileSize === chapter.remoteSize)) {
      return { chapter: { ...chapter, localUri, fileSize }, release };
    }
    release();
  } catch { release(); }
  return undefined;
}

type Task = { chapter: StoredChapter; job: string; paused: boolean };
const pending = new Map<string, Task>();
const listeners = new Set<() => void>();
let active: Task | undefined;
let sequence = 0;
export function watchDownloads(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function notify() { listeners.forEach(fn => fn()); }
export function queued(chapter: StoredChapter) { return pending.has(offlineName(chapter)); }
export function pauseDownloads(chapters: StoredChapter[]) {
  for (const chapter of chapters) {
    const name = offlineName(chapter);
    const task = pending.get(name);
    if (!task) continue;
    task.paused = true;
    if (task === active) getRemoteSource()?.cancelOffline?.(task.job);
    else pending.delete(name);
  }
  notify();
}

async function transfer(task: Task) {
  const { chapter, job } = task;
  const name = offlineName(chapter);
  const size = await bytes(root() + name);
  if (size > 0 && (!chapter.remoteSize || chapter.remoteSize === size)) return;
  const { getLibraryDatabase } = require('./database') as typeof import('./database');
  const db = await getLibraryDatabase();
  const source = await db.getFirstAsync<{type: string; endpoint: string}>(
    'SELECT type, endpoint FROM sources WHERE id = ?', chapter.sourceId!);
  if (task.paused) return;
  const native = getRemoteSource();
  if (!native?.saveOffline) throw new Error('请安装支持离线下载的 Android 版本');
  if (!source || !['ftp', 'smb', 'webdav'].includes(source.type)) throw new Error('远程来源不存在');
  await native.saveOffline(job, source.type, source.endpoint, chapter.remotePath!, name, chapter.remoteSize ?? 0);
}

// One transfer at a time, independent of screen lifetime. Stop the batch on network failure.
export async function downloadChapters(chapters: StoredChapter[]) {
  const tasks: Task[] = [];
  for (const chapter of chapters) {
    if (!chapter.remotePath || !chapter.sourceId || queued(chapter)) continue;
    const task = { chapter, job: String(++sequence), paused: false };
    tasks.push(task);
    pending.set(offlineName(chapter), task);
  }
  if (!tasks.length) return;
  notify();
  const run = tail.then(async () => {
    try {
      for (const task of tasks) {
        if (task.paused) continue;
        active = task;
        notify();
        try { await transfer(task); }
        catch (error) { if (!task.paused) throw error; }
        finally {
          active = undefined;
          pending.delete(offlineName(task.chapter));
          notify();
        }
      }
    } finally {
      for (const task of tasks) {
        const name = offlineName(task.chapter);
        if (pending.get(name) === task) pending.delete(name);
      }
      notify();
    }
  });
  tail = run.catch(() => undefined);
  return run;
}
let tail = Promise.resolve();

export async function offlineFiles() {
  const result = new Map<string, number>();
  if (!fs.documentDirectory || !(await fs.getInfoAsync(root())).exists) return result;
  const names = (await fs.readDirectoryAsync(root())).filter(name => managed.test(name));
  for (let i = 0; i < names.length; i += 24) {
    await Promise.all(names.slice(i, i + 24).map(async name => {
      const size = await bytes(root() + name);
      if (size > 0) result.set(name, size);
    }));
  }
  return result;
}

export async function deleteOffline(chapters?: StoredChapter[]) {
  const files = await offlineFiles();
  const targets = chapters && new Set(chapters.map(offlineName));
  for (const name of files.keys()) {
    const final = name.replace(/\.part$/, '');
    if (targets && !targets.has(final)) continue;
    if (pending.has(final) || isCacheLeased(root() + final)) continue;
    await fs.deleteAsync(root() + name, { idempotent: true });
  }
  notify();
}

export async function deleteOfflineForSource(sourceId: number) {
  const files = await offlineFiles();
  const prefix = `${sourceId}_`;
  for (const name of files.keys()) {
    if (!name.startsWith(prefix)) continue;
    const final = name.replace(/\.part$/, '');
    if (pending.has(final) || isCacheLeased(root() + final)) continue;
    await fs.deleteAsync(root() + name, { idempotent: true });
  }
  notify();
}

export async function pruneOfflineForSource(sourceId: number, validNames: Set<string>) {
  const files = await offlineFiles();
  const prefix = `${sourceId}_`;
  let deleted = false;
  for (const name of files.keys()) {
    if (!name.startsWith(prefix)) continue;
    const final = name.replace(/\.part$/, '');
    if (validNames.has(final) || pending.has(final) || isCacheLeased(root() + final)) continue;
    await fs.deleteAsync(root() + name, { idempotent: true });
    deleted = true;
  }
  if (deleted) notify();
}
