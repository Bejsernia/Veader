import {
  loadAppearance,
  loadAutoBangumi,
  loadBangumiLanguage,
  loadDetailViewMode,
  loadShelfColumns,
  saveBangumiLanguage,
  saveAutoBangumi,
  saveCollectionStyle,
  saveDetailViewMode,
  saveShelfColumns,
  saveShelfShowTitles,
  saveShelfStyle,
  loadReaderPreferences,
  saveThemeMode,
  savePalette,
  saveReaderPreferences,
} from './preferences';
let mockStored = '{"reader":{"volume":true},"themeMode":"light"}';
jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///test/',
  getInfoAsync: async () => ({ exists: true }),
  readAsStringAsync: async () => mockStored,
  writeAsStringAsync: async (_: string, content: string) => {
    await Promise.resolve();
    mockStored = content;
  },
}));
it('upgrades old preferences and merges overlapping appearance and reader writes', async () => {
  expect(await loadAppearance()).toEqual({
    mode: 'light',
    palette: 'ink',
    shelfStyle: 'wood',
    shelfViewMode: 'cover',
    collectionStyle: 'stack',
    shelfShowTitles: true,
  });
  await Promise.all([
    savePalette('green'),
    saveReaderPreferences({ crop: true }),
    saveThemeMode('dark'),
    savePalette('blue'),
    savePalette('slate'),
  ]);
  expect(await loadAppearance()).toEqual({
    mode: 'dark',
    palette: 'slate',
    shelfStyle: 'wood',
    shelfViewMode: 'cover',
    collectionStyle: 'stack',
    shelfShowTitles: true,
  });
  expect(await loadReaderPreferences()).toEqual({ crop: true, volume: true });
});

it('preserves the explicit legacy orange choice, migrates pre-V3 slate to ink, and falls back for invalid palettes', async () => {
  mockStored = '{"accentMode":"orange"}';
  expect((await loadAppearance()).palette).toBe('ink');
  mockStored = '{"palette":"slate"}';
  expect((await loadAppearance()).palette).toBe('ink');
  mockStored = '{"palette":"slate","paletteVersion":2}';
  expect((await loadAppearance()).palette).toBe('slate');
  mockStored = '{"palette":"constructor"}';
  expect((await loadAppearance()).palette).toBe('ink');
});

it('persists shelf material, collection style, shelf titles, and detail view mode with safe fallbacks', async () => {
  mockStored = '{"shelfStyle":"invalid","collectionStyle":"unknown","detailViewMode":"invalid"}';
  expect(await loadAppearance()).toMatchObject({
    shelfStyle: 'wood',
    shelfViewMode: 'cover',
    collectionStyle: 'stack',
    shelfShowTitles: true,
  });
  expect(await loadDetailViewMode()).toBe('grid');
  await Promise.all([
    saveShelfStyle('clear'),
    saveCollectionStyle('obi'),
    saveShelfShowTitles(false),
    saveDetailViewMode('list'),
  ]);
  expect(await loadAppearance()).toMatchObject({
    shelfStyle: 'clear',
    collectionStyle: 'obi',
    shelfShowTitles: false,
  });
  expect(await loadDetailViewMode()).toBe('list');
});

it('requires explicit consent for automatic lookup and persists it alongside reader preferences', async () => {
  mockStored = '{"reader":{"volume":true}}';
  expect(await loadAutoBangumi()).toBe(false);
  expect(await loadBangumiLanguage()).toBe('system');
  await Promise.all([saveAutoBangumi(true), saveReaderPreferences({ crop: true }), saveBangumiLanguage('ja')]);
  expect(await loadBangumiLanguage()).toBe('ja');
  expect(await loadAutoBangumi()).toBe(true);
  expect(await loadReaderPreferences()).toEqual({ volume: true, crop: true });
});

it('defaults shelf density to 3 columns and persists 2-column choice', async () => {
  mockStored = '{}';
  expect(await loadShelfColumns()).toBe(3);
  await saveShelfColumns(2);
  expect(await loadShelfColumns()).toBe(2);
  await saveShelfColumns(3);
  expect(await loadShelfColumns()).toBe(3);
});
