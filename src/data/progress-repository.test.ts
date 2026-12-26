import { progressRepository } from './progress-repository';
import { clearSeriesHistory, updateChapterProgress } from '../library';
import type { StoredChapter } from '../domain/models';

jest.mock('../library', () => ({ updateChapterProgress: jest.fn(), clearSeriesHistory: jest.fn() }));
const save = jest.mocked(updateChapterProgress);
const clear = jest.mocked(clearSeriesHistory);
const chapter = { id: 1, seriesId: 7 } as StoredChapter;

it('keeps delayed page and chapter writes in reading order and flush waits for them', async () => {
  let finish!: () => void;
  save.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; })).mockResolvedValue(undefined);
  const first = progressRepository.saveProgress({ chapter, progress: 0.6, location: 'epub:60' });
  const second = progressRepository.saveProgress({ chapter: { ...chapter, id: 2 }, progress: 0, location: 'epub:0' });
  let flushed = false;
  const flush = progressRepository.flush().then(() => { flushed = true; });
  await Promise.resolve();
  expect(save).toHaveBeenCalledTimes(1);
  expect(flushed).toBe(false);
  finish();
  await Promise.all([first, second, flush]);
  expect(save.mock.calls.map(call => [call[0].id, call[2]])).toEqual([[1, 'epub:60'], [2, 'epub:0']]);
  expect(flushed).toBe(true);
});

it('allows a retry after a failed write and orders clearing after pending saves', async () => {
  save.mockRejectedValueOnce(new Error('disk busy')).mockResolvedValue(undefined);
  clear.mockResolvedValue(undefined);
  await expect(progressRepository.saveProgress({ chapter, progress: 0.2, location: 'epub:20' })).rejects.toThrow('disk busy');
  const retry = progressRepository.saveProgress({ chapter, progress: 0.3, location: 'epub:30' });
  const clearing = progressRepository.clearHistory(7);
  await Promise.all([retry, clearing]);
  expect(clear.mock.invocationCallOrder[0]).toBeGreaterThan(save.mock.invocationCallOrder[1]!);
});
