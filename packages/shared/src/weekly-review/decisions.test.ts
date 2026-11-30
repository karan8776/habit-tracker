import { describe, expect, it } from 'vitest';
import { savedHabit } from '../designer/fixtures.test-utils.js';
import type { Weekday } from '../dates.js';
import type { ReviewDecisionInput } from './schemas.js';
import {
  applyDecision,
  completeReviewIssues,
  MEASURE_TYPE_LOCKED,
  MISSING_DECISION,
  MISSING_FOCUS,
  MISSING_SCALE_DOWN_CHANGE,
  reviewDecisionIssues,
} from './decisions.js';

const TODAY = '2026-12-05';

const decision = (
  fields: Partial<ReviewDecisionInput> & { decision: ReviewDecisionInput['decision'] },
) => ({ habitId: savedHabit().id, note: null, ...fields }) as ReviewDecisionInput;

describe('applyDecision', () => {
  it('leaves the habit unchanged for keep', () => {
    const habit = savedHabit();
    expect(applyDecision(habit, decision({ decision: 'keep' }), TODAY)).toBe(habit);
  });

  it('leaves the habit unchanged for redesign (the review carries the flag, not the habit)', () => {
    const habit = savedHabit();
    const input = decision({ decision: 'redesign', lawToFix: 'easy' });
    expect(applyDecision(habit, input, TODAY)).toBe(habit);
  });

  it('pauses the habit', () => {
    const next = applyDecision(savedHabit(), decision({ decision: 'pause' }), TODAY);
    expect(next.status).toBe('paused');
    expect(next.pausePeriods).toEqual([{ from: TODAY }]);
  });

  it('archives the habit', () => {
    const next = applyDecision(savedHabit(), decision({ decision: 'archive' }), TODAY);
    expect(next.status).toBe('archived');
  });

  it('level-up raises the level, sets the new measure and records it in levelHistory', () => {
    const habit = savedHabit();
    const measure = { type: 'count' as const, target: 3, unit: 'km' };
    const next = applyDecision(
      habit,
      decision({ decision: 'level-up', measure, fullVersion: 'Run 3 km' }),
      TODAY,
    );
    expect(next.level).toBe(habit.level + 1);
    expect(next.measure).toEqual(measure);
    expect(next.fullVersion).toBe('Run 3 km');
    expect(next.levelHistory.at(-1)).toEqual({ date: TODAY, level: next.level, measure });
  });

  it('scale-down lowers the target without changing the level number', () => {
    const habit = savedHabit();
    const measure = { type: 'count' as const, target: 1, unit: 'km' };
    const next = applyDecision(habit, decision({ decision: 'scale-down', measure }), TODAY);
    expect(next.level).toBe(habit.level);
    expect(next.measure).toEqual(measure);
  });

  it('scale-down can change the schedule instead of (or as well as) the measure', () => {
    const habit = savedHabit();
    const schedule = { type: 'specificDays' as const, days: [1, 3] as Weekday[] };
    const next = applyDecision(habit, decision({ decision: 'scale-down', schedule }), TODAY);
    expect(next.schedule).toEqual(schedule);
    expect(next.measure).toEqual(habit.measure);
  });
});

describe('reviewDecisionIssues', () => {
  it('requires a scale-down to actually change the measure or the schedule', () => {
    const habit = savedHabit();
    const issues = reviewDecisionIssues(habit, decision({ decision: 'scale-down' }));
    expect(issues.map((i) => i.message)).toContain(MISSING_SCALE_DOWN_CHANGE);
  });

  it('refuses to change the measure’s type', () => {
    const habit = savedHabit(); // count measure
    const input = decision({ decision: 'scale-down', measure: { type: 'check' } });
    const issues = reviewDecisionIssues(habit, input);
    expect(issues.map((i) => i.message)).toContain(MEASURE_TYPE_LOCKED);
  });

  it('is happy with a scale-down that only changes the schedule', () => {
    const habit = savedHabit();
    const input = decision({ decision: 'scale-down', schedule: { type: 'daily' } });
    expect(reviewDecisionIssues(habit, input)).toEqual([]);
  });
});

describe('completeReviewIssues', () => {
  it('requires a decision for every active habit', () => {
    const issues = completeReviewIssues(
      ['habit-1', 'habit-2'],
      [{ habitId: 'habit-1' }],
      'Rest more',
    );
    expect(issues.map((i) => i.message)).toContain(MISSING_DECISION);
  });

  it('requires a focus for next week', () => {
    const issues = completeReviewIssues(['habit-1'], [{ habitId: 'habit-1' }], '   ');
    expect(issues.map((i) => i.message)).toContain(MISSING_FOCUS);
  });

  it('passes when every active habit has a decision and a focus is set', () => {
    const issues = completeReviewIssues(['habit-1'], [{ habitId: 'habit-1' }], 'Rest more');
    expect(issues).toEqual([]);
  });
});
