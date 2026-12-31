import { bookmarkRepository } from './bookmark-repository';

const mockRows: Array<{ id: number; book_id: number; page_index: number; note: string | null; created_at: number }> = [];
let mockNextId = 1;

jest.mock('./database', () => ({
  getLibraryDatabase: async () => ({
    getAllAsync: async () => [...mockRows].sort((a, b) => a.page_index - b.page_index),
    getFirstAsync: async (_sql: string, bookId: number, pageIndex: number) =>
      mockRows.find((row) => row.book_id === bookId && row.page_index === pageIndex) ?? null,
    runAsync: async (sql: string, ...params: unknown[]) => {
      if (sql.startsWith('DELETE FROM bookmarks WHERE id = ?')) {
        const idx = mockRows.findIndex((row) => row.id === Number(params[0]));
        if (idx >= 0) mockRows.splice(idx, 1);
      } else if (sql.startsWith('DELETE FROM bookmarks WHERE book_id = ?')) {
        const idx = mockRows.findIndex(
          (row) => row.book_id === Number(params[0]) && row.page_index === Number(params[1]),
        );
        if (idx >= 0) mockRows.splice(idx, 1);
      } else if (sql.startsWith('INSERT')) {
        mockRows.push({
          id: mockNextId++,
          book_id: Number(params[0]),
          page_index: Number(params[1]),
          note: (params[2] as string | null) ?? null,
          created_at: Number(params[3]),
        });
      }
      return { changes: 1, lastInsertRowId: mockNextId - 1 };
    },
  }),
}));

beforeEach(() => {
  mockRows.length = 0;
  mockNextId = 1;
});

it('toggles, lists sorted, and removes per-chapter bookmarks', async () => {
  expect(await bookmarkRepository.toggle(10, 42)).toBe(true);
  expect(await bookmarkRepository.toggle(10, 7)).toBe(true);
  expect((await bookmarkRepository.listByBook(10)).map((b) => b.pageIndex)).toEqual([7, 42]);

  // Toggle existing bookmark off
  expect(await bookmarkRepository.toggle(10, 42)).toBe(false);
  expect((await bookmarkRepository.listByBook(10)).map((b) => b.pageIndex)).toEqual([7]);

  await bookmarkRepository.remove(10, 7);
  expect(await bookmarkRepository.listByBook(10)).toEqual([]);
});
