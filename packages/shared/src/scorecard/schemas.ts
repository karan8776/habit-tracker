import { z } from 'zod';
import { RecordIdParamsSchema } from '../designer/schemas.js';

/*
 * Habits Scorecard (docs/modules/05-scorecard.md): the awareness exercise from Atomic Habits
 * ch. 4. The person lists what they do in a normal day and rates each behaviour + (a good habit),
 * − (a bad one) or = (neutral). Nothing is scheduled or tracked: it is only noticing.
 */

export const SCORECARD_RATINGS = ['positive', 'negative', 'neutral'] as const;
export const ScorecardRatingSchema = z.enum(SCORECARD_RATINGS, { error: 'Rate it +, − or =' });
export type ScorecardRating = z.infer<typeof ScorecardRatingSchema>;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const SCORECARD_BEHAVIOR_MAX = 120;
/** The most items one scorecard holds (a day has only so many habits). */
export const SCORECARD_MAX_ITEMS = 60;

/** `PUT /scorecard/:id` (create; the client picks the id so a retry is idempotent). */
export const ScorecardItemInputSchema = z.object({
  behavior: z
    .string({ error: 'What do you do?' })
    .trim()
    .min(1, 'What do you do?')
    .max(SCORECARD_BEHAVIOR_MAX, `Keep it under ${SCORECARD_BEHAVIOR_MAX} characters`),
  /** "07:00": when in the day it happens, so the list reads like a day. Optional. */
  timeOfDay: z
    .string()
    .nullish()
    .refine((value) => !value || TIME_PATTERN.test(value), 'Use a time like 07:30')
    .transform((value) => value || null),
  rating: ScorecardRatingSchema,
});
export type ScorecardItemInput = z.infer<typeof ScorecardItemInputSchema>;

/** `PATCH /scorecard/:id`: only the changed fields. */
export const ScorecardItemPatchSchema = ScorecardItemInputSchema.partial()
  .extend({ timeOfDay: ScorecardItemInputSchema.shape.timeOfDay.optional() })
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), {
    message: 'Nothing to update',
  });
export type ScorecardItemPatch = z.infer<typeof ScorecardItemPatchSchema>;

export const ScorecardItemSchema = z.object({
  id: z.uuid(),
  behavior: z.string(),
  timeOfDay: z.string().nullable(),
  rating: ScorecardRatingSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ScorecardItem = z.infer<typeof ScorecardItemSchema>;

export const ScorecardListResponseSchema = z.object({ items: z.array(ScorecardItemSchema) });
export type ScorecardListResponse = z.infer<typeof ScorecardListResponseSchema>;

export { RecordIdParamsSchema };

/* ---------- Pure rules ---------- */

type Sortable = Pick<ScorecardItem, 'timeOfDay' | 'createdAt' | 'id'>;

/** A day in order: timed items by time, then the untimed ones in the order they were added. */
export function sortScorecard<T extends Sortable>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.timeOfDay && b.timeOfDay && a.timeOfDay !== b.timeOfDay) {
      return a.timeOfDay < b.timeOfDay ? -1 : 1;
    }
    if (a.timeOfDay && !b.timeOfDay) return -1;
    if (!a.timeOfDay && b.timeOfDay) return 1;
    return a.createdAt === b.createdAt
      ? a.id.localeCompare(b.id)
      : a.createdAt.localeCompare(b.createdAt);
  });
}

/**
 * Applies a PATCH to an item: only the fields it names change. The API and the web app's cache
 * (an edit made offline) both use this.
 */
export function withScorecardChanges<
  T extends Pick<ScorecardItem, 'behavior' | 'timeOfDay' | 'rating'>,
>(item: T, patch: ScorecardItemPatch): T {
  return {
    ...item,
    ...(patch.behavior !== undefined && { behavior: patch.behavior }),
    ...(patch.timeOfDay !== undefined && { timeOfDay: patch.timeOfDay }),
    ...(patch.rating !== undefined && { rating: patch.rating }),
  };
}

export interface ScorecardSummary {
  positive: number;
  negative: number;
  neutral: number;
  total: number;
  /** Share of rated behaviours that are positive, 0–100, or null with nothing rated. */
  positivePercent: number | null;
}

export function summarizeScorecard(
  items: readonly Pick<ScorecardItem, 'rating'>[],
): ScorecardSummary {
  const count = (rating: ScorecardRating) => items.filter((item) => item.rating === rating).length;
  const [positive, negative, neutral] = [count('positive'), count('negative'), count('neutral')];
  const total = items.length;
  return {
    positive,
    negative,
    neutral,
    total,
    positivePercent: total === 0 ? null : Math.round((positive / total) * 100),
  };
}
