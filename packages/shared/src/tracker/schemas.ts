import { z } from 'zod';
import { LocalDateSchema } from '../dates.js';

/*
 * Module 2 · Tracker: check-ins (docs/03-data-model.md §3.3, docs/modules/02-tracker.md).
 * One entry per habit per day, keyed by `(habitId, date)`. The API validates with these schemas and
 * the web app builds its check-ins with the very same ones.
 */

/**
 * - `done`: build: the full version · break: stayed clean
 * - `minimum`: build: the 2-minute version (or a value below the target) · break: not used
 * - `skipped`: planned rest or excused (sick, travel). Neutral, but counted in the weekly review
 * - `missed`: build: explicitly missed · break: slipped
 */
export const ENTRY_STATUSES = ['done', 'minimum', 'skipped', 'missed'] as const;
export const EntryStatusSchema = z.enum(ENTRY_STATUSES, {
  error: 'Choose done, minimum, skipped or missed',
});
export type EntryStatus = z.infer<typeof EntryStatusSchema>;

/** A completion is a vote for the identity: the full version or the 2-minute version. */
export const COMPLETION_STATUSES = ['done', 'minimum'] as const satisfies readonly EntryStatus[];
export const isCompletion = (status: string | undefined): status is 'done' | 'minimum' =>
  status === 'done' || status === 'minimum';

export const ENTRY_VALUE_MAX = 100_000;
export const ENTRY_NOTE_MAX = 500;
export const SKIP_REASON_MAX = 120;

/** Suggested skip reasons (Today's skip sheet). Any short text is allowed. */
export const SKIP_REASONS = ['Sick', 'Travel', 'Rest day'] as const;

const tooLong = (max: number) => `Keep it under ${max} characters`;

/** Optional text: trimmed; empty, null or missing all mean "none" (null), because a PUT replaces. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, tooLong(max))
    .nullish()
    .transform((value) => value || null);

/**
 * `PUT /habits/:habitId/entries/:date`: the day's check-in, as a whole (an upsert: the last write
 * wins, and fields left out are cleared). For count and duration habits, `value` decides between
 * `done` and `minimum` (see `normalizedCheckIn`).
 */
export const EntryInputSchema = z
  .object({
    status: EntryStatusSchema,
    /** Count or minutes, for count and duration habits. Only with `done` or `minimum`. */
    value: z
      .number({ error: 'Enter a number' })
      .min(0, 'Enter 0 or more')
      .max(ENTRY_VALUE_MAX, 'That number is too big')
      .nullish()
      .transform((value) => value ?? null),
    note: optionalText(ENTRY_NOTE_MAX),
    /** Why the day was skipped ("Sick", "Travel"…). Only with `skipped`. */
    skipReason: optionalText(SKIP_REASON_MAX),
  })
  .superRefine((input, ctx) => {
    if (input.value !== null && !isCompletion(input.status)) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'A value can only be logged when the habit was done',
      });
    }
    if (input.skipReason !== null && input.status !== 'skipped') {
      ctx.addIssue({
        code: 'custom',
        path: ['skipReason'],
        message: 'A skip reason goes with a skipped day',
      });
    }
  });
/** What a client sends (optional fields may be left out). */
export type CheckInRequest = z.input<typeof EntryInputSchema>;
/** A parsed check-in: every field present, `null` when not set. */
export type EntryInput = z.output<typeof EntryInputSchema>;

export const EntryParamsSchema = z.object({
  habitId: z.uuid({ error: 'Unknown habit' }),
  date: LocalDateSchema,
});
export type EntryParams = z.infer<typeof EntryParamsSchema>;

/** The default range of `GET /entries` without `from`: the last 90 days. */
export const ENTRY_LIST_DEFAULT_DAYS = 90;

/** `GET /entries?from=&to=&habitId=`. Both dates are inclusive. */
export const EntryListQuerySchema = z
  .object({
    from: LocalDateSchema.optional(),
    to: LocalDateSchema.optional(),
    habitId: z.uuid({ error: 'Unknown habit' }).optional(),
  })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    path: ['to'],
    message: '`to` must be on or after `from`',
  });
export type EntryListQuery = z.infer<typeof EntryListQuerySchema>;

/** A check-in as the API returns it. Optional fields are `null`. */
export const HabitEntrySchema = z.object({
  id: z.uuid(),
  habitId: z.uuid(),
  date: LocalDateSchema,
  status: EntryStatusSchema,
  value: z.number().nullable(),
  note: z.string().nullable(),
  skipReason: z.string().nullable(),
  /** +1 on every change. Entries are last-write-wins, so it's informational. */
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type HabitEntry = z.infer<typeof HabitEntrySchema>;

export const EntryListResponseSchema = z.object({ items: z.array(HabitEntrySchema) });
export type EntryListResponse = z.infer<typeof EntryListResponseSchema>;

/** Just what the tracker's rules read from an entry. */
export type EntryFacts = Pick<HabitEntry, 'habitId' | 'date' | 'status'> &
  Partial<Pick<HabitEntry, 'value'>>;
