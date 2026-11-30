/*
 * A habit just designed, highlighted when Today opens next (docs/08-mobile-app-experience.md
 * §4.6): the Designer leaves its id here as it saves, and Today takes it once. It's in memory, so
 * a reload, or coming back to Today later, doesn't highlight it again.
 */

let pending: string | undefined;

/** The Designer saved this new habit, due today: Today highlights it when it opens. */
export function highlightOnToday(habitId: string): void {
  pending = habitId;
}

/** Today, as it opens: the habit to highlight, if any (only once). */
export function takeHighlight(): string | undefined {
  const habitId = pending;
  pending = undefined;
  return habitId;
}
