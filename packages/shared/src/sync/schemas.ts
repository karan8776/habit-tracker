import { z } from 'zod';
import { SettingsSchema, type Settings } from '../api/account.js';
import { HabitContractSchema, type HabitContract } from '../contract/schemas.js';
import { HabitSchema, IdentitySchema, type Habit, type Identity } from '../designer/schemas.js';
import {
  EnvironmentCueSchema,
  EnvironmentSpaceSchema,
  type EnvironmentCue,
} from '../environment/schemas.js';
import { SavedPeriodicReviewSchema, type SavedPeriodicReview } from '../periodic-review/schemas.js';
import { ScorecardItemSchema, type ScorecardItem } from '../scorecard/schemas.js';
import {
  ObstaclePlanSchema,
  SlipUpSchema,
  type ObstaclePlan,
  type SlipUp,
} from '../slip-ups/schemas.js';
import { HabitEntrySchema, type HabitEntry } from '../tracker/schemas.js';
import { WeeklyReviewSchema, type WeeklyReview } from '../weekly-review/schemas.js';

/*
 * Full offline-first sync (docs/06-api-and-sync.md §5): `GET /sync/pull?cursor=` returns every
 * record that changed since the cursor, and the keys of every record deleted since then, so a
 * device that was offline for months catches up in one request. Without a cursor (or with one
 * older than the server keeps deletions for) it answers with everything (`full: true`).
 */

/** How long the server remembers deletions. A device away longer gets everything again. */
export const SYNC_TOMBSTONE_RETENTION_DAYS = 180;
/**
 * The next cursor is this far before the pull started, so a change committed while the pull ran
 * (or stamped by a server whose clock is a little behind) is sent again next time. Records are
 * merged by key, so getting one twice is harmless.
 */
export const SYNC_CURSOR_OVERLAP_MS = 60_000;

export const SyncPullQuerySchema = z.object({
  /** The `cursor` of the previous pull. Omit it to get everything. */
  cursor: z.iso.datetime().optional(),
});
export type SyncPullQuery = z.infer<typeof SyncPullQuerySchema>;

/** A space without its cues: cues come in their own collection, so each changes on its own. */
export const SyncSpaceSchema = EnvironmentSpaceSchema.omit({ cues: true });
export type SyncSpace = z.infer<typeof SyncSpaceSchema>;

const changesOf = <T extends z.ZodType>(record: T) =>
  z.object({
    /** Created or changed since the cursor (everything with `full`). */
    changed: z.array(record),
    /** Keys (`syncKeys`) of the records deleted since the cursor. Empty with `full`. */
    deleted: z.array(z.string()),
  });

export const SyncPullResponseSchema = z.object({
  /** Send it back as `?cursor=` on the next pull. */
  cursor: z.iso.datetime(),
  /** Everything, not changes: replace what the device has. */
  full: z.boolean(),
  /** The settings, or null when they haven't changed. */
  settings: SettingsSchema.nullable(),
  identities: changesOf(IdentitySchema),
  habits: changesOf(HabitSchema),
  entries: changesOf(HabitEntrySchema),
  /** Live plans only: a plan deleted (soft) since the cursor is in `deleted`. */
  plans: changesOf(ObstaclePlanSchema),
  slipUps: changesOf(SlipUpSchema),
  reviews: changesOf(WeeklyReviewSchema),
  periodicReviews: changesOf(SavedPeriodicReviewSchema),
  scorecard: changesOf(ScorecardItemSchema),
  contracts: changesOf(HabitContractSchema),
  spaces: changesOf(SyncSpaceSchema),
  cues: changesOf(EnvironmentCueSchema),
});
export type SyncPullResponse = z.infer<typeof SyncPullResponseSchema>;

/** What a device keeps of the server's data: the last pull's cursor and every record. */
export interface SyncSnapshot {
  cursor: string;
  settings: Settings | null;
  identities: Identity[];
  habits: Habit[];
  entries: HabitEntry[];
  plans: ObstaclePlan[];
  slipUps: SlipUp[];
  reviews: WeeklyReview[];
  periodicReviews: SavedPeriodicReview[];
  scorecard: ScorecardItem[];
  contracts: HabitContract[];
  spaces: SyncSpace[];
  cues: EnvironmentCue[];
}

export type SyncCollection = Exclude<keyof SyncSnapshot, 'cursor' | 'settings'>;

/**
 * Each collection's record key: what a deletion names, and what records are merged by. It is the
 * record's natural key, so it matches on every device (a check-in is one per habit and day, even
 * if two devices created it). The database triggers that record deletions use the same keys
 * (migration `sync_tombstones`).
 */
export const syncKeys: { [C in SyncCollection]: (record: SyncSnapshot[C][number]) => string } = {
  identities: (r) => r.id,
  habits: (r) => r.id,
  entries: (r) => `${r.habitId}:${r.date}`,
  plans: (r) => r.id,
  slipUps: (r) => r.id,
  reviews: (r) => r.weekStart,
  periodicReviews: (r) => `${r.kind}:${r.period}`,
  scorecard: (r) => r.id,
  contracts: (r) => r.habitId,
  spaces: (r) => r.id,
  cues: (r) => r.id,
};

export const SYNC_COLLECTIONS = Object.keys(syncKeys) as SyncCollection[];

function merge<T>(
  records: readonly T[],
  changes: { changed: readonly T[]; deleted: readonly string[] },
  keyOf: (record: T) => string,
): T[] {
  const byKey = new Map(records.map((record) => [keyOf(record), record]));
  for (const key of changes.deleted) byKey.delete(key);
  for (const record of changes.changed) byKey.set(keyOf(record), record);
  return [...byKey.values()];
}

/**
 * Applies a pull to what the device has (null: nothing yet). A `full` pull replaces it; otherwise
 * deletions are removed and changed records replace the ones with the same key. Pure, and
 * idempotent: applying the same pull twice gives the same snapshot.
 */
export function applySyncPull(base: SyncSnapshot | null, pull: SyncPullResponse): SyncSnapshot {
  const from = pull.full || !base ? null : base;
  const next = { cursor: pull.cursor, settings: pull.settings ?? from?.settings ?? null };
  const collections = Object.fromEntries(
    SYNC_COLLECTIONS.map((name) => {
      const keyOf = syncKeys[name] as (record: unknown) => string;
      const changes = pull[name] as { changed: unknown[]; deleted: string[] };
      return [name, merge<unknown>(from?.[name] ?? [], changes, keyOf)];
    }),
  );
  return { ...next, ...collections } as SyncSnapshot;
}

/** An empty pull: nothing changed (for tests and the fake API). */
export function emptySyncChanges(): Omit<SyncPullResponse, 'cursor' | 'full' | 'settings'> {
  return Object.fromEntries(
    SYNC_COLLECTIONS.map((name) => [name, { changed: [], deleted: [] }]),
  ) as unknown as Omit<SyncPullResponse, 'cursor' | 'full' | 'settings'>;
}
