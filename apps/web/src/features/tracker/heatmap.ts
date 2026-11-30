import {
  addDays,
  type DayStatus,
  dayStatusFrom,
  type EntryFacts,
  entriesByDate,
  type Habit,
  type HabitColor,
  type LocalDate,
  startOfWeek,
  type Weekday,
} from '@habit/shared';
import type { CSSProperties } from 'react';
import { dayStatusLabel } from './status-text';

/** Weeks on a habit's heatmap (docs/modules/02-tracker.md §3.4): about three months. */
export const HEATMAP_WEEKS = 12;

export interface HeatmapDay {
  date: LocalDate;
  status: DayStatus;
}

export interface HeatmapWeek {
  /** Its first day (the user's first weekday). */
  start: LocalDate;
  /** Its 7 days, in order. */
  days: HeatmapDay[];
}

/** A day that can be logged, changed or back-filled: it was due, and it isn't in the future. */
export const isEditableDay = (status: DayStatus) => status !== 'not-due' && status !== 'future';

/** One calendar week of a habit, from its first day (the shared rules, `dayStatusFrom`). */
export function habitWeek(
  habit: Habit,
  entries: readonly EntryFacts[],
  start: LocalDate,
  today: LocalDate,
): HeatmapWeek {
  return weekFrom(habit, entriesByDate(habit, entries), start, today);
}

/**
 * The heatmap's weeks, oldest first, the current week last: rows are weekdays, columns are weeks.
 * Every day carries its status, so the heatmap and its week sheet read the days the same way.
 */
export function heatmapWeeks(
  habit: Habit,
  entries: readonly EntryFacts[],
  {
    today,
    weekStartsOn,
    weeks = HEATMAP_WEEKS,
  }: { today: LocalDate; weekStartsOn: Weekday; weeks?: number },
): HeatmapWeek[] {
  const byDate = entriesByDate(habit, entries);
  const last = startOfWeek(today, weekStartsOn);
  return Array.from({ length: weeks }, (_, index) =>
    weekFrom(habit, byDate, addDays(last, -7 * (weeks - 1 - index)), today),
  );
}

function weekFrom(
  habit: Habit,
  byDate: ReadonlyMap<LocalDate, EntryFacts>,
  start: LocalDate,
  today: LocalDate,
): HeatmapWeek {
  return {
    start,
    days: Array.from({ length: 7 }, (_, index) => {
      const date = addDays(start, index);
      return { date, status: dayStatusFrom(habit, byDate, date, today) };
    }),
  };
}

/*
 * Each state differs in fill as well as colour (docs/04-ux-and-navigation.md §5): full = solid,
 * minimum = half, skipped = hatched, missed = outline. Every cell also has a text label. Done and
 * the 2-minute version are in the habit's colour (`--cell`, from `cellColor()`), like its card.
 */
export const CELL_STYLES: Record<DayStatus, string> = {
  done: 'border border-(--cell) bg-(--cell)',
  minimum:
    'border border-(--cell) bg-[linear-gradient(to_top,var(--cell)_50%,var(--color-surface)_50%)]',
  skipped:
    'border border-ink-muted bg-[repeating-linear-gradient(45deg,var(--color-ink-muted)_0_1.5px,transparent_1.5px_5px)]',
  missed: 'border-2 border-ink-muted bg-surface',
  unlogged: 'border border-dashed border-ink-muted bg-surface',
  open: 'border border-line bg-surface-muted',
  pending: 'border-2 border-dashed border-(--cell) bg-surface',
  'not-due': '',
  future: '',
};

/** Sets `--cell` to the habit's colour, for CELL_STYLES. */
export const cellColor = (color: HabitColor) =>
  ({ '--cell': `var(--habit-${color})` }) as CSSProperties;

/** A day's state in words: "full version" for a build habit's done day, as the heatmap says it. */
export const heatmapDayLabel = (kind: Habit['kind'], status: DayStatus) =>
  status === 'done' && kind === 'build' ? 'full version' : dayStatusLabel(kind, status);
