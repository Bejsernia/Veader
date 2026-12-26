import { readerSettingsRepository as settings } from './reader-settings-repository';
let mockValue: string | undefined;
jest.mock('./database', () => ({
  getLibraryDatabase: async () => ({
    getFirstAsync: async () => ({ settings_json: mockValue }),
    runAsync: async (sql: string, _id: number, value?: string) => {
      mockValue = sql.startsWith('DELETE') ? undefined : value;
    },
  }),
}));
it('serializes rapid preference changes and applies reset in order', async () => {
  await Promise.all([
    settings.saveBookOverride(2, 'crop', true),
    settings.saveBookOverride(2, 'readingDirection', 'vertical'),
  ]);
  expect(await settings.loadBookOverrides(2)).toEqual({ crop: true, readingDirection: 'vertical' });
  await Promise.all([settings.saveBookOverride(2, 'dark', false), settings.resetBookOverrides(2)]);
  expect(await settings.loadBookOverrides(2)).toEqual({});
});
