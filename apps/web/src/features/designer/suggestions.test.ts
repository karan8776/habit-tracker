import { describe, expect, it } from 'vitest';
import { HABIT_TEMPLATES, MAX_SUGGESTIONS, suggestionsFor, templatesFor } from './suggestions';

describe('suggestionsFor', () => {
  it('shows the starting template’s examples first, then generic ones, without duplicates', () => {
    const examples = suggestionsFor('twoMinuteVersion', 'build', 'reading');
    expect(examples[0]).toBe('Read one page');
    expect(new Set(examples).size).toBe(examples.length);
    expect(examples.length).toBeLessThanOrEqual(MAX_SUGGESTIONS);
  });

  it('has examples for every law, for both kinds', () => {
    for (const field of [
      'environmentCue',
      'temptationBundle',
      'frictionReducers',
      'immediateReward',
    ] as const) {
      expect(suggestionsFor(field, 'build').length, field).toBeGreaterThan(0);
      expect(suggestionsFor(field, 'break').length, field).toBeGreaterThan(0);
    }
  });

  it('ignores a template of the other kind', () => {
    expect(suggestionsFor('environmentCue', 'build', 'screen-time')).toEqual(
      suggestionsFor('environmentCue', 'build'),
    );
  });
});

describe('templates', () => {
  it('cover the common habits of the spec, split by kind', () => {
    expect(templatesFor('build').map((t) => t.id)).toEqual([
      'exercise',
      'reading',
      'meditation',
      'sleep',
      'journaling',
    ]);
    expect(templatesFor('break').map((t) => t.id)).toEqual(['screen-time', 'junk-food']);
    expect(new Set(HABIT_TEMPLATES.map((t) => t.id)).size).toBe(HABIT_TEMPLATES.length);
  });
});
