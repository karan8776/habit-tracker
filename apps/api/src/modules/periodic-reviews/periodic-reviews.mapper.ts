import {
  type PeriodicReview,
  type PeriodicReviewSummary,
  PeriodReflectionSchema,
  PeriodStatsSchema,
  type PeriodKind,
  type PeriodStats,
  periodRange,
  type PeriodReviewStatus,
} from '@habit/shared';
import type { PeriodicReview as PeriodicReviewRow } from '../../generated/prisma/client.js';

/** The saved reflection, read back through the schema (it fills in anything older rows lack). */
export const reflectionOf = (row: PeriodicReviewRow | null) =>
  PeriodReflectionSchema.parse(row?.reflection ?? {});

/** The frozen stats of a completed review. */
export const frozenStatsOf = (row: PeriodicReviewRow): PeriodStats | null =>
  row.stats ? PeriodStatsSchema.parse(row.stats) : null;

export function toPeriodicReviewResponse(
  kind: PeriodKind,
  period: string,
  row: PeriodicReviewRow | null,
  stats: PeriodStats,
  today: string,
): PeriodicReview {
  const range = periodRange(kind, period);
  return {
    kind,
    period,
    from: range.from,
    to: range.to,
    inProgress: range.to >= today,
    status: (row?.status ?? 'draft') as PeriodReviewStatus,
    stats,
    reflection: reflectionOf(row),
    completedAt: row?.completedAt?.toISOString() ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

export function toSummaryResponse(row: PeriodicReviewRow): PeriodicReviewSummary {
  return {
    kind: row.kind as PeriodKind,
    period: row.period,
    status: row.status as PeriodReviewStatus,
    rate: frozenStatsOf(row)?.insights.overall.rate ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}
