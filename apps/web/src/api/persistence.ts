import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Persister } from '@tanstack/react-query-persist-client';
import { createStore, del, get, set, type UseStore } from 'idb-keyval';
import { z } from 'zod';
import type { OutboxEntry, OutboxStorage } from './sync/outbox';

/**
 * What the app keeps on the device (IndexedDB), so it opens instantly and offline:
 * the query cache (last synced data) and the outbox (changes not sent yet).
 * Bump CACHE_VERSION when a cached response shape changes, to discard old caches.
 */
export const CACHE_VERSION = 'phase-1';
/**
 * The cache on the device never expires: with full sync (`api/sync/pull.ts`) a device can be
 * offline for months and still open with everything, then catch up with one pull.
 */
export const CACHE_MAX_AGE_MS = Infinity;

const QUERY_CACHE_KEY = 'query-cache';
const OUTBOX_KEY = 'outbox';

let store: UseStore | undefined;
/** Opened on first use, so importing this module never touches IndexedDB. */
const database = () => (store ??= createStore('habit-tracker', 'keyval'));

export function createCachePersister(): Persister {
  return createAsyncStoragePersister({
    key: QUERY_CACHE_KEY,
    throttleTime: 1000,
    storage: {
      getItem: (key) => get<string>(key, database()),
      setItem: (key, value: string) => set(key, value, database()),
      removeItem: (key) => del(key, database()),
    },
  });
}

const OutboxEntrySchema = z.object({
  id: z.string(),
  userId: z.string(),
  kind: z.string(),
  variables: z.unknown(),
  createdAt: z.string(),
});

/** Keeps only well-formed entries (a corrupt record must never block the queue). */
function parseEntries(value: unknown): OutboxEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = OutboxEntrySchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

export function indexedDbOutboxStorage(): OutboxStorage {
  return {
    load: async () => parseEntries(await get(OUTBOX_KEY, database())),
    save: (entries) => set(OUTBOX_KEY, entries, database()),
  };
}

/** For tests, and browsers without IndexedDB (changes then last until the tab closes). */
export function memoryOutboxStorage(initial: OutboxEntry[] = []): OutboxStorage {
  let entries = structuredClone(initial);
  return {
    load: () => Promise.resolve(structuredClone(entries)),
    save: (next) => {
      entries = structuredClone(next);
      return Promise.resolve();
    },
  };
}
