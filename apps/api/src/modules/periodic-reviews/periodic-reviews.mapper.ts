import {
  type PeriodicReview,
  periodicReviewOf,
  PeriodReflectionSchema,
  PeriodStatsSchema,
  type PeriodKind,
  type PeriodStats,
  type PeriodReviewStatus,
  type SavedPeriodicReview,
} from '@habit/shared';
import type { PeriodicReview as PeriodicReviewRow } from '../../generated/prisma/client.js';

/** The saved reflection, read back through the schema (it fills in anything older rows lack). */
export const reflectionOf = (row: PeriodicReviewRow | null) =>
  PeriodReflectionSchema.parse(row?.reflection ?? {});

/** The frozen stats of a completed review (a draft has none). */
export const frozenStatsOf = (row: PeriodicReviewRow): PeriodStats | null =>
  row.status === 'completed' && row.stats ? PeriodStatsSchema.parse(row.stats) : null;

/** A saved review, whole: what `GET /periodic-reviews` lists. */
export function toSavedResponse(row: PeriodicReviewRow): SavedPeriodicReview {
  const stats = frozenStatsOf(row);
  return {
    kind: row.kind as PeriodKind,
    period: row.period,
    status: row.status as PeriodReviewStatus,
    reflection: reflectionOf(row),
    stats,
    rate: stats?.insights.overall.rate ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toPeriodicReviewResponse(
  kind: PeriodKind,
  period: string,
  row: PeriodicReviewRow | null,
  stats: PeriodStats,
  today: string,
): PeriodicReview {
  return periodicReviewOf(kind, period, row && toSavedResponse(row), stats, today);
}
