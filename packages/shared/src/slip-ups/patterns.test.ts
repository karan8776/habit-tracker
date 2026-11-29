import { describe, expect, it } from 'vitest';
import { PLAN_ID, slip } from './fixtures.test-utils.js';
import { planUsage, slipPatterns, topCategories, weakestLaw } from './patterns.js';

const OTHER_PLAN = '6e2f3a4b-5c6d-4e7f-8a90-a1b2c3d4e5f6';

/**
 * A hand-counted fixture (acceptance criterion: "slipPatterns returns correct counts for test
 * fixtures"). November 2026: the 2nd, 9th and 16th are Mondays.
 */
const fixture = [
  // Mon 2 Nov: time, plan used and it worked, diagnosed "obvious"
  slip('2026-11-02', {
    category: 'time',
    obstaclePlanId: PLAN_ID,
    planOutcome: 'used-worked',
    lawToStrengthen: 'obvious',
  }),
  // Wed 4 Nov: energy, plan used but it didn't work, "easy"
  slip('2026-11-04', {
    category: 'energy',
    obstaclePlanId: PLAN_ID,
    planOutcome: 'used-failed',
    lawToStrengthen: 'easy',
  }),
  // Mon 9 Nov: time, the other plan applied but wasn't used, "easy"
  slip('2026-11-09', {
    category: 'time',
    obstaclePlanId: OTHER_PLAN,
    planOutcome: 'not-used',
    lawToStrengthen: 'easy',
  }),
  // Mon 9 Nov again: social, no plan, no diagnosis
  slip('2026-11-09', { category: 'social' }),
  // Sat 14 Nov: time, the other plan used and it worked
  slip('2026-11-14', {
    category: 'time',
    obstaclePlanId: OTHER_PLAN,
    planOutcome: 'used-worked',
  }),
  // Mon 16 Nov: forgot (outside the first fortnight)
  slip('2026-11-16', { category: 'forgot', lawToStrengthen: 'obvious' }),
];

describe('slipPatterns (§3.4)', () => {
  it('counts by category, weekday and weakest law, with plan effectiveness', () => {
    const patterns = slipPatterns(fixture, { start: '2026-11-02', end: '2026-11-15' });
    expect(patterns).toEqual({
      total: 5,
      byCategory: {
        time: 3,
        energy: 1,
        environment: 0,
        social: 1,
        emotional: 0,
        travel: 0,
        health: 0,
        forgot: 0,
        other: 0,
      },
      //          Sun Mon Tue Wed Thu Fri Sat
      byWeekday: [0, 3, 0, 1, 0, 0, 1],
      byLaw: { obvious: 1, attractive: 0, easy: 2, satisfying: 0 },
      undiagnosed: 2,
      // Used 3 times (2 Nov, 4 Nov, 14 Nov), worked twice.
      plans: { used: 3, worked: 2, rate: 2 / 3 },
      byPlan: [
        { obstaclePlanId: PLAN_ID, used: 2, worked: 1, rate: 0.5 },
        // Named twice, used once (9 Nov was "not used").
        { obstaclePlanId: OTHER_PLAN, used: 1, worked: 1, rate: 1 },
      ],
    });
  });

  it('without a range: every slip', () => {
    const patterns = slipPatterns(fixture);
    expect(patterns.total).toBe(6);
    expect(patterns.byCategory.forgot).toBe(1);
    expect(patterns.byWeekday[1]).toBe(4);
  });

  it('nothing logged: zeros, and no rate', () => {
    const patterns = slipPatterns([]);
    expect(patterns.total).toBe(0);
    expect(patterns.plans).toEqual({ used: 0, worked: 0, rate: null });
    expect(patterns.byPlan).toEqual([]);
    expect(topCategories(patterns)).toEqual([]);
    expect(weakestLaw(patterns)).toBeUndefined();
  });

  it('top categories and the weakest law', () => {
    const patterns = slipPatterns(fixture);
    expect(topCategories(patterns)).toEqual([
      { category: 'time', count: 3 },
      { category: 'energy', count: 1 },
      { category: 'social', count: 1 },
      { category: 'forgot', count: 1 },
    ]);
    // obvious 2, easy 2: a tie goes to the first law.
    expect(weakestLaw(patterns)).toBe('obvious');
  });

  it('one plan’s usage', () => {
    const patterns = slipPatterns(fixture);
    expect(planUsage(patterns, PLAN_ID)).toEqual({ used: 2, worked: 1, rate: 0.5 });
    expect(planUsage(patterns, '8f4b5c6d-7e8f-4091-8b2c-c3d4e5f60718')).toEqual({
      used: 0,
      worked: 0,
      rate: null,
    });
  });
});
