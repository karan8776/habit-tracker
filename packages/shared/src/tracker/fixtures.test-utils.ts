/* Test fixtures for the tracker (not part of the build: see tsconfig.build.json). */
import { addDays, type LocalDate } from '../dates.js';
import { HABIT_ID, morningRun, savedHabit } from '../designer/fixtures.test-utils.js';
import type { Habit, Measure, Schedule } from '../designer/schemas.js';
import type { EntryStatus, HabitEntry } from './schemas.js';

export { HABIT_ID };

/**
 * A saved habit for tracker tests: a daily build habit with a yes / no check, started on
 * Monday 2 November 2026, unless overridden. Its histories start on its start date.
 */
export function trackedHabit(
  overrides: Partial<Habit> & { schedule?: Schedule; measure?: Measure } = {},
): Habit {
  const startDate = overrides.startDate ?? '2026-11-02';
  const schedule = overrides.schedule ?? { type: 'daily' };
  const measure = overrides.measure ?? { type: 'check' };
  return savedHabit(morningRun, {
    scheduleHistory: [{ from: startDate, schedule }],
    levelHistory: [{ date: startDate, level: 1, measure }],
    ...overrides,
    startDate,
    schedule,
    measure,
  });
}

const STATUS_CODES: Record<string, EntryStatus> = {
  d: 'done',
  m: 'minimum',
  s: 'skipped',
  x: 'missed',
};

let counter = 0;

/** One entry as the API returns it. */
export function entry(
  date: LocalDate,
  status: EntryStatus,
  extra: Partial<HabitEntry> = {},
): HabitEntry {
  counter += 1;
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    habitId: HABIT_ID,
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

/**
 * Entries from a compact log, one character per day starting at `from`:
 * `d` done · `m` minimum · `s` skipped · `x` missed · `.` (or a space) no entry.
 *
 * @example log('2026-11-02', 'dd.m') // done Mon, done Tue, nothing Wed, minimum Thu
 */
export function log(from: LocalDate, days: string, habitId = HABIT_ID): HabitEntry[] {
  return [...days].flatMap((code, index) => {
    const status = STATUS_CODES[code];
    return status ? [entry(addDays(from, index), status, { habitId })] : [];
  });
}
