import { describe, expect, it } from 'vitest';
import type { Habit } from '../designer/schemas.js';
import { entry, trackedHabit } from './fixtures.test-utils.js';
import { dayProgress, habitsForToday } from './today.js';

const today = '2026-11-10'; // a Tuesday

let n = 0;
/** A habit with its own id, intention time (or none) and position. */
function habit(name: string, time: string | null, overrides: Partial<Habit> = {}): Habit {
  n += 1;
  const base = trackedHabit({ id: `20000000-0000-4000-8000-${String(n).padStart(12, '0')}` });
  const intention = base.design.obvious.implementationIntention!;
  return {
    ...base,
    name,
    design: {
      ...base.design,
      obvious: {
        ...base.design.obvious,
        implementationIntention: time === null ? undefined : { ...intention, time },
      },
    },
    ...overrides,
  };
}

const ids = (habits: Habit[]) => habits.map((h) => h.name);

describe('habitsForToday (§3.1)', () => {
  it('shows active habits due today, ordered by intention time, then the user’s order', () => {
    const habits = [
      habit('Read', '21:30', { sortOrder: 0 }),
      habit('No phone in bed', null, { kind: 'break', sortOrder: 1 }),
      habit('Run', '07:00', { sortOrder: 3 }),
      habit('Stretch', '07:00', { sortOrder: 2 }),
      habit('Paused', '06:00', { status: 'paused', pausePeriods: [{ from: '2026-11-09' }] }),
      habit('Archived', '06:00', { status: 'archived', pausePeriods: [{ from: '2026-11-09' }] }),
      habit('Mon/Wed/Fri', '06:00', {
        schedule: { type: 'specificDays', days: [1, 3, 5] },
        scheduleHistory: [
          { from: '2026-11-02', schedule: { type: 'specificDays', days: [1, 3, 5] } },
        ],
      }),
      habit('Not started', '06:00', { startDate: '2026-11-11' }),
    ];
    expect(ids(habitsForToday(habits, [], { today }))).toEqual([
      'Stretch',
      'Run',
      'Read',
      'No phone in bed',
    ]);
  });

  it('timesPerWeek: stays until the target is met, and on the day it is met', () => {
    const weekly = (name: string, times: number, sortOrder: number) => {
      const schedule = { type: 'timesPerWeek', times } as const;
      return habit(name, '08:00', {
        schedule,
        scheduleHistory: [{ from: '2026-11-02', schedule }],
        sortOrder,
      });
    };
    const metMonday = weekly('Met on Monday', 1, 0);
    const metToday = weekly('Met today', 1, 1);
    const notYet = weekly('One of three', 3, 2);
    const lastWeekOnly = weekly('Met last week', 1, 3);
    const entries = [
      entry('2026-11-09', 'done', { habitId: metMonday.id }),
      entry(today, 'done', { habitId: metToday.id }),
      entry('2026-11-09', 'minimum', { habitId: notYet.id }),
      entry('2026-11-06', 'done', { habitId: lastWeekOnly.id }),
    ];
    expect(
      ids(habitsForToday([metMonday, metToday, notYet, lastWeekOnly], entries, { today })),
    ).toEqual(['Met today', 'One of three', 'Met last week']);
  });
});

describe('dayProgress', () => {
  it('completed out of due; a skipped habit leaves the count', () => {
    const [a, b, c] = [habit('A', '07:00'), habit('B', '08:00'), habit('C', '09:00')];
    const entries = [
      entry(today, 'minimum', { habitId: a.id }),
      entry(today, 'skipped', { habitId: b.id }),
      entry('2026-11-09', 'done', { habitId: c.id }),
    ];
    expect(dayProgress([a, b, c], entries, today)).toEqual({ completed: 1, due: 2 });
  });
});
