import { z } from 'zod';
import { SettingsSchema } from '../api/account.js';
import { compareLocalDates } from '../dates.js';
import { habitInputOf } from '../designer/habit-changes.js';
import {
  type Habit,
  HabitInputSchema,
  HabitSchema,
  IdentitySchema,
  type RuleIssue,
} from '../designer/schemas.js';
import { ObstaclePlanSchema, SlipUpSchema } from '../slip-ups/schemas.js';
import { HabitEntrySchema } from './schemas.js';

/*
 * Data portability (docs/06-api-and-sync.md §2.8, docs/modules/02-tracker.md §3.7): all of the
 * user's data as one JSON file (`GET /export`), and restoring it (`POST /import`).
 */

export const EXPORT_FORMAT = 'habit-tracker-export';
export const EXPORT_VERSION = 1;

/** Generous upper bounds, so a malformed file can't make the server work forever. */
export const EXPORT_LIMITS = {
  identities: 1_000,
  habits: 1_000,
  entries: 250_000,
  obstaclePlans: 10_000,
  slipUps: 50_000,
} as const;

/** The preferences in an export (the timestamp isn't part of the data). */
export const ExportSettingsSchema = SettingsSchema.omit({ updatedAt: true });
export type ExportSettings = z.infer<typeof ExportSettingsSchema>;

/**
 * An if-then plan in an export: deleted plans are included (with `deletedAt`), because the
 * slip-ups that used them keep pointing at them.
 */
export const ExportedPlanSchema = ObstaclePlanSchema.extend({
  deletedAt: z.iso.datetime().nullable().default(null),
});
export type ExportedPlan = z.infer<typeof ExportedPlanSchema>;

export const ExportFileSchema = z.object({
  format: z.literal(EXPORT_FORMAT, { error: 'This isn’t a Habit Tracker export file' }),
  version: z.literal(EXPORT_VERSION, { error: 'This export was made by a newer version' }),
  exportedAt: z.iso.datetime(),
  /** Who it was exported from. Informational: importing never changes the account. */
  account: z.object({ email: z.string(), name: z.string().nullable() }).optional(),
  settings: ExportSettingsSchema.optional(),
  identities: z.array(IdentitySchema).max(EXPORT_LIMITS.identities),
  habits: z.array(HabitSchema).max(EXPORT_LIMITS.habits),
  entries: z.array(HabitEntrySchema).max(EXPORT_LIMITS.entries),
  /** Added in Phase 4: files exported before then have none. */
  obstaclePlans: z.array(ExportedPlanSchema).max(EXPORT_LIMITS.obstaclePlans).default([]),
  slipUps: z.array(SlipUpSchema).max(EXPORT_LIMITS.slipUps).default([]),
});
export type ExportFile = z.infer<typeof ExportFileSchema>;
/** An export file as written (the Phase 4 arrays may be missing). */
export type ExportFileInput = z.input<typeof ExportFileSchema>;

/**
 * - `merge`: adds what's missing. Records already in the account (same id, or an entry for the
 *   same habit and day) are kept as they are, and preferences don't change.
 * - `replace`: deletes the account's identities, habits, check-ins, plans and slip-ups first, then
 *   restores the file exactly, preferences included.
 */
export const IMPORT_MODES = ['merge', 'replace'] as const;
export const ImportModeSchema = z.enum(IMPORT_MODES, { error: 'Choose merge or replace' });
export type ImportMode = z.infer<typeof ImportModeSchema>;

export const ImportQuerySchema = z.object({ mode: ImportModeSchema.default('merge') });
export type ImportQuery = z.infer<typeof ImportQuerySchema>;

const CountsSchema = z.object({
  identities: z.number().int().nonnegative(),
  habits: z.number().int().nonnegative(),
  entries: z.number().int().nonnegative(),
  obstaclePlans: z.number().int().nonnegative(),
  slipUps: z.number().int().nonnegative(),
});
export type ImportCounts = z.infer<typeof CountsSchema>;

export const ImportResultSchema = z.object({
  mode: ImportModeSchema,
  /** Records written. */
  imported: CountsSchema,
  /** Records left out because the account already had them (merge only). */
  skipped: CountsSchema,
});
export type ImportResult = z.infer<typeof ImportResultSchema>;

function duplicates(values: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) (seen.has(value) ? repeated : seen).add(value);
  return repeated;
}

/**
 * Checks that an export holds together before it's imported: unique ids, every reference points
 * inside the file, each habit passes the Designer's rules, and each check-in (and slip-up) is on or
 * after its habit's start date, with at most one check-in per habit and day. A slip-up's plan must
 * be one of the same habit's. A stacked-after habit that isn't in the file is only unlinked (the
 * anchor text stays), so it's not an issue.
 */
export function exportFileIssues(file: ExportFile): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const identityIds = new Set(file.identities.map((identity) => identity.id));
  const habits = new Map<string, Habit>(file.habits.map((habit) => [habit.id, habit]));

  const repeatedIdentities = duplicates(file.identities.map((identity) => identity.id));
  file.identities.forEach((identity, index) => {
    if (repeatedIdentities.has(identity.id)) {
      issues.push({ path: ['identities', index, 'id'], message: 'This id appears more than once' });
    }
  });

  const repeatedHabits = duplicates(file.habits.map((habit) => habit.id));
  file.habits.forEach((habit, index) => {
    if (repeatedHabits.has(habit.id)) {
      issues.push({ path: ['habits', index, 'id'], message: 'This id appears more than once' });
    }
    if (habit.identityId !== null && !identityIds.has(habit.identityId)) {
      issues.push({
        path: ['habits', index, 'identityId'],
        message: 'Its identity isn’t in the file',
      });
    }
    const rules = HabitInputSchema.safeParse(habitInputOf(habit));
    for (const issue of rules.success ? [] : rules.error.issues) {
      issues.push({ path: ['habits', index, ...issue.path.map(String)], message: issue.message });
    }
  });

  const repeatedEntries = duplicates(file.entries.map((entry) => entry.id));
  const repeatedDays = duplicates(file.entries.map((entry) => `${entry.habitId} ${entry.date}`));
  file.entries.forEach((entry, index) => {
    const path = (field: string) => ['entries', index, field];
    if (repeatedEntries.has(entry.id)) {
      issues.push({ path: path('id'), message: 'This id appears more than once' });
    }
    const habit = habits.get(entry.habitId);
    if (!habit) {
      issues.push({ path: path('habitId'), message: 'Its habit isn’t in the file' });
      return;
    }
    if (repeatedDays.has(`${entry.habitId} ${entry.date}`)) {
      issues.push({ path: path('date'), message: 'Two check-ins for the same habit and day' });
    }
    if (compareLocalDates(entry.date, habit.startDate) < 0) {
      issues.push({ path: path('date'), message: 'This check-in is before its habit started' });
    }
  });

  const plans = new Map(file.obstaclePlans.map((plan) => [plan.id, plan]));
  const repeatedPlans = duplicates(file.obstaclePlans.map((plan) => plan.id));
  file.obstaclePlans.forEach((plan, index) => {
    if (repeatedPlans.has(plan.id)) {
      issues.push({
        path: ['obstaclePlans', index, 'id'],
        message: 'This id appears more than once',
      });
    }
    if (!habits.has(plan.habitId)) {
      issues.push({
        path: ['obstaclePlans', index, 'habitId'],
        message: 'Its habit isn’t in the file',
      });
    }
  });

  const repeatedSlips = duplicates(file.slipUps.map((slip) => slip.id));
  file.slipUps.forEach((slip, index) => {
    const path = (field: string) => ['slipUps', index, field];
    if (repeatedSlips.has(slip.id)) {
      issues.push({ path: path('id'), message: 'This id appears more than once' });
    }
    const habit = habits.get(slip.habitId);
    if (!habit) {
      issues.push({ path: path('habitId'), message: 'Its habit isn’t in the file' });
      return;
    }
    if (compareLocalDates(slip.date, habit.startDate) < 0) {
      issues.push({ path: path('date'), message: 'This slip-up is before its habit started' });
    }
    for (const field of ['obstaclePlanId', 'newPlanCreated'] as const) {
      const planId = slip[field];
      if (planId !== null && plans.get(planId)?.habitId !== slip.habitId) {
        issues.push({
          path: path(field),
          message: 'Its plan isn’t one of the habit’s in the file',
        });
      }
    }
  });
  return issues;
}
