import { describe, expect, it } from 'vitest';
import { entry, log, trackedHabit } from './fixtures.test-utils.js';
import { bestStreak, currentStreak, neverMissTwiceState, streakUnit } from './streaks.js';

const daily = trackedHabit();
const monWedFri = trackedHabit({ schedule: { type: 'specificDays', days: [1, 3, 5] } });

/**
 * The hand-calculated fixture (daily habit, Mon 2 – Sat 14 Nov, today Sun 15 Nov):
 *   2 d · 3 d · 4 m · 5 d · 6 – · 7 s · 8 d · 9 d · 10 d · 11 x · 12 – · 13 d · 14 m · 15 (today)
 */
const fixture = log('2026-11-02', 'ddmd.sdddx.dm');
const today = '2026-11-15';

describe('currentStreak', () => {
  it('the fixture: 13 and 14 Nov, today still pending', () => {
    expect(currentStreak(daily, fixture, { today })).toBe(2);
  });

  it('today counts once it is completed', () => {
    expect(currentStreak(daily, [...fixture, entry(today, 'done')], { today })).toBe(3);
  });

  it('a skipped day is passed over; a missed one ends the streak', () => {
    expect(currentStreak(daily, log('2026-11-02', 'ddsd'), { today: '2026-11-06' })).toBe(3);
    expect(currentStreak(daily, log('2026-11-02', 'ddxd'), { today: '2026-11-06' })).toBe(1);
    expect(currentStreak(daily, log('2026-11-02', 'dd.d'), { today: '2026-11-06' })).toBe(1);
  });

  it('specificDays: the days in between aren’t due, so they don’t break it', () => {
    expect(currentStreak(monWedFri, log('2026-11-02', 'd.d.d'), { today: '2026-11-08' })).toBe(3);
    expect(currentStreak(monWedFri, log('2026-11-02', 'd...d'), { today: '2026-11-08' })).toBe(1);
  });

  it('runs across a month end and the year end', () => {
    const habit = trackedHabit({ startDate: '2026-12-29' });
    expect(currentStreak(habit, log('2026-12-29', 'ddddd'), { today: '2027-01-03' })).toBe(5);
  });

  it('runs across the leap day, which is a day like any other', () => {
    const habit = trackedHabit({ startDate: '2028-02-27' });
    expect(currentStreak(habit, log('2028-02-27', 'dddd'), { today: '2028-03-02' })).toBe(4);
    expect(currentStreak(habit, log('2028-02-27', 'dd.d'), { today: '2028-03-02' })).toBe(1);
  });

  it('a pause in between doesn’t break it (paused days aren’t due)', () => {
    const habit = trackedHabit({ pausePeriods: [{ from: '2026-11-05', to: '2026-11-09' }] });
    const entries = [...log('2026-11-02', 'ddd'), entry('2026-11-10', 'done')];
    expect(currentStreak(habit, entries, { today: '2026-11-11' })).toBe(4);
  });

  it('a break habit’s unlogged days are neutral; a slip ends the streak', () => {
    const habit = trackedHabit({ kind: 'break' });
    expect(currentStreak(habit, log('2026-11-02', 'd.d.d'), { today: '2026-11-07' })).toBe(3);
    expect(currentStreak(habit, log('2026-11-02', 'dxd.d'), { today: '2026-11-07' })).toBe(2);
  });

  it('timesPerWeek: counts weeks that reached the target; the running week once it does', () => {
    const habit = trackedHabit({ schedule: { type: 'timesPerWeek', times: 2 } });
    const entries = [
      ...log('2026-11-02', 'd.d'), // week 1: 2
      ...log('2026-11-09', '...d.m'), // week 2: 2
      entry('2026-11-16', 'done'), // week 3: 1 so far
    ];
    expect(currentStreak(habit, entries, { today: '2026-11-18' })).toBe(2);
    expect(
      currentStreak(habit, [...entries, entry('2026-11-18', 'done')], { today: '2026-11-18' }),
    ).toBe(3);
    expect(streakUnit(habit, '2026-11-18')).toBe('week');
    expect(streakUnit(daily, '2026-11-18')).toBe('day');
  });

  it('past days are judged by the schedule they had', () => {
    // Daily until 8 Nov, then Mon/Wed/Fri: Sat 7 and Sun 8 were due, Tue 10 isn't.
    const habit = trackedHabit({
      startDate: '2026-11-06',
      schedule: { type: 'specificDays', days: [1, 3, 5] },
      scheduleHistory: [
        { from: '2026-11-06', schedule: { type: 'daily' } },
        { from: '2026-11-09', schedule: { type: 'specificDays', days: [1, 3, 5] } },
      ],
    });
    expect(currentStreak(habit, log('2026-11-06', 'dddd'), { today: '2026-11-11' })).toBe(4);
    expect(currentStreak(habit, log('2026-11-06', 'd.dd'), { today: '2026-11-11' })).toBe(2);
  });
});

describe('bestStreak', () => {
  it('the fixture: 2–5 Nov', () => {
    expect(bestStreak(daily, fixture, { today })).toBe(4);
  });

  it('the skip on 7 Nov doesn’t end the run of 8–10 Nov', () => {
    expect(bestStreak(daily, log('2026-11-02', 'x.dsddd'), { today: '2026-11-10' })).toBe(4);
  });

  it('is 0 with no completions', () => {
    expect(bestStreak(daily, [], { today: '2026-11-05' })).toBe(0);
  });
});

describe('neverMissTwiceState (§5.4)', () => {
  it('on track with no history, and after a completion', () => {
    expect(neverMissTwiceState(trackedHabit({ startDate: today }), [], { today })).toEqual({
      state: 'on-track',
      missedInRow: 0,
    });
    expect(neverMissTwiceState(daily, fixture, { today }).state).toBe('on-track');
  });

  it('missed once: yesterday was missed, the day before wasn’t', () => {
    const result = neverMissTwiceState(daily, log('2026-11-02', 'dd.'), { today: '2026-11-05' });
    expect(result).toMatchObject({ state: 'missed-once', missedInRow: 1 });
    expect(result.lastMissed).toMatchObject({ kind: 'day', start: '2026-11-04' });
  });

  it('missed twice: two or more in a row', () => {
    expect(
      neverMissTwiceState(daily, log('2026-11-02', 'd..'), { today: '2026-11-05' }),
    ).toMatchObject({ state: 'missed-twice', missedInRow: 2, lastMissed: { start: '2026-11-04' } });
    expect(
      neverMissTwiceState(daily, log('2026-11-02', 'dx..'), { today: '2026-11-06' }).missedInRow,
    ).toBe(3);
  });

  it('completing today resets it straight away (the 2-minute version too)', () => {
    const entries = [...log('2026-11-02', 'd..'), entry('2026-11-05', 'minimum')];
    expect(neverMissTwiceState(daily, entries, { today: '2026-11-05' }).state).toBe('on-track');
  });

  it('slipping today after missing yesterday is the second miss', () => {
    const entries = [...log('2026-11-02', 'd.'), entry('2026-11-04', 'missed')];
    expect(neverMissTwiceState(daily, entries, { today: '2026-11-04' }).state).toBe('missed-twice');
  });

  it('neutral days in between neither hide a miss nor make it a second one', () => {
    expect(
      neverMissTwiceState(daily, log('2026-11-02', 'dxs'), { today: '2026-11-05' }),
    ).toMatchObject({ state: 'missed-once', lastMissed: { start: '2026-11-03' } });
  });

  it('a break habit: unlogged days are neutral, a slip is a miss', () => {
    const habit = trackedHabit({ kind: 'break' });
    expect(
      neverMissTwiceState(habit, log('2026-11-02', 'd..'), { today: '2026-11-05' }).state,
    ).toBe('on-track');
    expect(
      neverMissTwiceState(habit, log('2026-11-02', 'dx.'), { today: '2026-11-05' }).state,
    ).toBe('missed-once');
  });

  it('specificDays: the last due day is what counts, even days ago', () => {
    // Mon done, Wed missed; today is Thursday (not due).
    expect(
      neverMissTwiceState(monWedFri, log('2026-11-02', 'd'), { today: '2026-11-05' }),
    ).toMatchObject({ state: 'missed-once', lastMissed: { start: '2026-11-04' } });
  });

  it('timesPerWeek: a week short of its target is a miss; showing up today resets it', () => {
    const habit = trackedHabit({ schedule: { type: 'timesPerWeek', times: 3 } });
    const entries = [...log('2026-11-02', 'd.d.d'), ...log('2026-11-09', 'd.d')];
    const result = neverMissTwiceState(habit, entries, { today: '2026-11-17' });
    expect(result).toMatchObject({
      state: 'missed-once',
      lastMissed: { kind: 'week', start: '2026-11-09', end: '2026-11-15' },
    });
    expect(
      neverMissTwiceState(habit, [...entries, entry('2026-11-17', 'done')], {
        today: '2026-11-17',
      }).state,
    ).toBe('on-track');
  });
});
