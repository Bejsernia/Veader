import * as FileSystem from 'expo-file-system';
import { getLibraryDatabase } from './database';
import { getDocumentReader, type SliceJacketResult } from '../platform/nativeContracts';

export type JacketSlot = 'front' | 'spine' | 'back';

export type JacketCropInput = {
  sourceUri: string;
  binding: 'rtl' | 'ltr';
  rotation: 0 | 90 | 180 | 270;
  spineLeft: number;
  spineRight: number;
  cropBox?: { left: number; top: number; right: number; bottom: number };
};

export const jacketsDirectory = () => `${FileSystem.documentDirectory}covers/jackets/`;

function columnForSlot(slot: JacketSlot): 'cover_uri' | 'spine_uri' | 'back_uri' {
  if (slot === 'spine') return 'spine_uri';
  if (slot === 'back') return 'back_uri';
  return 'cover_uri';
}

function extensionForUri(uri: string) {
  const clean = uri.split('?')[0]?.split('#')[0] ?? '';
  const match = clean.match(/\.([a-zA-Z0-9]{2,5})$/);
  const ext = match?.[1]?.toLowerCase();
  if (ext === 'png' || ext === 'webp' || ext === 'jpeg' || ext === 'jpg') return ext;
  return 'jpg';
}

async function deleteManagedJacketFile(uri?: string | null) {
  if (!uri) return;
  const root = jacketsDirectory();
  if (!uri.startsWith(root)) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    /* Best-effort cleanup of replaced jacket asset. */
  }
}

async function ensureJacketsDir() {
  const dir = jacketsDirectory();
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  return dir;
}

export async function saveChapterCoverSlot(
  chapterId: number,
  slot: JacketSlot,
  sourceUri: string,
): Promise<string> {
  const dir = await ensureJacketsDir();
  const ext = extensionForUri(sourceUri);
  const targetUri = `${dir}ch-${chapterId}-${slot}-${Date.now()}.${ext}`;
  await FileSystem.copyAsync({ from: sourceUri, to: targetUri });

  const column = columnForSlot(slot);
  const db = await getLibraryDatabase();
  const previous = await db.getFirstAsync<{ uri: string | null }>(
    `SELECT ${column} AS uri FROM chapters WHERE id = ?`,
    chapterId,
  );
  await db.runAsync(`UPDATE chapters SET ${column} = ? WHERE id = ?`, targetUri, chapterId);
  if (previous?.uri && previous.uri !== targetUri) {
    await deleteManagedJacketFile(previous.uri);
  }
  return targetUri;
}

export async function clearChapterCoverSlot(chapterId: number, slot: JacketSlot): Promise<void> {
  const column = columnForSlot(slot);
  const db = await getLibraryDatabase();
  const previous = await db.getFirstAsync<{ uri: string | null }>(
    `SELECT ${column} AS uri FROM chapters WHERE id = ?`,
    chapterId,
  );
  await db.runAsync(`UPDATE chapters SET ${column} = NULL WHERE id = ?`, chapterId);
  await deleteManagedJacketFile(previous?.uri);
}

export async function applyJacketCrop(
  chapterId: number,
  input: JacketCropInput,
): Promise<SliceJacketResult> {
  const native = getDocumentReader();
  if (!native?.sliceJacket) {
    throw new Error('当前平台暂不支持原生书衣裁切，请分别导入封面、书脊和封底图片');
  }
  const outputDir = await ensureJacketsDir();
  const prefix = `ch-${chapterId}-jacket-${Date.now()}`;
  const result = await native.sliceJacket({
    sourceUri: input.sourceUri,
    outputDir,
    prefix,
    rotation: input.rotation,
    binding: input.binding,
    cropLeft: input.cropBox?.left ?? 0,
    cropTop: input.cropBox?.top ?? 0,
    cropRight: input.cropBox?.right ?? 1,
    cropBottom: input.cropBox?.bottom ?? 1,
    spineLeft: input.spineLeft,
    spineRight: input.spineRight,
  });

  const db = await getLibraryDatabase();
  const previous = await db.getFirstAsync<{
    cover_uri: string | null;
    spine_uri: string | null;
    back_uri: string | null;
  }>('SELECT cover_uri, spine_uri, back_uri FROM chapters WHERE id = ?', chapterId);

  await db.runAsync(
    'UPDATE chapters SET cover_uri = ?, spine_uri = ?, back_uri = ? WHERE id = ?',
    result.frontUri,
    result.spineUri,
    result.backUri,
    chapterId,
  );

  if (previous?.cover_uri && previous.cover_uri !== result.frontUri) {
    await deleteManagedJacketFile(previous.cover_uri);
  }
  if (previous?.spine_uri && previous.spine_uri !== result.spineUri) {
    await deleteManagedJacketFile(previous.spine_uri);
  }
  if (previous?.back_uri && previous.back_uri !== result.backUri) {
    await deleteManagedJacketFile(previous.back_uri);
  }

  return result;
}

export async function clearSeriesJackets(seriesId: number): Promise<void> {
  const db = await getLibraryDatabase();
  const rows = await db.getAllAsync<{ spine_uri: string | null; back_uri: string | null }>(
    'SELECT spine_uri, back_uri FROM chapters WHERE series_id = ?',
    seriesId,
  );
  await db.runAsync(
    'UPDATE chapters SET spine_uri = NULL, back_uri = NULL WHERE series_id = ?',
    seriesId,
  );
  for (const row of rows ?? []) {
    await deleteManagedJacketFile(row.spine_uri);
    await deleteManagedJacketFile(row.back_uri);
  }
}

export const jacketRepository = {
  saveChapterCoverSlot,
  clearChapterCoverSlot,
  applyJacketCrop,
  clearSeriesJackets,
};
