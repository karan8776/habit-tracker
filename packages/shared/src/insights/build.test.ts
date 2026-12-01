import { describe, expect, it } from 'vitest';
import { HABIT_ID } from '../designer/fixtures.test-utils.js';
import { plan, PLAN_ID, slip } from '../slip-ups/fixtures.test-utils.js';
import { log, trackedHabit } from '../tracker/fixtures.test-utils.js';
import { buildInsights, MIN_WEEKDAY_DUE, weekdayExtremes } from './build.js';
import { InsightsQuerySchema, InsightsSchema } from './schemas.js';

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

describe('InsightsQuerySchema', () => {
  it('defaults to 90 days and only accepts the offered windows', () => {
    expect(InsightsQuerySchema.parse({})).toEqual({ days: 90 });
    expect(InsightsQuerySchema.parse({ days: '30' })).toEqual({ days: 30 });
    expect(InsightsQuerySchema.safeParse({ days: '45' }).success).toBe(false);
  });
});
