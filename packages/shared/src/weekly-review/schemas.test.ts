import { describe, expect, it } from 'vitest';
import {
  ENJOYMENTS,
  ReviewCompleteRequestSchema,
  ReviewDecisionInputSchema,
  ReviewDecisionSchema,
  ReviewDraftInputSchema,
  reviewDecisionOf,
} from './schemas.js';

const HABIT_ID = '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e';

describe('ReviewDecisionInputSchema', () => {
  it('requires a measure for level-up', () => {
    const result = ReviewDecisionInputSchema.safeParse({ habitId: HABIT_ID, decision: 'level-up' });
    expect(result.success).toBe(false);
  });

  it('requires lawToFix for redesign', () => {
    const result = ReviewDecisionInputSchema.safeParse({ habitId: HABIT_ID, decision: 'redesign' });
    expect(result.success).toBe(false);
  });

  it('accepts keep with just a habit id', () => {
    const result = ReviewDecisionInputSchema.safeParse({ habitId: HABIT_ID, decision: 'keep' });
    expect(result.success).toBe(true);
  });

  it('accepts scale-down with neither a measure nor a schedule (the rule lives in reviewDecisionIssues)', () => {
    const result = ReviewDecisionInputSchema.safeParse({
      habitId: HABIT_ID,
      decision: 'scale-down',
    });
    expect(result.success).toBe(true);
  });
});

describe('reviewDecisionOf', () => {
  it('drops the apply-only fields, keeping only what the review freezes', () => {
    const input = ReviewDecisionInputSchema.parse({
      habitId: HABIT_ID,
      decision: 'level-up',
      measure: { type: 'count', target: 3, unit: 'km' },
      fullVersion: 'Run 3 km',
      note: 'Felt easy all week',
    });
    expect(reviewDecisionOf(input)).toEqual({
      habitId: HABIT_ID,
      decision: 'level-up',
      lawToFix: null,
      note: 'Felt easy all week',
      enjoyment: null,
    });
  });

  it('keeps lawToFix only for redesign', () => {
    const input = ReviewDecisionInputSchema.parse({
      habitId: HABIT_ID,
      decision: 'redesign',
      lawToFix: 'easy',
    });
    expect(reviewDecisionOf(input)).toEqual({
      habitId: HABIT_ID,
      decision: 'redesign',
      lawToFix: 'easy',
      note: null,
      enjoyment: null,
    });
  });

  it('freezes how the habit felt', () => {
    const input = ReviewDecisionInputSchema.parse({
      habitId: HABIT_ID,
      decision: 'keep',
      enjoyment: 'chore',
    });
    expect(reviewDecisionOf(input).enjoyment).toBe('chore');
  });
});

describe('how it felt (enjoyment)', () => {
  it('is optional: missing and null both mean not answered', () => {
    for (const enjoyment of [undefined, null]) {
      const result = ReviewDecisionInputSchema.parse({
        habitId: HABIT_ID,
        decision: 'keep',
        enjoyment,
      });
      expect(reviewDecisionOf(result).enjoyment).toBeNull();
    }
  });

  it('accepts all three answers on every decision', () => {
    for (const enjoyment of ENJOYMENTS) {
      expect(
        ReviewDecisionInputSchema.safeParse({ habitId: HABIT_ID, decision: 'pause', enjoyment })
          .success,
      ).toBe(true);
    }
  });

  it('rejects an unknown answer', () => {
    const result = ReviewDecisionInputSchema.safeParse({
      habitId: HABIT_ID,
      decision: 'keep',
      enjoyment: 'amazing',
    });
    expect(result.success).toBe(false);
  });

  it('reads a decision saved before Phase 7 (no enjoyment) as not answered', () => {
    const saved = ReviewDecisionSchema.parse({
      habitId: HABIT_ID,
      decision: 'keep',
      lawToFix: null,
      note: null,
    });
    expect(saved.enjoyment).toBeNull();
  });
});

describe('ReviewDraftInputSchema', () => {
  it('defaults every field, so the very first (empty) save is valid', () => {
    const draft = ReviewDraftInputSchema.parse({});
    expect(draft).toEqual({
      reflection: { wins: '', challenges: '', lessons: '', identity: '' },
      decisions: [],
      focusNextWeek: '',
      weekRating: null,
    });
  });

  it('fills in only the reflection fields not yet written', () => {
    const draft = ReviewDraftInputSchema.parse({ reflection: { wins: 'Ran every day' } });
    expect(draft.reflection).toEqual({
      wins: 'Ran every day',
      challenges: '',
      lessons: '',
      identity: '',
    });
  });
});

describe('ReviewCompleteRequestSchema', () => {
  it('requires today, same as a habit PATCH', () => {
    const result = ReviewCompleteRequestSchema.safeParse({ focusNextWeek: 'Rest more' });
    expect(result.success).toBe(false);
  });

  it('accepts a full draft plus today', () => {
    const result = ReviewCompleteRequestSchema.safeParse({
      focusNextWeek: 'Rest more',
      today: '2026-12-05',
    });
    expect(result.success).toBe(true);
  });
});
