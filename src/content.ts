import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import type { StoredBook } from './library';
import { epubEntryFromUri, extractEpubPage, isEpubEntryUri, scanEpub } from './epub-native';
import { withPageCacheWrite } from './cache';
import { getDocumentReader } from './platform/nativeContracts';

export type EpubComicPage = { fingerprint?: string; index: number; imageUri: string };
export type EpubComic = { title: string; author: string; direction: 'ltr' | 'rtl'; pages: EpubComicPage[] };

type MobiSession = { sourceUri: string; bytes?: Uint8Array; records: number[]; fingerprint: string; native: boolean };
const mobiSessions = new Map<string, MobiSession>();
const MOBI_ENTRY_PREFIX = 'mobi-entry://';
const PDF_ENTRY_PREFIX = 'pdf-entry://';

export async function loadEpubComic(book: StoredBook): Promise<EpubComic> {
  // Metadata caching and source invalidation are centralized in scanEpub.
  // Do not retain a second module-level Promise cache here: it could outlive
  // a replaced source archive and reintroduce stale page tables.
  return parseEpubComic(book);
}

export async function loadEpubPage(book: StoredBook, page: EpubComicPage, sessionId?: string) {
  if (book.format === 'pdf') return loadPdfPage(book, page, 1200);
  if (book.format === 'mobi') return loadMobiPage(book, page, sessionId || 'default');
  if (!isEpubEntryUri(page.imageUri)) return page.imageUri;
  // The scanned comic is shared by readers. Keep its entry URI immutable;
  // resolved files are session-scoped and must not leak after cleanup.
  return extractEpubPage(book.localUri, epubEntryFromUri(page.imageUri), sessionId || 'default', page.fingerprint);
}

export async function loadPdfComic(book: StoredBook): Promise<EpubComic> {
  const pageCount = await getPdfPageCount(book.localUri);
  if (pageCount <= 0) throw new Error('PDF 没有可读取的页面');
  return {
    title: book.title,
    author: book.author,
    direction: 'ltr',
    pages: Array.from({ length: pageCount }, (_, index) => ({ index, imageUri: PDF_ENTRY_PREFIX + index })),
  };
}

export async function loadPdfPage(book: StoredBook, page: EpubComicPage, targetWidth: number) {
  const index = Number(page.imageUri.slice(PDF_ENTRY_PREFIX.length));
  if (!Number.isFinite(index)) throw new Error('PDF 页面索引无效');
  return renderPdfPage(book.localUri, index, targetWidth);
}

export async function loadMobiComic(book: StoredBook, sessionId: string): Promise<EpubComic> {
  const native = getDocumentReader();
  if (Platform.OS === 'android' && native?.getInfo && native?.renderPage) {
    const result = await native.getInfo(book.localUri, 'mobi');
    const imageRecords = 'imageRecords' in result ? result.imageRecords : undefined;
    const records: number[] = Array.isArray(imageRecords) ? imageRecords.map((value: unknown) => Number(value)).filter((value: number) => Number.isFinite(value)) : [];
    if (!records.length) throw new Error('MOBI 中没有找到漫画图片');
    const fingerprint = `${book.localUri}:${records.length}:${String(result?.title ?? '')}`;
    mobiSessions.set(sessionId, { sourceUri: book.localUri, records, fingerprint, native: true });
    while (mobiSessions.size > 4) mobiSessions.delete(mobiSessions.keys().next().value as string);
    const nativeTitle = String(result?.title ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
    const title = /[A-Za-z0-9\u3400-\u9fff\u3040-\u30ff]/.test(nativeTitle) ? nativeTitle : book.title;
    return {
      title,
      author: String(result?.author || book.author || ''),
      direction: 'ltr',
      pages: records.map((record, index) => ({ index, imageUri: MOBI_ENTRY_PREFIX + record })),
    };
  }
  const bytes = await readBinary(book.localUri);
  const parsed = parseMobi(bytes);
  const fingerprint = `${bytes.length}:${bytes[0] ?? 0}:${bytes[bytes.length - 1] ?? 0}`;
  mobiSessions.set(sessionId, { sourceUri: book.localUri, bytes, records: parsed.imageRecords, fingerprint, native: false });
  while (mobiSessions.size > 4) mobiSessions.delete(mobiSessions.keys().next().value as string);
  return {
    title: parsed.title || book.title,
    author: parsed.author || book.author,
    direction: 'ltr',
    pages: parsed.imageRecords.map((record, index) => ({ index, imageUri: MOBI_ENTRY_PREFIX + record })),
  };
}

async function renderMobiPageInternal(book: StoredBook, page: EpubComicPage, sessionId: string, targetWidth = 1600) {
  let session = mobiSessions.get(sessionId);
  if (!session || session.sourceUri !== book.localUri) {
    await loadMobiComic(book, sessionId);
    session = mobiSessions.get(sessionId);
  }
  if (!session) throw new Error('MOBI 阅读会话已失效');
  const recordIndex = Number(page.imageUri.slice(MOBI_ENTRY_PREFIX.length));
  const native = getDocumentReader();
  if (session.native && Platform.OS === 'android' && native?.renderPage) {
    return String(await native.renderPage({ uri: book.localUri, format: 'mobi', pageIndex: recordIndex, targetWidth: Math.round(targetWidth), sessionId }));
  }
  if (!session.bytes) throw new Error('MOBI 阅读会话没有可用数据');
  const recordStart = readU32(session.bytes, 78 + recordIndex * 8);
  const recordEnd = recordIndex + 1 < readU16(session.bytes, 76) ? readU32(session.bytes, 78 + (recordIndex + 1) * 8) : session.bytes.length;
  if (recordStart >= recordEnd || recordEnd > session.bytes.length) throw new Error('MOBI 图片记录无效');
  const bytes = session.bytes.slice(recordStart, recordEnd);
  const extension = bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpg' : bytes[0] === 0x89 && bytes[1] === 0x50 ? 'png' : bytes[0] === 0x47 && bytes[1] === 0x49 ? 'gif' : 'jpg';
  const root = FileSystem.cacheDirectory;
  if (!root) throw new Error('应用缓存目录不可用');
  const uri = `${root}mobi-pages/${sessionId}/${session.fingerprint}-${page.index}.${extension}`;
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(`${root}mobi-pages/${sessionId}`, { intermediates: true });
    await FileSystem.writeAsStringAsync(uri, bytesToBase64(bytes), { encoding: FileSystem.EncodingType.Base64 });
  }
  return uri;
}

export function clearMobiSession(sessionId: string) {
  mobiSessions.delete(sessionId);
  const root = FileSystem.cacheDirectory;
  return root ? FileSystem.deleteAsync(`${root}mobi-pages/${sessionId}`, { idempotent: true }) : Promise.resolve();
}

export async function getPdfPageCount(uri: string) {
  const native = getDocumentReader();
  if (native?.getInfo) {
    const result = await native.getInfo(uri, 'pdf');
    return Math.max(0, Number(result?.pageCount ?? 0));
  }
  throw new Error('当前平台没有可用的 PDF 原生阅读器');
}

async function renderPdfPageInternal(uri: string, pageIndex: number, targetWidth: number) {
  const native = getDocumentReader();
  if (native?.renderPage) {
    return String(await native.renderPage({ uri, format: 'pdf', pageIndex, targetWidth: Math.round(targetWidth) }));
  }
  throw new Error('当前平台没有可用的 PDF 原生阅读器');
}

async function cropPageImageInternal(uri: string) {
  const native = getDocumentReader();
  if (Platform.OS === 'android' && native?.cropImage) {
    return String(await native.cropImage(uri));
  }
  // iOS uses the original URI until the native cropper is available; never
  // duplicate the source file or silently pretend a crop was performed.
  return uri;
}

async function parseEpubComic(book: StoredBook): Promise<EpubComic> {
  try {
    const scanned = await scanEpub(book.localUri);
    return { title: scanned.title || book.title, author: scanned.author || book.author, direction: scanned.direction, pages: scanned.pages.map(page => ({ ...page, fingerprint: scanned.fingerprint })) };
  } catch (reason) {
    throw reason instanceof Error ? reason : new Error(String(reason));
  }
}

async function readBinary(uri: string) {
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  return base64ToBytes(base64);
}

function parseMobi(bytes: Uint8Array) {
  if (bytes.length < 100) throw new Error('MOBI 文件过小');
  const recordCount = readU16(bytes, 76);
  const record0 = readU32(bytes, 78);
  const textRecordCount = readU16(bytes, record0 + 8);
  const imageRecords: number[] = [];
  for (let index = textRecordCount + 1; index < recordCount; index++) {
    const start = readU32(bytes, 78 + index * 8);
    const first = bytes[start] ?? 0;
    const second = bytes[start + 1] ?? 0;
    if ((first === 0xff && second === 0xd8) || (first === 0x89 && second === 0x50) || (first === 0x47 && second === 0x49)) imageRecords.push(index);
  }
  if (!imageRecords.length) throw new Error('MOBI 中没有找到漫画图片');
  const title = readMobiTitle(bytes, record0);
  const author = readMobiAuthor(bytes, record0);
  return { title, author, imageRecords };
}

function readMobiTitle(bytes: Uint8Array, record0: number) {
  const mobi = record0 + 16;
  if (ascii(bytes, mobi, 4) !== 'MOBI') return '';
  const offset = readU32(bytes, mobi + 84); const length = readU32(bytes, mobi + 88);
  return decodeText(bytes.slice(record0 + offset, record0 + offset + length)).replace(/\0/g, '').trim();
}

function readMobiAuthor(bytes: Uint8Array, record0: number) {
  const mobi = record0 + 16;
  if (ascii(bytes, mobi, 4) !== 'MOBI') return '';
  const headerLength = readU32(bytes, mobi + 4); const exth = mobi + headerLength;
  if (ascii(bytes, exth, 4) !== 'EXTH') return '';
  const count = readU32(bytes, exth + 8); let offset = exth + 12;
  for (let index = 0; index < count && offset + 8 <= bytes.length; index++) {
    const type = readU32(bytes, offset); const size = readU32(bytes, offset + 4);
    if (size < 8 || offset + size > bytes.length) break;
    if (type === 100) return decodeText(bytes.slice(offset + 8, offset + size)).replace(/\0/g, '').trim();
    offset += size;
  }
  return '';
}

function bytesToBase64(bytes: Uint8Array) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = ''; for (let index = 0; index < bytes.length; index += 3) { const a = bytes[index] ?? 0; const b = bytes[index + 1]; const c = bytes[index + 2]; output += alphabet[a >> 2]! + alphabet[((a & 3) << 4) | ((b ?? 0) >> 4)]! + (b === undefined ? '=' : alphabet[((b & 15) << 2) | ((c ?? 0) >> 6)]!) + (c === undefined ? '=' : alphabet[c & 63]!); }
  return output;
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

function readU16(bytes: Uint8Array, offset: number) { return (((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0)) >>> 0; }
function readU32(bytes: Uint8Array, offset: number) { return (((bytes[offset] ?? 0) << 24) | ((bytes[offset + 1] ?? 0) << 16) | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)) >>> 0; }
function decodeText(bytes: Uint8Array) { try { return new TextDecoder('utf-8').decode(bytes); } catch { return String.fromCharCode(...bytes.slice(0, 100000)); } }
function base64ToBytes(base64: string) { const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; const clean = base64.replace(/=+$/, ''); const output = new Uint8Array(Math.floor(clean.length * 3 / 4)); let buffer = 0, bits = 0, index = 0; for (const char of clean) { const value = chars.indexOf(char); if (value < 0) continue; buffer = (buffer << 6) | value; bits += 6; if (bits >= 8) { bits -= 8; output[index++] = (buffer >> bits) & 255; } } return output.slice(0, index); }

export function loadMobiPage(book: StoredBook, page: EpubComicPage, sessionId: string, targetWidth = 1600) {
  return withPageCacheWrite(() => renderMobiPageInternal(book, page, sessionId, targetWidth));
}
export function renderPdfPage(uri: string, pageIndex: number, targetWidth: number) {
  return withPageCacheWrite(() => renderPdfPageInternal(uri, pageIndex, targetWidth));
}
export function cropPageImage(uri: string) {
  return withPageCacheWrite(() => cropPageImageInternal(uri));
}
