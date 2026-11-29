import {
  formatTimeOfDay,
  type Habit,
  measureText,
  scheduleText,
  type Weekday,
} from '@habit/shared';

/* Short texts that describe a habit in lists (Habits, Today, an identity's page). */

/** The cue, always visible (Law 1): "7:00 · the park". */
export function cueText(habit: Habit): string | undefined {
  const intention = habit.design.obvious.implementationIntention;
  return intention ? `${formatTimeOfDay(intention.time)} · ${intention.location}` : undefined;
}

/** "after: I pour my morning coffee", or the linked habit's current name. */
export function stackText(habit: Habit, habits: readonly Habit[]): string | undefined {
  const stack = habit.design.obvious.habitStack;
  if (!stack) return undefined;
  const linked = habits.find((h) => h.id === stack.afterHabitId && h.status !== 'archived');
  return `after: ${linked?.name ?? stack.anchor.replace(/^after\s+/i, '')}`;
}

/** "Mon · Wed · Fri · 2 km" or "Every day · stay clean". */
export function scheduleSummary(habit: Habit, weekStartsOn: Weekday): string {
  const target = habit.kind === 'break' ? 'stay clean' : measureText(habit.measure);
  return [scheduleText(habit.schedule, weekStartsOn), target].filter(Boolean).join(' · ');
}
