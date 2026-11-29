import { ErrorCode } from '@habit/shared';
import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { tryWithLock, withLock } from '../../lib/locks';
import { ApiError, AuthRequiredError, isTransientError } from '../http';

/**
 * The persisted mutation queue (docs/06-api-and-sync.md §5, rows 3, 5 and 6).
 *
 * A change the user makes is applied to the screen at once (optimistic), saved on the device
 * (IndexedDB), and sent to the API in order, one at a time. Without a connection it simply waits:
 * it is sent when the device is back online, after the app is reopened, or after logging in again
 * if the session had ended. Every operation is idempotent (PUT / PATCH with client ids), so sending
 * a change twice, e.g. from two tabs, is harmless.
 *
 * | Outcome of a send                  | What happens                                            |
 * |------------------------------------|---------------------------------------------------------|
 * | success                            | removed, the affected queries are refetched             |
 * | offline / network error / 5xx / 429 | kept; retried with back-off, or when back online        |
 * | session ended (401 after refresh)  | kept; sent after logging in again                       |
 * | 409 VERSION_CONFLICT, rebasable    | held as a conflict: the user keeps theirs or the latest |
 * | rejected (other 4xx)               | dropped and reported; the server's version is refetched |
 */

/** How a change edits one cached query: applied at once and on top of every refetch. */
export interface OptimisticUpdate<TData, TVariables> {
  queryKey: QueryKey;
  /** Must be idempotent: applied again to data that already has the change, it changes nothing. */
  apply(data: TData, variables: TVariables): TData;
}

/** An optimistic update of any query's data (only ever given that query's data back). */
type AnyOptimisticUpdate<TVariables> = {
  queryKey: QueryKey;
  apply(data: never, variables: TVariables): unknown;
};

/** A kind of change the outbox can send, e.g. "settings.update". */
export interface OutboxOperation<TVariables, TData = unknown> {
  /** Names the change if it is rejected: "Preferences". */
  label: string;
  /** A more specific name for one change, e.g. the habit's name. Defaults to `label`. */
  describe?(variables: TVariables): string;
  /** Sends the change. Must be idempotent. */
  send(variables: TVariables): Promise<unknown>;
  /** The cached query this change edits, and how. Applied at once and on top of every refetch. */
  optimistic?: OptimisticUpdate<TData, TVariables>;
  /**
   * Other cached queries the same change edits (a slip-up also marks the day missed and may add
   * a plan). Applied after `optimistic`, in order.
   */
  alsoUpdates?: AnyOptimisticUpdate<TVariables>[];
  /** Queries to refetch after the change was sent or rejected (default: every one it edits). */
  invalidates?(variables: TVariables): QueryKey[];
  /**
   * For edits sent with `If-Match`: on `409 VERSION_CONFLICT` (the record changed on another
   * device), the same change on top of the latest version, for "Keep my changes". `latest` is the
   * optimistic query's data once refetched, `current` the record the 409 carried. Return undefined
   * if it can't be rebased: the change is then reported as rejected.
   */
  rebase?(
    variables: TVariables,
    sources: { latest: TData | undefined; current: unknown },
  ): TVariables | undefined;
}

/** Any operation, whatever its variables (they are only ever passed back to the same operation). */
type AnyOperation = Omit<OutboxOperation<never>, 'rebase' | 'alsoUpdates'> & {
  alsoUpdates?: AnyOptimisticUpdate<never>[];
  rebase?(variables: never, sources: { latest: never; current: unknown }): unknown;
};

/** Every cached query an operation edits optimistically, the main one first. */
const updatesOf = (operation: AnyOperation | undefined): AnyOptimisticUpdate<never>[] =>
  operation
    ? [...(operation.optimistic ? [operation.optimistic] : []), ...(operation.alsoUpdates ?? [])]
    : [];

export interface OutboxEntry {
  id: string;
  /** Whose change it is: never sent with another user's session. */
  userId: string;
  kind: string;
  variables: unknown;
  createdAt: string;
}

export interface RejectedChange {
  id: string;
  label: string;
  message: string;
}

/** A change refused because the record changed on another device. The user decides. */
export interface OutboxConflict {
  id: string;
  kind: string;
  label: string;
  message: string;
  variables: unknown;
  /** The record as the server had it (from the 409). */
  current: unknown;
}

/**
 * - `idle`: nothing to send · `sending`: a change is on its way
 * - `offline`: waiting for a connection · `retrying`: the server failed, trying again soon
 * - `signed-out`: waiting for the user to log in again
 */
export type OutboxPhase = 'idle' | 'sending' | 'offline' | 'retrying' | 'signed-out';

export interface OutboxState {
  /** Changes not yet confirmed by the server, oldest first. */
  entries: readonly OutboxEntry[];
  phase: OutboxPhase;
  rejected: readonly RejectedChange[];
  /** Edits that conflicted with a change from another device, waiting for the user's choice. */
  conflicts: readonly OutboxConflict[];
}

/** Where entries are kept between app launches. */
export interface OutboxStorage {
  load(): Promise<OutboxEntry[]>;
  save(entries: OutboxEntry[]): Promise<void>;
}

export interface OutboxOptions {
  storage: OutboxStorage;
  queryClient: QueryClient;
  operations: Record<string, AnyOperation>;
  isOnline?: () => boolean;
  /** Back-off between retries after transient failures. The last value repeats. */
  retryDelaysMs?: number[];
  /** BroadcastChannel name used to tell other tabs the queue changed. null disables it. */
  channelName?: string | null;
}

const STORAGE_LOCK = 'habit-tracker:outbox-storage';
const SENDER_LOCK = 'habit-tracker:outbox-sender';
const DEFAULT_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000];

export class Outbox {
  private state: OutboxState = { entries: [], phase: 'idle', rejected: [], conflicts: [] };
  private readonly listeners = new Set<() => void>();
  private readonly storage: OutboxStorage;
  private readonly queryClient: QueryClient;
  private readonly operations: Record<string, AnyOperation>;
  private readonly isOnline: () => boolean;
  private readonly retryDelaysMs: number[];
  private readonly channelName: string | null;
  private channel?: BroadcastChannel;
  private userId: string | null = null;
  /** Entries queued in this tab whose save hasn't finished, so a reload can't hide them. */
  private unsaved: OutboxEntry[] = [];
  private flushing: Promise<void> | null = null;
  /** flush() was called while a flush was running: run once more, so no change is left behind. */
  private flushRequested = false;
  /** The session ended while sending: wait for setUser() (a new login) before trying again. */
  private waitingForLogin = false;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private retryAttempt = 0;
  private readonly loaded: Promise<void>;

  constructor(options: OutboxOptions) {
    this.storage = options.storage;
    this.queryClient = options.queryClient;
    this.operations = options.operations;
    this.isOnline = options.isOnline ?? (() => navigator.onLine);
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.channelName =
      options.channelName === undefined ? 'habit-tracker:outbox' : options.channelName;
    this.loaded = this.reload();
  }

  /** Starts listening for connectivity and for other tabs. Returns a function that stops it. */
  start(): () => void {
    const onOnline = () => void this.flush();
    const onOffline = () => {
      if (this.state.entries.length > 0) this.setPhase('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if (this.channelName && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(this.channelName);
      this.channel.onmessage = () => void this.reload();
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      this.channel?.close();
      this.channel = undefined;
      clearTimeout(this.retryTimer);
    };
  }

  /* ---------- For React (useSyncExternalStore) ---------- */

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): OutboxState => this.state;

  /** Resolves once the entries saved by an earlier launch are loaded. */
  ready(): Promise<void> {
    return this.loaded;
  }

  /* ---------- Commands ---------- */

  /** Who is signed in. Sending starts when a user is set; null pauses it (changes are kept). */
  setUser(userId: string | null): void {
    this.userId = userId;
    this.waitingForLogin = false;
    if (userId) void this.flush();
    else if (this.state.entries.length > 0) this.setPhase('signed-out');
  }

  /** Queues a change: shown at once, saved on the device, then sent. */
  async enqueue<TVariables>(kind: string, variables: TVariables): Promise<void> {
    const operation = this.operation(kind);
    if (!this.userId) throw new AuthRequiredError('Log in to make changes.');

    const entry: OutboxEntry = {
      id: crypto.randomUUID(),
      userId: this.userId,
      kind,
      variables,
      createdAt: new Date().toISOString(),
    };

    // Synchronous, so the screen updates in the same frame. A fetch already in flight doesn't
    // need cancelling: its queryFn re-applies this entry through withPendingChanges.
    this.unsaved.push(entry);
    this.setState({ entries: [...this.state.entries, entry] });
    for (const update of updatesOf(operation)) {
      this.queryClient.setQueryData(update.queryKey, (data: unknown) =>
        data === undefined ? data : update.apply(data as never, variables as never),
      );
    }

    await this.loaded;
    await this.updateStorage((stored) => [...stored, entry]);
    this.unsaved = this.unsaved.filter((e) => e.id !== entry.id);
    void this.flush();
  }

  /**
   * Re-applies the queued changes to data just fetched from the server, so a refetch
   * (on focus, every 60 s) never makes an unsent change disappear from the screen.
   * Call it at the end of the queryFn of every query an operation edits.
   */
  withPendingChanges<TData>(queryKey: QueryKey, data: TData): TData {
    const hash = hashKey(queryKey);
    return this.state.entries.reduce<TData>(
      (result, entry) =>
        updatesOf(this.operations[entry.kind])
          .filter((update) => hashKey(update.queryKey) === hash)
          .reduce<TData>(
            (current, update) => update.apply(current as never, entry.variables as never) as TData,
            result,
          ),
      data,
    );
  }

  /**
   * Re-applies the queued changes to the cached data. Call it once the cache is restored from the
   * device: the cache is saved a moment after a change, so an app closed right after a change
   * offline would otherwise reopen without it on screen (the outbox still has it). Every
   * operation's `apply` is idempotent, so data that already has a change keeps it once.
   */
  async reapplyPendingChanges(): Promise<void> {
    await this.loaded;
    const keys = new Map<string, QueryKey>();
    for (const entry of this.state.entries) {
      for (const { queryKey } of updatesOf(this.operations[entry.kind])) {
        keys.set(hashKey(queryKey), queryKey);
      }
    }
    for (const queryKey of keys.values()) {
      this.queryClient.setQueryData(queryKey, (data: unknown) =>
        data === undefined ? data : this.withPendingChanges(queryKey, data),
      );
    }
  }

  /** Sends queued changes now, if possible. Safe to call any time. */
  flush(): Promise<void> {
    if (this.flushing) {
      this.flushRequested = true;
      return this.flushing;
    }
    this.flushing = (async () => {
      do {
        this.flushRequested = false;
        await this.sendAll();
      } while (this.flushRequested);
    })().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  /** Forgets every queued change (log out, delete account). */
  async clear(): Promise<void> {
    clearTimeout(this.retryTimer);
    this.unsaved = [];
    await this.updateStorage(() => []);
    this.setState({ phase: 'idle', rejected: [], conflicts: [] });
  }

  /** Drops changes made by other accounts on this device (a different user logged in). */
  async keepOnlyUser(userId: string): Promise<void> {
    this.unsaved = this.unsaved.filter((e) => e.userId === userId);
    await this.updateStorage((stored) => stored.filter((e) => e.userId === userId));
  }

  dismissRejected(): void {
    this.setState({ rejected: [] });
  }

  /**
   * Resolves a conflict: `latest` keeps the other device's version (the refused change is already
   * gone), `mine` sends the same change again on top of the latest version.
   */
  async resolveConflict(id: string, choice: 'latest' | 'mine'): Promise<void> {
    const conflict = this.state.conflicts.find((c) => c.id === id);
    if (!conflict) return;
    this.setState({ conflicts: this.state.conflicts.filter((c) => c.id !== id) });
    if (choice === 'latest') return;

    const operation = this.operations[conflict.kind];
    const latest = operation?.optimistic
      ? this.queryClient.getQueryData(operation.optimistic.queryKey)
      : undefined;
    const variables = operation?.rebase?.(conflict.variables as never, {
      latest: latest as never,
      current: conflict.current,
    });
    if (variables !== undefined) await this.enqueue(conflict.kind, variables);
  }

  /* ---------- Internals ---------- */

  private async sendAll(): Promise<void> {
    await this.loaded;
    if (this.waitingForLogin) return;
    clearTimeout(this.retryTimer);

    // One tab sends at a time. If another tab is sending, it will send this tab's entries too.
    await tryWithLock(SENDER_LOCK, async () => {
      for (;;) {
        await this.reload();
        const userId = this.userId;
        const entry = this.state.entries.find((e) => e.userId === userId);
        if (!entry) {
          this.retryAttempt = 0;
          this.setPhase(this.state.entries.length > 0 && !userId ? 'signed-out' : 'idle');
          return;
        }
        if (!this.isOnline()) {
          this.setPhase('offline');
          return;
        }

        const operation = this.operations[entry.kind];
        if (!operation) {
          // Queued by an older version of the app that had this kind of change. Can't send it.
          await this.remove(entry.id);
          continue;
        }

        this.setPhase('sending');
        try {
          await operation.send(entry.variables as never);
        } catch (error) {
          if (error instanceof AuthRequiredError) {
            this.waitingForLogin = true;
            this.setPhase('signed-out');
            return;
          }
          if (isTransientError(error)) {
            this.scheduleRetry();
            return;
          }
          // Rejected by the server (validation, conflict…). Retrying as is can't help.
          await this.remove(entry.id);
          const label = operation.describe?.(entry.variables as never) ?? operation.label;
          const message =
            error instanceof ApiError ? error.message : 'The change could not be saved.';
          const conflicted =
            error instanceof ApiError &&
            error.code === ErrorCode.VersionConflict &&
            operation.rebase !== undefined;
          if (conflicted) {
            const conflict: OutboxConflict = {
              id: entry.id,
              kind: entry.kind,
              label,
              message,
              variables: entry.variables,
              current: error.current,
            };
            this.setState({ conflicts: [...this.state.conflicts, conflict] });
          } else {
            this.setState({
              rejected: [...this.state.rejected, { id: entry.id, label, message }],
            });
          }
          this.invalidate(operation, entry);
          continue;
        }

        this.retryAttempt = 0;
        await this.remove(entry.id);
        this.invalidate(operation, entry);
      }
    });
  }

  private scheduleRetry(): void {
    const delays = this.retryDelaysMs;
    const delay = delays[Math.min(this.retryAttempt, delays.length - 1)] ?? 30_000;
    this.retryAttempt += 1;
    this.setPhase(this.isOnline() ? 'retrying' : 'offline');
    this.retryTimer = setTimeout(() => void this.flush(), delay);
  }

  private invalidate(operation: AnyOperation, entry: OutboxEntry): void {
    const keys =
      operation.invalidates?.(entry.variables as never) ??
      updatesOf(operation).map((update) => update.queryKey);
    for (const queryKey of keys) void this.queryClient.invalidateQueries({ queryKey });
  }

  private async remove(id: string): Promise<void> {
    await this.updateStorage((stored) => stored.filter((e) => e.id !== id));
  }

  /** Read-modify-write of the stored queue, serialised across tabs. */
  private async updateStorage(change: (stored: OutboxEntry[]) => OutboxEntry[]): Promise<void> {
    await withLock(STORAGE_LOCK, async () => {
      const next = change(await this.storage.load());
      await this.storage.save(next);
      this.setEntries(next);
    });
    this.channel?.postMessage('changed');
  }

  private async reload(): Promise<void> {
    try {
      this.setEntries(await this.storage.load());
    } catch (error) {
      console.warn('Could not read the queued changes', error);
    }
  }

  private setEntries(stored: OutboxEntry[]): void {
    const missing = this.unsaved.filter((u) => !stored.some((e) => e.id === u.id));
    this.setState({ entries: [...stored, ...missing] });
  }

  private setPhase(phase: OutboxPhase): void {
    if (this.state.phase !== phase) this.setState({ phase });
  }

  private setState(change: Partial<OutboxState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  private operation(kind: string): AnyOperation {
    const operation = this.operations[kind];
    if (!operation) throw new Error(`Unknown outbox operation "${kind}"`);
    return operation;
  }
}
