import { loadReaderPreferences, saveReaderPreferences, type ReaderPreferences } from '../preferences';
import { getLibraryDatabase } from './database';
import type { ReaderSettingsRepository } from '../domain/reader-settings';

function parseSettings(value: string | null | undefined): Partial<ReaderPreferences> {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Partial<ReaderPreferences>) : {};
  } catch {
    return {};
  }
}

// A settings patch and a reset must not overwrite one another when SQLite
// completes reads out of order. Readers also wait for outstanding writes.
let writes = Promise.resolve();
function enqueue(task: () => Promise<void>) {
  const result = writes.then(task);
  writes = result.catch(() => undefined);
  return result;
}
async function readOverrides(bookId: number) {
  const db = await getLibraryDatabase();
  const row = await db.getFirstAsync<{ settings_json: string }>(
    'SELECT settings_json FROM book_reader_settings WHERE book_id = ?',
    bookId,
  );
  return parseSettings(row?.settings_json);
}

export const readerSettingsRepository: ReaderSettingsRepository = {
  loadGlobal: loadReaderPreferences,
  saveGlobal: saveReaderPreferences,
  async loadBookOverrides(bookId) {
    await writes;
    return readOverrides(bookId);
  },
  saveBookOverride(bookId, key, value) {
    return enqueue(async () => {
      const db = await getLibraryDatabase();
      const current = await readOverrides(bookId);
      const next = { ...current, [key]: value };
      await db.runAsync(
        'INSERT INTO book_reader_settings(book_id, settings_json, updated_at) VALUES(?, ?, ?) ON CONFLICT(book_id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = excluded.updated_at',
        bookId,
        JSON.stringify(next),
        Date.now(),
      );
    });
  },
  resetBookOverrides(bookId) {
    return enqueue(async () => {
      const db = await getLibraryDatabase();
      await db.runAsync('DELETE FROM book_reader_settings WHERE book_id = ?', bookId);
    });
  },
};
