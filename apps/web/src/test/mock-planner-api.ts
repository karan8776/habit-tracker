import {
  applyPlanChanges,
  compareLocalDates,
  type HabitEntry,
  newObstaclePlan,
  newSlipUp,
  type ObstaclePlan,
  ObstaclePlanInputSchema,
  ObstaclePlanPatchSchema,
  planFromSlip,
  planWasUsed,
  type SlipUp,
  SlipUpInputSchema,
  slipPatterns,
  slipUpCheckIn,
  slipUpIssues,
} from '@habit/shared';
import type { MockRequest, MockResponse, MockRoute } from './mock-api';
import type { DesignerState } from './mock-designer-api';

/*
 * A fake of the Slip-up Planner API (plans and slip-ups) for component tests, on the same shared
 * rules as the real one: If-Match → 409 with `current`, soft delete, archive wins, and the slip's
 * "transaction" (the slip, the day marked missed, the plan's use, the new plan).
 */

export interface PlannerState extends DesignerState {
  entries: HabitEntry[];
  /** Every plan; deleted ones are kept (and flagged), like the real table. */
  plans?: (ObstaclePlan & { deleted?: boolean })[];
  slipUps?: SlipUp[];
}

const error = (status: number, code: string, message: string, extra: object = {}) => ({
  status,
  body: { error: { code, message, ...extra } },
});

const validationError = (issues: { path: PropertyKey[]; message: string }[]): MockResponse =>
  error(400, 'VALIDATION_FAILED', issues[0]?.message ?? 'Invalid', {
    details: issues.map((issue) => ({ path: issue.path.join('.'), issue: issue.message })),
  });

/** A saved if-then plan, as the API returns it. */
export function testPlan(habitId: string, overrides: Partial<ObstaclePlan> = {}): ObstaclePlan {
  return {
    id: crypto.randomUUID(),
    habitId,
    category: 'time',
    ifTrigger: 'I’m running late in the morning',
    thenResponse: 'do the 2-minute version at lunch',
    timesUsed: 0,
    active: true,
    version: 1,
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
    ...overrides,
  };
}

/** A saved slip-up, as the API returns it. */
export function testSlipUp(habitId: string, date: string, overrides: Partial<SlipUp> = {}): SlipUp {
  return {
    id: crypto.randomUUID(),
    habitId,
    date,
    category: 'time',
    whatHappened: 'Overslept',
    obstaclePlanId: null,
    planOutcome: 'no-plan',
    lawToStrengthen: null,
    recoveryAction: 'Tomorrow: put on running shoes at 7:00 in the park',
    newPlanCreated: null,
    version: 1,
    createdAt: `${date}T20:00:00.000Z`,
    updatedAt: `${date}T20:00:00.000Z`,
    ...overrides,
  };
}

const visible = ({ deleted: _deleted, ...plan }: ObstaclePlan & { deleted?: boolean }) => plan;

/** Routes for plans and slip-ups, sharing the tracker's state (habits and check-ins). */
export function plannerRoutes(state: PlannerState): Record<string, MockRoute> {
  state.plans ??= [];
  state.slipUps ??= [];
  const plans = () => state.plans!;
  const findHabit = (id: string | undefined) => state.habits.find((h) => h.id === id);
  const findPlan = (id: string | undefined) => plans().find((p) => p.id === id);
  const now = () => new Date().toISOString();
  const archived = (habitId: string) => {
    const habit = findHabit(habitId);
    return habit?.status === 'archived'
      ? error(409, 'ARCHIVED', 'This habit is archived. Restore it to make changes.', {
          current: habit,
        })
      : undefined;
  };
  const range = (query: URLSearchParams) => {
    const [from, to, habitId] = [query.get('from'), query.get('to'), query.get('habitId')];
    return state.slipUps!.filter(
      (s) =>
        (!from || compareLocalDates(s.date, from) >= 0) &&
        (!to || compareLocalDates(s.date, to) <= 0) &&
        (!habitId || s.habitId === habitId),
    );
  };

  return {
    'GET /plans': ({ query }) => ({
      body: {
        items: plans()
          .filter(
            (p) => !p.deleted && (!query.get('habitId') || p.habitId === query.get('habitId')),
          )
          .map(visible),
      },
    }),
    'PUT /plans/:id': ({ params, body }) => {
      const existing = findPlan(params['id']);
      if (existing?.deleted) return error(404, 'NOT_FOUND', 'This if-then plan was deleted.');
      if (existing) return { body: visible(existing) };
      const parsed = ObstaclePlanInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error.issues);
      if (!findHabit(parsed.data.habitId)) return error(404, 'NOT_FOUND', 'Habit not found.');
      const refused = archived(parsed.data.habitId);
      if (refused) return refused;
      const plan = newObstaclePlan(params['id']!, parsed.data, { now: now() });
      state.plans = [...plans(), plan];
      return { status: 201, body: plan };
    },
    'PATCH /plans/:id': (request: MockRequest) => {
      const current = findPlan(request.params['id']);
      if (!current || current.deleted) return error(404, 'NOT_FOUND', 'If-then plan not found.');
      const refused = archived(current.habitId);
      if (refused) return refused;
      if (current.version !== Number(request.headers.get('If-Match'))) {
        return error(409, 'VERSION_CONFLICT', 'This if-then plan was changed on another device.', {
          current: visible(current),
        });
      }
      const parsed = ObstaclePlanPatchSchema.safeParse(request.body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const next = applyPlanChanges(visible(current), parsed.data);
      if (next === visible(current)) return { body: visible(current) };
      const saved = { ...next, version: current.version + 1, updatedAt: now() };
      state.plans = plans().map((p) => (p.id === saved.id ? saved : p));
      return { body: saved };
    },
    'DELETE /plans/:id': ({ params }) => {
      const current = findPlan(params['id']);
      if (!current) return error(404, 'NOT_FOUND', 'If-then plan not found.');
      state.plans = plans().map((p) => (p.id === current.id ? { ...p, deleted: true } : p));
      return { status: 204 };
    },

    'GET /slip-ups': ({ query }) => ({ body: { items: range(query) } }),
    'GET /slip-ups/patterns': ({ query }) => ({ body: slipPatterns(range(query)) }),
    'PUT /slip-ups/:id': ({ params, body }) => {
      const existing = state.slipUps!.find((s) => s.id === params['id']);
      if (existing) return { body: existing };
      const parsed = SlipUpInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const input = parsed.data;
      const habit = findHabit(input.habitId);
      if (!habit) return error(404, 'NOT_FOUND', 'Habit not found.');
      const refused = archived(habit.id);
      if (refused) return refused;
      const issues = slipUpIssues(habit, input, findPlan(input.obstaclePlanId ?? undefined));
      if (issues.length > 0) return validationError(issues);

      // The "transaction".
      const slip = newSlipUp(params['id']!, input, { now: now() });
      state.slipUps = [...state.slipUps!, slip];
      if (input.newPlan && !findPlan(input.newPlan.id)) {
        state.plans = [...plans(), planFromSlip(habit.id, input.newPlan, { now: now() })];
      }
      if (planWasUsed(input.planOutcome)) {
        state.plans = plans().map((p) =>
          p.id === input.obstaclePlanId ? { ...p, timesUsed: p.timesUsed + 1 } : p,
        );
      }
      const entry = state.entries.find((e) => e.habitId === habit.id && e.date === input.date);
      const checkIn = slipUpCheckIn(entry);
      if (checkIn && entry) {
        state.entries = state.entries.map((e) =>
          e === entry ? { ...e, ...checkIn, version: e.version + 1, updatedAt: now() } : e,
        );
      } else if (checkIn) {
        state.entries = [
          ...state.entries,
          {
            id: crypto.randomUUID(),
            habitId: habit.id,
            date: input.date,
            ...checkIn,
            version: 1,
            createdAt: now(),
            updatedAt: now(),
          },
        ];
      }
      return { status: 201, body: slip };
    },
  };
}
