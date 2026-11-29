import { differenceInDays, type LocalDate } from '@habit/shared';

/** Today's header quote, a different one each day (docs/modules/02-tracker.md §3.1). */
export const QUOTES = [
  'Every action you take is a vote for the type of person you wish to become.',
  'You do not rise to the level of your goals. You fall to the level of your systems.',
  'Habits are the compound interest of self-improvement.',
  'Never miss twice. Missing once is an accident. Missing twice is the start of a new habit.',
  'A habit must be established before it can be improved.',
  'Make it obvious, make it attractive, make it easy, make it satisfying.',
  'What is immediately rewarded is repeated.',
  'Getting 1% better every day counts for a lot in the long run.',
] as const;

export function quoteOfTheDay(today: LocalDate): string {
  const day = differenceInDays(today, '2026-01-01');
  return QUOTES[((day % QUOTES.length) + QUOTES.length) % QUOTES.length]!;
}
