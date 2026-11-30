import { describe, expect, it } from 'vitest';
import { entry, log, trackedHabit } from './fixtures.test-utils.js';
import {
  consistency,
  habitOverview,
  habitStats,
  habitVotes,
  identityVotes,
  milestoneReached,
  recoveryRate,
  weekProgress,
} from './stats.js';

const daily = trackedHabit();
/**
 * Hand-calculated fixture (daily habit, Mon 2 – Sat 14 Nov, today Sun 15 Nov):
 *   2 d · 3 d · 4 m · 5 d · 6 – · 7 s · 8 d · 9 d · 10 d · 11 x · 12 – · 13 d · 14 m · 15 (today)
 * Settled days: 12 (7 Nov is skipped, today is pending). Completions: 9 (7 full, 2 minimum).
 * Misses: 6, 11, 12 Nov. The next settled day after each: 8 d (recovered), 12 x (not), 13 d (recovered).
 */
const fixture = log('2026-11-02', 'ddmd.sdddx.dm');
const today = '2026-11-15';

describe('consistency (§5.5)', () => {
  it('all time: 9 completions out of 12 due days (the skip and today left out)', () => {
    expect(consistency(daily, fixture, { today })).toEqual({
      rate: 0.75,
      completed: 9,
      due: 12,
      full: 7,
      minimum: 2,
    });
  });

  it('last 7 days (9–15 Nov): 4 of 6', () => {
    expect(consistency(daily, fixture, { today, days: 7 })).toEqual({
      rate: 4 / 6,
      completed: 4,
      due: 6,
      full: 3,
      minimum: 1,
    });
  });

  it('last 30 days includes everything since the start', () => {
    expect(consistency(daily, fixture, { today, days: 30 }).rate).toBe(0.75);
  });

  it('is null before anything was due', () => {
    expect(consistency(trackedHabit({ startDate: today }), [], { today }).rate).toBeNull();
  });

  it('timesPerWeek: each week counts its target; partial weeks get partial credit', () => {
    const habit = trackedHabit({ schedule: { type: 'timesPerWeek', times: 3 } });
    const entries = [
      ...log('2026-11-02', 'd.d.m'), // reached: 2 full + 1 minimum
      ...log('2026-11-09', 'd.d'), // 2 of 3
      entry('2026-11-16', 'done'), // running week, not reached: left out
    ];
    expect(consistency(habit, entries, { today: '2026-11-18' })).toEqual({
      rate: 5 / 6,
      completed: 5,
      due: 6,
      full: 4,
      minimum: 1,
    });
    // Doing more than the target doesn't count twice.
    const extra = log('2026-11-02', 'ddddd');
    expect(consistency(habit, extra, { today: '2026-11-09' })).toMatchObject({
      completed: 3,
      due: 3,
    });
  });

  it('break habits: unlogged days are neutral', () => {
    const habit = trackedHabit({ kind: 'break' });
    expect(consistency(habit, log('2026-11-02', 'd.dx'), { today: '2026-11-06' })).toMatchObject({
      completed: 2,
      due: 3,
    });
  });
});

describe('recoveryRate (§5.6)', () => {
  it('the fixture: 2 of 3 misses were followed by a completion', () => {
    expect(recoveryRate(daily, fixture, { today })).toEqual({
      rate: 2 / 3,
      misses: 3,
      recoveries: 2,
    });
  });

  it('only misses in the window count', () => {
    expect(recoveryRate(daily, fixture, { today, days: 7 })).toEqual({
      rate: 0.5,
      misses: 2,
      recoveries: 1,
    });
  });

  it('the latest miss waits for its next period before it’s judged', () => {
    expect(recoveryRate(daily, log('2026-11-02', 'dd.'), { today: '2026-11-05' })).toEqual({
      rate: null,
      misses: 0,
      recoveries: 0,
    });
  });
});

describe('votes (§5.7)', () => {
  it('a habit’s votes are its completions, not before its start date', () => {
    expect(habitVotes(daily, fixture)).toBe(9);
    expect(habitVotes(daily, [entry('2026-11-01', 'done')])).toBe(0);
    expect(habitVotes(daily, fixture, { start: '2026-11-09', end: '2026-11-15' })).toBe(4);
  });

  it('identity votes add up every linked habit, archived ones included', () => {
    const ids = {
      run: '10000000-0000-4000-8000-000000000001',
      stretch: '10000000-0000-4000-8000-000000000002',
      read: '10000000-0000-4000-8000-000000000003',
      loose: '10000000-0000-4000-8000-000000000004',
    };
    const habits = [
      trackedHabit({ id: ids.run, identityId: 'runner' }),
      trackedHabit({ id: ids.stretch, identityId: 'runner', status: 'archived' }),
      trackedHabit({ id: ids.read, identityId: 'reader' }),
      trackedHabit({ id: ids.loose, identityId: null }),
    ];
    const entries = [
      ...log('2026-11-02', 'ddmsx', ids.run),
      ...log('2026-11-02', 'dd', ids.stretch),
      ...log('2026-11-02', 'm', ids.read),
      ...log('2026-11-02', 'ddddd', ids.loose),
    ];
    expect(identityVotes(habits, entries)).toEqual([
      { identityId: 'runner', votes: 5 },
      { identityId: 'reader', votes: 1 },
    ]);
    expect(
      identityVotes(habits, entries, { range: { start: '2026-11-03', end: '2026-11-03' } }),
    ).toEqual([
      { identityId: 'runner', votes: 2 },
      { identityId: 'reader', votes: 0 },
    ]);
  });
});

describe('weekProgress', () => {
  const habit = trackedHabit({ schedule: { type: 'timesPerWeek', times: 3 } });

  it('counts this week’s completions against its target', () => {
    expect(
      weekProgress(habit, log('2026-11-02', 'd.d'), '2026-11-04', { today: '2026-11-04' }),
    ).toEqual({
      weekStart: '2026-11-02',
      weekEnd: '2026-11-08',
      completions: 2,
      target: 3,
      reached: false,
    });
    expect(
      weekProgress(habit, log('2026-11-02', 'd.dm'), '2026-11-05', { today: '2026-11-05' })
        ?.reached,
    ).toBe(true);
  });

  it('is undefined for other schedules', () => {
    expect(weekProgress(daily, [], '2026-11-04', { today: '2026-11-04' })).toBeUndefined();
  });
});

describe('milestoneReached (§3.3)', () => {
  it.each([
    [6, 7, 7],
    [20, 21, 21],
    [29, 30, 30],
    [65, 66, 66],
    [99, 100, 100],
    [7, 8, undefined],
    [8, 7, undefined], // an undo
    [101, 102, undefined],
  ])('%i → %i completions: %s', (before, after, expected) => {
    expect(milestoneReached(before, after)).toBe(expected);
  });
});

describe('habitStats', () => {
  it('puts the detail page’s numbers together from one pass', () => {
    const stats = habitStats(daily, fixture, { today });
    expect(stats).toMatchObject({
      currentStreak: 2,
      bestStreak: 4,
      streakUnit: 'day',
      votes: 9,
      recovery: { rate: 2 / 3 },
      neverMissTwice: { state: 'on-track' },
    });
    expect(stats.consistency.last7.rate).toBe(4 / 6);
    expect(stats.consistency.allTime.rate).toBe(0.75);
  });
});

describe('habitOverview (the Habits list, UX §2.2)', () => {
  it('shows the last 7 days, today last, with the page’s 30-day consistency', () => {
    const overview = habitOverview(daily, fixture, { today });
    expect(overview.recent).toEqual([
      { date: '2026-11-09', status: 'done' },
      { date: '2026-11-10', status: 'done' },
      { date: '2026-11-11', status: 'missed' },
      { date: '2026-11-12', status: 'missed' },
      { date: '2026-11-13', status: 'done' },
      { date: '2026-11-14', status: 'minimum' },
      { date: '2026-11-15', status: 'pending' },
    ]);
    expect(overview.consistency).toEqual(habitStats(daily, fixture, { today }).consistency.last30);
    expect(overview.neverMissTwice.state).toBe('on-track');
  });

  it('days before the start or off the schedule aren’t due', () => {
    const habit = trackedHabit({
      startDate: '2026-11-11',
      schedule: { type: 'specificDays', days: [1, 3, 5] }, // Mon, Wed, Fri
    });
    const statuses = habitOverview(habit, [], { today: '2026-11-16' }).recent.map(
      (day) => day.status,
    );
    // Tue 10 → Mon 16: before the start, Wed 11, Thu, Fri 13, Sat, Sun, Mon 16 (today)
    expect(statuses).toEqual([
      'not-due',
      'missed',
      'not-due',
      'missed',
      'not-due',
      'not-due',
      'pending',
    ]);
  });

  it('says when a habit needs never miss twice', () => {
    const missed = habitOverview(daily, log('2026-11-02', 'dddd'), { today: '2026-11-08' });
    expect(missed.neverMissTwice).toMatchObject({ state: 'missed-twice', missedInRow: 2 });
    // Showing up today puts it back on track at once.
    const recovered = habitOverview(daily, log('2026-11-02', 'dddd..d'), { today: '2026-11-08' });
    expect(recovered.neverMissTwice.state).toBe('on-track');
  });

  it('timesPerWeek: a day without a check-in is open, not missed', () => {
    const habit = trackedHabit({ schedule: { type: 'timesPerWeek', times: 3 } });
    const { recent, consistency: week } = habitOverview(habit, log('2026-11-09', 'd.d'), {
      today: '2026-11-12',
    });
    expect(recent.map((day) => day.status)).toEqual([
      'open', // Fri 6
      'open',
      'open',
      'done', // Mon 9
      'open',
      'done',
      'pending', // today
    ]);
    expect(week.rate).toBe(0); // the week of 2 Nov had no completions; this one is still running
  });
});
