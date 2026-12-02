import { describe, expect, it } from 'vitest';
import { HABIT_ID } from '../designer/fixtures.test-utils.js';
import { plan, PLAN_ID, slip } from '../slip-ups/fixtures.test-utils.js';
import { log, trackedHabit } from '../tracker/fixtures.test-utils.js';
import {
  buildInsights,
  buildWindowInsights,
  dayPartExtremes,
  insightsWindowStart,
  MIN_DAY_PART_PERIODS,
  MIN_WEEKDAY_DUE,
  weekdayExtremes,
} from './build.js';
import {
  EMPTY_DAY_PARTS,
  type InsightDayPart,
  InsightsQuerySchema,
  InsightsSchema,
} from './schemas.js';

const TODAY = '2026-12-01'; // a Tuesday; weeks start on Monday
const habit = trackedHabit({ startDate: '2026-11-02' });
const options = { today: TODAY, days: 30 };

describe('buildInsights', () => {
  it('matches the schema and counts only settled days (never today)', () => {
    // Mon 2 Nov … Mon 30 Nov: 29 days, all done; today (Tue 1 Dec) has no entry and is pending.
    const entries = log('2026-11-02', 'd'.repeat(29));
    const insights = buildInsights([habit], entries, [], [], options);
    expect(InsightsSchema.parse(insights)).toEqual(insights);
    expect(insights.overall).toMatchObject({ completed: 29, due: 29, rate: 1, fullShare: 1 });
    expect(insights.from).toBe('2026-11-02');
    expect(insights.to).toBe(TODAY);
  });

  it('splits the full version from the 2-minute one', () => {
    const entries = log('2026-11-02', 'dddmmmdddm');
    const { overall } = buildInsights([habit], entries, [], [], { today: '2026-11-12', days: 30 });
    expect(overall).toMatchObject({ full: 6, minimum: 4, completed: 10, fullShare: 0.6 });
  });

  it('builds one point per week for the trend', () => {
    const entries = log('2026-11-02', 'ddddddd' + 'xxxxxxx');
    const { weeks } = buildInsights([habit], entries, [], [], { today: '2026-11-16', days: 30 });
    expect(weeks.map((w) => [w.weekStart, w.rate])).toEqual([
      ['2026-11-02', 1],
      ['2026-11-09', 0],
    ]);
  });

  it('finds the best and worst weekday once each has enough data', () => {
    // Four weeks Mon 2 Nov – Sun 29 Nov: always miss Mondays, finish every other day.
    const pattern = 'xdddddd'.repeat(4);
    const { weekdays, bestWeekday, worstWeekday } = buildInsights(
      [habit],
      log('2026-11-02', pattern),
      [],
      [],
      { today: '2026-11-30', days: 30 },
    );
    expect(weekdays[1]).toMatchObject({ weekday: 1, rate: 0, due: 4 });
    expect(worstWeekday).toBe(1);
    expect(bestWeekday).toBe(0); // Sunday: first of the equal 100% days in weekday order 0..6
  });

  it('counts recoveries (never miss twice)', () => {
    const entries = log('2026-11-02', 'dxddxxd'); // misses on day 2, 5 and 6: 2 and 6 are recovered
    const { overall } = buildInsights([habit], entries, [], [], { today: '2026-11-09', days: 30 });
    expect(overall.recoveryRate).toBeCloseTo(2 / 3);
  });

  it('reports plan effectiveness with the plan’s own words', () => {
    const slips = [
      slip('2026-11-05', { obstaclePlanId: PLAN_ID, planOutcome: 'used-worked' }),
      slip('2026-11-06', { obstaclePlanId: PLAN_ID, planOutcome: 'used-failed' }),
      slip('2026-11-07', { obstaclePlanId: PLAN_ID, planOutcome: 'used-worked' }),
      slip('2026-11-08', { planOutcome: 'no-plan' }),
    ];
    const { plans, overall, habits } = buildInsights(
      [habit],
      log('2026-11-02', 'ddddxxdd'),
      slips,
      [plan()],
      { today: '2026-11-12', days: 30 },
    );
    expect(plans.used).toBe(3);
    expect(plans.worked).toBe(2);
    expect(plans.items).toEqual([
      expect.objectContaining({ planId: PLAN_ID, habitName: habit.name, used: 3, worked: 2 }),
    ]);
    expect(overall.slips).toBe(4);
    expect(habits[0]).toMatchObject({ habitId: HABIT_ID, slips: 4 });
  });

  it('ignores slips outside the window', () => {
    const { overall } = buildInsights([habit], [], [slip('2026-09-01')], [], options);
    expect(overall.slips).toBe(0);
  });

  it('has no rate at all for a habit with nothing due yet', () => {
    const fresh = trackedHabit({ startDate: TODAY });
    const insights = buildInsights([fresh], [], [], [], options);
    expect(insights.overall.rate).toBeNull();
    expect(insights.weeks).toEqual([]);
    expect(insights.bestWeekday).toBeNull();
  });
});

describe('buildWindowInsights', () => {
  it('reads only the rows from the window’s first day on, exactly as the API does', () => {
    const weekly = trackedHabit({
      startDate: '2026-10-26',
      schedule: { type: 'timesPerWeek', times: 3 },
    });
    // Done Mon 2 – Wed 4 Nov; 30 days up to Fri 4 Dec start on Thu 5 Nov, mid-week.
    const entries = log('2026-10-26', '.......ddd');
    const slips = [slip('2026-11-04'), slip('2026-11-10')];
    const window = { today: '2026-12-04', days: 30 };
    const from = insightsWindowStart(window.today, window.days);
    expect(from).toBe('2026-11-05');

    // The API fetches only the rows from `from` on.
    const fromApi = buildInsights(
      [weekly],
      entries.filter((e) => e.date >= from),
      slips.filter((s) => s.date >= from),
      [],
      window,
    );
    const onDevice = buildWindowInsights([weekly], entries, slips, [], window);
    expect(onDevice).toEqual(fromApi);
    expect(onDevice.overall.slips).toBe(1);
  });
});

describe('weekdayExtremes', () => {
  const day = (weekday: number, rate: number | null, due = MIN_WEEKDAY_DUE) => ({
    weekday: weekday as 0,
    rate,
    due,
    completed: rate === null ? 0 : Math.round(rate * due),
  });

  it('needs enough days and a real difference', () => {
    expect(weekdayExtremes([day(1, 1, 3), day(2, 0, 3)])).toEqual({ best: null, worst: null });
    expect(weekdayExtremes([day(1, 1), day(2, 1)])).toEqual({ best: null, worst: null });
    expect(weekdayExtremes([day(1, 1), day(2, 0.5), day(3, 0.25)])).toEqual({ best: 1, worst: 3 });
  });
});

const MORNING_ID = '00000000-0000-4000-8000-0000000000a1';
const AFTERNOON_ID = '00000000-0000-4000-8000-0000000000a2';
const EVENING_ID = '00000000-0000-4000-8000-0000000000a3';

/** A daily build habit planned for `time`, with its own id so each gets its own check-ins. */
const plannedAt = (id: string, time: string, startDate = '2026-11-02') => {
  const base = trackedHabit({ id, startDate });
  const intention = base.design.obvious.implementationIntention!;
  return {
    ...base,
    design: {
      ...base.design,
      obvious: { ...base.design.obvious, implementationIntention: { ...intention, time } },
    },
  };
};

describe('buildInsights · time of day (IN-7)', () => {
  // Four settled weeks, Mon 2 Nov – Sun 29 Nov (today is Mon 30 Nov, so all 28 days are settled).
  const today = '2026-11-30';
  const run = (
    habits: Parameters<typeof buildInsights>[0],
    entries: Parameters<typeof buildInsights>[1],
  ) => buildInsights(habits, entries, [], [], { today, days: 30 });
  const part = (insights: ReturnType<typeof run>, name: string) =>
    insights.dayParts.find((p) => p.part === name)!;

  it('groups each build habit by its planned time, and finds the strongest and hardest part', () => {
    const insights = run(
      [
        plannedAt(MORNING_ID, '07:00'),
        plannedAt(AFTERNOON_ID, '14:30'),
        plannedAt(EVENING_ID, '21:00'),
      ],
      [
        ...log('2026-11-02', 'd'.repeat(28), MORNING_ID),
        ...log('2026-11-02', 'dx'.repeat(14), AFTERNOON_ID),
        ...log('2026-11-02', 'xxxd'.repeat(7), EVENING_ID),
      ],
    );
    expect(InsightsSchema.parse(insights)).toEqual(insights);
    expect(insights.dayParts.map((p) => p.part)).toEqual(['morning', 'afternoon', 'evening']);
    expect(part(insights, 'morning')).toMatchObject({
      rate: 1,
      due: 28,
      completed: 28,
      periods: 28,
    });
    expect(part(insights, 'afternoon')).toMatchObject({ rate: 0.5, due: 28, completed: 14 });
    expect(part(insights, 'evening')).toMatchObject({ rate: 0.25, due: 28, completed: 7 });
    expect(insights.bestDayPart).toBe('morning');
    expect(insights.worstDayPart).toBe('evening');
  });

  it('uses the same boundaries as Today: 12:00 starts the afternoon, 17:00 the evening', () => {
    const at = (id: string, time: string) =>
      [plannedAt(id, time), log('2026-11-02', 'd'.repeat(5), id)] as const;
    const [a, aLog] = at(MORNING_ID, '11:59');
    const [b, bLog] = at(AFTERNOON_ID, '12:00');
    const [c, cLog] = at(EVENING_ID, '17:00');
    const insights = run([a, b, c], [...aLog, ...bLog, ...cLog]);
    // Each habit lands in exactly one part (28 settled days each, none counted twice).
    expect(insights.dayParts.map((p) => [p.part, p.periods])).toEqual([
      ['morning', 28],
      ['afternoon', 28],
      ['evening', 28],
    ]);
  });

  it('does not count a habit you are breaking', () => {
    const breaking = { ...plannedAt(MORNING_ID, '07:00'), kind: 'break' as const };
    const insights = run([breaking], log('2026-11-02', 'd'.repeat(28), MORNING_ID));
    expect(insights.dayParts).toEqual(EMPTY_DAY_PARTS);
    expect(insights.overall.due).toBe(28); // …but it still counts everywhere else
  });

  it('counts a "times per week" habit once per settled week', () => {
    const weekly = {
      ...plannedAt(MORNING_ID, '07:00'),
      schedule: { type: 'timesPerWeek' as const, times: 3 },
      scheduleHistory: [
        { from: '2026-11-02', schedule: { type: 'timesPerWeek' as const, times: 3 } },
      ],
    };
    const insights = run([weekly], log('2026-11-02', 'ddd....'.repeat(4), MORNING_ID));
    expect(part(insights, 'morning')).toMatchObject({
      rate: 1,
      periods: 4,
      due: 12,
      completed: 12,
    });
  });

  it('counts settled periods only: a pending today does not count', () => {
    const insights = run(
      [plannedAt(MORNING_ID, '07:00')],
      log('2026-11-02', 'd'.repeat(28), MORNING_ID), // nothing logged for today, 30 Nov
    );
    expect(part(insights, 'morning').periods).toBe(28);
  });

  it('names no best or worst part while there is too little to compare', () => {
    // The morning habit began three days ago: too little to call, so only one part can be compared.
    const insights = run(
      [plannedAt(MORNING_ID, '07:00', '2026-11-27'), plannedAt(EVENING_ID, '21:00')],
      [...log('2026-11-27', 'ddd', MORNING_ID), ...log('2026-11-02', 'dx'.repeat(14), EVENING_ID)],
    );
    expect(part(insights, 'morning').periods).toBe(3);
    expect(part(insights, 'evening').periods).toBe(28);
    expect(insights.bestDayPart).toBeNull();
    expect(insights.worstDayPart).toBeNull();
  });

  it('has an empty, valid answer without any habit', () => {
    const insights = run([], []);
    expect(insights.dayParts).toEqual(EMPTY_DAY_PARTS);
    expect(insights.bestDayPart).toBeNull();
  });
});

describe('dayPartExtremes', () => {
  const partOf = (
    name: InsightDayPart['part'],
    rate: number | null,
    periods = 10,
  ): InsightDayPart => ({
    part: name,
    rate,
    periods,
    due: periods,
    completed: rate === null ? 0 : Math.round(rate * periods),
  });

  it('compares only the parts with enough periods, so two are enough', () => {
    expect(
      dayPartExtremes([partOf('morning', 1), partOf('afternoon', 0, 0), partOf('evening', 0.5)]),
    ).toEqual({ best: 'morning', worst: 'evening' });
  });

  it('needs at least four periods and a real difference', () => {
    expect(MIN_DAY_PART_PERIODS).toBe(4);
    expect(dayPartExtremes([partOf('morning', 1, 3), partOf('evening', 0, 10)])).toEqual({
      best: null,
      worst: null,
    });
    expect(dayPartExtremes([partOf('morning', 0.5), partOf('evening', 0.5)])).toEqual({
      best: null,
      worst: null,
    });
    expect(dayPartExtremes(EMPTY_DAY_PARTS)).toEqual({ best: null, worst: null });
  });

  it('breaks a tie between the best parts in day order', () => {
    expect(
      dayPartExtremes([partOf('morning', 1), partOf('afternoon', 1), partOf('evening', 0.2)]),
    ).toEqual({ best: 'morning', worst: 'evening' });
  });
});

describe('InsightsSchema · stored before IN-7', () => {
  it('reads a frozen insights object without time of day as having none', () => {
    const {
      dayParts: _p,
      bestDayPart: _b,
      worstDayPart: _w,
      ...old
    } = buildInsights([], [], [], [], options);
    const parsed = InsightsSchema.parse(old);
    expect(parsed.dayParts).toEqual(EMPTY_DAY_PARTS);
    expect(parsed.bestDayPart).toBeNull();
    expect(parsed.worstDayPart).toBeNull();
  });
});

describe('InsightsQuerySchema', () => {
  it('defaults to 90 days and only accepts the offered windows', () => {
    expect(InsightsQuerySchema.parse({})).toEqual({ days: 90 });
    expect(InsightsQuerySchema.parse({ days: '30' })).toEqual({ days: 30 });
    expect(InsightsQuerySchema.safeParse({ days: '45' }).success).toBe(false);
  });
});
