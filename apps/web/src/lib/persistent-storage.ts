/** The part of `navigator.storage` used here (missing in older browsers and in tests). */
export type PersistableStorage = Pick<StorageManager, 'persist' | 'persisted'>;

/**
 * Asks the browser to keep this site's data: the cached data and the changes waiting to be sent
 * (IndexedDB, docs/06-api-and-sync.md §5). Without it the browser may clear them when the device
 * runs low on space, and Safari clears a site's data after about seven days without a visit
 * unless it's installed on the Home Screen, which would lose changes made offline and not sent.
 *
 * Asked once the person is signed in (they use the app, so keeping its data is what they want).
 * Chrome, Edge and Safari decide on their own, without asking; Firefox may ask the person.
 * Resolves to whether the data is kept; it never throws.
 */
export async function keepDataOnDevice(
  storage: Partial<PersistableStorage> | undefined = globalThis.navigator?.storage,
): Promise<boolean> {
  if (!storage?.persist || !storage.persisted) return false;
  try {
    return (await storage.persisted()) || (await storage.persist());
  } catch {
    return false;
  }
}
