import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, AuthRequiredError, NetworkError } from '../http';
import { indexedDbOutboxStorage, memoryOutboxStorage } from '../persistence';
import { Outbox, type OutboxOperation, type OutboxStorage } from './outbox';

interface Prefs {
  theme: string;
  reviewDay: number;
}

const KEY = ['prefs'] as const;
const ALICE = 'alice-id';

function setup({
  storage = memoryOutboxStorage(),
  online = true,
}: { storage?: OutboxStorage; online?: boolean } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData<Prefs>(KEY, { theme: 'system', reviewDay: 0 });
  const network = { online };
  const send = vi.fn<(changes: Partial<Prefs>) => Promise<unknown>>(() => Promise.resolve());
  const operation: OutboxOperation<Partial<Prefs>, Prefs> = {
    label: 'Preferences',
    send,
    optimistic: { queryKey: KEY, apply: (prefs, changes) => ({ ...prefs, ...changes }) },
  };
  const outbox = new Outbox({
    storage,
    queryClient,
    operations: { 'prefs.update': operation },
    isOnline: () => network.online,
    retryDelaysMs: [20],
    channelName: null,
  });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  return { outbox, queryClient, send, storage, network, invalidate };
}

const prefs = (queryClient: QueryClient) => queryClient.getQueryData<Prefs>(KEY);

describe('Outbox', () => {
  let stop: (() => void) | undefined;
  afterEach(() => stop?.());

  it('shows a change at once, saves it, sends it, then refetches the server version', async () => {
    const { outbox, queryClient, send, storage, invalidate } = setup();
    outbox.setUser(ALICE);

    const queued = outbox.enqueue('prefs.update', { theme: 'dark' });
    expect(prefs(queryClient)).toEqual({ theme: 'dark', reviewDay: 0 }); // optimistic, before saving
    await queued;
    await outbox.flush();

    expect(send).toHaveBeenCalledExactlyOnceWith({ theme: 'dark' });
    expect(await storage.load()).toEqual([]);
    expect(outbox.getState()).toMatchObject({ entries: [], phase: 'idle' });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY });
  });

  it('sends changes in the order they were made, one at a time', async () => {
    const { outbox, send, network } = setup({ online: false });
    outbox.setUser(ALICE);
    await outbox.enqueue('prefs.update', { theme: 'dark' });
    await outbox.enqueue('prefs.update', { reviewDay: 3 });
    await outbox.enqueue('prefs.update', { theme: 'light' });

    let inFlight = 0;
    send.mockImplementation(async () => {
      inFlight += 1;
      expect(inFlight).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
    });
    network.online = true;
    await outbox.flush();

    expect(send.mock.calls.map(([changes]) => changes)).toEqual([
      { theme: 'dark' },
      { reviewDay: 3 },
      { theme: 'light' },
    ]);
  });

  it('waits while offline, then sends when the device is back online', async () => {
    const { outbox, send, network, storage } = setup({ online: false });
    stop = outbox.start();
    outbox.setUser(ALICE);
    await outbox.enqueue('prefs.update', { theme: 'dark' });
    await outbox.flush();

    expect(send).not.toHaveBeenCalled();
    expect(outbox.getState()).toMatchObject({
      phase: 'offline',
      entries: [{ kind: 'prefs.update' }],
    });
    expect(await storage.load()).toHaveLength(1);

    network.online = true;
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(outbox.getState().phase).toBe('idle'));
    expect(send).toHaveBeenCalledOnce();
  });

  it('keeps the change and retries after a network error or a server error', async () => {
    const { outbox, send } = setup();
    send
      .mockRejectedValueOnce(new NetworkError('lie-fi'))
      .mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'down'))
      .mockResolvedValue(undefined);
    const phases = new Set<string>();
    outbox.subscribe(() => phases.add(outbox.getState().phase));
    outbox.setUser(ALICE);
    await outbox.enqueue('prefs.update', { theme: 'dark' });

    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));
    expect(phases).toContain('retrying');
    await vi.waitFor(() => expect(outbox.getState()).toMatchObject({ phase: 'idle', entries: [] }));
  });

  it('drops a change the server rejects, reports it, and restores the server version', async () => {
    const { outbox, send, invalidate } = setup();
    send.mockRejectedValueOnce(new ApiError(400, 'VALIDATION_FAILED', 'Review day is invalid'));
    outbox.setUser(ALICE);
    await outbox.enqueue('prefs.update', { reviewDay: 9 });
    await outbox.flush();

    expect(outbox.getState()).toMatchObject({
      entries: [],
      phase: 'idle',
      rejected: [{ label: 'Preferences', message: 'Review day is invalid' }],
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY });

    outbox.dismissRejected();
    expect(outbox.getState().rejected).toEqual([]);
  });

  it('keeps changes when the session ends, and sends them after logging in again', async () => {
    const { outbox, send } = setup();
    send.mockRejectedValueOnce(new AuthRequiredError()).mockResolvedValue(undefined);
    outbox.setUser(ALICE);
    await outbox.enqueue('prefs.update', { theme: 'dark' });
    await outbox.flush();
    expect(outbox.getState()).toMatchObject({ phase: 'signed-out', entries: [{}] });

    outbox.setUser(null);
    outbox.setUser(ALICE);
    await outbox.flush();
    expect(send).toHaveBeenCalledTimes(2);
    expect(outbox.getState().entries).toEqual([]);
  });

  it('survives closing the app: a new instance picks up the saved changes', async () => {
    const storage = memoryOutboxStorage();
    const first = setup({ storage, online: false });
    first.outbox.setUser(ALICE);
    await first.outbox.enqueue('prefs.update', { theme: 'dark' });

    const second = setup({ storage });
    await second.outbox.ready();
    expect(second.outbox.getState().entries).toHaveLength(1);
    second.outbox.setUser(ALICE);
    await second.outbox.flush();
    expect(second.send).toHaveBeenCalledExactlyOnceWith({ theme: 'dark' });
  });

  it('shows unsent changes again on a cache restored without them (app closed right away)', async () => {
    const storage = memoryOutboxStorage();
    const first = setup({ storage, online: false });
    first.outbox.setUser(ALICE);
    await first.outbox.enqueue('prefs.update', { theme: 'dark' });

    // The new instance's cache was saved before the change: it says "system".
    const second = setup({ storage, online: false });
    expect(prefs(second.queryClient)).toEqual({ theme: 'system', reviewDay: 0 });
    await second.outbox.reapplyPendingChanges();
    expect(prefs(second.queryClient)).toEqual({ theme: 'dark', reviewDay: 0 });
    // Applying again (the cache already had it) changes nothing.
    await second.outbox.reapplyPendingChanges();
    expect(prefs(second.queryClient)).toEqual({ theme: 'dark', reviewDay: 0 });
  });

  it('re-applies unsent changes on top of freshly fetched data', async () => {
    const { outbox } = setup({ online: false });
    outbox.setUser(ALICE);
    await outbox.enqueue('prefs.update', { theme: 'dark' });
    await outbox.enqueue('prefs.update', { reviewDay: 5 });

    const fromServer: Prefs = { theme: 'light', reviewDay: 1 };
    expect(outbox.withPendingChanges(KEY, fromServer)).toEqual({ theme: 'dark', reviewDay: 5 });
    expect(outbox.withPendingChanges(['other'], fromServer)).toBe(fromServer);
  });

  it('never sends one account’s changes with another account’s session', async () => {
    const { outbox, send, storage } = setup({ online: false });
    outbox.setUser(ALICE);
    await outbox.enqueue('prefs.update', { theme: 'dark' });

    outbox.setUser('bob-id');
    await outbox.keepOnlyUser('bob-id');
    expect(await storage.load()).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses to queue a change when nobody is signed in', async () => {
    const { outbox } = setup();
    await expect(outbox.enqueue('prefs.update', { theme: 'dark' })).rejects.toBeInstanceOf(
      AuthRequiredError,
    );
  });

  it('keeps every change queued in the same moment (no lost update)', async () => {
    const { outbox, send, storage } = setup({ online: false });
    outbox.setUser(ALICE);
    await Promise.all([
      outbox.enqueue('prefs.update', { theme: 'dark' }),
      outbox.enqueue('prefs.update', { reviewDay: 3 }),
    ]);
    expect((await storage.load()).map((entry) => entry.variables)).toEqual([
      { theme: 'dark' },
      { reviewDay: 3 },
    ]);
    expect(send).not.toHaveBeenCalled();
  });

  it('clears everything on log out', async () => {
    const { outbox, storage } = setup({ online: false });
    outbox.setUser(ALICE);
    await outbox.enqueue('prefs.update', { theme: 'dark' });
    await outbox.clear();
    expect(await storage.load()).toEqual([]);
    expect(outbox.getState()).toMatchObject({ entries: [], phase: 'idle' });
  });
});

interface Note {
  id: string;
  text: string;
  version: number;
}

/** A versioned record edited with If-Match, like habits and identities. */
function setupVersioned() {
  const NOTES = ['notes'] as const;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData<Note[]>(NOTES, [{ id: 'n1', text: 'v1 text', version: 1 }]);
  const send = vi.fn<(change: { id: string; version: number; text: string }) => Promise<unknown>>(
    () => Promise.resolve(),
  );
  const operation: OutboxOperation<{ id: string; version: number; text: string }, Note[]> = {
    label: 'Note changes',
    describe: ({ text }) => `“${text}”`,
    send,
    optimistic: {
      queryKey: NOTES,
      apply: (notes, change) =>
        notes.map((note) =>
          note.id === change.id
            ? { ...note, text: change.text, version: Math.max(note.version, change.version + 1) }
            : note,
        ),
    },
    rebase: (change, { latest, current }) => {
      const version =
        latest?.find((note) => note.id === change.id)?.version ??
        (current as Note | undefined)?.version;
      return version === undefined ? undefined : { ...change, version };
    },
  };
  const outbox = new Outbox({
    storage: memoryOutboxStorage(),
    queryClient,
    operations: { 'note.update': operation },
    isOnline: () => true,
    retryDelaysMs: [20],
    channelName: null,
  });
  outbox.setUser(ALICE);
  const conflict = () =>
    new ApiError(409, 'VERSION_CONFLICT', 'This note was changed on another device.', [], 'r1', {
      id: 'n1',
      text: 'their text',
      version: 2,
    });
  return { outbox, queryClient, send, conflict, NOTES };
}

describe('Outbox: edits that conflict with another device (409)', () => {
  it('holds the change as a conflict instead of reporting it as rejected', async () => {
    const { outbox, send, conflict } = setupVersioned();
    send.mockRejectedValueOnce(conflict());
    await outbox.enqueue('note.update', { id: 'n1', version: 1, text: 'my text' });
    await outbox.flush();

    expect(outbox.getState()).toMatchObject({
      entries: [],
      rejected: [],
      conflicts: [
        {
          label: '“my text”',
          message: 'This note was changed on another device.',
          current: { version: 2 },
        },
      ],
    });
  });

  it('"Use the latest version" drops my change', async () => {
    const { outbox, send, conflict } = setupVersioned();
    send.mockRejectedValueOnce(conflict());
    await outbox.enqueue('note.update', { id: 'n1', version: 1, text: 'my text' });
    await outbox.flush();

    await outbox.resolveConflict(outbox.getState().conflicts[0]!.id, 'latest');
    await outbox.flush();
    expect(outbox.getState().conflicts).toEqual([]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('"Keep my changes" sends them again on top of the latest version', async () => {
    const { outbox, queryClient, send, conflict, NOTES } = setupVersioned();
    send.mockRejectedValueOnce(conflict());
    await outbox.enqueue('note.update', { id: 'n1', version: 1, text: 'my text' });
    await outbox.flush();
    // The refetch after the conflict brought the other device's version.
    queryClient.setQueryData<Note[]>(NOTES, [{ id: 'n1', text: 'their text', version: 3 }]);

    await outbox.resolveConflict(outbox.getState().conflicts[0]!.id, 'mine');
    await outbox.flush();
    expect(send).toHaveBeenLastCalledWith({ id: 'n1', version: 3, text: 'my text' });
    expect(outbox.getState()).toMatchObject({ entries: [], conflicts: [] });
  });

  it('chains edits made offline: each one is based on the version the previous leaves', async () => {
    const { outbox, queryClient, send, NOTES } = setupVersioned();
    await outbox.enqueue('note.update', { id: 'n1', version: 1, text: 'first' });
    const afterFirst = queryClient.getQueryData<Note[]>(NOTES)![0]!;
    expect(afterFirst).toEqual({ id: 'n1', text: 'first', version: 2 });
    await outbox.enqueue('note.update', { id: 'n1', version: afterFirst.version, text: 'second' });

    // Re-applied on data where the first edit already landed, nothing is counted twice.
    expect(
      outbox.withPendingChanges(NOTES, [{ id: 'n1', text: 'first', version: 2 }] as Note[]),
    ).toEqual([{ id: 'n1', text: 'second', version: 3 }]);

    await outbox.flush();
    expect(send.mock.calls.map(([change]) => change.version)).toEqual([1, 2]);
  });

  it('other errors of a versioned edit are still reported as rejected', async () => {
    const { outbox, send } = setupVersioned();
    send.mockRejectedValueOnce(new ApiError(409, 'ARCHIVED', 'This note is archived.'));
    await outbox.enqueue('note.update', { id: 'n1', version: 1, text: 'my text' });
    await outbox.flush();
    expect(outbox.getState()).toMatchObject({
      conflicts: [],
      rejected: [{ label: '“my text”', message: 'This note is archived.' }],
    });
  });
});

describe('indexedDbOutboxStorage', () => {
  beforeEach(async () => {
    await indexedDbOutboxStorage().save([]);
  });

  it('round-trips entries through IndexedDB and skips corrupt ones', async () => {
    const storage = indexedDbOutboxStorage();
    const entry = {
      id: '1',
      userId: ALICE,
      kind: 'prefs.update',
      variables: { theme: 'dark' },
      createdAt: '2026-11-28T10:00:00.000Z',
    };
    await storage.save([entry, { nonsense: true } as never]);
    expect(await indexedDbOutboxStorage().load()).toEqual([entry]);
  });
});

describe('Outbox: one change that edits several cached queries', () => {
  const LOG = ['log'] as const;
  const DAYS = ['days'] as const;

  function setupMulti() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData<string[]>(LOG, []);
    queryClient.setQueryData<Record<string, string>>(DAYS, { mon: 'done' });
    const send = vi.fn<(slip: { id: string; day: string }) => Promise<unknown>>(() =>
      Promise.resolve(),
    );
    // Like a slip-up: it adds to a log AND marks the day missed. Both parts are idempotent.
    const operation: OutboxOperation<{ id: string; day: string }, string[]> = {
      label: 'Slip-up',
      send,
      optimistic: {
        queryKey: LOG,
        apply: (log, { id }) => (log.includes(id) ? log : [...log, id]),
      },
      alsoUpdates: [
        {
          queryKey: DAYS,
          apply: (days: Record<string, string>, { day }: { id: string; day: string }) =>
            days[day] === 'missed' ? days : { ...days, [day]: 'missed' },
        },
      ],
    };
    const network = { online: false };
    const outbox = new Outbox({
      storage: memoryOutboxStorage(),
      queryClient,
      operations: { 'slip.log': operation },
      isOnline: () => network.online,
      retryDelaysMs: [20],
      channelName: null,
    });
    outbox.setUser(ALICE);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    return { outbox, queryClient, send, network, invalidate };
  }

  it('applies every part at once, on top of refetches, and refetches every query once sent', async () => {
    const { outbox, queryClient, send, network, invalidate } = setupMulti();
    await outbox.enqueue('slip.log', { id: 's1', day: 'mon' });
    expect(queryClient.getQueryData(LOG)).toEqual(['s1']);
    expect(queryClient.getQueryData(DAYS)).toEqual({ mon: 'missed' });

    // A refetch of either query (the change isn't sent yet) keeps it on screen, once.
    expect(outbox.withPendingChanges(DAYS, { mon: 'done', tue: 'done' })).toEqual({
      mon: 'missed',
      tue: 'done',
    });
    expect(outbox.withPendingChanges(LOG, ['s1'])).toEqual(['s1']);
    await outbox.reapplyPendingChanges();
    expect(queryClient.getQueryData(LOG)).toEqual(['s1']);

    network.online = true;
    await outbox.flush();
    expect(send).toHaveBeenCalledExactlyOnceWith({ id: 's1', day: 'mon' });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: LOG });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: DAYS });
  });
});
