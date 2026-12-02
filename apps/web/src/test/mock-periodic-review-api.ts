import {
  completePeriodIssues,
  EMPTY_DAY_PARTS,
  EMPTY_PERIOD_REFLECTION,
  periodRange,
  PeriodReflectionSchema,
  type PeriodicReview,
  type PeriodKind,
} from '@habit/shared';
import type { MockRoute } from './mock-api';

export const IDENTITY_ID = '7c2e9b10-1f3a-4d5b-8a6c-9e0f1a2b3c4d';

export const testPeriodicReview = (
  kind: PeriodKind,
  period: string,
  overrides: Partial<PeriodicReview> = {},
): PeriodicReview => {
  const { from, to } = periodRange(kind, period);
  return {
    kind,
    period,
    from,
    to,
    inProgress: false,
    status: 'draft',
    stats: {
      insights: {
        days: 30,
        from,
        to,
        overall: {
          rate: 0.8,
          completed: 24,
          due: 30,
          full: 18,
          minimum: 6,
          fullShare: 0.75,
          slips: 2,
          recoveryRate: 0.5,
        },
        weeks: [],
        weekdays: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday: weekday as 0,
          rate: null,
          due: 0,
          completed: 0,
        })),
        bestWeekday: null,
        worstWeekday: null,
        dayParts: EMPTY_DAY_PARTS,
        bestDayPart: null,
        worstDayPart: null,
        habits: [],
        plans: { used: 0, worked: 0, rate: null, items: [] },
      },
      previousRate: 0.7,
      identities: [
        {
          identityId: IDENTITY_ID,
          statement: 'I am a runner',
          votes: 24,
          completed: 24,
          due: 30,
          rate: 0.8,
          alignment: 'strong',
        },
      ],
    },
    reflection: EMPTY_PERIOD_REFLECTION,
    completedAt: null,
    updatedAt: null,
    ...overrides,
  };
};

/** `/periodic-reviews/:kind/:period` routes sharing one in-memory store of saved reviews. */
export function periodicReviewRoutes() {
  const saved = new Map<string, PeriodicReview>();
  const keyOf = (kind: string, period: string) => `${kind}/${period}`;
  const current = (params: Record<string, string>) =>
    saved.get(keyOf(params['kind']!, params['period']!)) ??
    testPeriodicReview(params['kind'] as PeriodKind, params['period']!);

  const routes: Record<string, MockRoute> = {
    'GET /periodic-reviews': () => ({
      body: {
        items: [...saved.values()].map((review) => ({
          kind: review.kind,
          period: review.period,
          status: review.status,
          rate: review.status === 'completed' ? review.stats.insights.overall.rate : null,
          completedAt: review.completedAt,
        })),
      },
    }),
    'GET /periodic-reviews/:kind/:period': ({ params }) => ({ body: current(params) }),
    'PUT /periodic-reviews/:kind/:period': ({ params, body }) => {
      const reflection = PeriodReflectionSchema.parse((body as { reflection: unknown }).reflection);
      const review = { ...current(params), reflection, updatedAt: new Date().toISOString() };
      saved.set(keyOf(params['kind']!, params['period']!), review);
      return { body: review };
    },
    'POST /periodic-reviews/:kind/:period/complete': ({ params, body }) => {
      const reflection = PeriodReflectionSchema.parse((body as { reflection: unknown }).reflection);
      if (completePeriodIssues(reflection).length > 0) {
        return { status: 400, body: { error: { code: 'VALIDATION_FAILED', message: 'Focus' } } };
      }
      const now = new Date().toISOString();
      const review = {
        ...current(params),
        reflection,
        status: 'completed' as const,
        completedAt: now,
        updatedAt: now,
      };
      saved.set(keyOf(params['kind']!, params['period']!), review);
      return { body: review };
    },
  };
  return { routes, saved };
}
