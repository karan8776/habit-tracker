import type { Measure, Schedule } from '@habit/shared';
import { describe, expect, it } from 'vitest';
import {
  suggestedLevelUpMeasure,
  suggestedScaleDownMeasure,
  suggestedScaleDownSchedule,
} from './level-suggestions';

const count = (target: number): Measure => ({ type: 'count', target, unit: 'push-ups' });
const duration = (targetMinutes: number): Measure => ({ type: 'duration', targetMinutes });

describe('suggestedLevelUpMeasure', () => {
  it('leaves a check measure as it is (nothing to scale)', () => {
    const measure: Measure = { type: 'check' };
    expect(suggestedLevelUpMeasure(measure)).toEqual(measure);
  });

  it('bumps a count target by about 10%, at least 1', () => {
    expect(suggestedLevelUpMeasure(count(20))).toEqual(count(22));
    expect(suggestedLevelUpMeasure(count(1))).toEqual(count(2));
  });

  it('bumps a duration target by about 10%, at least 1 minute', () => {
    expect(suggestedLevelUpMeasure(duration(30))).toEqual(duration(33));
  });
});

describe('suggestedScaleDownMeasure', () => {
  it('has nothing to suggest for a check measure', () => {
    expect(suggestedScaleDownMeasure({ type: 'check' })).toBeUndefined();
  });

  it('shrinks a count target by about 20%', () => {
    expect(suggestedScaleDownMeasure(count(20))).toEqual(count(16));
  });

  it('is undefined once the target is already at its minimum', () => {
    expect(suggestedScaleDownMeasure(count(1))).toBeUndefined();
  });

  it('shrinks a duration target by about 20%', () => {
    expect(suggestedScaleDownMeasure(duration(30))).toEqual(duration(24));
  });
});

describe('suggestedScaleDownSchedule', () => {
  it('turns daily into 5 times a week', () => {
    const schedule: Schedule = { type: 'daily' };
    expect(suggestedScaleDownSchedule(schedule)).toEqual({ type: 'timesPerWeek', times: 5 });
  });

  it('drops the last of several specific days', () => {
    const schedule: Schedule = { type: 'specificDays', days: [1, 3, 5] };
    expect(suggestedScaleDownSchedule(schedule)).toEqual({ type: 'specificDays', days: [1, 3] });
  });

  it('has nothing smaller to suggest for a single specific day', () => {
    const schedule: Schedule = { type: 'specificDays', days: [1] };
    expect(suggestedScaleDownSchedule(schedule)).toBeUndefined();
  });

  it('reduces times per week by one', () => {
    const schedule: Schedule = { type: 'timesPerWeek', times: 3 };
    expect(suggestedScaleDownSchedule(schedule)).toEqual({ type: 'timesPerWeek', times: 2 });
  });

  it('has nothing smaller to suggest at once a week', () => {
    const schedule: Schedule = { type: 'timesPerWeek', times: 1 };
    expect(suggestedScaleDownSchedule(schedule)).toBeUndefined();
  });
});
