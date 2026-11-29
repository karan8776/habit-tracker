import {
  addDays,
  compareLocalDates,
  differenceInDays,
  type LocalDate,
  weekdayOf,
} from '../dates.js';
import { formatTimeOfDay } from '../designer/habit-card.js';
import type { Habit } from '../designer/schemas.js';
import { isDue, type TrackedHabit } from '../tracker/schedule.js';
import { RECOVERY_ACTION_MAX } from './schemas.js';

/*
 * Words the Slip-up Planner suggests (docs/modules/03-slip-up-planner.md §3.1–3.2). Pure, so the
 * suggestions are tested; the user can always edit them.
 */

const WEEKDAY_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** How far ahead to look for the next due day (a weekly schedule repeats within 7). */
const LOOK_AHEAD_DAYS = 28;

/** The first day on or after `from` when the habit is due, if there is one soon. */
export function firstDueDate(habit: TrackedHabit, from: LocalDate): LocalDate | undefined {
  for (let offset = 0; offset < LOOK_AHEAD_DAYS; offset++) {
    const date = addDays(from, offset);
    if (isDue(habit, date)) return date;
  }
  return undefined;
}

/**
 * The next chance to show up after a slip on `slipDate`: the first due day after it, but never
 * before today (a slip logged for yesterday can be recovered today).
 */
export function nextChance(
  habit: TrackedHabit,
  { slipDate, today }: { slipDate: LocalDate; today: LocalDate },
): LocalDate | undefined {
  const dayAfter = addDays(slipDate, 1);
  return firstDueDate(habit, compareLocalDates(dayAfter, today) > 0 ? dayAfter : today);
}

/** "Today", "Tomorrow", "Next Monday" (within a week) or "On 14 Dec". */
export function dueDayLabel(date: LocalDate | undefined, today: LocalDate): string {
  if (date === undefined) return 'Next time';
  const days = differenceInDays(date, today);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return `Next ${WEEKDAY_LONG[weekdayOf(date)]}`;
  const [, month, day] = date.split('-').map(Number);
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `On ${day} ${months[(month ?? 1) - 1]}`;
}

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

const lowerFirst = (text: string) =>
  /^[A-Z][a-z]/.test(text) ? text[0]!.toLowerCase() + text.slice(1) : text;

type SuggestionHabit = TrackedHabit & Pick<Habit, 'name' | 'design'>;

/**
 * The slip sheet's pre-filled recovery action (§3.2 step 4):
 * "Next {due day}: {twoMinuteVersion} at {time} in {location}". A break habit gets its strongest
 * defence instead: the hidden cue, the first bit of friction, or the commitment device.
 */
export function recoveryActionSuggestion(
  habit: SuggestionHabit,
  dates: { slipDate: LocalDate; today: LocalDate },
): string {
  const when = dueDayLabel(nextChance(habit, dates), dates.today);
  const { obvious, easy } = habit.design;
  if (habit.kind === 'break') {
    const defence =
      obvious.environmentCue ?? easy.frictionReducers[0] ?? easy.commitmentDevice ?? undefined;
    return clip(
      `${when}: ${defence ? lowerFirst(defence) : `one clean day of “${habit.name}”`}`,
      RECOVERY_ACTION_MAX,
    );
  }
  const intention = obvious.implementationIntention;
  const action = easy.twoMinuteVersion ?? intention?.behavior ?? habit.name;
  const parts = [
    lowerFirst(action),
    intention && `at ${formatTimeOfDay(intention.time)}`,
    intention && `in ${intention.location.replace(/^(in|at)\s+/i, '')}`,
  ];
  return clip(`${when}: ${parts.filter(Boolean).join(' ')}`, RECOVERY_ACTION_MAX);
}

/** What the default "then" reads (a saved habit, or the Designer's draft). */
export interface ThenSource {
  kind: Habit['kind'];
  design: {
    obvious: { environmentCue?: string };
    easy: { twoMinuteVersion?: string; frictionReducers: readonly string[] };
  };
}

/**
 * The if-then form's default "then I will…" (§3.1): the habit's 2-minute version, so even a bad
 * day has a way to show up. A break habit suggests its first bit of friction, if any.
 */
export function suggestedThenResponse(habit: ThenSource): string {
  const { obvious, easy } = habit.design;
  if (habit.kind === 'break') {
    const defence = easy.frictionReducers.find((item) => item.trim()) ?? obvious.environmentCue;
    return defence?.trim() ? lowerFirst(defence.trim()) : '';
  }
  const twoMinute = easy.twoMinuteVersion?.trim();
  return twoMinute ? `do the 2-minute version: ${lowerFirst(twoMinute)}` : '';
}
