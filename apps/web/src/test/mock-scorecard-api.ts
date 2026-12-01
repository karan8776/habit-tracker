import type { ScorecardItem } from '@habit/shared';
import type { MockRoute } from './mock-api';

export const testScorecardItem = (overrides: Partial<ScorecardItem> = {}): ScorecardItem => ({
  id: '3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a10',
  behavior: 'Check my phone',
  timeOfDay: null,
  rating: 'negative',
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  ...overrides,
});

/** Routes for the Habits Scorecard, sharing one list. */
export function scorecardRoutes(items: ScorecardItem[] = []) {
  const routes: Record<string, MockRoute> = {
    'GET /scorecard': () => ({ body: { items } }),
    'PUT /scorecard/:id': ({ params, body }) => {
      const now = new Date().toISOString();
      const item = {
        ...(body as Pick<ScorecardItem, 'behavior' | 'timeOfDay' | 'rating'>),
        id: params['id']!,
        createdAt: now,
        updatedAt: now,
      };
      items.push(item);
      return { status: 201, body: item };
    },
    'PATCH /scorecard/:id': ({ params, body }) => {
      const item = items.find((it) => it.id === params['id']);
      if (!item)
        return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Not found' } } };
      Object.assign(item, body);
      return { body: item };
    },
    'DELETE /scorecard/:id': ({ params }) => {
      const index = items.findIndex((it) => it.id === params['id']);
      if (index >= 0) items.splice(index, 1);
      return { status: 204 };
    },
  };
  return { routes, items };
}
