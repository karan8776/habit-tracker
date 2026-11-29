import { describe, expect, it } from 'vitest';
import { CHECK_IN_BEFORE_START, CHECK_IN_IN_FUTURE } from '../tracker/check-in.js';
import { trackedHabit } from '../tracker/fixtures.test-utils.js';
import { plan, PLAN_ID, slip } from './fixtures.test-utils.js';
import {
  applyPlanChanges,
  latestRecovery,
  NEW_PLAN_SAME_ID,
  newObstaclePlan,
  newSlipUp,
  planFromSlip,
  slipUpCheckIn,
  slipUpIssues,
  sortPlans,
  sortSlipUps,
  UNKNOWN_PLAN,
} from './rules.js';
import { SlipUpInputSchema } from './schemas.js';

const NOW = '2026-11-10T21:00:00.000Z';
const NEW_PLAN = '6e2f3a4b-5c6d-4e7f-8a90-a1b2c3d4e5f6';
const habit = trackedHabit({ startDate: '2026-11-02' });

const input = (overrides: Record<string, unknown> = {}) =>
  SlipUpInputSchema.parse({
    habitId: habit.id,
    date: '2026-11-10',
    category: 'time',
    whatHappened: 'Overslept',
    recoveryAction: 'Tomorrow: shoes on at 7:00',
    ...overrides,
  });

describe('slipUpIssues', () => {
  it('accepts a slip for today or a past day', () => {
    expect(slipUpIssues(habit, input(), undefined, '2026-11-10')).toEqual([]);
    expect(slipUpIssues(habit, input({ date: '2026-11-02' }), undefined, '2026-11-10')).toEqual([]);
  });

  it('refuses future days and days before the habit started', () => {
    expect(slipUpIssues(habit, input({ date: '2026-11-11' }), undefined, '2026-11-10')).toEqual([
      { path: ['date'], message: CHECK_IN_IN_FUTURE },
    ]);
    expect(slipUpIssues(habit, input({ date: '2026-11-01' }), undefined)).toEqual([
      { path: ['date'], message: CHECK_IN_BEFORE_START },
    ]);
  });

  it('the named plan must be one of this habit’s (a deleted one still counts)', () => {
    const used = input({ planOutcome: 'used-worked', obstaclePlanId: PLAN_ID });
    expect(slipUpIssues(habit, used, plan())).toEqual([]);
    expect(slipUpIssues(habit, used, undefined)).toEqual([
      { path: ['obstaclePlanId'], message: UNKNOWN_PLAN },
    ]);
    expect(
      slipUpIssues(habit, used, plan({ habitId: '8f4b5c6d-7e8f-4091-8b2c-c3d4e5f60718' })),
    ).toEqual([{ path: ['obstaclePlanId'], message: UNKNOWN_PLAN }]);
  });

  it('the new plan needs an id of its own', () => {
    const same = input({
      planOutcome: 'not-used',
      obstaclePlanId: PLAN_ID,
      newPlan: { id: PLAN_ID, category: 'time', ifTrigger: 'late', thenResponse: 'walk' },
    });
    expect(slipUpIssues(habit, same, plan())).toEqual([
      { path: ['newPlan', 'id'], message: NEW_PLAN_SAME_ID },
    ]);
  });
});

describe('slipUpCheckIn', () => {
  it('marks the day missed, keeping its note', () => {
    expect(slipUpCheckIn(undefined)).toEqual({
      status: 'missed',
      value: null,
      note: null,
      skipReason: null,
    });
    expect(slipUpCheckIn({ status: 'done', note: 'Felt good' })).toEqual({
      status: 'missed',
      value: null,
      note: 'Felt good',
      skipReason: null,
    });
  });

  it('changes nothing when the day already says missed', () => {
    expect(slipUpCheckIn({ status: 'missed', note: null })).toBeUndefined();
  });
});

describe('new records', () => {
  it('a new plan starts unused at version 1', () => {
    expect(
      newObstaclePlan(
        PLAN_ID,
        {
          habitId: habit.id,
          category: 'energy',
          ifTrigger: 'tired',
          thenResponse: 'walk',
          active: true,
        },
        { now: NOW },
      ),
    ).toEqual({
      id: PLAN_ID,
      habitId: habit.id,
      category: 'energy',
      ifTrigger: 'tired',
      thenResponse: 'walk',
      timesUsed: 0,
      active: true,
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it('a slip saved with a new plan links it, and the plan belongs to the same habit', () => {
    const newPlan = {
      id: NEW_PLAN,
      category: 'time',
      ifTrigger: 'I oversleep',
      thenResponse: 'walk at lunch',
    } as const;
    const record = newSlipUp('7f3a4b5c-6d7e-4f80-9a1b-b2c3d4e5f607', input({ newPlan }), {
      now: NOW,
    });
    expect(record).toMatchObject({
      habitId: habit.id,
      date: '2026-11-10',
      planOutcome: 'no-plan',
      newPlanCreated: NEW_PLAN,
      version: 1,
      createdAt: NOW,
    });
    expect(planFromSlip(habit.id, newPlan, { now: NOW })).toMatchObject({
      id: NEW_PLAN,
      habitId: habit.id,
      ifTrigger: 'I oversleep',
      active: true,
      timesUsed: 0,
    });
  });
});

describe('applyPlanChanges', () => {
  it('applies the changed fields, and returns the same plan when nothing changes', () => {
    const current = plan();
    expect(applyPlanChanges(current, { active: false })).toEqual({ ...current, active: false });
    expect(applyPlanChanges(current, { active: true, category: 'time' })).toBe(current);
  });
});

describe('ordering', () => {
  it('plans: active first, then oldest first', () => {
    const a = plan({ id: 'a', createdAt: '2026-11-03T00:00:00.000Z' });
    const b = plan({ id: 'b', createdAt: '2026-11-01T00:00:00.000Z', active: false });
    const c = plan({ id: 'c', createdAt: '2026-11-02T00:00:00.000Z' });
    expect(sortPlans([a, b, c]).map((p) => p.id)).toEqual(['c', 'a', 'b']);
  });

  it('slip-ups: newest day first, then the latest logged', () => {
    const early = slip('2026-11-05');
    const late = slip('2026-11-09');
    const sameDayLater = slip('2026-11-09', { createdAt: '2026-11-09T23:00:00.000Z' });
    expect(sortSlipUps([early, late, sameDayLater])).toEqual([sameDayLater, late, early]);
  });
});

describe('latestRecovery (§3.3)', () => {
  it('is the latest slip of the habit since the missed day', () => {
    const old = slip('2026-11-03', { recoveryAction: 'old' });
    const recent = slip('2026-11-09', { recoveryAction: 'recent' });
    const other = slip('2026-11-09', {
      habitId: '8f4b5c6d-7e8f-4091-8b2c-c3d4e5f60718',
      recoveryAction: 'other',
    });
    expect(latestRecovery([old, recent, other], habit.id, '2026-11-09')?.recoveryAction).toBe(
      'recent',
    );
    expect(latestRecovery([old], habit.id, '2026-11-09')).toBeUndefined();
  });
});
