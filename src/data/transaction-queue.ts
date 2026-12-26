type Connection = { withTransactionAsync(task: () => Promise<void>): Promise<void> };

// Expo uses one SQLite connection for the library. A second BEGIN can
// otherwise roll back a progress write while page statistics are saved.
const tails = new WeakMap<Connection, Promise<void>>();

export function runTransaction(db: Connection, task: () => Promise<void>) {
  const previous = tails.get(db) ?? Promise.resolve();
  const result = previous.then(() => db.withTransactionAsync(task));
  tails.set(db, result.catch(() => undefined));
  return result;
}
