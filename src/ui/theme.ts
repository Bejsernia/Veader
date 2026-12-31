import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, TextStyle, useColorScheme } from 'react-native';
import { defaultPalette, Palette, palettes } from '../palettes';
import {
  CollectionStyle,
  ShelfStyle,
  ShelfViewMode,
  ThemeMode,
  loadAppearance,
  saveCollectionStyle,
  savePalette,
  saveShelfShowTitles,
  saveShelfStyle,
  saveShelfViewMode,
  saveThemeMode,
} from '../preferences';

export type ThemeTokens = {
  colors: {
    background: string;
    surface: string;
    elevated: string;
    text: string;
    mutedText: string;
    primary: string;
    accentText: string;
    accentSurface: string;
    accent: string;
    divider: string;
    danger: string;
    success: string;
    onPrimary: string;
    scrim: string;
    selectedContainer: string;
    onSelectedContainer: string;
    dangerContainer: string;
  };
  typography: Record<
    | 'display'
    | 'workTitle'
    | 'row'
    | 'figure'
    | 'pageTitle'
    | 'sectionTitle'
    | 'body'
    | 'label'
    | 'caption'
    | 'supporting'
    | 'bookTitle',
    TextStyle
  >;
  spacing: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl', number>;
  radius: Record<'sm' | 'md' | 'lg' | 'group' | 'xl' | 'pill', number>;
  motion: {
    press: number;
    fast: number;
    normal: number;
    emphasis: number;
    release: number;
    reveal: number;
    navigation: number;
    cover: number;
  };
};

const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
const radius = { sm: 6, md: 12, lg: 16, group: 20, xl: 24, pill: 999 } as const;
const motion = {
  press: 65,
  cover: 85,
  release: 140,
  reveal: 150,
  fast: 160,
  normal: 180,
  navigation: 220,
  emphasis: 240,
} as const;

export const typography: ThemeTokens['typography'] = {
  display: { fontSize: 30, lineHeight: 38, fontWeight: '700', letterSpacing: -0.4 },
  workTitle: { fontSize: 21, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  row: { fontSize: 16, lineHeight: 23, fontWeight: '400' },
  figure: { fontSize: 24, lineHeight: 32, fontWeight: '600', fontVariant: ['tabular-nums'] },
  pageTitle: { fontSize: 26, lineHeight: 34, fontWeight: '700', letterSpacing: -0.3 },
  sectionTitle: { fontSize: 18, lineHeight: 26, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  label: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  bookTitle: { fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
  supporting: { fontSize: 13, lineHeight: 19, fontWeight: '400' },
  caption: { fontVariant: ['tabular-nums'], fontSize: 12, lineHeight: 18, fontWeight: '400' },
};
export const darkTokens: ThemeTokens = {
  colors: {
    background: '#0B0B0E',
    surface: '#16161B',
    elevated: '#23232A',
    text: '#F4F3F7',
    mutedText: '#A6A4AE',
    primary: '#F4F3F7',
    accentText: '#FFAC62',
    accentSurface: '#3C2719',
    accent: '#FFAC62',
    divider: '#282830',
    danger: '#FF8496',
    success: '#81DAB5',
    onPrimary: '#121216',
    scrim: 'rgba(0,0,0,0.58)',
    selectedContainer: '#26262E',
    onSelectedContainer: '#F4F3F7',
    dangerContainer: '#3A2229',
  },
  spacing,
  radius,
  motion,
  typography,
};

export const lightTokens: ThemeTokens = {
  colors: {
    background: '#F5F2EC',
    surface: '#FFFFFF',
    elevated: '#EAE4D9',
    text: '#1D1C22',
    mutedText: '#63606B',
    primary: '#1D1C22',
    accentText: '#A44B0B',
    accentSurface: '#FFEBD9',
    accent: '#C65F10',
    divider: '#E3DDD2',
    danger: '#B12E49',
    success: '#216747',
    onPrimary: '#FFFFFF',
    scrim: 'rgba(0,0,0,0.52)',
    selectedContainer: '#E7E2D8',
    onSelectedContainer: '#1D1C22',
    dangerContainer: '#FBE7EC',
  },
  spacing,
  radius,
  motion,
  typography,
};

// Each entry pairs the light and dark values for one semantic role.
const primaries = {
  violet: ['#6747D8', '#B39AFF', '#EBE4FF', '#30264A', '#5935B5', '#D8C9FF'],
  blue: ['#2363CF', '#87B5FF', '#DFEBFF', '#182F50', '#174DAB', '#C0D8FF'],
  slate: ['#505C6D', '#B3BFCE', '#E5EAF0', '#2B323B', '#3F4B5D', '#DDE5ED'],
  teal: ['#006B70', '#62CED0', '#D5F1F1', '#153637', '#005457', '#B0E6E7'],
  ink: ['#1D1C22', '#F4F3F7', '#E7E2D8', '#26262E', '#1D1C22', '#F4F3F7'],
  wine: ['#8B304C', '#E98FA8', '#F7E5EB', '#40202C', '#792540', '#FFC3D4'],
};
const accents = {
  green: ['#087362', '#68D6B2', '#D9F4EA', '#163A33', '#087362', '#68D6B2'],
  orange: ['#C65F10', '#FFAC62', '#FFEBD9', '#442B1B', '#A44B0B', '#FFAC62'],
  gold: ['#AC7200', '#F7C762', '#FFF0CC', '#403115', '#885900', '#F7C762'],
  coral: ['#C1433B', '#FF9385', '#FFE7E2', '#452522', '#A2342A', '#FF9385'],
  pink: ['#BA487C', '#F39AC4', '#FCE9F2', '#412333', '#963561', '#F39AC4'],
  cyan: ['#157D9B', '#77D2EC', '#DFF4F9', '#17313C', '#0D607A', '#77D2EC'],
};
export function themeFor(dark: boolean, palette: Palette): ThemeTokens {
  const base = dark ? darkTokens : lightTokens;
  const pair = palettes[palette];
  const main = primaries[pair.primary];
  const accent = accents[pair.accent];
  const index = dark ? 1 : 0;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: main[index]!,
      selectedContainer: main[index + 2]!,
      onSelectedContainer: main[index + 4]!,
      accent: accent[index]!,
      accentSurface: accent[index + 2]!,
      accentText: accent[index + 4]!,
    },
  };
}

export type ThemeContextValue = {
  palette: Palette;
  setPalette: (palette: Palette) => void;
  mode: ThemeMode;
  isDark: boolean;
  tokens: ThemeTokens;
  reducedMotion: boolean;
  setMode: (mode: ThemeMode) => void;
  shelfStyle?: ShelfStyle;
  setShelfStyle?: (value: ShelfStyle) => void;
  shelfViewMode?: ShelfViewMode;
  setShelfViewMode?: (value: ShelfViewMode) => void;
  collectionStyle?: CollectionStyle;
  setCollectionStyle?: (value: CollectionStyle) => void;
  shelfShowTitles?: boolean;
  setShelfShowTitles?: (value: boolean) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('dark');
  const [palette, setPaletteState] = useState<Palette>(defaultPalette);
  const [shelfStyle, setShelfStyleState] = useState<ShelfStyle>('wood');
  const [shelfViewMode, setShelfViewModeState] = useState<ShelfViewMode>('cover');
  const [collectionStyle, setCollectionStyleState] = useState<CollectionStyle>('stack');
  const [shelfShowTitles, setShelfShowTitlesState] = useState<boolean>(true);
  const edited = React.useRef({
    mode: false,
    palette: false,
    shelfStyle: false,
    shelfViewMode: false,
    collectionStyle: false,
    shelfShowTitles: false,
  });
  const [reducedMotion, setReducedMotion] = useState(false);
  const isDark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');

  useEffect(() => {
    let active = true;
    loadAppearance()
      .then((value) => {
        if (!active) return;
        if (!edited.current.mode) setModeState(value.mode);
        if (!edited.current.palette) setPaletteState(value.palette);
        if (!edited.current.shelfStyle && value.shelfStyle) setShelfStyleState(value.shelfStyle);
        if (!edited.current.shelfViewMode && value.shelfViewMode) setShelfViewModeState(value.shelfViewMode);
        if (!edited.current.collectionStyle && value.collectionStyle) setCollectionStyleState(value.collectionStyle);
        if (!edited.current.shelfShowTitles && value.shelfShowTitles !== undefined) setShelfShowTitlesState(value.shelfShowTitles);
      })
      .catch(console.warn);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const update = (value: boolean) => {
      if (mounted) setReducedMotion(value);
    };
    const initial = AccessibilityInfo.isReduceMotionEnabled?.();
    initial?.then(update).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', update);
    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark,
      tokens: themeFor(isDark, palette),
      palette,
      reducedMotion,
      shelfStyle,
      shelfViewMode,
      collectionStyle,
      shelfShowTitles,
      setMode: (next) => {
        edited.current.mode = true;
        setModeState(next);
        void saveThemeMode(next).catch(console.warn);
      },
      setPalette: (next) => {
        edited.current.palette = true;
        setPaletteState(next);
        void savePalette(next).catch(console.warn);
      },
      setShelfStyle: (next) => {
        edited.current.shelfStyle = true;
        setShelfStyleState(next);
        void saveShelfStyle(next).catch(console.warn);
      },
      setShelfViewMode: (next) => {
        edited.current.shelfViewMode = true;
        setShelfViewModeState(next);
        void saveShelfViewMode(next).catch(console.warn);
      },
      setCollectionStyle: (next) => {
        edited.current.collectionStyle = true;
        setCollectionStyleState(next);
        void saveCollectionStyle(next).catch(console.warn);
      },
      setShelfShowTitles: (next) => {
        edited.current.shelfShowTitles = true;
        setShelfShowTitlesState(next);
        void saveShelfShowTitles(next).catch(console.warn);
      },
    }),
    [collectionStyle, isDark, mode, palette, reducedMotion, shelfShowTitles, shelfStyle, shelfViewMode],
  );

  return React.createElement(ThemeContext.Provider, { value }, children);
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}

// The canvas is independent. Reader menus and sheets follow the app theme.
export const readerAppearance = {
  dark: {
    canvas: '#09090B',
    overlay: 'rgba(22,22,27,0.94)',
    text: '#FFFFFF',
    muted: '#A9A6AE',
    track: '#55515B',
    accent: '#B39AFF',
  },
  light: {
    canvas: '#FFFFFF',
    overlay: 'rgba(255,255,255,0.95)',
    text: '#242329',
    muted: '#66636D',
    track: '#D0CBD8',
    accent: '#6747D8',
  },
} as const;
