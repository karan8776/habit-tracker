import {
  applyHabitChanges,
  type Habit,
  type HabitAction,
  habitActions,
  HabitInputSchema,
  HabitPatchSchema,
  type Identity,
  IdentityInputSchema,
  IdentityPatchSchema,
  newHabit,
  reorderSortOrders,
  sortHabits,
} from '@habit/shared';
import type { MockRequest, MockResponse, MockRoute } from './mock-api';

/*
 * A fake of the Designer API for component tests, built on the same shared rules as the real one
 * (validation, history, pause / archive, If-Match → 409 with `current`).
 */

const error = (status: number, code: string, message: string, extra: object = {}) => ({
  status,
  body: { error: { code, message, ...extra } },
});

const validationError = (issues: { path: PropertyKey[]; message: string }[]): MockResponse =>
  error(400, 'VALIDATION_FAILED', issues[0]?.message ?? 'Invalid', {
    details: issues.map((issue) => ({ path: issue.path.join('.'), issue: issue.message })),
  });

export interface DesignerState {
  identities: Identity[];
  habits: Habit[];
}

export const testIdentity = (overrides: Partial<Identity> = {}): Identity => ({
  id: '3c0f1e7a-8b2d-4c5e-9f6a-1b2c3d4e5f60',
  statement: 'I am a runner',
  why: null,
  goal: null,
  status: 'active',
  version: 1,
  createdAt: '2026-11-01T08:00:00.000Z',
  updatedAt: '2026-11-01T08:00:00.000Z',
  ...overrides,
});

/** A saved build habit (the module spec's example). */
export function testHabit(overrides: Partial<Habit> = {}): Habit {
  const input = HabitInputSchema.parse({
    kind: 'build',
    name: 'Morning run',
    icon: '🏃',
    color: 'teal',
    design: {
      obvious: {
        implementationIntention: { behavior: 'run 2 km', time: '07:00', location: 'the park' },
        habitStack: { anchor: 'I pour my morning coffee' },
      },
      easy: { twoMinuteVersion: 'Put on running shoes' },
    },
    schedule: { type: 'specificDays', days: [1, 3, 5] },
    measure: { type: 'count', target: 2, unit: 'km' },
    startDate: '2026-11-01',
  });
  return {
    ...newHabit('9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', input, {
      sortOrder: 0,
      now: '2026-11-01T08:00:00.000Z',
    }),
    ...overrides,
  };
}

const now = () => new Date().toISOString();

/** Routes for `mockApi()`. Pass the state to inspect or change it from a test. */
export function designerRoutes(state: DesignerState = { identities: [], habits: [] }) {
  const findIdentity = (id: string | undefined) => state.identities.find((i) => i.id === id);
  const findHabit = (id: string | undefined) => state.habits.find((h) => h.id === id);
  const replaceHabit = (habit: Habit) => {
    state.habits = state.habits.map((h) => (h.id === habit.id ? habit : h));
    return habit;
  };
  const ifMatch = (request: MockRequest) => Number(request.headers.get('If-Match'));

  const routes: Record<string, MockRoute> = {
    'GET /identities': () => ({ body: { items: state.identities } }),
    'PUT /identities/:id': ({ params, body }) => {
      const existing = findIdentity(params['id']);
      if (existing) return { body: existing };
      const parsed = IdentityInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const identity: Identity = {
        id: params['id']!,
        statement: parsed.data.statement,
        why: parsed.data.why ?? null,
        goal: parsed.data.goal ?? null,
        status: 'active',
        version: 1,
        createdAt: now(),
        updatedAt: now(),
      };
      state.identities = [...state.identities, identity];
      return { status: 201, body: identity };
    },
    'PATCH /identities/:id': (request) => {
      const current = findIdentity(request.params['id']);
      if (!current) return error(404, 'NOT_FOUND', 'Identity not found.');
      if (current.version !== ifMatch(request)) {
        return error(409, 'VERSION_CONFLICT', 'This identity was changed on another device.', {
          current,
        });
      }
      const parsed = IdentityPatchSchema.safeParse(request.body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const changes = Object.fromEntries(
        Object.entries(parsed.data).filter(([, value]) => value !== undefined),
      );
      const next = { ...current, ...changes, version: current.version + 1, updatedAt: now() };
      state.identities = state.identities.map((i) => (i.id === next.id ? next : i));
      return { body: next };
    },
    'POST /identities/:id/:action': ({ params }) => {
      const current = findIdentity(params['id']);
      if (!current) return error(404, 'NOT_FOUND', 'Identity not found.');
      const status: Identity['status'] = params['action'] === 'archive' ? 'archived' : 'active';
      if (current.status === status) return { body: current };
      const next: Identity = { ...current, status, version: current.version + 1 };
      state.identities = state.identities.map((i) => (i.id === next.id ? next : i));
      return { body: next };
    },

    'GET /habits': () => ({ body: { items: sortHabits(state.habits) } }),
    'PUT /habits/order': ({ body }) => {
      const { ids } = body as { ids: string[] };
      const orders = reorderSortOrders(state.habits, ids);
      state.habits = state.habits.map((h) => ({
        ...h,
        sortOrder: orders.get(h.id) ?? h.sortOrder,
      }));
      return { body: { items: sortHabits(state.habits) } };
    },
    'PUT /habits/:id': ({ params, body }) => {
      const existing = findHabit(params['id']);
      if (existing) return { body: existing };
      const parsed = HabitInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const sortOrder = Math.max(-1, ...state.habits.map((h) => h.sortOrder)) + 1;
      const habit = newHabit(params['id']!, parsed.data, { sortOrder, now: now() });
      state.habits = [...state.habits, habit];
      return { status: 201, body: habit };
    },
    'PATCH /habits/:id': (request) => {
      const current = findHabit(request.params['id']);
      if (!current) return error(404, 'NOT_FOUND', 'Habit not found.');
      if (current.status === 'archived') {
        return error(409, 'ARCHIVED', 'This habit is archived. Restore it to make changes.', {
          current,
        });
      }
      if (current.version !== ifMatch(request)) {
        return error(409, 'VERSION_CONFLICT', 'This habit was changed on another device.', {
          current,
        });
      }
      const parsed = HabitPatchSchema.safeParse(request.body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const { today, ...changes } = parsed.data;
      const next = applyHabitChanges(current, changes, today);
      if (next === current) return { body: current };
      return { body: replaceHabit({ ...next, version: current.version + 1, updatedAt: now() }) };
    },
    'POST /habits/:id/:action': ({ params, body }) => {
      const current = findHabit(params['id']);
      if (!current) return error(404, 'NOT_FOUND', 'Habit not found.');
      const action = params['action'] as HabitAction;
      if (action === 'resume' && current.status === 'archived') {
        return error(409, 'ARCHIVED', 'This habit is archived.', { current });
      }
      const next = habitActions[action](current, (body as { today: string }).today);
      if (next === current) return { body: current };
      return { body: replaceHabit({ ...next, version: current.version + 1, updatedAt: now() }) };
    },
  };
  return { state, routes };
}
