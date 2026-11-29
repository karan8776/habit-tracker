import {
  HabitInputSchema,
  MISSING_BREAK_STRATEGY,
  MISSING_TWO_MINUTE_VERSION,
} from '@habit/shared';
import { describe, expect, it } from 'vitest';
import { testHabit } from '../../test/mock-designer-api';
import {
  chosenIdentityId,
  type DesignerValues,
  DesignerValuesSchema,
  designerIssues,
  emptyValues,
  fieldForPath,
  habitChangesFrom,
  parseHabit,
  stepIssues,
  toHabitInput,
  valuesFromHabit,
} from './designer-form';

const TODAY = '2026-11-29';
const context = { today: TODAY };

function buildValues(overrides: Partial<DesignerValues> = {}): DesignerValues {
  return {
    ...emptyValues(TODAY),
    name: 'Read',
    intention: { behavior: 'read 10 pages', time: '21:30', location: 'bed' },
    twoMinuteVersion: 'Read one page',
    ...overrides,
  };
}

const fieldsOf = (issues: { field: string }[]) => issues.map((issue) => issue.field);

describe('toHabitInput', () => {
  it('turns a filled build form into a valid habit', () => {
    const input = HabitInputSchema.parse(toHabitInput(buildValues(), null));
    expect(input).toMatchObject({
      kind: 'build',
      name: 'Read',
      design: {
        obvious: {
          implementationIntention: { behavior: 'read 10 pages', time: '21:30', location: 'bed' },
        },
        easy: { twoMinuteVersion: 'Read one page', frictionReducers: [] },
      },
      schedule: { type: 'daily' },
      measure: { type: 'check' },
      startDate: TODAY,
    });
  });

  it('leaves out what a habit to break doesn’t use, so switching kinds saves no leftovers', () => {
    const values = buildValues({
      kind: 'break',
      environmentCue: 'Phone in the kitchen',
      stack: { afterHabitId: '', anchor: 'I brush my teeth' },
      measureType: 'count',
      countTarget: '3',
      countUnit: 'times',
      fullVersion: 'All of it',
    });
    const input = HabitInputSchema.parse(toHabitInput(values, null));
    expect(input.design.obvious).toEqual({ environmentCue: 'Phone in the kitchen' });
    expect(input.design.easy.twoMinuteVersion).toBeUndefined();
    expect(input.measure).toEqual({ type: 'check' });
    expect(input.fullVersion).toBeNull();
  });

  it('keeps the values of every schedule and measure type while switching', () => {
    const values = buildValues({
      scheduleType: 'timesPerWeek',
      timesPerWeek: '4',
      measureType: 'duration',
      durationMinutes: '15',
      days: [2, 4],
    });
    expect(toHabitInput(values, null)).toMatchObject({
      schedule: { type: 'timesPerWeek', times: 4 },
      measure: { type: 'duration', targetMinutes: 15 },
    });
    expect(toHabitInput({ ...values, scheduleType: 'specificDays' }, null)).toMatchObject({
      schedule: { type: 'specificDays', days: [2, 4] },
    });
  });
});

describe('designerIssues and stepIssues', () => {
  it('puts each rule on the step that owns the field', () => {
    const issues = designerIssues(
      buildValues({ intention: { behavior: '', time: '', location: '' }, twoMinuteVersion: '' }),
      context,
    );
    expect(fieldsOf(stepIssues('obvious', issues))).toEqual([
      'intention.behavior',
      'intention.time',
      'intention.location',
    ]);
    expect(stepIssues('easy', issues)).toEqual([
      { field: 'twoMinuteVersion', message: MISSING_TWO_MINUTE_VERSION },
    ]);
    expect(stepIssues('basics', issues)).toEqual([]);
  });

  it('asks for a break strategy on the Difficult step', () => {
    const issues = designerIssues(buildValues({ kind: 'break' }), context);
    expect(stepIssues('easy', issues)).toEqual([
      { field: 'frictionReducers', message: MISSING_BREAK_STRATEGY },
    ]);
  });

  it('checks a new identity and an identity pick', () => {
    const fresh = buildValues({
      identity: { mode: 'new', identityId: '', statement: ' ', why: '', goal: '' },
    });
    expect(fieldsOf(stepIssues('identity', designerIssues(fresh, context)))).toEqual([
      'identity.statement',
    ]);
    const unpicked = buildValues({
      identity: { mode: 'existing', identityId: '', statement: '', why: '', goal: '' },
    });
    expect(fieldsOf(stepIssues('identity', designerIssues(unpicked, context)))).toEqual([
      'identity.identityId',
    ]);
  });

  it('refuses a past start date unless the habit already started', () => {
    const past = buildValues({ startDate: '2026-11-01' });
    expect(fieldsOf(designerIssues(past, context))).toEqual(['startDate']);
    expect(designerIssues(past, { ...context, startDateLocked: true })).toEqual([]);
  });

  it('asks for numbers as numbers', () => {
    const issues = designerIssues(
      buildValues({ measureType: 'count', countTarget: '', countUnit: '' }),
      context,
    );
    expect(stepIssues('schedule', issues)).toEqual([
      { field: 'countTarget', message: 'Set a target number' },
      { field: 'countUnit', message: 'Add a unit, e.g. “push-ups” or “pages”' },
    ]);
  });
});

describe('parseHabit', () => {
  it('returns the habit to save once everything is valid', () => {
    const id = '3c0f1e7a-8b2d-4c5e-9f6a-1b2c3d4e5f60';
    const result = parseHabit(buildValues(), id, context);
    expect(result.issues).toEqual([]);
    expect(result.input?.identityId).toBe(id);
  });

  it('never fails silently', () => {
    const result = parseHabit(buildValues(), 'not-a-uuid', context);
    expect(result.input).toBeUndefined();
    expect(result.issues).toEqual([{ field: 'identity.identityId', message: 'Unknown identity' }]);
  });
});

describe('chosenIdentityId', () => {
  it('links the picked identity, the new one, or none', () => {
    const base = buildValues();
    const picked = {
      ...base,
      identity: { ...base.identity, mode: 'existing' as const, identityId: 'x' },
    };
    const created = {
      ...base,
      identity: { ...base.identity, mode: 'new' as const, statement: 'I read' },
    };
    expect(chosenIdentityId(picked, 'new-id')).toBe('x');
    expect(chosenIdentityId(created, 'new-id')).toBe('new-id');
    expect(chosenIdentityId(base, 'new-id')).toBeNull();
  });
});

describe('editing', () => {
  it('a saved habit round-trips through the form unchanged', () => {
    const habit = testHabit();
    const input = HabitInputSchema.parse(toHabitInput(valuesFromHabit(habit), habit.identityId));
    expect(habitChangesFrom(habit, input)).toEqual({});
  });

  it('sends only the fields that changed', () => {
    const habit = testHabit();
    const values = {
      ...valuesFromHabit(habit),
      name: 'Evening run',
      scheduleType: 'daily' as const,
    };
    const input = HabitInputSchema.parse(toHabitInput(values, habit.identityId));
    expect(habitChangesFrom(habit, input)).toEqual({
      name: 'Evening run',
      schedule: { type: 'daily' },
    });
  });
});

describe('fieldForPath', () => {
  it('maps API error paths to form fields, longest prefix first', () => {
    expect(fieldForPath('design.obvious.implementationIntention.time')).toBe('intention.time');
    expect(fieldForPath('design.easy.frictionReducers.2')).toBe('frictionReducers');
    expect(fieldForPath('schedule.days.0')).toBe('days');
    expect(fieldForPath('schedule')).toBe('scheduleType');
    expect(fieldForPath('design.obvious.habitStack.afterHabitId')).toBe('stack.afterHabitId');
    expect(fieldForPath('unknown')).toBeUndefined();
  });
});

describe('DesignerValuesSchema', () => {
  it('recovers from a malformed saved draft', () => {
    const values = DesignerValuesSchema.parse({ kind: 'sideways', days: 'monday', name: 5 });
    expect(values).toMatchObject({ kind: 'build', days: [], name: '' });
  });
});
