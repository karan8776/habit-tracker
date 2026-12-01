import { nextSignedAt, type HabitContract } from '@habit/shared';
import type { MockRoute } from './mock-api';

export const testContract = (overrides: Partial<HabitContract> = {}): HabitContract => ({
  habitId: '3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a30',
  commitment: 'Run three times a week',
  consequence: 'Donate $20',
  partnerName: null,
  signedAt: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  ...overrides,
});

/** Routes for habit contracts, sharing one list (with the shared signing rule). */
export function contractRoutes(items: HabitContract[] = []) {
  const routes: Record<string, MockRoute> = {
    'GET /contracts': () => ({ body: { items } }),
    'PUT /habits/:habitId/contract': ({ params, body }) => {
      const input = body as {
        commitment: string;
        consequence: string;
        partnerName?: string | null;
        signed?: boolean;
      };
      const habitId = params['habitId']!;
      const existing = items.find((item) => item.habitId === habitId);
      const now = new Date().toISOString();
      const contract: HabitContract = {
        habitId,
        commitment: input.commitment,
        consequence: input.consequence,
        partnerName: input.partnerName || null,
        signedAt: nextSignedAt(existing?.signedAt, input.signed ?? false, new Date()),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      if (existing) Object.assign(existing, contract);
      else items.push(contract);
      return { status: existing ? 200 : 201, body: contract };
    },
    'DELETE /habits/:habitId/contract': ({ params }) => {
      const index = items.findIndex((item) => item.habitId === params['habitId']);
      if (index < 0)
        return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Not found' } } };
      items.splice(index, 1);
      return { status: 204 };
    },
  };
  return { routes, items };
}
