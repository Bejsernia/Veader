import { defaultPalette, isPalette, Palette } from './palettes';
import * as FileSystem from 'expo-file-system';

export type ThemeMode = 'light' | 'dark' | 'system';
export type BangumiLanguage = 'system' | 'zh' | 'ja';
export type ShelfStyle = 'standard' | 'clear' | 'wood';
export type ShelfViewMode = 'cover' | 'spine';
export type CollectionStyle = 'stack' | 'obi' | 'basket';
export type DetailViewMode = 'grid' | 'spine' | 'list';
export type ReaderCanvasBackground = 'auto' | 'dark' | 'paper' | 'white';
export type ReaderPaperTexture = 'none' | 'fine' | 'rough' | 'vintage';
export type ReaderProfile = 'custom' | 'manga' | 'comic' | 'webtoon';

export type ReaderPreferences = {
  readingDirection?: 'ltr' | 'rtl' | 'vertical';
  tapZones?: boolean;
  doubleTapZoom?: boolean;
  smooth?: boolean;
  dark?: boolean;
  crop?: boolean;
  notch?: boolean;
  volume?: boolean;
  pageMode?: 'single' | 'double';
  doubleCoverSolo?: boolean;
  doubleOrder?: 'natural' | 'reverse';
  canvasBackground?: ReaderCanvasBackground;
  paperTexture?: ReaderPaperTexture;
  gutterShadow?: boolean;
  readingProfile?: ReaderProfile;
};

export const readingProfilePresets: Record<'manga' | 'comic' | 'webtoon', ReaderPreferences> = {
  manga: {
    readingProfile: 'manga',
    readingDirection: 'rtl',
    pageMode: 'single',
    doubleCoverSolo: true,
    smooth: true,
  },
  comic: {
    readingProfile: 'comic',
    readingDirection: 'ltr',
    pageMode: 'single',
    doubleCoverSolo: true,
    smooth: true,
  },
  webtoon: {
    readingProfile: 'webtoon',
    readingDirection: 'vertical',
    pageMode: 'single',
    crop: false,
    smooth: true,
  },
};

export function resolveCanvasAppearance(
  prefs: Pick<ReaderPreferences, 'canvasBackground' | 'dark'>,
  appIsDark: boolean,
): { canvas: string; isDarkCanvas: boolean; muted: string; accent: string } {
  const mode = prefs.canvasBackground ?? (prefs.dark === false ? 'white' : 'dark');
  if (mode === 'paper') {
    return { canvas: '#F2ECE0', isDarkCanvas: false, muted: '#6C6457', accent: '#C65F10' };
  }
  if (mode === 'white') {
    return { canvas: '#FFFFFF', isDarkCanvas: false, muted: '#66636D', accent: '#1D1C22' };
  }
  if (mode === 'auto') {
    return appIsDark
      ? { canvas: '#09090B', isDarkCanvas: true, muted: '#A9A6AE', accent: '#FFAC62' }
      : { canvas: '#F5F2EC', isDarkCanvas: false, muted: '#63606B', accent: '#C65F10' };
  }
  return { canvas: '#09090B', isDarkCanvas: true, muted: '#A9A6AE', accent: '#FFAC62' };
}
type Preferences = {
  autoBangumi?: boolean;
  bangumiLanguage?: BangumiLanguage;
  shelfColumns?: 2 | 3;
  shelfStyle?: ShelfStyle;
  shelfViewMode?: ShelfViewMode;
  collectionStyle?: CollectionStyle;
  shelfShowTitles?: boolean;
  detailViewMode?: DetailViewMode;
  palette?: Palette;
  paletteVersion?: number;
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

function isShelfStyle(value: unknown): value is ShelfStyle {
  return value === 'standard' || value === 'clear' || value === 'wood';
}

function isCollectionStyle(value: unknown): value is CollectionStyle {
  return value === 'stack' || value === 'obi' || value === 'basket';
}

export async function loadAppearance() {
  await pending;
  const { themeMode, palette, paletteVersion, accentMode, shelfStyle, shelfViewMode, collectionStyle, shelfShowTitles } = await readPreferences();
  // Smoothly migrate pre-V3 saved amber ("slate") users to V3's monochrome + warm amber ("ink")
  // instead of silently shifting them onto the new rose-pink accent.
  const resolvedPalette = isPalette(palette)
    ? palette === 'slate' && (paletteVersion ?? 0) < 2
      ? ('ink' as const)
      : palette
    : (palette ?? accentMode) === 'orange'
      ? ('ink' as const)
      : defaultPalette;
  return {
    mode: themeMode ?? 'dark',
    palette: resolvedPalette,
    shelfStyle: isShelfStyle(shelfStyle) ? shelfStyle : ('wood' as ShelfStyle),
    shelfViewMode: shelfViewMode === 'spine' ? ('spine' as ShelfViewMode) : ('cover' as ShelfViewMode),
    collectionStyle: isCollectionStyle(collectionStyle) ? collectionStyle : ('stack' as CollectionStyle),
    shelfShowTitles: shelfShowTitles !== false,
  };
}

export const saveThemeMode = (themeMode: ThemeMode) => updatePreferences({ themeMode });
export const savePalette = (palette: Palette) => updatePreferences({ palette, paletteVersion: 2 });
export const saveShelfStyle = (shelfStyle: ShelfStyle) => updatePreferences({ shelfStyle });
export const saveShelfViewMode = (shelfViewMode: ShelfViewMode) => updatePreferences({ shelfViewMode });
export const saveCollectionStyle = (collectionStyle: CollectionStyle) => updatePreferences({ collectionStyle });
export const saveShelfShowTitles = (shelfShowTitles: boolean) => updatePreferences({ shelfShowTitles });

export async function loadDetailViewMode(): Promise<DetailViewMode> {
  await pending;
  const value = (await readPreferences()).detailViewMode;
  const resolved: DetailViewMode = value === 'list' || value === 'spine' ? value : 'grid';
  cachedDetailViewMode = resolved;
  return resolved;
}

export const saveDetailViewMode = (detailViewMode: DetailViewMode) => {
  cachedDetailViewMode = detailViewMode;
  return updatePreferences({ detailViewMode });
};

let cachedShelfColumns: 2 | 3 = 3;
let cachedDetailViewMode: DetailViewMode = 'grid';

export function getCachedShelfColumns(): 2 | 3 {
  return cachedShelfColumns;
}

export function getCachedDetailViewMode(): DetailViewMode {
  return cachedDetailViewMode;
}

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

export async function loadShelfColumns(): Promise<2 | 3> {
  await pending;
  const resolved: 2 | 3 = (await readPreferences()).shelfColumns === 2 ? 2 : 3;
  cachedShelfColumns = resolved;
  return resolved;
}

export const saveShelfColumns = (shelfColumns: 2 | 3) => {
  cachedShelfColumns = shelfColumns;
  return updatePreferences({ shelfColumns });
};

export async function loadReaderPreferences(): Promise<ReaderPreferences> {
  await pending;
  return (await readPreferences()).reader ?? {};
}

export const saveReaderPreferences = (reader: ReaderPreferences) => updatePreferences({ reader });
