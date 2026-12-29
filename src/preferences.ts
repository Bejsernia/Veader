import { defaultPalette, isPalette, Palette } from './palettes';
import * as FileSystem from 'expo-file-system';

export type ThemeMode = 'light' | 'dark' | 'system';
export type BangumiLanguage = 'system' | 'zh' | 'ja';

export type ReaderPreferences = {
  readingDirection?: 'ltr' | 'rtl' | 'vertical';
  tapZones?: boolean;
  smooth?: boolean;
  dark?: boolean;
  crop?: boolean;
  notch?: boolean;
  volume?: boolean;
  pageMode?: 'single' | 'double';
  doubleCoverSolo?: boolean;
  doubleOrder?: 'natural' | 'reverse';
};
export type ShelfMode = 'cover' | 'spine';
type Preferences = {
  shelfMode?: ShelfMode;
  autoBangumi?: boolean;
  bangumiLanguage?: BangumiLanguage;
  palette?: Palette;
  accentMode?: string;
  themeMode?: ThemeMode;
  reader?: ReaderPreferences;
};

const preferencesUri = () => `${FileSystem.documentDirectory}veader-preferences.json`;

async function readPreferences(): Promise<Preferences> {
  try {
    const info = await FileSystem.getInfoAsync(preferencesUri());
    if (!info.exists) return {};
    return JSON.parse(await FileSystem.readAsStringAsync(preferencesUri())) as Preferences;
  } catch {
    return {};
  }
}

// Serialize the entire read-modify-write cycle, including reader changes.
let pending = Promise.resolve();
function updatePreferences(patch: Preferences) {
  const task = pending.then(async () => {
    const previous = await readPreferences();
    const next = { ...previous, ...patch };
    if (patch.reader) next.reader = { ...previous.reader, ...patch.reader };
    await FileSystem.writeAsStringAsync(preferencesUri(), JSON.stringify(next));
  });
  pending = task.catch(() => undefined);
  return task;
}

export async function loadAppearance() {
  await pending;
  const { themeMode, palette, accentMode } = await readPreferences();
  return {
    mode: themeMode ?? 'dark',
    palette: isPalette(palette) ? palette : (palette ?? accentMode) === 'orange' ? ('slate' as const) : defaultPalette,
  };
}

export const saveThemeMode = (themeMode: ThemeMode) => updatePreferences({ themeMode });
export const savePalette = (palette: Palette) => updatePreferences({ palette });

export async function loadAutoBangumi() {
  await pending;
  return (await readPreferences()).autoBangumi === true;
}

export const saveAutoBangumi = (autoBangumi: boolean) => updatePreferences({ autoBangumi });

export async function loadBangumiLanguage(): Promise<BangumiLanguage> {
  await pending;
  const { bangumiLanguage } = await readPreferences();
  return bangumiLanguage === 'zh' || bangumiLanguage === 'ja' ? bangumiLanguage : 'system';
}

export const saveBangumiLanguage = (bangumiLanguage: BangumiLanguage) => updatePreferences({ bangumiLanguage });

export async function loadReaderPreferences(): Promise<ReaderPreferences> {
  await pending;
  return (await readPreferences()).reader ?? {};
}

export const saveReaderPreferences = (reader: ReaderPreferences) => updatePreferences({ reader });

export async function loadShelfMode(): Promise<ShelfMode> {
  await pending;
  return (await readPreferences()).shelfMode === 'spine' ? 'spine' : 'cover';
}

export function saveShelfMode(shelfMode: ShelfMode) {
  return updatePreferences({ shelfMode });
}
