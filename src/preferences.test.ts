import {
  loadAppearance, loadShelfMode, saveShelfMode,
  loadAutoBangumi,
  loadBangumiLanguage,
  saveBangumiLanguage,
  saveAutoBangumi,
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
  expect(await loadAppearance()).toEqual({ mode: 'light', palette: 'green' });
  await Promise.all([
    savePalette('green'),
    saveReaderPreferences({ crop: true }),
    saveThemeMode('dark'),
    savePalette('blue'),
    savePalette('slate'),
  ]);
  expect(await loadAppearance()).toEqual({ mode: 'dark', palette: 'slate' });
  expect(await loadReaderPreferences()).toEqual({ crop: true, volume: true });
});

it('preserves the explicit legacy orange choice and falls back for invalid palettes', async () => {
  mockStored = '{"accentMode":"orange"}';
  expect((await loadAppearance()).palette).toBe('slate');
  mockStored = '{"palette":"constructor"}';
  expect((await loadAppearance()).palette).toBe('green');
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

it('defaults to covers and serializes spine preference with reader updates', async () => {
  mockStored = '{}';
  expect(await loadShelfMode()).toBe('cover');
  await Promise.all([saveShelfMode('spine'),saveReaderPreferences({crop:true})]);
  expect(await loadShelfMode()).toBe('spine');
  expect(await loadReaderPreferences()).toEqual({crop:true});
});
