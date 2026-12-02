import { emptySyncChanges, type HabitEntry, type SyncPullResponse, syncKeys } from '@habit/shared';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authResponse, mockApi, testSettings } from '../../test/mock-api';
import { testHabit } from '../../test/mock-designer-api';
import { testEntry } from '../../test/mock-tracker-api';
import { clearSession, startSession } from '../auth-session';
import { memoryOutboxStorage } from '../persistence';
import { queryKeys } from '../query-keys';
import { Outbox, type OutboxOperation } from './outbox';
import { SyncClient, syncQueryKey } from './pull';

const habit = testHabit({ startDate: '2026-11-01' });

const pull = (changes: Partial<SyncPullResponse> = {}): SyncPullResponse => ({
  cursor: new Date().toISOString(),
  full: false,
  settings: null,
  ...emptySyncChanges(),
  ...changes,
});

function setup(responses: SyncPullResponse[]) {
  const queue = [...responses];
  const api = mockApi({
    'GET /sync/pull': () => ({ body: queue.shift() ?? pull() }),
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const send = vi.fn(() => new Promise<void>(() => {})); // never sent: stays queued
  const addEntry: OutboxOperation<HabitEntry, HabitEntry[]> = {
    label: 'Check-in',
    send,
    optimistic: {
      queryKey: queryKeys.entries,
      apply: (entries, entry) =>
        entries.some((e) => e.id === entry.id) ? entries : [...entries, entry],
    },
  };
  const outbox = new Outbox({
    storage: memoryOutboxStorage(),
    queryClient,
    operations: { 'entry.add': addEntry },
    isOnline: () => true,
    channelName: null,
  });
  const sync = new SyncClient(queryClient, outbox);
  return { api, queryClient, outbox, sync };
}

describe('SyncClient', () => {
  beforeEach(() => startSession(authResponse()));
  afterEach(() => clearSession());

  it('fills every collection query from one pull, then sends the cursor back', async () => {
    const first = testEntry(habit.id, '2026-11-02', 'done');
    const { api, queryClient, sync } = setup([
      pull({
        full: true,
        cursor: '2026-12-01T10:00:00.000Z',
        settings: testSettings,
        habits: { changed: [habit], deleted: [] },
        entries: { changed: [first], deleted: [] },
      }),
    ]);

    await sync.pull();
    expect(queryClient.getQueryData(queryKeys.habits)).toEqual([habit]);
    expect(queryClient.getQueryData(queryKeys.entries)).toEqual([first]);
    expect(queryClient.getQueryData(queryKeys.settings)).toEqual(testSettings);
    // Screens never opened on this device have their data too.
    expect(queryClient.getQueryData(queryKeys.scorecard)).toEqual([]);
    expect(queryClient.getQueryData(queryKeys.environment)).toEqual([]);

    await sync.pull();
    const calls = api.callsTo('GET /sync/pull');
    expect(calls[0]!.query.get('cursor')).toBeNull();
    expect(calls[1]!.query.get('cursor')).toBe('2026-12-01T10:00:00.000Z');
  });

  it('merges a delta: changed records replace theirs, deleted ones go', async () => {
    const kept = testEntry(habit.id, '2026-11-02', 'done');
    const removed = testEntry(habit.id, '2026-11-03', 'done');
    const changed = testEntry(habit.id, '2026-11-02', 'missed');
    const { queryClient, sync } = setup([
      pull({ full: true, entries: { changed: [kept, removed], deleted: [] } }),
      pull({ entries: { changed: [changed], deleted: [syncKeys.entries(removed)] } }),
    ]);
    await sync.pull();
    await sync.pull();
    expect(queryClient.getQueryData(queryKeys.entries)).toEqual([changed]);
    expect(sync.snapshot()?.entries).toEqual([changed]);
  });

  it('keeps unsent changes on top of what was pulled', async () => {
    const { queryClient, outbox, sync } = setup([pull({ full: true })]);
    outbox.setUser(authResponse().user.id);
    await sync.pull();
    const offline = testEntry(habit.id, '2026-11-05', 'done');
    await outbox.enqueue('entry.add', offline);

    await sync.pull();
    expect(queryClient.getQueryData(queryKeys.entries)).toEqual([offline]);
    // The device's copy of the server's data doesn't have it: it isn't on the server yet.
    expect(sync.snapshot()?.entries).toEqual([]);
  });

  it('a collection query reads from a pull, and pulls asked for at once share one', async () => {
    const entry = testEntry(habit.id, '2026-11-02', 'done');
    const { api, queryClient, sync } = setup([
      pull({ full: true, entries: { changed: [entry], deleted: [] } }),
    ]);
    const [entries, habits] = await Promise.all([
      queryClient.fetchQuery(sync.query(queryKeys.entries)),
      queryClient.fetchQuery(sync.query(queryKeys.habits)),
    ]);
    expect(entries).toEqual([entry]);
    expect(habits).toEqual([]);
    // The second asked while the first ran: one more pull after it, never more.
    expect(api.callsTo('GET /sync/pull').length).toBeLessThanOrEqual(2);
    expect(queryClient.getQueryData(syncQueryKey)).toBeDefined();
  });

  it('a pull asked for while one runs gets a fresh one after it', async () => {
    const { api, sync } = setup([pull({ full: true })]);
    const first = sync.pull();
    const second = sync.pull();
    const third = sync.pull();
    expect(second).toBe(third);
    await Promise.all([first, second]);
    expect(api.callsTo('GET /sync/pull')).toHaveLength(2);
  });
});
