import {
  localDateToUtcMidnight,
  type ReviewDecision,
  type ReviewDraftInput,
  utcMidnightToLocalDate,
  type WeeklyReview,
  WeeklyReviewSchema,
} from '@habit/shared';
import type { Prisma, WeeklyReview as ReviewRow } from '../../generated/prisma/client.js';

/**
 * The API view of a weekly review. The JSONB columns are parsed with the shared schema, so a
 * malformed value can never reach a client (it fails loudly here instead).
 */
export function toReviewResponse(row: ReviewRow): WeeklyReview {
  return WeeklyReviewSchema.parse({
    id: row.id,
    weekStart: utcMidnightToLocalDate(row.weekStart),
    status: row.status,
    habitStats: row.habitStats,
    identityVotes: row.identityVotes,
    reflection: row.reflection,
    decisions: row.decisions,
    focusNextWeek: row.focusNextWeek,
    weekRating: row.weekRating,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  });
}

/** Plain JSON for a JSONB column (drops `undefined` keys, which JSON can't hold). */
export const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

/**
 * The columns a draft save writes. `decisions` keeps only what the saved review freezes
 * (`reviewDecisionOf`): the dialog's apply-only fields (measure, schedule, fullVersion) aren't
 * stored between steps, so resuming a draft re-suggests them rather than restoring the exact pick.
 */
export function toDraftColumns(draft: ReviewDraftInput, decisions: readonly ReviewDecision[]) {
  return {
    reflection: json(draft.reflection),
    decisions: json(decisions),
    focusNextWeek: draft.focusNextWeek,
    weekRating: draft.weekRating,
  };
}

export const weekStartColumn = localDateToUtcMidnight;
