/** Fallback for browsers without the Web Locks API: one queue per lock name, in this tab only. */
const localQueues = new Map<string, Promise<unknown>>();

function withLocalLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const previous = localQueues.get(name) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  const settled = run.catch(() => undefined);
  localQueues.set(name, settled);
  void settled.then(() => {
    if (localQueues.get(name) === settled) localQueues.delete(name);
  });
  return run;
}

/**
 * Runs `fn` while holding a lock shared by every tab of this app (Web Locks API), so two tabs
 * never do the same critical work at once. Without the API, calls are still serialised within
 * this tab (one after the other), so a read-modify-write can never lose an update.
 */
export async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? locks.request(name, fn) : withLocalLock(name, fn);
}

/**
 * Like withLock, but gives up straight away (returns undefined) if another tab holds the lock.
 */
export async function tryWithLock<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return fn();
  return locks.request(name, { ifAvailable: true }, (lock) => (lock ? fn() : undefined));
}
