import { runTransaction } from './transaction-queue';

it('serializes overlapping page writes and continues after rollback', async () => {
  const events: string[] = [];
  const db = {
    async withTransactionAsync(task: () => Promise<void>) {
      events.push('begin');
      try {
        await task();
        events.push('commit');
      } catch (error) {
        events.push('rollback');
        throw error;
      }
    },
  };
  const first = runTransaction(db, async () => {
    await Promise.resolve();
    throw new Error('write failed');
  });
  const second = runTransaction(db, async () => {
    events.push('progress');
  });
  await expect(first).rejects.toThrow('write failed');
  await second;
  expect(events).toEqual(['begin', 'rollback', 'begin', 'progress', 'commit']);
});
