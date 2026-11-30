import type { DayStatus, Habit, HabitKind, HabitStatus, Identity, LocalDate } from '@habit/shared';
import { formatDay } from '../../lib/format';
import { dayStatusLabel } from '../tracker/status-text';

/* The Habits list (docs/04-ux-and-navigation.md §2.2): grouping, moves and what it says. Pure. */

export interface HabitGroup {
  key: string;
  identity?: Identity;
  habits: Habit[];
}

/**
 * Habits grouped under the identity they vote for, in display order; habits without one come last.
 * Active identities stay in the Active list without habits (inviting a first one); archived ones
 * only show with habits.
 */
export function groupByIdentity(
  habits: readonly Habit[],
  identities: readonly Identity[],
  filter: HabitStatus,
): HabitGroup[] {
  const shown = habits.filter((habit) => habit.status === filter);
  const known = new Set(identities.map((identity) => identity.id));
  const ordered = [
    ...identities.filter((identity) => identity.status === 'active'),
    ...identities.filter((identity) => identity.status === 'archived'),
  ];
  const groups: HabitGroup[] = ordered
    .map((identity) => ({
      key: identity.id,
      identity,
      habits: shown.filter((habit) => habit.identityId === identity.id),
    }))
    .filter(
      (group) =>
        group.habits.length > 0 || (filter === 'active' && group.identity.status === 'active'),
    );
  const loose = shown.filter((habit) => !habit.identityId || !known.has(habit.identityId));
  if (loose.length > 0) groups.push({ key: 'none', habits: loose });
  return groups;
}

/** `ids` with `id` moved one place up (-1) or down (1); undefined if it can't go that way. */
export function moveId(ids: readonly string[], id: string, by: -1 | 1): string[] | undefined {
  const index = ids.indexOf(id);
  const target = index + by;
  if (index < 0 || target < 0 || target >= ids.length) return undefined;
  const moved = [...ids];
  [moved[index], moved[target]] = [moved[target]!, moved[index]!];
  return moved;
}

export const sameOrder = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

/** "84 votes" for an identity's header: every completion of its habits is one. */
export const votesText = (votes: number) => `${votes} vote${votes === 1 ? '' : 's'}`;

/** A card's consistency: "86%", or "–" before anything was due. */
export const percentText = (rate: number | null) =>
  rate === null ? '–' : `${Math.round(rate * 100)}%`;

/** The same, for screen readers. */
export const consistencyLabel = (rate: number | null, days: number) =>
  rate === null
    ? 'No consistency yet: nothing was due'
    : `${percentText(rate)} consistency, last ${days} days`;

/**
 * The mini heatmap for screen readers (colour is never the only signal): "Last 7 days: Tuesday
 * done, Wednesday not due, …, today not logged yet".
 */
export function recentDaysLabel(
  kind: HabitKind,
  days: readonly { date: LocalDate; status: DayStatus }[],
  today: LocalDate,
  locale?: string,
): string {
  const label = (status: DayStatus) =>
    status === 'done' && kind === 'build' ? 'done' : dayStatusLabel(kind, status);
  const parts = days.map(({ date, status }) => {
    // Seven days in a row: the weekday names each one.
    const day = date === today ? 'today' : formatDay(date, { weekday: 'long' }, locale);
    return `${day} ${label(status)}`;
  });
  return `Last ${days.length} days: ${parts.join(', ')}`;
}
