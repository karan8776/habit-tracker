import { addDays, compareLocalDates, type LocalDate } from '../dates.js';
import type {
  Habit,
  HabitChanges,
  HabitInput,
  HabitLevelChange,
  Measure,
  PausePeriod,
  RuleIssue,
  Schedule,
  ScheduleChange,
} from './schemas.js';

/*
 * How a habit changes over time (docs/modules/01-habit-designer.md §4, rules 4–6).
 * Pure functions: the API uses them to apply a change, and the web app uses the very same ones
 * for its optimistic updates, so the screen shows exactly what the server will store.
 * Each function returns the SAME object when nothing changes, so callers can skip a write.
 */

const latest = (...dates: LocalDate[]): LocalDate =>
  dates.reduce((a, b) => (compareLocalDates(a, b) >= 0 ? a : b));

/** Deep equality for the small JSON values a habit holds (schedules, measures, designs). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a).filter((key) => (a as Record<string, unknown>)[key] !== undefined);
  const keysB = Object.keys(b).filter((key) => (b as Record<string, unknown>)[key] !== undefined);
  return (
    keysA.length === keysB.length &&
    keysA.every((key) =>
      sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

/** Server-managed fields of a new habit, given by the caller. */
export interface NewHabitMeta {
  sortOrder: number;
  /** ISO timestamp for createdAt / updatedAt. */
  now: string;
}

/** The habit record a create (`PUT /habits/:id`) produces: level 1, active, histories started. */
export function newHabit(id: string, input: HabitInput, meta: NewHabitMeta): Habit {
  return {
    id,
    identityId: input.identityId ?? null,
    kind: input.kind,
    name: input.name,
    icon: input.icon ?? null,
    color: input.color,
    fullVersion: input.fullVersion ?? null,
    design: input.design,
    schedule: input.schedule,
    scheduleHistory: [{ from: input.startDate, schedule: input.schedule }],
    measure: input.measure,
    level: 1,
    levelHistory: [{ date: input.startDate, level: 1, measure: input.measure }],
    startDate: input.startDate,
    status: 'active',
    pausePeriods: [],
    sortOrder: meta.sortOrder,
    version: 1,
    createdAt: meta.now,
    updatedAt: meta.now,
  };
}

/** The input fields of an existing habit, e.g. to validate it merged with a PATCH. */
export function habitInputOf(habit: Habit): HabitInput {
  return {
    identityId: habit.identityId,
    kind: habit.kind,
    name: habit.name,
    icon: habit.icon,
    color: habit.color,
    fullVersion: habit.fullVersion,
    design: habit.design,
    schedule: habit.schedule,
    measure: habit.measure,
    startDate: habit.startDate,
  };
}

/** True while the habit has no finished day yet, so its start date can still move. */
export const hasNotStarted = (habit: Pick<Habit, 'startDate'>, today: LocalDate) =>
  compareLocalDates(habit.startDate, today) >= 0;

export const START_DATE_LOCKED = 'The start date can’t change once the habit has started';
export const START_DATE_IN_PAST = 'Start today or later';

/** Rules about a change that depend on the habit's current state (besides the design rules). */
export function habitChangeIssues(
  habit: Habit,
  changes: HabitChanges,
  today: LocalDate,
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  if (changes.startDate !== undefined && changes.startDate !== habit.startDate) {
    if (!hasNotStarted(habit, today)) {
      issues.push({ path: ['startDate'], message: START_DATE_LOCKED });
    } else if (compareLocalDates(changes.startDate, today) < 0) {
      issues.push({ path: ['startDate'], message: START_DATE_IN_PAST });
    }
  }
  return issues;
}

/**
 * The day a schedule or measure change takes effect: today, but never before the start date or
 * the previous change (so a late or skewed `today` can never rewrite older history).
 */
function effectiveFrom(today: LocalDate, startDate: LocalDate, lastChange: LocalDate | undefined) {
  return lastChange ? latest(today, startDate, lastChange) : latest(today, startDate);
}

/** Rule 4: a new schedule applies from today. Past due days keep the schedule they had. */
export function withScheduleChange(
  history: readonly ScheduleChange[],
  schedule: Schedule,
  today: LocalDate,
  startDate: LocalDate,
): ScheduleChange[] {
  const from = effectiveFrom(today, startDate, history.at(-1)?.from);
  const kept = history.filter((entry) => compareLocalDates(entry.from, from) < 0);
  if (sameValue(kept.at(-1)?.schedule, schedule)) return kept;
  return [...kept, { from, schedule }];
}

/** Rule 4: a new measure applies from today, at the current level. */
export function withMeasureChange(
  history: readonly HabitLevelChange[],
  measure: Measure,
  level: number,
  today: LocalDate,
  startDate: LocalDate,
): HabitLevelChange[] {
  const date = effectiveFrom(today, startDate, history.at(-1)?.date);
  const kept = history.filter((entry) => compareLocalDates(entry.date, date) < 0);
  const previous = kept.at(-1);
  if (previous && previous.level === level && sameValue(previous.measure, measure)) return kept;
  return [...kept, { date, level, measure }];
}

/**
 * Applies a PATCH. Plain fields are replaced; `design` is replaced as a whole; schedule and measure
 * changes go into their history from `today`. Moving the start date (allowed only before the habit
 * starts, see `habitChangeIssues`) restarts both histories at the new date.
 */
export function applyHabitChanges(habit: Habit, changes: HabitChanges, today: LocalDate): Habit {
  let next: Habit = { ...habit };
  let changed = false;
  const set = <K extends keyof Habit>(key: K, value: Habit[K]) => {
    if (sameValue(next[key], value)) return;
    next = { ...next, [key]: value };
    changed = true;
  };

  if (changes.identityId !== undefined) set('identityId', changes.identityId);
  if (changes.name !== undefined) set('name', changes.name);
  if (changes.icon !== undefined) set('icon', changes.icon);
  if (changes.color !== undefined) set('color', changes.color);
  if (changes.fullVersion !== undefined) set('fullVersion', changes.fullVersion);
  if (changes.design !== undefined) set('design', changes.design);

  if (changes.startDate !== undefined && changes.startDate !== next.startDate) {
    const startDate = changes.startDate;
    const level = next.levelHistory.at(-1) ?? { level: next.level, measure: next.measure };
    set('startDate', startDate);
    set('scheduleHistory', [{ from: startDate, schedule: next.schedule }]);
    set('levelHistory', [{ ...level, date: startDate }]);
  }

  if (changes.schedule !== undefined && !sameValue(changes.schedule, next.schedule)) {
    set(
      'scheduleHistory',
      withScheduleChange(next.scheduleHistory, changes.schedule, today, next.startDate),
    );
    set('schedule', changes.schedule);
  }

  if (changes.measure !== undefined && !sameValue(changes.measure, next.measure)) {
    set(
      'levelHistory',
      withMeasureChange(next.levelHistory, changes.measure, next.level, today, next.startDate),
    );
    set('measure', changes.measure);
  }

  return changed ? next : habit;
}

/* ---------- Status changes (rules 5 and 6) ---------- */

/** Closes the open pause, if any: the habit is due again from `today`. */
function closeOpenPause(periods: readonly PausePeriod[], today: LocalDate): PausePeriod[] {
  const open = periods.at(-1);
  if (!open || open.to !== undefined) return [...periods];
  const to = addDays(today, -1);
  const rest = periods.slice(0, -1);
  // Resumed on (or before) the day it was paused: no day was skipped.
  return compareLocalDates(to, open.from) < 0 ? rest : [...rest, { from: open.from, to }];
}

/** Rule 5: pausing stops due days from today, so no misses build up. Only an active habit pauses. */
export function pauseHabit(habit: Habit, today: LocalDate): Habit {
  if (habit.status !== 'active') return habit;
  return { ...habit, status: 'paused', pausePeriods: [...habit.pausePeriods, { from: today }] };
}

/** Rule 5: resuming closes the pause; the habit is due again from today. */
export function resumeHabit(habit: Habit, today: LocalDate): Habit {
  if (habit.status !== 'paused') return habit;
  return { ...habit, status: 'active', pausePeriods: closeOpenPause(habit.pausePeriods, today) };
}

/**
 * Rule 6: archiving hides the habit from Today and keeps its history. Archived days count as
 * paused, so restoring it later doesn't turn the archived weeks into misses.
 */
export function archiveHabit(habit: Habit, today: LocalDate): Habit {
  if (habit.status === 'archived') return habit;
  const pausePeriods =
    habit.status === 'paused' ? habit.pausePeriods : [...habit.pausePeriods, { from: today }];
  return { ...habit, status: 'archived', pausePeriods };
}

/** Restoring makes an archived habit active again from today. */
export function restoreHabit(habit: Habit, today: LocalDate): Habit {
  if (habit.status !== 'archived') return habit;
  return { ...habit, status: 'active', pausePeriods: closeOpenPause(habit.pausePeriods, today) };
}

export const habitActions = {
  pause: pauseHabit,
  resume: resumeHabit,
  archive: archiveHabit,
  restore: restoreHabit,
} as const satisfies Record<string, (habit: Habit, today: LocalDate) => Habit>;

/* ---------- Order ---------- */

/**
 * `PUT /habits/order`: the listed habits take the positions they already occupy, in the new
 * order, so habits that weren't listed (another filter, another identity) keep their place.
 * Returns the new `sortOrder` of every listed habit.
 */
export function reorderSortOrders(
  habits: readonly Pick<Habit, 'id' | 'sortOrder'>[],
  ids: readonly string[],
): Map<string, number> {
  const current = new Map(habits.map((habit) => [habit.id, habit.sortOrder]));
  const listed = ids.filter((id) => current.has(id));
  const slots = listed.map((id) => current.get(id)!).sort((a, b) => a - b);
  // Positions shared by several habits (equal sortOrder) are spread out to keep the order strict.
  for (let index = 1; index < slots.length; index++) {
    slots[index] = Math.max(slots[index]!, slots[index - 1]! + 1);
  }
  return new Map(listed.map((id, index) => [id, slots[index]!]));
}

/** Habits in display order: by `sortOrder`, then oldest first. */
export function sortHabits<T extends Pick<Habit, 'sortOrder' | 'createdAt'>>(habits: T[]): T[] {
  return [...habits].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
  );
}
