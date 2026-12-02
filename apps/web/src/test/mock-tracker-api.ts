import {
  addDays,
  checkInIssues,
  compareLocalDates,
  EntryInputSchema,
  type ExportFile,
  ExportFileSchema,
  exportFileIssues,
  type Habit,
  type HabitEntry,
  normalizedCheckIn,
} from '@habit/shared';
import type { MockResponse, MockRoute } from './mock-api';
import { designerRoutes, testHabit } from './mock-designer-api';
import { type PlannerState, plannerRoutes } from './mock-planner-api';

/*
 * A fake of the Tracker API (check-ins, export / import) for component tests, on the same shared
 * rules as the real one: validation, value → done / minimum, archive wins, upsert per day.
 */

/** Identities, habits and check-ins, plus (optionally) if-then plans and slip-ups. */
export type TrackerState = PlannerState;

const error = (status: number, code: string, message: string, extra: object = {}) => ({
  status,
  body: { error: { code, message, ...extra } },
});

const validationError = (issues: { path: PropertyKey[]; message: string }[]): MockResponse =>
  error(400, 'VALIDATION_FAILED', issues[0]?.message ?? 'Invalid', {
    details: issues.map((issue) => ({ path: issue.path.join('.'), issue: issue.message })),
  });

/** An entry as the API would return it. */
export function testEntry(
  habitId: string,
  date: string,
  status: HabitEntry['status'],
  extra: Partial<HabitEntry> = {},
): HabitEntry {
  return {
    id: crypto.randomUUID(),
    habitId,
    date,
    status,
    value: null,
    note: null,
    skipReason: null,
    version: 1,
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
    ...extra,
  };
}

/** A daily yes / no build habit (planned at 07:00), with histories from its start date. */
export function dailyTestHabit(overrides: Partial<Habit> = {}): Habit {
  const startDate = overrides.startDate ?? '2026-11-02';
  const schedule = { type: 'daily' } as const;
  const measure = { type: 'check' } as const;
  return testHabit({
    schedule,
    measure,
    scheduleHistory: [{ from: startDate, schedule }],
    levelHistory: [{ date: startDate, level: 1, measure }],
    startDate,
    ...overrides,
  });
}

const LOG_CODES: Record<string, HabitEntry['status']> = {
  d: 'done',
  m: 'minimum',
  s: 'skipped',
  x: 'missed',
};

/** One check-in a day from `from`: `d` done, `m` minimum, `s` skipped, `x` missed, `.` none. */
export function testLog(habitId: string, from: string, days: string): HabitEntry[] {
  return [...days].flatMap((code, index) => {
    const status = LOG_CODES[code];
    return status ? [testEntry(habitId, addDays(from, index), status)] : [];
  });
}

/** Routes for identities, habits, check-ins, plans AND slip-ups, sharing one state. */
export function trackerRoutes(state: TrackerState = { identities: [], habits: [], entries: [] }) {
  const designer = designerRoutes(state);
  const findHabit = (id: string | undefined) => state.habits.find((h) => h.id === id);
  const now = () => new Date().toISOString();

  const routes: Record<string, MockRoute> = {
    ...designer.routes,
    ...plannerRoutes(state),
    'GET /entries': ({ query }) => {
      const from = query.get('from');
      const to = query.get('to');
      const habitId = query.get('habitId');
      return {
        body: {
          items: state.entries.filter(
            (e) =>
              (!from || compareLocalDates(e.date, from) >= 0) &&
              (!to || compareLocalDates(e.date, to) <= 0) &&
              (!habitId || e.habitId === habitId),
          ),
        },
      };
    },
    'PUT /habits/:habitId/entries/:date': ({ params, body }) => {
      const habit = findHabit(params['habitId']);
      const date = params['date']!;
      if (!habit) return error(404, 'NOT_FOUND', 'Habit not found.');
      if (habit.status === 'archived') {
        return error(409, 'ARCHIVED', 'This habit is archived. Restore it to make changes.', {
          current: habit,
        });
      }
      const parsed = EntryInputSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const issues = checkInIssues(habit, date, parsed.data);
      if (issues.length > 0) return validationError(issues);
      const input = normalizedCheckIn(habit, date, parsed.data);
      const existing = state.entries.find((e) => e.habitId === habit.id && e.date === date);
      const entry: HabitEntry = existing
        ? { ...existing, ...input, version: existing.version + 1, updatedAt: now() }
        : {
            ...testEntry(habit.id, date, input.status),
            ...input,
            createdAt: now(),
            updatedAt: now(),
          };
      state.entries = [...state.entries.filter((e) => e !== existing), entry];
      return { body: entry };
    },
    'DELETE /habits/:habitId/entries/:date': ({ params }) => {
      const habit = findHabit(params['habitId']);
      if (!habit) return error(404, 'NOT_FOUND', 'Habit not found.');
      state.entries = state.entries.filter(
        (e) => e.habitId !== habit.id || e.date !== params['date'],
      );
      return { status: 204 };
    },
    'GET /export': () => ({
      body: {
        format: 'habit-tracker-export',
        version: 1,
        exportedAt: now(),
        identities: state.identities,
        habits: state.habits,
        entries: state.entries,
        obstaclePlans: (state.plans ?? []).map(({ deleted, ...plan }) => ({
          ...plan,
          deletedAt: deleted ? plan.updatedAt : null,
        })),
        slipUps: state.slipUps ?? [],
      } satisfies ExportFile,
    }),
    'POST /import': ({ query, body }) => {
      const parsed = ExportFileSchema.safeParse(body);
      if (!parsed.success) return validationError(parsed.error.issues);
      const issues = exportFileIssues(parsed.data);
      if (issues.length > 0) return validationError(issues);
      const file = parsed.data;
      const mode = query.get('mode') === 'replace' ? 'replace' : 'merge';
      if (mode === 'replace') {
        state.identities = file.identities;
        state.habits = file.habits;
        state.entries = file.entries;
      }
      const count = { identities: 0, habits: 0, entries: 0, obstaclePlans: 0, slipUps: 0 };
      return {
        body: {
          mode,
          imported: {
            identities: file.identities.length,
            habits: file.habits.length,
            entries: file.entries.length,
            obstaclePlans: file.obstaclePlans.length,
            slipUps: file.slipUps.length,
          },
          skipped: count,
        },
      };
    },
  };
  return { state, routes };
}
