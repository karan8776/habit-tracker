import { describe, expect, it } from 'vitest';
import {
  ScorecardItemInputSchema,
  ScorecardItemPatchSchema,
  sortScorecard,
  summarizeScorecard,
  withScorecardChanges,
} from './schemas.js';

const item = (id: string, timeOfDay: string | null, createdAt: string) => ({
  id,
  timeOfDay,
  createdAt,
});

describe('ScorecardItemInputSchema', () => {
  it('trims the behaviour and treats an empty time as none', () => {
    expect(
      ScorecardItemInputSchema.parse({
        behavior: '  Check my phone ',
        timeOfDay: '',
        rating: 'negative',
      }),
    ).toEqual({ behavior: 'Check my phone', timeOfDay: null, rating: 'negative' });
  });

  it('refuses an empty behaviour, a bad time and an unknown rating', () => {
    const result = ScorecardItemInputSchema.safeParse({
      behavior: ' ',
      timeOfDay: '7am',
      rating: '?',
    });
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual([
      'behavior',
      'rating',
      'timeOfDay',
    ]);
  });
});

describe('ScorecardItemPatchSchema', () => {
  it('needs at least one change', () => {
    expect(ScorecardItemPatchSchema.safeParse({}).success).toBe(false);
    expect(ScorecardItemPatchSchema.safeParse({ rating: 'neutral' }).success).toBe(true);
  });

  it('can clear the time', () => {
    expect(ScorecardItemPatchSchema.parse({ timeOfDay: null })).toEqual({ timeOfDay: null });
  });
});

describe('sortScorecard', () => {
  it('orders by time, then untimed items by when they were added', () => {
    const sorted = sortScorecard([
      item('c', null, '2026-12-01T10:00:00.000Z'),
      item('b', '09:00', '2026-12-01T09:00:00.000Z'),
      item('a', '07:00', '2026-12-01T11:00:00.000Z'),
      item('d', null, '2026-12-01T09:30:00.000Z'),
    ]);
    expect(sorted.map((x) => x.id)).toEqual(['a', 'b', 'd', 'c']);
  });
});

describe('withScorecardChanges', () => {
  const phone = { behavior: 'Check my phone', timeOfDay: '07:00', rating: 'negative' as const };

  it('changes only the fields the patch names', () => {
    expect(withScorecardChanges(phone, { rating: 'neutral' })).toEqual({
      ...phone,
      rating: 'neutral',
    });
    expect(withScorecardChanges(phone, { behavior: 'Read', timeOfDay: null })).toEqual({
      behavior: 'Read',
      timeOfDay: null,
      rating: 'negative',
    });
  });

  it('changes nothing more when applied twice', () => {
    const once = withScorecardChanges(phone, { rating: 'positive' });
    expect(withScorecardChanges(once, { rating: 'positive' })).toEqual(once);
  });
});

describe('summarizeScorecard', () => {
  it('counts each rating and the positive share', () => {
    expect(
      summarizeScorecard([
        { rating: 'positive' },
        { rating: 'negative' },
        { rating: 'positive' },
        { rating: 'neutral' },
      ]),
    ).toEqual({ positive: 2, negative: 1, neutral: 1, total: 4, positivePercent: 50 });
  });

  it('has no percentage for an empty scorecard', () => {
    expect(summarizeScorecard([]).positivePercent).toBeNull();
  });
});
