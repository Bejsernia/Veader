import { getLibraryDatabase } from './database';

export type BookmarkEntry = {
  id: number;
  bookId: number;
  pageIndex: number;
  note?: string;
  createdAt: number;
};

export const bookmarkRepository = {
  async listByBook(bookId: number): Promise<BookmarkEntry[]> {
    try {
      const db = await getLibraryDatabase();
      const rows = await db.getAllAsync<{
        id: number;
        book_id: number;
        page_index: number;
        note: string | null;
        created_at: number;
      }>(
        'SELECT id, book_id, page_index, note, created_at FROM bookmarks WHERE book_id = ? ORDER BY page_index ASC',
        bookId,
      );
      return (rows ?? []).map((row) => ({
        id: Number(row.id),
        bookId: Number(row.book_id),
        pageIndex: Number(row.page_index),
        note: row.note ?? undefined,
        createdAt: Number(row.created_at),
      }));
    } catch {
      return [];
    }
  },

  async toggle(bookId: number, pageIndex: number, note?: string): Promise<boolean> {
    const db = await getLibraryDatabase();
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM bookmarks WHERE book_id = ? AND page_index = ?',
      bookId,
      pageIndex,
    );
    if (existing) {
      await db.runAsync('DELETE FROM bookmarks WHERE id = ?', existing.id);
      return false;
    }
    await db.runAsync(
      'INSERT OR REPLACE INTO bookmarks(book_id, page_index, note, created_at) VALUES(?, ?, ?, ?)',
      bookId,
      pageIndex,
      note ?? null,
      Date.now(),
    );
    return true;
  },

  async remove(bookId: number, pageIndex: number): Promise<void> {
    const db = await getLibraryDatabase();
    await db.runAsync(
      'DELETE FROM bookmarks WHERE book_id = ? AND page_index = ?',
      bookId,
      pageIndex,
    );
  },
};
