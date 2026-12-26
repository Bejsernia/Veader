import { clearSeriesHistory, updateChapterProgress } from '../library';
import type { ProgressRepository } from '../domain/repositories';
import type { ProgressUpdate } from '../domain/models';

// Serialize across reader instances as well as pages. An older asynchronous
// write must never finish after a newer chapter/page and replace its history.
let pendingProgress: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void>) {
  const result = pendingProgress.then(task);
  pendingProgress = result.catch(() => undefined);
  return result;
}

export const progressRepository: ProgressRepository = {
  saveProgress({ chapter, progress, location }: ProgressUpdate) {
    return enqueue(() => updateChapterProgress(chapter, progress, location));
  },
  clearHistory(seriesId) {
    return enqueue(() => clearSeriesHistory(seriesId));
  },
  flush: () => pendingProgress,
};
