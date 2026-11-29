import { describe, expect, it } from 'vitest';
import { entry, log, trackedHabit } from './fixtures.test-utils.js';
import { dayStatus, effectiveStatus, trackingPeriods, weekTarget } from './periods.js';

const statuses = (periods: { status: string }[]) => periods.map((period) => period.status);
const threePerWeek = { type: 'timesPerWeek', times: 3 } as const;

describe('effectiveStatus (§5.2)', () => {
  const build = trackedHabit();
  const breakHabit = trackedHabit({ kind: 'break' });
  const today = '2026-11-10';

  it.each([
    ['build', 'an entry', '2026-11-09', 'skipped', 'skipped'],
    ['build', 'no entry, the day is over', '2026-11-09', undefined, 'missed'],
    ['build', 'no entry, today', '2026-11-10', undefined, 'pending'],
    ['break', 'an entry', '2026-11-09', 'missed', 'missed'],
    ['break', 'no entry, the day is over', '2026-11-09', undefined, 'unlogged'],
    ['break', 'no entry, today', '2026-11-10', undefined, 'pending'],
  ] as const)('%s habit, %s → %s', (kind, _label, date, status, expected) => {
    const habit = kind === 'build' ? build : breakHabit;
    expect(effectiveStatus(habit, status && { status }, date, today)).toBe(expected);
  });
});

describe('weekTarget (pro-rated timesPerWeek)', () => {
  it.each([
    [3, 7, 3],
    [3, 5, 3],
    [3, 4, 2],
    [3, 2, 1],
    [7, 3, 3],
    [1, 1, 1],
    [5, 0, 0],
  ])('%i×/week with %i eligible days → %i', (times, eligible, expected) => {
    expect(weekTarget(times, eligible)).toBe(expected);
  });
});

describe('trackingPeriods', () => {
  it('daily: one period per day, today pending, days with no entry missed', () => {
    const periods = trackingPeriods(trackedHabit(), log('2026-11-02', 'd.m'), {
      today: '2026-11-05',
    });
    expect(statuses(periods)).toEqual(['done', 'missed', 'minimum', 'pending']);
    expect(periods[0]).toMatchObject({ kind: 'day', target: 1, completions: 1, full: 1 });
  });

  it('specificDays with gaps: only the due days are periods', () => {
    const habit = trackedHabit({ schedule: { type: 'specificDays', days: [1, 3, 5] } });
    // Mon done, Tue (not due) done anyway, Wed nothing, Fri done.
    const periods = trackingPeriods(habit, log('2026-11-02', 'dd..d'), { today: '2026-11-09' });
    expect(periods.map((period) => period.start)).toEqual([
      '2026-11-02',
      '2026-11-04',
      '2026-11-06',
      '2026-11-09',
    ]);
    expect(statuses(periods)).toEqual(['done', 'missed', 'done', 'pending']);
  });

  it('timesPerWeek: one period per week, aligned to the week start setting', () => {
    const habit = trackedHabit({ schedule: threePerWeek });
    const entries = [
      ...log('2026-11-02', 'd.d.m.d'), // Mon 2 … Sun 8
      ...log('2026-11-10', 'd.d'), // Tue 10, Thu 12
      entry('2026-11-16', 'done'),
    ];
    const monday = trackingPeriods(habit, entries, { today: '2026-11-18' });
    expect(monday.map((p) => [p.start, p.end, p.target, p.completions, p.status])).toEqual([
      ['2026-11-02', '2026-11-08', 3, 4, 'done'],
      ['2026-11-09', '2026-11-15', 3, 2, 'missed'],
      ['2026-11-16', '2026-11-22', 3, 1, 'pending'],
    ]);

    const sunday = trackingPeriods(habit, entries, { today: '2026-11-18', weekStartsOn: 0 });
    expect(sunday.map((p) => [p.start, p.completions, p.full, p.status])).toEqual([
      ['2026-11-01', 3, 2, 'minimum'], // started Mon: 6 eligible days, still 3
      ['2026-11-08', 3, 3, 'done'],
      ['2026-11-15', 1, 1, 'pending'],
    ]);
  });

  it('timesPerWeek started mid-week: the first week’s target is pro-rated', () => {
    const habit = trackedHabit({ schedule: threePerWeek, startDate: '2026-11-07' }); // Saturday
    const [first, second] = trackingPeriods(habit, [entry('2026-11-08', 'done')], {
      today: '2026-11-10',
    });
    expect(first).toMatchObject({ days: ['2026-11-07', '2026-11-08'], target: 1, status: 'done' });
    expect(second).toMatchObject({ start: '2026-11-09', target: 3, status: 'pending' });
  });

  it('timesPerWeek: skipped and paused days lower the target; a fully skipped week is neutral', () => {
    const habit = trackedHabit({
      schedule: threePerWeek,
      pausePeriods: [{ from: '2026-11-21', to: '2026-11-22' }],
    });
    const entries = [
      ...log('2026-11-02', 'ssss.dd'), // 4 skipped → 3 eligible → target 2
      ...log('2026-11-09', 'sssssss'),
      ...log('2026-11-16', 'd....'), // Sat–Sun paused → 5 eligible → target 3
    ];
    const periods = trackingPeriods(habit, entries, { today: '2026-11-25' });
    expect(periods.map((p) => [p.target, p.status])).toEqual([
      [2, 'done'],
      [0, 'skipped'],
      [3, 'missed'],
      [3, 'pending'],
    ]);
    expect(periods[2]!.days).toHaveLength(5);
  });

  it('a schedule change mid-week: the days before keep the old schedule', () => {
    const habit = trackedHabit({
      schedule: threePerWeek,
      scheduleHistory: [
        { from: '2026-11-02', schedule: { type: 'daily' } },
        { from: '2026-11-04', schedule: threePerWeek },
      ],
    });
    const periods = trackingPeriods(habit, log('2026-11-02', 'dd.d.d'), { today: '2026-11-09' });
    expect(periods.map((p) => [p.kind, p.days.length, p.target, p.status])).toEqual([
      ['day', 1, 1, 'done'],
      ['day', 1, 1, 'done'],
      ['week', 5, 3, 'missed'], // Wed–Sun: 2 of 3
      ['week', 7, 3, 'pending'],
    ]);
  });

  it('a week across the year boundary counts as one week', () => {
    const habit = trackedHabit({
      schedule: { type: 'timesPerWeek', times: 2 },
      startDate: '2026-12-28',
    });
    const periods = trackingPeriods(
      habit,
      [entry('2026-12-31', 'done'), entry('2027-01-02', 'done')],
      { today: '2027-01-05' },
    );
    expect(periods.map((p) => [p.start, p.end, p.status])).toEqual([
      ['2026-12-28', '2027-01-03', 'done'],
      ['2027-01-04', '2027-01-10', 'pending'],
    ]);
  });

  it('a break habit’s week with unlogged days is neutral, unless a slip was logged', () => {
    const habit = trackedHabit({ kind: 'break', schedule: { type: 'timesPerWeek', times: 5 } });
    const entries = [...log('2026-11-02', 'ddd'), ...log('2026-11-09', 'ddxd')];
    expect(statuses(trackingPeriods(habit, entries, { today: '2026-11-16' }))).toEqual([
      'unlogged',
      'missed',
      'pending',
    ]);
  });

  it('can start from a later day', () => {
    const periods = trackingPeriods(trackedHabit(), [], {
      today: '2026-11-10',
      from: '2026-11-09',
    });
    expect(periods.map((p) => p.start)).toEqual(['2026-11-09', '2026-11-10']);
  });
});

describe('dayStatus (heatmap cells)', () => {
  const today = '2026-11-12';

  it('not due, future, pending and past statuses', () => {
    const habit = trackedHabit({
      schedule: { type: 'specificDays', days: [1, 3, 5] },
      startDate: '2026-11-04',
    });
    const entries = [entry('2026-11-06', 'minimum')];
    expect(dayStatus(habit, entries, '2026-11-02', today)).toBe('not-due'); // before the start
    expect(dayStatus(habit, entries, '2026-11-05', today)).toBe('not-due'); // Thursday
    expect(dayStatus(habit, entries, '2026-11-04', today)).toBe('missed');
    expect(dayStatus(habit, entries, '2026-11-06', today)).toBe('minimum');
    expect(dayStatus(habit, entries, '2026-11-13', today)).toBe('future');
  });

  it('a timesPerWeek day without an entry is open, not missed', () => {
    const habit = trackedHabit({ schedule: threePerWeek });
    expect(dayStatus(habit, [], '2026-11-11', today)).toBe('open');
    expect(dayStatus(habit, [], today, today)).toBe('pending');
    expect(dayStatus(habit, [entry('2026-11-11', 'done')], '2026-11-11', today)).toBe('done');
  });
});
