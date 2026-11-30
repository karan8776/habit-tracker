import {
  reviewDecisionOf,
  ReviewCompleteRequestSchema,
  ReviewDraftInputSchema,
  type WeeklyReview,
} from '@habit/shared';
import type { MockResponse, MockRoute } from './mock-api';

/*
 * A light fake of the Weekly Review API (Module 4) for component tests: enough to list, save a
 * draft (first save with no `If-Match`, later ones with it) and complete a review. Unlike the
 * other mocks it doesn't recompute the frozen snapshot from check-ins or apply decisions to
 * habits — that's already covered by the real API's integration tests and the phase's e2e test;
 * here only the review record's own lifecycle matters.
 */

export interface ReviewState {
  reviews?: WeeklyReview[];
}

const error = (status: number, code: string, message: string, extra: object = {}) => ({
  status,
  body: { error: { code, message, ...extra } },
});

const validationError = (issues: { path: PropertyKey[]; message: string }[]): MockResponse =>
  error(400, 'VALIDATION_FAILED', issues[0]?.message ?? 'Invalid', {
    details: issues.map((issue) => ({ path: issue.path.join('.'), issue: issue.message })),
  });

/** A saved review, as the API returns it. */
export function testReview(weekStart: string, overrides: Partial<WeeklyReview> = {}): WeeklyReview {
  return {
    id: crypto.randomUUID(),
    weekStart,
    status: 'draft',
    habitStats: [],
    identityVotes: [],
    reflection: { wins: '', challenges: '', lessons: '', identity: '' },
    decisions: [],
    focusNextWeek: '',
    weekRating: null,
    version: 1,
    createdAt: '2026-11-22T20:00:00.000Z',
    updatedAt: '2026-11-22T20:00:00.000Z',
    completedAt: null,
    ...overrides,
  };
}

export function reviewRoutes(state: ReviewState = {}): Record<string, MockRoute> {
  state.reviews ??= [];
  const reviews = () => state.reviews!;
  const find = (weekStart: string) => reviews().find((r) => r.weekStart === weekStart);
  const now = () => new Date().toISOString();

  return {
    'GET /reviews': ({ query }) => {
      const limit = Number(query.get('limit') ?? 20);
      const items = [...reviews()]
        .sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1))
        .slice(0, limit);
      return { body: { items, nextCursor: null } };
    },
    'GET /reviews/:weekStart': ({ params }) => {
      const review = find(params['weekStart']!);
      return review ? { body: review } : error(404, 'NOT_FOUND', 'No review saved for this week.');
    },
    'PUT /reviews/:weekStart': (request) => {
      const weekStart = request.params['weekStart']!;
      const parsed = ReviewDraftInputSchema.safeParse(request.body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const decisions = parsed.data.decisions.map(reviewDecisionOf);
      const existing = find(weekStart);

      if (!existing) {
        const review = testReview(weekStart, {
          reflection: parsed.data.reflection,
          decisions,
          focusNextWeek: parsed.data.focusNextWeek,
          weekRating: parsed.data.weekRating,
          createdAt: now(),
          updatedAt: now(),
        });
        state.reviews = [...reviews(), review];
        return { status: 201, body: review };
      }
      if (existing.status === 'completed') {
        return error(409, 'CONFLICT', 'This review was already completed');
      }
      const version = Number(request.headers.get('If-Match'));
      if (!version) return error(428, 'PRECONDITION_REQUIRED', 'Say which version you edited.');
      if (existing.version !== version) {
        return error(409, 'VERSION_CONFLICT', 'This weekly review was changed on another device.', {
          current: existing,
        });
      }
      const saved: WeeklyReview = {
        ...existing,
        reflection: parsed.data.reflection,
        decisions,
        focusNextWeek: parsed.data.focusNextWeek,
        weekRating: parsed.data.weekRating,
        version: existing.version + 1,
        updatedAt: now(),
      };
      state.reviews = reviews().map((r) => (r.id === saved.id ? saved : r));
      return { body: saved };
    },
    'POST /reviews/:weekStart/complete': (request) => {
      const weekStart = request.params['weekStart']!;
      const existing = find(weekStart);
      if (!existing) return error(404, 'NOT_FOUND', 'No draft saved for this week yet');
      if (existing.status === 'completed') {
        return error(409, 'CONFLICT', 'This review was already completed');
      }
      const version = Number(request.headers.get('If-Match'));
      if (existing.version !== version) {
        return error(409, 'VERSION_CONFLICT', 'This weekly review was changed on another device.', {
          current: existing,
        });
      }
      const parsed = ReviewCompleteRequestSchema.safeParse(request.body);
      if (!parsed.success) return validationError(parsed.error.issues);

      const decisions = parsed.data.decisions.map(reviewDecisionOf);
      const saved: WeeklyReview = {
        ...existing,
        status: 'completed',
        reflection: parsed.data.reflection,
        decisions,
        focusNextWeek: parsed.data.focusNextWeek,
        weekRating: parsed.data.weekRating,
        version: existing.version + 1,
        updatedAt: now(),
        completedAt: now(),
      };
      state.reviews = reviews().map((r) => (r.id === saved.id ? saved : r));
      return { body: saved };
    },
  };
}
