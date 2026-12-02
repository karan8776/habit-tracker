import { describe, expect, it } from 'vitest';
import type { HabitEntry } from '../tracker/schemas.js';
import { savedHabit } from '../designer/fixtures.test-utils.js';
import {
  applySyncPull,
  emptySyncChanges,
  SyncPullQuerySchema,
  SyncPullResponseSchema,
  type SyncPullResponse,
  syncKeys,
} from './schemas.js';

const HABIT = '00000000-0000-4000-8000-000000000001';
let nextId = 0;
const entry = (date: string, overrides: Partial<HabitEntry> = {}): HabitEntry => ({
  id: `00000000-0000-4000-8000-${String((nextId += 1)).padStart(12, '0')}`,
  habitId: HABIT,
  date,
  status: 'done',
  value: null,
  note: null,
  skipReason: null,
  version: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const pull = (changes: Partial<SyncPullResponse> = {}): SyncPullResponse => ({
  cursor: '2026-06-01T00:00:00.000Z',
  full: false,
  settings: null,
  ...emptySyncChanges(),
  ...changes,
});

describe('SyncPullQuerySchema', () => {
  it('takes an optional ISO cursor', () => {
    expect(SyncPullQuerySchema.parse({})).toEqual({});
    expect(SyncPullQuerySchema.parse({ cursor: '2026-06-01T00:00:00.000Z' }).cursor).toBe(
      '2026-06-01T00:00:00.000Z',
    );
    expect(SyncPullQuerySchema.safeParse({ cursor: 'yesterday' }).success).toBe(false);
  });
});

describe('applySyncPull', () => {
  it('starts from a full pull', () => {
    const habit = savedHabit();
    const snapshot = applySyncPull(
      null,
      pull({ full: true, habits: { changed: [habit], deleted: [] } }),
    );
    expect(snapshot.cursor).toBe('2026-06-01T00:00:00.000Z');
    expect(snapshot.habits).toEqual([habit]);
    expect(snapshot.entries).toEqual([]);
    expect(snapshot.settings).toBeNull();
    expect(SyncPullResponseSchema.safeParse(pull()).success).toBe(true);
  });

  it('a full pull replaces everything the device had', () => {
    const base = applySyncPull(
      null,
      pull({ full: true, entries: { changed: [entry('2026-05-01')], deleted: [] } }),
    );
    const next = applySyncPull(base, pull({ full: true }));
    expect(next.entries).toEqual([]);
  });

  it('merges changes by key and removes deletions', () => {
    const first = entry('2026-05-01');
    const second = entry('2026-05-02');
    const base = applySyncPull(
      null,
      pull({ full: true, entries: { changed: [first, second], deleted: [] } }),
    );
    // Another device re-created the 1st (a new id, same habit and day) and deleted the 2nd.
    const recreated = entry('2026-05-01', { status: 'missed' });
    const next = applySyncPull(
      base,
      pull({
        cursor: '2026-06-02T00:00:00.000Z',
        entries: { changed: [recreated], deleted: [syncKeys.entries(second)] },
      }),
    );
    expect(next.entries).toEqual([recreated]);
    expect(next.cursor).toBe('2026-06-02T00:00:00.000Z');
  });

  it('keeps the settings when they did not change, and is idempotent', () => {
    const settings = {
      weekStartsOn: 1 as const,
      reviewDay: 0 as const,
      timezone: 'Asia/Kolkata',
      theme: 'system' as const,
      onboardingDone: true,
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const base = applySyncPull(null, pull({ full: true, settings }));
    const change = pull({ entries: { changed: [entry('2026-05-03')], deleted: [] } });
    const once = applySyncPull(base, change);
    expect(once.settings).toEqual(settings);
    expect(applySyncPull(once, change)).toEqual(once);
  });

  it('uses natural keys that match on every device', () => {
    expect(syncKeys.entries(entry('2026-05-01'))).toBe(`${HABIT}:2026-05-01`);
    expect(syncKeys.contracts({ habitId: HABIT } as never)).toBe(HABIT);
    expect(syncKeys.periodicReviews({ kind: 'month', period: '2026-05' } as never)).toBe(
      'month:2026-05',
    );
  });
});
