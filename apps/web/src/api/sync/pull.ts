import { applySyncPull, SyncPullResponseSchema, type SyncSnapshot } from '@habit/shared';
import { hashKey, type QueryClient, type QueryKey, queryOptions } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { queryKeys } from '../query-keys';
import type { Outbox } from './outbox';

/**
 * Full offline-first sync, the read side (docs/06-api-and-sync.md §5). The write side is the outbox.
 *
 * The device keeps a copy of the server's data (`SyncSnapshot`, under `syncQueryKey`, persisted
 * with the rest of the cache) and the cursor of its last pull. `GET /sync/pull?cursor=` returns only
 * what changed and what was deleted since, however long the device was offline, and the copy is
 * merged with the shared `applySyncPull()`. Every collection query (habits, check-ins, plans,
 * reviews, the scorecard…) is then filled from the copy, with the outbox's unsent changes on top,
 * so every screen has its data after one pull, even one never opened on this device.
 *
 * One query drives it (`useSyncDriver`): pulled on start, on focus, on reconnect and every 60 s
 * while visible. The collection queries never fetch on their own; when one is invalidated (a change
 * was sent, an import finished) it asks for a pull too. Pulls never overlap, and a pull asked for
 * while one runs gets a fresh one after it (a change sent meanwhile may be missing from the first).
 */

export const syncQueryKey = ['sync'] as const;

/** Sorts by the given fields, as the list endpoints order their items. */
const sortBy =
  <T>(...fields: ((item: T) => string | number)[]) =>
  (items: readonly T[]): T[] =>
    [...items].sort((a, b) => {
      for (const field of fields) {
        const [x, y] = [field(a), field(b)];
        if (x !== y) return x < y ? -1 : 1;
      }
      return 0;
    });

/** How each cached query is made from the snapshot (in the same shape and order as its endpoint). */
const projections: { queryKey: QueryKey; project: (snapshot: SyncSnapshot) => unknown }[] = [
  { queryKey: queryKeys.settings, project: (s) => s.settings ?? undefined },
  {
    queryKey: queryKeys.identities,
    project: (s) =>
      sortBy<SyncSnapshot['identities'][number]>(
        (i) => i.createdAt,
        (i) => i.id,
      )(s.identities),
  },
  { queryKey: queryKeys.habits, project: (s) => s.habits },
  {
    queryKey: queryKeys.entries,
    project: (s) =>
      sortBy<SyncSnapshot['entries'][number]>(
        (e) => e.date,
        (e) => e.createdAt,
        (e) => e.id,
      )(s.entries),
  },
  {
    queryKey: queryKeys.plans,
    project: (s) =>
      sortBy<SyncSnapshot['plans'][number]>(
        (p) => p.createdAt,
        (p) => p.id,
      )(s.plans),
  },
  {
    queryKey: queryKeys.slipUps,
    project: (s) =>
      sortBy<SyncSnapshot['slipUps'][number]>(
        (x) => x.date,
        (x) => x.createdAt,
        (x) => x.id,
      )(s.slipUps),
  },
  {
    queryKey: queryKeys.reviews,
    // Newest week first.
    project: (s) => [...s.reviews].sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
  },
  {
    queryKey: queryKeys.periodicReviews,
    project: (s) =>
      [...s.periodicReviews].sort(
        (a, b) => b.period.localeCompare(a.period) || a.kind.localeCompare(b.kind),
      ),
  },
  {
    queryKey: queryKeys.scorecard,
    project: (s) =>
      sortBy<SyncSnapshot['scorecard'][number]>(
        (i) => i.createdAt,
        (i) => i.id,
      )(s.scorecard),
  },
  {
    queryKey: queryKeys.contracts,
    project: (s) =>
      sortBy<SyncSnapshot['contracts'][number]>(
        (c) => c.createdAt,
        (c) => c.habitId,
      )(s.contracts),
  },
  {
    queryKey: queryKeys.environment,
    project: (s) =>
      s.spaces.map((space) => ({
        ...space,
        cues: s.cues.filter((cue) => cue.spaceId === space.id),
      })),
  },
];
const projectionOf = (queryKey: QueryKey) => {
  const projection = projections.find((p) => hashKey(p.queryKey) === hashKey(queryKey));
  if (!projection) throw new Error(`No sync projection for ${JSON.stringify(queryKey)}`);
  return projection;
};

export class SyncClient {
  private running: Promise<SyncSnapshot> | null = null;
  private next: Promise<SyncSnapshot> | null = null;

  constructor(
    private readonly queryClient: QueryClient,
    private readonly outbox: Outbox,
  ) {}

  /** What the device has of the server's data, or undefined before the first pull. */
  snapshot(): SyncSnapshot | undefined {
    return this.queryClient.getQueryData<SyncSnapshot>(syncQueryKey);
  }

  /**
   * Pulls the changes since the last pull and updates every collection query. Resolves with a
   * pull that started after this call, so it has every change the server had by then.
   */
  pull(): Promise<SyncSnapshot> {
    if (!this.running) return this.start();
    this.next ??= this.running
      .catch(() => undefined)
      .then(() => {
        this.next = null;
        return this.start();
      });
    return this.next;
  }

  /** Options for one collection query: filled by pulls, never fetched on its own. */
  query<TData>(queryKey: QueryKey, fallback?: () => Promise<TData>) {
    const { project } = projectionOf(queryKey);
    return queryOptions({
      queryKey,
      queryFn: async (): Promise<TData> => {
        const data = project(await this.pull()) as TData | undefined;
        const value = data === undefined && fallback ? await fallback() : data;
        if (value === undefined) throw new Error('Nothing synced yet');
        return this.outbox.withPendingChanges(queryKey, value);
      },
      staleTime: Infinity,
      refetchInterval: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    });
  }

  /** The query that keeps pulling: on mount, focus, reconnect and every 60 s while visible. */
  driver() {
    return queryOptions({ queryKey: syncQueryKey, queryFn: () => this.pull() });
  }

  private start(): Promise<SyncSnapshot> {
    const run = this.run().finally(() => {
      this.running = null;
    });
    this.running = run;
    return run;
  }

  private async run(): Promise<SyncSnapshot> {
    const base = this.snapshot() ?? null;
    const query = base ? `?cursor=${encodeURIComponent(base.cursor)}` : '';
    const pulled = await apiRequest(`/sync/pull${query}`, SyncPullResponseSchema);
    const snapshot = applySyncPull(base, pulled);
    this.queryClient.setQueryData(syncQueryKey, snapshot);
    for (const { queryKey, project } of projections) {
      const data = project(snapshot);
      if (data !== undefined) {
        this.queryClient.setQueryData(queryKey, this.outbox.withPendingChanges(queryKey, data));
      }
    }
    return snapshot;
  }
}
