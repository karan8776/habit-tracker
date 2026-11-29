import { describe, expect, it } from 'vitest';
import { HABIT_ID, morningRun, noPhoneInBed, savedHabit } from './fixtures.test-utils.js';
import {
  applyHabitChanges,
  archiveHabit,
  habitChangeIssues,
  habitInputOf,
  newHabit,
  pauseHabit,
  reorderSortOrders,
  restoreHabit,
  resumeHabit,
  sameValue,
  sortHabits,
  START_DATE_IN_PAST,
  START_DATE_LOCKED,
  withMeasureChange,
  withScheduleChange,
} from './habit-changes.js';
import { HabitInputSchema, type Schedule } from './schemas.js';

const daily: Schedule = { type: 'daily' };
const weekdays: Schedule = { type: 'specificDays', days: [1, 2, 3, 4, 5] };
const twicePerWeek: Schedule = { type: 'timesPerWeek', times: 2 };

describe('newHabit', () => {
  it('starts at level 1, active, with both histories starting on the start date', () => {
    const input = HabitInputSchema.parse(morningRun);
    const habit = newHabit(HABIT_ID, input, { sortOrder: 4, now: '2026-11-29T08:00:00.000Z' });
    expect(habit).toMatchObject({
      id: HABIT_ID,
      identityId: null,
      level: 1,
      status: 'active',
      pausePeriods: [],
      sortOrder: 4,
      version: 1,
      scheduleHistory: [{ from: '2026-12-01', schedule: input.schedule }],
      levelHistory: [{ date: '2026-12-01', level: 1, measure: input.measure }],
    });
    expect(habitInputOf(habit)).toEqual({ ...input, identityId: null, fullVersion: null });
  });
});

describe('withScheduleChange (rule 4: edits apply from today)', () => {
  const history = [{ from: '2026-11-01', schedule: daily }];

  it('appends the new schedule from today, keeping the past', () => {
    expect(withScheduleChange(history, weekdays, '2026-11-29', '2026-11-01')).toEqual([
      { from: '2026-11-01', schedule: daily },
      { from: '2026-11-29', schedule: weekdays },
    ]);
  });

  it('replaces a change made earlier the same day', () => {
    const changedToday = withScheduleChange(history, weekdays, '2026-11-29', '2026-11-01');
    expect(withScheduleChange(changedToday, twicePerWeek, '2026-11-29', '2026-11-01')).toEqual([
      { from: '2026-11-01', schedule: daily },
      { from: '2026-11-29', schedule: twicePerWeek },
    ]);
  });

  it('drops a same-day change that is undone', () => {
    const changedToday = withScheduleChange(history, weekdays, '2026-11-29', '2026-11-01');
    expect(withScheduleChange(changedToday, daily, '2026-11-29', '2026-11-01')).toEqual(history);
  });

  it('before the habit starts, replaces the schedule from the start date', () => {
    const future = [{ from: '2026-12-10', schedule: daily }];
    expect(withScheduleChange(future, weekdays, '2026-11-29', '2026-12-10')).toEqual([
      { from: '2026-12-10', schedule: weekdays },
    ]);
  });

  it('never rewrites history older than the last change, even with a stale "today"', () => {
    const changed = [...history, { from: '2026-11-20', schedule: weekdays }];
    expect(withScheduleChange(changed, twicePerWeek, '2026-11-10', '2026-11-01')).toEqual([
      { from: '2026-11-01', schedule: daily },
      { from: '2026-11-20', schedule: twicePerWeek },
    ]);
  });
});

describe('withMeasureChange', () => {
  const history = [{ date: '2026-11-01', level: 1, measure: { type: 'check' as const } }];

  it('records the new measure from today at the current level', () => {
    const measure = { type: 'duration' as const, targetMinutes: 10 };
    expect(withMeasureChange(history, measure, 1, '2026-11-29', '2026-11-01')).toEqual([
      ...history,
      { date: '2026-11-29', level: 1, measure },
    ]);
  });

  it('is a no-op for the same measure', () => {
    expect(withMeasureChange(history, { type: 'check' }, 1, '2026-11-29', '2026-11-01')).toEqual(
      history,
    );
  });
});

describe('applyHabitChanges', () => {
  const habit = savedHabit(morningRun, { startDate: '2026-11-01' });
  const started = {
    ...habit,
    scheduleHistory: [{ from: '2026-11-01', schedule: habit.schedule }],
    levelHistory: [{ date: '2026-11-01', level: 1, measure: habit.measure }],
  };

  it('replaces plain fields and the whole design', () => {
    const design = {
      ...started.design,
      easy: { ...started.design.easy, twoMinuteVersion: 'Shoes on' },
    };
    const next = applyHabitChanges(started, { name: 'Run', icon: null, design }, '2026-11-29');
    expect(next).toMatchObject({ name: 'Run', icon: null, design });
    expect(next.scheduleHistory).toEqual(started.scheduleHistory);
  });

  it('adds schedule and measure changes to their history: past due days are unchanged', () => {
    const measure = { type: 'count' as const, target: 3, unit: 'km' };
    const next = applyHabitChanges(started, { schedule: daily, measure }, '2026-11-29');
    expect(next.schedule).toEqual(daily);
    expect(next.scheduleHistory).toEqual([
      { from: '2026-11-01', schedule: started.schedule },
      { from: '2026-11-29', schedule: daily },
    ]);
    expect(next.measure).toEqual(measure);
    expect(next.levelHistory).toEqual([
      { date: '2026-11-01', level: 1, measure: started.measure },
      { date: '2026-11-29', level: 1, measure },
    ]);
  });

  it('returns the same object when nothing really changes', () => {
    const same = applyHabitChanges(
      started,
      { name: started.name, schedule: { type: 'specificDays', days: [1, 3, 5] } },
      '2026-11-29',
    );
    expect(same).toBe(started);
  });

  it('moving the start date (before the habit starts) restarts both histories', () => {
    const notStarted = savedHabit(morningRun); // starts 2026-12-01
    const next = applyHabitChanges(notStarted, { startDate: '2026-12-07' }, '2026-11-29');
    expect(next.startDate).toBe('2026-12-07');
    expect(next.scheduleHistory).toEqual([{ from: '2026-12-07', schedule: notStarted.schedule }]);
    expect(next.levelHistory).toEqual([
      { date: '2026-12-07', level: 1, measure: notStarted.measure },
    ]);
  });

  it('links and unlinks the identity', () => {
    const identityId = '7d2e1c3b-1f4a-4c9b-8e6d-5a4b3c2d1e0f';
    const linked = applyHabitChanges(started, { identityId }, '2026-11-29');
    expect(linked.identityId).toBe(identityId);
    expect(applyHabitChanges(linked, { identityId: null }, '2026-11-29').identityId).toBeNull();
  });
});

describe('habitChangeIssues', () => {
  it('lets the start date move only before the habit has started, and not into the past', () => {
    const notStarted = savedHabit(morningRun); // starts 2026-12-01
    expect(habitChangeIssues(notStarted, { startDate: '2026-12-05' }, '2026-11-29')).toEqual([]);
    expect(habitChangeIssues(notStarted, { startDate: '2026-11-29' }, '2026-11-29')).toEqual([]);
    expect(habitChangeIssues(notStarted, { startDate: '2026-11-28' }, '2026-11-29')).toEqual([
      { path: ['startDate'], message: START_DATE_IN_PAST },
    ]);
    expect(habitChangeIssues(notStarted, { startDate: '2026-12-05' }, '2026-12-02')).toEqual([
      { path: ['startDate'], message: START_DATE_LOCKED },
    ]);
  });

  it('ignores an unchanged start date', () => {
    const habit = savedHabit(morningRun, { startDate: '2026-11-01' });
    expect(habitChangeIssues(habit, { startDate: '2026-11-01', name: 'x' }, '2026-11-29')).toEqual(
      [],
    );
  });
});

describe('pause and resume (rule 5)', () => {
  const habit = savedHabit(morningRun, { startDate: '2026-11-01' });

  it('pausing opens a pause from today', () => {
    expect(pauseHabit(habit, '2026-11-29')).toMatchObject({
      status: 'paused',
      pausePeriods: [{ from: '2026-11-29' }],
    });
  });

  it('resuming closes it the day before, so the habit is due again from today', () => {
    const paused = pauseHabit(habit, '2026-11-20');
    expect(resumeHabit(paused, '2026-11-29')).toMatchObject({
      status: 'active',
      pausePeriods: [{ from: '2026-11-20', to: '2026-11-28' }],
    });
  });

  it('pausing and resuming the same day leaves no pause behind', () => {
    const paused = pauseHabit(habit, '2026-11-29');
    expect(resumeHabit(paused, '2026-11-29').pausePeriods).toEqual([]);
  });

  it('is idempotent: pausing a paused habit or resuming an active one changes nothing', () => {
    const paused = pauseHabit(habit, '2026-11-20');
    expect(pauseHabit(paused, '2026-11-29')).toBe(paused);
    expect(resumeHabit(habit, '2026-11-29')).toBe(habit);
  });

  it('keeps earlier pauses', () => {
    const once = resumeHabit(pauseHabit(habit, '2026-11-05'), '2026-11-10');
    const twice = pauseHabit(once, '2026-11-20');
    expect(twice.pausePeriods).toEqual([
      { from: '2026-11-05', to: '2026-11-09' },
      { from: '2026-11-20' },
    ]);
  });
});

describe('archive and restore (rule 6)', () => {
  const habit = savedHabit(noPhoneInBed, { startDate: '2026-11-01' });

  it('archiving counts the archived days as paused, so restoring adds no misses', () => {
    const archived = archiveHabit(habit, '2026-11-10');
    expect(archived).toMatchObject({ status: 'archived', pausePeriods: [{ from: '2026-11-10' }] });
    expect(restoreHabit(archived, '2026-11-29')).toMatchObject({
      status: 'active',
      pausePeriods: [{ from: '2026-11-10', to: '2026-11-28' }],
    });
  });

  it('archiving a paused habit keeps its open pause', () => {
    const paused = pauseHabit(habit, '2026-11-05');
    expect(archiveHabit(paused, '2026-11-10')).toMatchObject({
      status: 'archived',
      pausePeriods: [{ from: '2026-11-05' }],
    });
  });

  it('is idempotent', () => {
    const archived = archiveHabit(habit, '2026-11-10');
    expect(archiveHabit(archived, '2026-11-12')).toBe(archived);
    expect(restoreHabit(habit, '2026-11-12')).toBe(habit);
  });

  it('resume leaves an archived habit alone (only restore brings it back)', () => {
    const archived = archiveHabit(habit, '2026-11-10');
    expect(resumeHabit(archived, '2026-11-12')).toBe(archived);
    expect(pauseHabit(archived, '2026-11-12')).toBe(archived);
  });
});

describe('reorderSortOrders', () => {
  const habits = [
    { id: 'a', sortOrder: 0 },
    { id: 'b', sortOrder: 1 },
    { id: 'c', sortOrder: 2 },
    { id: 'd', sortOrder: 3 },
  ];

  it('reorders the listed habits within the positions they already hold', () => {
    expect(reorderSortOrders(habits, ['d', 'a', 'b'])).toEqual(
      new Map([
        ['d', 0],
        ['a', 1],
        ['b', 3],
      ]),
    );
  });

  it('spreads out ties so the new order is strict', () => {
    const tied = [
      { id: 'a', sortOrder: 5 },
      { id: 'b', sortOrder: 5 },
    ];
    expect(reorderSortOrders(tied, ['b', 'a'])).toEqual(
      new Map([
        ['b', 5],
        ['a', 6],
      ]),
    );
  });

  it('ignores unknown ids', () => {
    expect(reorderSortOrders(habits, ['x', 'b', 'a'])).toEqual(
      new Map([
        ['b', 0],
        ['a', 1],
      ]),
    );
  });
});

describe('sortHabits', () => {
  it('orders by sortOrder, then oldest first', () => {
    const habits = [
      { id: 'late', sortOrder: 1, createdAt: '2026-11-02T00:00:00.000Z' },
      { id: 'first', sortOrder: 0, createdAt: '2026-11-03T00:00:00.000Z' },
      { id: 'early', sortOrder: 1, createdAt: '2026-11-01T00:00:00.000Z' },
    ];
    expect(sortHabits(habits).map((habit) => habit.id)).toEqual(['first', 'early', 'late']);
  });
});

describe('sameValue', () => {
  it('compares JSON values deeply and ignores undefined keys', () => {
    expect(sameValue({ a: [1, { b: 2 }], c: undefined }, { a: [1, { b: 2 }] })).toBe(true);
    expect(sameValue({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sameValue([], {})).toBe(false);
    expect(sameValue(null, {})).toBe(false);
  });
});
