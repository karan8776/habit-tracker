/**
 * Runs `fn` while holding a lock shared by every tab of this app (Web Locks API), so two tabs
 * never do the same critical work at once. Browsers without the API just run `fn`.
 */
export async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? locks.request(name, fn) : fn();
}

/**
 * Like withLock, but gives up straight away (returns undefined) if another tab holds the lock.
 */
export async function tryWithLock<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return fn();
  return locks.request(name, { ifAvailable: true }, (lock) => (lock ? fn() : undefined));
}
