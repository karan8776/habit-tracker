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
