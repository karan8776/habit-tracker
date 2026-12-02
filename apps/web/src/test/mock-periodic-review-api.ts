import {
  buildPeriodStats,
  completePeriodIssues,
  periodicReviewOf,
  PeriodReflectionSchema,
  periodStatsToShow,
  type PeriodKind,
  type SavedPeriodicReview,
  toLocalDate,
} from '@habit/shared';
import { testSettings, type MockRoute } from './mock-api';
import type { TrackerState } from './mock-tracker-api';

const error = (status: number, code: string, message: string) => ({
  status,
  body: { error: { code, message } },
});

/**
 * `/periodic-reviews` routes on the same shared rules as the real API: live stats from the
 * tracker's `state` for a draft, frozen by `complete`, and a completed review can't change.
 * `saved` is the list `GET /periodic-reviews` answers with, whole.
 */
export function periodicReviewRoutes(state: TrackerState, saved: SavedPeriodicReview[] = []) {
  const find = (kind: string, period: string) =>
    saved.find((review) => review.kind === kind && review.period === period);
  const store = (review: SavedPeriodicReview) => {
    const index = saved.findIndex((r) => r.kind === review.kind && r.period === review.period);
    if (index >= 0) saved[index] = review;
    else saved.push(review);
  };
  const liveStats = (kind: PeriodKind, period: string) =>
    buildPeriodStats(
      state.habits,
      state.entries,
      state.slipUps ?? [],
      (state.plans ?? []).filter((plan) => !plan.deleted),
      state.identities.filter((identity) => identity.status === 'active'),
      { today: toLocalDate(), weekStartsOn: testSettings.weekStartsOn, kind, period },
    );
  const view = (kind: PeriodKind, period: string) => {
    const review = find(kind, period) ?? null;
    const stats = periodStatsToShow(review, () => liveStats(kind, period));
    return periodicReviewOf(kind, period, review, stats, toLocalDate());
  };
  const paramsOf = (params: Record<string, string>) => ({
    kind: params['kind'] as PeriodKind,
    period: params['period']!,
  });
  const completed = () => error(409, 'CONFLICT', 'This review is completed and can’t be changed.');

  const routes: Record<string, MockRoute> = {
    'GET /periodic-reviews': () => ({ body: { items: saved } }),
    'GET /periodic-reviews/:kind/:period': ({ params }) => {
      const { kind, period } = paramsOf(params);
      return { body: view(kind, period) };
    },
    'PUT /periodic-reviews/:kind/:period': ({ params, body }) => {
      const { kind, period } = paramsOf(params);
      if (find(kind, period)?.status === 'completed') return completed();
      const reflection = PeriodReflectionSchema.parse((body as { reflection: unknown }).reflection);
      store({
        kind,
        period,
        status: 'draft',
        reflection,
        stats: null,
        rate: null,
        completedAt: null,
        updatedAt: new Date().toISOString(),
      });
      return { body: view(kind, period) };
    },
    'POST /periodic-reviews/:kind/:period/complete': ({ params, body }) => {
      const { kind, period } = paramsOf(params);
      const existing = find(kind, period);
      if (existing?.status === 'completed') return completed();
      const sent = (body as { reflection?: unknown } | undefined)?.reflection;
      const reflection = sent ? PeriodReflectionSchema.parse(sent) : existing?.reflection;
      if (!reflection || completePeriodIssues(reflection).length > 0) {
        return error(400, 'VALIDATION_FAILED', 'Write one focus before you complete the review.');
      }
      const stats = liveStats(kind, period);
      const now = new Date().toISOString();
      store({
        kind,
        period,
        status: 'completed',
        reflection,
        stats,
        rate: stats.insights.overall.rate,
        completedAt: now,
        updatedAt: now,
      });
      return { body: view(kind, period) };
    },
  };
  return { routes, saved, state };
}
