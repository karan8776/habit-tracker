import { describe, expect, it } from 'vitest';
import { addDays, toLocalDate, weekdayOf } from '../dates.js';
import type { Schedule } from '../designer/schemas.js';
import { trackedHabit } from './fixtures.test-utils.js';
import { dueDatesInRange, isDue, isPaused, measureOn, scheduleOn } from './schedule.js';

const monWedFri: Schedule = { type: 'specificDays', days: [1, 3, 5] };

describe('isDue', () => {
  it('is never due before the start date', () => {
    const habit = trackedHabit({ startDate: '2026-11-02' });
    expect(isDue(habit, '2026-11-01')).toBe(false);
    expect(isDue(habit, '2026-11-02')).toBe(true);
  });

  it('daily: every day; specificDays: only the listed weekdays', () => {
    const daily = trackedHabit();
    const specific = trackedHabit({ schedule: monWedFri });
    expect(dueDatesInRange(daily, { start: '2026-11-02', end: '2026-11-08' })).toHaveLength(7);
    expect(dueDatesInRange(specific, { start: '2026-11-02', end: '2026-11-08' })).toEqual([
      '2026-11-02',
      '2026-11-04',
      '2026-11-06',
    ]);
  });

  it('timesPerWeek: every day is eligible', () => {
    const habit = trackedHabit({ schedule: { type: 'timesPerWeek', times: 3 } });
    expect(dueDatesInRange(habit, { start: '2026-11-02', end: '2026-11-08' })).toHaveLength(7);
  });

  it('paused days are not due: both ends inclusive, an open pause runs on', () => {
    const habit = trackedHabit({
      pausePeriods: [{ from: '2026-11-05', to: '2026-11-07' }, { from: '2026-11-20' }],
    });
    expect(dueDatesInRange(habit, { start: '2026-11-04', end: '2026-11-08' })).toEqual([
      '2026-11-04',
      '2026-11-08',
    ]);
    expect(isPaused(habit, '2026-11-19')).toBe(false);
    expect(isDue(habit, '2026-12-25')).toBe(false);
  });

  it('an archived habit’s past days stay due; the archived days are not (archive opens a pause)', () => {
    const habit = trackedHabit({ status: 'archived', pausePeriods: [{ from: '2026-11-10' }] });
    expect(isDue(habit, '2026-11-09')).toBe(true);
    expect(isDue(habit, '2026-11-10')).toBe(false);
  });

  it('past days use the schedule that applied then (scheduleHistory)', () => {
    const habit = trackedHabit({
      schedule: monWedFri,
      scheduleHistory: [
        { from: '2026-11-02', schedule: { type: 'daily' } },
        { from: '2026-11-09', schedule: monWedFri },
      ],
    });
    expect(scheduleOn(habit, '2026-11-08')).toEqual({ type: 'daily' });
    expect(isDue(habit, '2026-11-07')).toBe(true); // Saturday, daily then
    expect(isDue(habit, '2026-11-14')).toBe(false); // Saturday, Mon/Wed/Fri now
    expect(isDue(habit, '2026-11-11')).toBe(true); // Wednesday
  });
});

describe('dueDatesInRange across calendar edges', () => {
  const daily = trackedHabit({ startDate: '2026-01-01' });

  it('crosses month ends', () => {
    expect(dueDatesInRange(daily, { start: '2026-10-30', end: '2026-11-02' })).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);
  });

  it('crosses the year end', () => {
    expect(dueDatesInRange(daily, { start: '2026-12-31', end: '2027-01-01' })).toEqual([
      '2026-12-31',
      '2027-01-01',
    ]);
  });

  it('includes the leap day, on the right weekday', () => {
    const tuesdays = trackedHabit({
      startDate: '2028-01-01',
      schedule: { type: 'specificDays', days: [2] },
    });
    expect(dueDatesInRange(tuesdays, { start: '2028-02-27', end: '2028-03-06' })).toEqual([
      '2028-02-29',
    ]);
    expect(
      dueDatesInRange(trackedHabit({ startDate: '2028-01-01' }), {
        start: '2028-02-28',
        end: '2028-03-01',
      }),
    ).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
  });

  it.each([
    ['US spring forward', '2026-03-07', '2026-03-09'],
    ['EU spring forward', '2026-03-28', '2026-03-30'],
    ['EU fall back', '2026-10-24', '2026-10-26'],
    ['US fall back', '2026-10-31', '2026-11-02'],
  ])('%s weekend: one due day per calendar day, Sat → Mon', (_label, start, end) => {
    const dates = dueDatesInRange(daily, { start, end });
    expect(dates).toEqual([start, addDays(start, 1), end]);
    expect(dates.map(weekdayOf)).toEqual([6, 0, 1]);
  });

  it('“today” is the device’s calendar day, also on a DST change', () => {
    // 23:30 on the night New York falls back (1 Nov 2026) is still 1 Nov there.
    expect(toLocalDate(new Date('2026-11-02T04:30:00Z'), 'America/New_York')).toBe('2026-11-01');
    // …and 00:30 the next night is 2 Nov.
    expect(toLocalDate(new Date('2026-11-02T05:30:00Z'), 'America/New_York')).toBe('2026-11-02');
    // On the spring-forward day, 23:30 is still 8 Mar.
    expect(toLocalDate(new Date('2026-03-09T03:30:00Z'), 'America/New_York')).toBe('2026-03-08');
  });
});

describe('measureOn', () => {
  it('reads the target that applied on the day (levelHistory)', () => {
    const habit = trackedHabit({
      measure: { type: 'count', target: 30, unit: 'push-ups' },
      levelHistory: [
        { date: '2026-11-02', level: 1, measure: { type: 'count', target: 20, unit: 'push-ups' } },
        { date: '2026-11-16', level: 2, measure: { type: 'count', target: 30, unit: 'push-ups' } },
      ],
    });
    expect(measureOn(habit, '2026-11-15')).toMatchObject({ target: 20 });
    expect(measureOn(habit, '2026-11-16')).toMatchObject({ target: 30 });
    expect(measureOn(habit, '2026-11-01')).toMatchObject({ target: 20 });
  });
});
