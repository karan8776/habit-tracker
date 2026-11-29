import { describe, expect, it } from 'vitest';
import type { Habit } from '../designer/schemas.js';
import { entry, trackedHabit } from './fixtures.test-utils.js';
import {
  dayPartOf,
  dayProgress,
  habitsForToday,
  isOnDay,
  todaySections,
  weekOverview,
} from './today.js';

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

describe('isOnDay: Today as it was on a past day', () => {
  it('a habit paused since then was on Today before its pause, and is not today', () => {
    const paused = habit('Paused on Monday', '07:00', {
      status: 'paused',
      pausePeriods: [{ from: '2026-11-09' }],
    });
    expect(isOnDay(paused, [], '2026-11-08', { today })).toBe(true);
    expect(isOnDay(paused, [], '2026-11-09', { today })).toBe(false);
    expect(isOnDay(paused, [], today, { today })).toBe(false);
  });

  it('not before the start date, and only on scheduled days', () => {
    const swim = habit('Mon/Wed/Fri', '06:00', {
      startDate: '2026-11-04',
      schedule: { type: 'specificDays', days: [1, 3, 5] },
      scheduleHistory: [
        { from: '2026-11-04', schedule: { type: 'specificDays', days: [1, 3, 5] } },
      ],
    });
    expect(isOnDay(swim, [], '2026-11-02', { today })).toBe(false); // a Monday, before the start
    expect(isOnDay(swim, [], '2026-11-06', { today })).toBe(true); // Friday
    expect(isOnDay(swim, [], '2026-11-07', { today })).toBe(false); // Saturday
  });

  it('timesPerWeek: counts only the completions before that day', () => {
    const schedule = { type: 'timesPerWeek', times: 1 } as const;
    const weekly = habit('Once a week', '08:00', {
      schedule,
      scheduleHistory: [{ from: '2026-11-02', schedule }],
    });
    // Done on Monday 9: on Today that Monday, and not on Tuesday 10 (the target was met).
    const entries = [entry('2026-11-09', 'done', { habitId: weekly.id })];
    expect(isOnDay(weekly, entries, '2026-11-09', { today })).toBe(true);
    expect(isOnDay(weekly, entries, today, { today })).toBe(false);
    // Last week it was done on Thursday 5: it was on Today from Monday 2 to that Thursday.
    const lastWeek = [entry('2026-11-05', 'done', { habitId: weekly.id })];
    expect(isOnDay(weekly, lastWeek, '2026-11-02', { today })).toBe(true);
    expect(isOnDay(weekly, lastWeek, '2026-11-05', { today })).toBe(true);
    expect(isOnDay(weekly, lastWeek, '2026-11-06', { today })).toBe(false);
  });
});

describe('weekOverview (Today’s week strip)', () => {
  it('each day of the week so far: completed out of that day’s habits; later days are future', () => {
    const run = habit('Run', '07:00', { startDate: '2026-11-03' }); // from Tuesday 3… of last week
    const read = habit('Read', '21:30', { startDate: '2026-11-09' }); // from Monday 9
    const entries = [
      entry('2026-11-09', 'done', { habitId: run.id }),
      entry('2026-11-09', 'minimum', { habitId: read.id }),
      entry(today, 'done', { habitId: read.id }),
    ];
    const week = weekOverview([run, read], entries, { today });
    expect(week.map(({ date }) => date)).toEqual([
      '2026-11-09',
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ]);
    expect(week[0]).toEqual({ date: '2026-11-09', future: false, completed: 2, due: 2 });
    expect(week[1]).toEqual({ date: today, future: false, completed: 1, due: 2 });
    expect(week.slice(2).every((day) => day.future && day.due === 0)).toBe(true);
  });

  it('starts on the user’s first weekday; a skipped habit leaves the day; nothing due is 0 / 0', () => {
    const run = habit('Run', '07:00', { startDate: '2026-11-09' });
    const entries = [entry('2026-11-09', 'skipped', { habitId: run.id })];
    const week = weekOverview([run], entries, { today, weekStartsOn: 0 });
    // Sunday 8 (before the start), Monday 9 (skipped), Tuesday 10 (today, not done yet).
    expect(week.slice(0, 3)).toEqual([
      { date: '2026-11-08', future: false, completed: 0, due: 0 },
      { date: '2026-11-09', future: false, completed: 0, due: 0 },
      { date: today, future: false, completed: 0, due: 1 },
    ]);
  });

  it('today matches Today’s header (dayProgress of habitsForToday)', () => {
    const habits = [
      habit('A', '07:00'),
      habit('B', '12:00'),
      habit('Paused', '08:00', { status: 'paused', pausePeriods: [{ from: today }] }),
    ];
    const entries = [entry(today, 'done', { habitId: habits[0]!.id })];
    const day = weekOverview(habits, entries, { today }).find((d) => d.date === today);
    expect(day).toMatchObject(
      dayProgress(habitsForToday(habits, entries, { today }), entries, today),
    );
    expect(day).toMatchObject({ completed: 1, due: 2 });
  });
});

describe('Today’s sections (by the intention’s time)', () => {
  it('morning before 12:00, afternoon before 17:00, evening after, anytime without a time', () => {
    expect(dayPartOf('00:00')).toBe('morning');
    expect(dayPartOf('11:59')).toBe('morning');
    expect(dayPartOf('12:00')).toBe('afternoon');
    expect(dayPartOf('16:59')).toBe('afternoon');
    expect(dayPartOf('17:00')).toBe('evening');
    expect(dayPartOf('23:59')).toBe('evening');
    expect(dayPartOf(undefined)).toBe('anytime');
  });

  it('sections in order, each sorted as Today, without empty ones', () => {
    const habits = [
      habit('Read', '21:30'),
      habit('No phone in bed', null, { kind: 'break' }),
      habit('Run', '07:00', { sortOrder: 2 }),
      habit('Stretch', '07:00', { sortOrder: 1 }),
      habit('Walk', '18:00'),
    ];
    expect(todaySections(habits).map(({ part, habits: inPart }) => [part, ids(inPart)])).toEqual([
      ['morning', ['Stretch', 'Run']],
      ['evening', ['Walk', 'Read']],
      ['anytime', ['No phone in bed']],
    ]);
  });
});
