import type { DayStatus, EntryStatus, HabitKind } from '@habit/shared';

/** How a logged day reads, per kind of habit ("Slipped" for a break habit's miss). */
export const STATUS_LABELS: Record<HabitKind, Record<EntryStatus, string>> = {
  build: { done: 'Done', minimum: '2-minute version', skipped: 'Skipped', missed: 'Missed' },
  break: { done: 'Clean', minimum: 'Clean', skipped: 'Skipped', missed: 'Slipped' },
};

/** Screen-reader text for a heatmap day (colour is never the only signal). */
export function dayStatusLabel(kind: HabitKind, status: DayStatus): string {
  switch (status) {
    case 'not-due':
      return 'not due';
    case 'future':
      return 'not yet';
    case 'pending':
      return 'not logged yet';
    case 'open':
      return 'no check-in';
    case 'unlogged':
      return 'not logged';
    default:
      return STATUS_LABELS[kind][status].toLowerCase();
  }
}
