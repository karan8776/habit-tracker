import { describe, expect, it } from 'vitest';
import {
  BREAK_MEASURE_ONLY_CHECK,
  FourLawsDesignSchema,
  HabitInputSchema,
  HabitPatchSchema,
  HabitSchema,
  habitDesignIssues,
  IdentityInputSchema,
  IdentityPatchSchema,
  MeasureSchema,
  MISSING_BREAK_STRATEGY,
  MISSING_TWO_MINUTE_VERSION,
  ReorderHabitsRequestSchema,
  ScheduleSchema,
  TimeOfDaySchema,
} from './schemas.js';
import { HABIT_ID, morningRun, noPhoneInBed, savedHabit } from './fixtures.test-utils.js';

const issues = (result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.error?.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));

describe('IdentityInputSchema', () => {
  it('trims the statement and turns empty optional fields into null', () => {
    expect(
      IdentityInputSchema.parse({ statement: '  I am a runner ', why: '', goal: ' 10K in March ' }),
    ).toEqual({ statement: 'I am a runner', why: null, goal: '10K in March' });
  });

  it('requires a statement', () => {
    expect(issues(IdentityInputSchema.safeParse({ statement: '   ' }))).toEqual([
      {
        path: 'statement',
        message: 'Write who you want to become, e.g. “I am someone who moves every day”',
      },
    ]);
  });

  it('caps the lengths', () => {
    expect(IdentityInputSchema.safeParse({ statement: 'x'.repeat(201) }).success).toBe(false);
    expect(IdentityInputSchema.safeParse({ statement: 'ok', why: 'x'.repeat(501) }).success).toBe(
      false,
    );
  });
});

describe('IdentityPatchSchema', () => {
  it('keeps left-out fields undefined and clears with null or an empty string', () => {
    expect(IdentityPatchSchema.parse({ why: '' })).toEqual({ why: null });
    expect(IdentityPatchSchema.parse({ goal: null })).toEqual({ goal: null });
  });

  it('refuses an empty patch', () => {
    expect(issues(IdentityPatchSchema.safeParse({}))).toEqual([
      { path: '', message: 'Nothing to update' },
    ]);
  });
});

describe('ScheduleSchema', () => {
  it('stores specific days sorted and without duplicates', () => {
    expect(ScheduleSchema.parse({ type: 'specificDays', days: [5, 1, 3, 1] })).toEqual({
      type: 'specificDays',
      days: [1, 3, 5],
    });
  });

  it.each([
    [{ type: 'specificDays', days: [] }, 'days', 'Pick at least one day'],
    [
      { type: 'specificDays', days: [7] },
      'days.0',
      'Expected a weekday from 0 (Sunday) to 6 (Saturday)',
    ],
    [{ type: 'timesPerWeek', times: 0 }, 'times', 'At least once a week'],
    [{ type: 'timesPerWeek', times: 8 }, 'times', 'At most 7 times a week'],
    [{ type: 'timesPerWeek', times: 2.5 }, 'times', 'Use a whole number'],
    [
      { type: 'monthly' },
      'type',
      'Choose how often: every day, specific days or a number of times a week',
    ],
  ])('rejects %j', (schedule, path, message) => {
    expect(issues(ScheduleSchema.safeParse(schedule))).toEqual([{ path, message }]);
  });
});

describe('MeasureSchema', () => {
  it('accepts check, count and duration', () => {
    expect(MeasureSchema.parse({ type: 'check' })).toEqual({ type: 'check' });
    expect(MeasureSchema.parse({ type: 'count', target: 20, unit: ' push-ups ' })).toEqual({
      type: 'count',
      target: 20,
      unit: 'push-ups',
    });
    expect(MeasureSchema.parse({ type: 'duration', targetMinutes: 30 })).toEqual({
      type: 'duration',
      targetMinutes: 30,
    });
  });

  it('needs a positive whole target and a unit for counts', () => {
    expect(issues(MeasureSchema.safeParse({ type: 'count', target: 0, unit: '' }))).toEqual([
      { path: 'target', message: 'At least 1' },
      { path: 'unit', message: 'Add a unit, e.g. “push-ups” or “pages”' },
    ]);
    expect(MeasureSchema.safeParse({ type: 'duration', targetMinutes: 1441 }).success).toBe(false);
  });
});

describe('TimeOfDaySchema', () => {
  it.each(['00:00', '07:30', '23:59'])('accepts %s', (time) => {
    expect(TimeOfDaySchema.safeParse(time).success).toBe(true);
  });

  it.each(['7:30', '24:00', '12:60', 'after lunch', ''])('rejects %j', (time) => {
    expect(TimeOfDaySchema.safeParse(time).success).toBe(false);
  });
});

describe('FourLawsDesignSchema', () => {
  it('fills in empty laws, drops empty text and blank friction reducers', () => {
    expect(
      FourLawsDesignSchema.parse({
        obvious: { environmentCue: '  ', habitStack: null },
        easy: { twoMinuteVersion: ' Read one page ', frictionReducers: ['', ' Book on pillow '] },
      }),
    ).toEqual({
      obvious: {},
      attractive: {},
      easy: { twoMinuteVersion: 'Read one page', frictionReducers: ['Book on pillow'] },
      satisfying: {},
    });
  });

  it('needs an anchor when stacking, and a full intention once started', () => {
    expect(
      issues(
        FourLawsDesignSchema.safeParse({
          obvious: {
            habitStack: { afterHabitId: 'not-a-uuid', anchor: '' },
            implementationIntention: { behavior: 'read', time: '', location: 'bed' },
          },
        }),
      ),
    ).toEqual([
      { path: 'obvious.implementationIntention.time', message: 'Enter a time like 07:30' },
      { path: 'obvious.habitStack.afterHabitId', message: 'Unknown habit' },
      { path: 'obvious.habitStack.anchor', message: 'What do you already do every day?' },
    ]);
  });

  it('allows at most 10 friction reducers', () => {
    const frictionReducers = Array.from({ length: 11 }, (_, i) => `step ${i}`);
    expect(FourLawsDesignSchema.safeParse({ easy: { frictionReducers } }).success).toBe(false);
  });
});

describe('HabitInputSchema: build habits (rule 1)', () => {
  it('accepts a complete build habit, with the default colour', () => {
    const { color: _color, ...withoutColor } = morningRun;
    const parsed = HabitInputSchema.parse(withoutColor);
    expect(parsed.color).toBe('teal');
    expect(parsed.design.obvious.implementationIntention).toEqual({
      behavior: 'run 2 km',
      time: '07:00',
      location: 'the park',
    });
  });

  it('can’t be saved without the implementation intention and the 2-minute version', () => {
    const result = HabitInputSchema.safeParse({
      ...morningRun,
      design: { obvious: {}, easy: { twoMinuteVersion: '  ' } },
    });
    expect(issues(result)).toEqual([
      { path: 'design.obvious.implementationIntention.behavior', message: 'What will you do?' },
      { path: 'design.obvious.implementationIntention.time', message: 'When will you do it?' },
      { path: 'design.obvious.implementationIntention.location', message: 'Where will you do it?' },
      { path: 'design.easy.twoMinuteVersion', message: MISSING_TWO_MINUTE_VERSION },
    ]);
  });

  it('reports field errors and design rules together', () => {
    const result = HabitInputSchema.safeParse({ ...morningRun, name: '', design: {} });
    expect(issues(result)?.map((issue) => issue.path)).toEqual([
      'name',
      'design.obvious.implementationIntention.behavior',
      'design.obvious.implementationIntention.time',
      'design.obvious.implementationIntention.location',
      'design.easy.twoMinuteVersion',
    ]);
  });

  it('rejects unknown kinds, colours and dates', () => {
    expect(issues(HabitInputSchema.safeParse({ ...morningRun, kind: 'maybe' }))?.[0]).toEqual({
      path: 'kind',
      message: 'Choose build or break',
    });
    expect(HabitInputSchema.safeParse({ ...morningRun, color: '#ff0000' }).success).toBe(false);
    expect(HabitInputSchema.safeParse({ ...morningRun, startDate: '2026-02-30' }).success).toBe(
      false,
    );
  });
});

describe('HabitInputSchema: break habits (rule 2)', () => {
  it('accepts a break habit with one "invisible" strategy and no intention', () => {
    expect(HabitInputSchema.safeParse(noPhoneInBed).success).toBe(true);
  });

  it('accepts a "difficult" strategy instead (friction or a commitment device)', () => {
    const withFriction = {
      ...noPhoneInBed,
      design: { easy: { frictionReducers: ['Log out of every app'] } },
    };
    const withCommitment = { ...noPhoneInBed, design: { easy: { commitmentDevice: 'App timer' } } };
    expect(HabitInputSchema.safeParse(withFriction).success).toBe(true);
    expect(HabitInputSchema.safeParse(withCommitment).success).toBe(true);
  });

  it('needs at least one strategy', () => {
    expect(issues(HabitInputSchema.safeParse({ ...noPhoneInBed, design: {} }))).toEqual([
      { path: 'design.easy.frictionReducers', message: MISSING_BREAK_STRATEGY },
    ]);
  });

  it('is tracked as clean days only', () => {
    const counted = { ...noPhoneInBed, measure: { type: 'count', target: 2, unit: 'coffees' } };
    expect(issues(HabitInputSchema.safeParse(counted))).toEqual([
      { path: 'measure.type', message: BREAK_MEASURE_ONLY_CHECK },
    ]);
  });
});

describe('habitDesignIssues', () => {
  it('tolerates a half-filled wizard draft', () => {
    expect(habitDesignIssues({})).toEqual([]);
    expect(habitDesignIssues({ kind: 'build', design: null })).toHaveLength(4);
    expect(
      habitDesignIssues({ kind: 'break', design: { easy: { frictionReducers: [' '] } } }),
    ).toEqual([{ path: ['design', 'easy', 'frictionReducers'], message: MISSING_BREAK_STRATEGY }]);
  });
});

describe('HabitPatchSchema', () => {
  it('needs today and at least one change', () => {
    expect(issues(HabitPatchSchema.safeParse({ name: 'Run' }))?.[0]?.path).toBe('today');
    expect(issues(HabitPatchSchema.safeParse({ today: '2026-12-01' }))).toEqual([
      { path: '', message: 'Nothing to update' },
    ]);
  });

  it('can’t change the kind', () => {
    expect(HabitPatchSchema.parse({ today: '2026-12-01', kind: 'break', name: 'x' })).toEqual({
      today: '2026-12-01',
      name: 'x',
    });
  });

  it('clears nullable fields with null', () => {
    expect(
      HabitPatchSchema.parse({
        today: '2026-12-01',
        identityId: null,
        icon: '',
        fullVersion: null,
      }),
    ).toEqual({ today: '2026-12-01', identityId: null, icon: null, fullVersion: null });
  });
});

describe('ReorderHabitsRequestSchema', () => {
  const id = HABIT_ID;

  it('refuses duplicates and non-UUIDs', () => {
    expect(ReorderHabitsRequestSchema.safeParse({ ids: [id, id] }).success).toBe(false);
    expect(ReorderHabitsRequestSchema.safeParse({ ids: ['1'] }).success).toBe(false);
    expect(ReorderHabitsRequestSchema.safeParse({ ids: [] }).success).toBe(false);
  });
});

describe('HabitSchema', () => {
  it('parses a saved habit', () => {
    const habit = savedHabit();
    expect(HabitSchema.parse(habit)).toEqual(habit);
  });

  it('falls back to the default colour for one it doesn’t know', () => {
    expect(HabitSchema.parse({ ...savedHabit(), color: 'mauve' }).color).toBe('teal');
  });
});
