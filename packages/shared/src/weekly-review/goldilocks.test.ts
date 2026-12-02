import { describe, expect, it } from 'vitest';
import { slipPatterns } from '../slip-ups/patterns.js';
import { slip } from '../slip-ups/fixtures.test-utils.js';
import { goldilocksSuggestion } from './goldilocks.js';

const stats = (due: number, done: number, minimum: number, consistency: number) => ({
  due,
  done,
  minimum,
  consistency,
});
const noSlips = slipPatterns([]);

describe('goldilocksSuggestion', () => {
  it('suggests a level-up at ≥ 90% full completions two weeks running', () => {
    const suggestion = goldilocksSuggestion(stats(7, 7, 0, 1), { consistency: 0.95 }, noSlips);
    expect(suggestion.decision).toBe('level-up');
  });

  it('does not suggest a level-up on a single great week with no prior data', () => {
    const suggestion = goldilocksSuggestion(stats(7, 7, 0, 1), undefined, noSlips);
    expect(suggestion.decision).toBe('keep');
  });

  it('does not suggest a level-up when last week fell short, even if this week is great', () => {
    const suggestion = goldilocksSuggestion(stats(7, 7, 0, 1), { consistency: 0.5 }, noSlips);
    expect(suggestion.decision).toBe('keep');
  });

  it('suggests scaling down under 60% consistency', () => {
    const suggestion = goldilocksSuggestion(stats(7, 2, 1, 3 / 7), undefined, noSlips);
    expect(suggestion.decision).toBe('scale-down');
  });

  it('keeps the level between 60% and 90%', () => {
    const suggestion = goldilocksSuggestion(stats(7, 5, 0, 5 / 7), undefined, noSlips);
    expect(suggestion.decision).toBe('keep');
  });

  it('notes mostly-minimum weeks in the keep reason', () => {
    const suggestion = goldilocksSuggestion(stats(7, 1, 4, 5 / 7), undefined, noSlips);
    expect(suggestion.reason).toMatch(/2-minute version/);
  });

  it('flags the obstacle category once 3 or more slips share it', () => {
    const patterns = slipPatterns([slip('2026-11-02'), slip('2026-11-03'), slip('2026-11-04')]);
    const suggestion = goldilocksSuggestion(stats(7, 4, 0, 4 / 7), undefined, patterns);
    expect(suggestion.obstacleCategory).toBe('time');
  });

  it('does not flag an obstacle category under the threshold', () => {
    const patterns = slipPatterns([slip('2026-11-02'), slip('2026-11-03')]);
    const suggestion = goldilocksSuggestion(stats(7, 4, 0, 4 / 7), undefined, patterns);
    expect(suggestion.obstacleCategory).toBeUndefined();
  });
});

describe('goldilocksSuggestion · how it felt', () => {
  const steady = stats(7, 5, 0, 5 / 7);
  const chore = { thisWeek: 'chore', lastWeek: 'chore' } as const;

  it('suggests redesign → attractive when a steady habit felt like a chore two weeks running', () => {
    const suggestion = goldilocksSuggestion(steady, undefined, noSlips, chore);
    expect(suggestion.decision).toBe('redesign');
    expect(suggestion.lawToFix).toBe('attractive');
    expect(suggestion.reason).toMatch(/chore two weeks running/);
  });

  it('keeps when it felt like a chore only this week', () => {
    const suggestion = goldilocksSuggestion(steady, undefined, noSlips, {
      thisWeek: 'chore',
      lastWeek: 'ok',
    });
    expect(suggestion.decision).toBe('keep');
  });

  it('keeps when the previous week has no answer', () => {
    const suggestion = goldilocksSuggestion(steady, undefined, noSlips, { thisWeek: 'chore' });
    expect(suggestion.decision).toBe('keep');
    expect(suggestion.lawToFix).toBeUndefined();
  });

  it('keeps when it felt enjoyable', () => {
    const suggestion = goldilocksSuggestion(steady, undefined, noSlips, {
      thisWeek: 'enjoyable',
      lastWeek: 'chore',
    });
    expect(suggestion.decision).toBe('keep');
  });

  it('still scales down a struggling habit that felt like a chore', () => {
    const suggestion = goldilocksSuggestion(stats(7, 2, 1, 3 / 7), undefined, noSlips, chore);
    expect(suggestion.decision).toBe('scale-down');
    expect(suggestion.lawToFix).toBeUndefined();
  });

  it('keeps the level-up and adds a line when it felt like a chore', () => {
    const suggestion = goldilocksSuggestion(stats(7, 7, 0, 1), { consistency: 0.95 }, noSlips, {
      thisWeek: 'chore',
      lastWeek: 'ok',
    });
    expect(suggestion.decision).toBe('level-up');
    expect(suggestion.note).toMatch(/Too easy can feel dull/);
  });

  it('adds no line to a level-up that did not feel like a chore', () => {
    const suggestion = goldilocksSuggestion(stats(7, 7, 0, 1), { consistency: 0.95 }, noSlips, {
      thisWeek: 'ok',
    });
    expect(suggestion.note).toBeUndefined();
  });

  it('still flags the obstacle category on a redesign suggestion', () => {
    const patterns = slipPatterns([slip('2026-11-02'), slip('2026-11-03'), slip('2026-11-04')]);
    const suggestion = goldilocksSuggestion(steady, undefined, patterns, chore);
    expect(suggestion.decision).toBe('redesign');
    expect(suggestion.obstacleCategory).toBe('time');
  });
});
