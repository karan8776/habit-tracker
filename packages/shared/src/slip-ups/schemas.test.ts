import { describe, expect, it } from 'vitest';
import { PLAN_ID } from './fixtures.test-utils.js';
import {
  MISSING_IF_TRIGGER,
  MISSING_RECOVERY_ACTION,
  MISSING_WHAT_HAPPENED,
  ObstaclePlanInputSchema,
  ObstaclePlanPatchSchema,
  PLAN_NOT_EXPECTED,
  PLAN_REQUIRED,
  planWasUsed,
  SlipPatternsSchema,
  SlipUpInputSchema,
  SlipUpListQuerySchema,
} from './schemas.js';

const HABIT = '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e';

const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((issue) => issue.message) ?? [];

describe('ObstaclePlanInputSchema', () => {
  it('trims the text and is active by default', () => {
    expect(
      ObstaclePlanInputSchema.parse({
        habitId: HABIT,
        category: 'travel',
        ifTrigger: '  I’m travelling ',
        thenResponse: ' do a 10-minute hotel-room version',
      }),
    ).toEqual({
      habitId: HABIT,
      category: 'travel',
      ifTrigger: 'I’m travelling',
      thenResponse: 'do a 10-minute hotel-room version',
      active: true,
    });
  });

  it('needs both halves and a known category', () => {
    const result = ObstaclePlanInputSchema.safeParse({
      habitId: HABIT,
      category: 'weather',
      ifTrigger: '   ',
      thenResponse: 'x'.repeat(201),
    });
    expect(messages(result)).toEqual([
      'Pick what got in the way',
      MISSING_IF_TRIGGER,
      'Keep it under 200 characters',
    ]);
  });
});

describe('ObstaclePlanPatchSchema', () => {
  it('takes only the changed fields, and refuses an empty patch', () => {
    expect(ObstaclePlanPatchSchema.parse({ active: false })).toEqual({ active: false });
    expect(messages(ObstaclePlanPatchSchema.safeParse({}))).toEqual(['Nothing to update']);
  });
});

describe('SlipUpInputSchema', () => {
  const slip = {
    habitId: HABIT,
    date: '2026-11-10',
    category: 'energy',
    whatHappened: ' Exhausted after work ',
    recoveryAction: 'Tomorrow: put on running shoes at 7:00',
  };

  it('defaults to no plan, no diagnosis and no new plan', () => {
    expect(SlipUpInputSchema.parse(slip)).toEqual({
      ...slip,
      whatHappened: 'Exhausted after work',
      obstaclePlanId: null,
      planOutcome: 'no-plan',
      lawToStrengthen: null,
      newPlan: null,
    });
  });

  it('always ends with a recovery action, and says what happened', () => {
    expect(
      messages(SlipUpInputSchema.safeParse({ ...slip, whatHappened: '', recoveryAction: ' ' })),
    ).toEqual([MISSING_WHAT_HAPPENED, MISSING_RECOVERY_ACTION]);
  });

  it('a used (or unused) plan must be named; “no plan” names none', () => {
    for (const planOutcome of ['used-worked', 'used-failed', 'not-used']) {
      expect(messages(SlipUpInputSchema.safeParse({ ...slip, planOutcome }))).toEqual([
        PLAN_REQUIRED,
      ]);
      expect(
        SlipUpInputSchema.safeParse({ ...slip, planOutcome, obstaclePlanId: PLAN_ID }).success,
      ).toBe(true);
    }
    expect(
      messages(
        SlipUpInputSchema.safeParse({ ...slip, planOutcome: 'no-plan', obstaclePlanId: PLAN_ID }),
      ),
    ).toEqual([PLAN_NOT_EXPECTED]);
  });

  it('takes a law and a new plan', () => {
    const parsed = SlipUpInputSchema.parse({
      ...slip,
      lawToStrengthen: 'easy',
      newPlan: {
        id: PLAN_ID,
        category: 'energy',
        ifTrigger: 'I’m exhausted after work',
        thenResponse: 'do only the 2-minute version',
      },
    });
    expect(parsed.lawToStrengthen).toBe('easy');
    expect(parsed.newPlan?.id).toBe(PLAN_ID);
    expect(SlipUpInputSchema.safeParse({ ...slip, lawToStrengthen: 'willpower' }).success).toBe(
      false,
    );
  });
});

describe('planWasUsed', () => {
  it('counts used-worked and used-failed only', () => {
    expect(
      (['used-worked', 'used-failed', 'not-used', 'no-plan'] as const).map(planWasUsed),
    ).toEqual([true, true, false, false]);
  });
});

describe('SlipUpListQuerySchema', () => {
  it('refuses from after to', () => {
    expect(
      SlipUpListQuerySchema.safeParse({ from: '2026-11-10', to: '2026-11-09' }).error?.issues[0]
        ?.path,
    ).toEqual(['to']);
  });
});

describe('SlipPatternsSchema', () => {
  it('needs every category and law, and seven weekdays', () => {
    const result = SlipPatternsSchema.safeParse({
      total: 0,
      byCategory: { time: 0 },
      byWeekday: [0, 0, 0],
      byLaw: {},
      undiagnosed: 0,
      plans: { used: 0, worked: 0, rate: null },
      byPlan: [],
    });
    expect(result.success).toBe(false);
  });
});
