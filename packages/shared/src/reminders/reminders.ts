import {
  type LocalDate,
  minutesOfTime,
  toLocalDate,
  toLocalMinutes,
  type Weekday,
} from '../dates.js';
import { formatTimeOfDay } from '../designer/habit-card.js';
import type { Habit } from '../designer/schemas.js';
import type { EntryFacts } from '../tracker/schemas.js';
import { isOnToday } from '../tracker/today.js';
import { weekdayOf } from '../dates.js';

/* Push reminders (docs/02-architecture.md §7). Pure rules: the worker feeds in a user's data and
   the current instant, and sends what comes back. Nothing here knows about push or the database. */

/**
 * A habit's reminder is sent at its intention time. If the worker was down at that minute it is
 * still sent, but only this long afterwards: a reminder for 07:30 that arrives at 11:00 is noise.
 */
export const HABIT_REMINDER_GRACE_MINUTES = 30;

/** The weekly-review reminder goes out at this local time on the user's review day. */
export const REVIEW_REMINDER_TIME = '18:00';
export const REVIEW_REMINDER_GRACE_MINUTES = 180;

export type ReminderKind = 'habit' | 'review';

export interface Reminder {
  kind: ReminderKind;
  /**
   * Identifies this reminder for good (`habit:<id>:<date>`, `review:<date>`). The worker records
   * it once sent, so a restart or a second worker never sends the same one twice.
   */
  key: string;
  title: string;
  body: string;
  /** Where tapping the notification goes (a path in the web app). */
  url: string;
  habitId?: string;
}

export interface ReminderInput {
  now: Date;
  timezone: string;
  weekStartsOn: Weekday;
  reviewDay: Weekday;
  /** The user's habits (any status: only active ones can get a reminder). */
  habits: readonly Habit[];
  /** Their check-ins, at least for today. */
  entries: readonly EntryFacts[];
  /** True if they finished a weekly review within the last few days. */
  reviewedRecently: boolean;
}

/** The text under a habit's name: what to do, when and where. */
export function habitReminderBody(habit: Habit): string {
  const intention = habit.design.obvious.implementationIntention;
  if (!intention) return habit.name;
  return `${intention.behavior} · ${formatTimeOfDay(intention.time)} · ${intention.location}`;
}

/**
 * The reminders to send right now. A habit gets one when it is due today, has an intention time
 * that has passed (within the grace period) and has no check-in for today yet. A done, skipped or
 * missed day is "handled": nobody wants a nudge for it. The review reminder goes out on the review
 * day unless a review was just completed.
 */
export function dueReminders(input: ReminderInput): Reminder[] {
  const today = toLocalDate(input.now, input.timezone);
  const minutes = toLocalMinutes(input.now, input.timezone);
  const reminders: Reminder[] = [];

  for (const habit of input.habits) {
    const time = habit.design.obvious.implementationIntention?.time;
    if (!time || habit.status !== 'active') continue;
    const late = minutes - minutesOfTime(time);
    if (late < 0 || late >= HABIT_REMINDER_GRACE_MINUTES) continue;
    const options = { today, weekStartsOn: input.weekStartsOn };
    if (!isOnToday(habit, input.entries, options)) continue;
    if (input.entries.some((e) => e.habitId === habit.id && e.date === today)) continue;
    reminders.push({
      kind: 'habit',
      key: `habit:${habit.id}:${today}`,
      title: habit.name,
      body: habitReminderBody(habit),
      url: '/',
      habitId: habit.id,
    });
  }

  if (isReviewReminderDue(input, today, minutes)) {
    reminders.push({
      kind: 'review',
      key: `review:${today}`,
      title: 'Time for your weekly review',
      body: 'Look back at the week, then choose one focus for the next.',
      url: '/review',
    });
  }
  return reminders;
}

function isReviewReminderDue(input: ReminderInput, today: LocalDate, minutes: number): boolean {
  if (input.reviewedRecently || weekdayOf(today) !== input.reviewDay) return false;
  if (!input.habits.some((habit) => habit.status === 'active')) return false;
  const late = minutes - minutesOfTime(REVIEW_REMINDER_TIME);
  return late >= 0 && late < REVIEW_REMINDER_GRACE_MINUTES;
}
