import { describe, expect, it } from 'vitest';
import { HabitInputSchema } from './schemas.js';
import {
  findLibraryTemplate,
  LIBRARY_TEMPLATES,
  TEMPLATE_CATEGORIES,
  templatesInCategory,
} from './template-library.js';

describe('template library', () => {
  it('has unique ids', () => {
    const ids = LIBRARY_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(LIBRARY_TEMPLATES)('$id is a valid habit the API would accept', (template) => {
    const { id: _id, category: _category, title: _title, summary: _summary, ...habit } = template;
    const result = HabitInputSchema.safeParse({ ...habit, startDate: '2026-12-01' });
    expect(result.error?.issues ?? []).toEqual([]);
  });

  it('puts every template in a known category, and every category has some', () => {
    for (const category of TEMPLATE_CATEGORIES) {
      expect(templatesInCategory(category.id).length).toBeGreaterThan(0);
    }
    const known = new Set(TEMPLATE_CATEGORIES.map((category) => category.id));
    expect(LIBRARY_TEMPLATES.every((template) => known.has(template.category))).toBe(true);
  });

  it('finds a template by id', () => {
    expect(findLibraryTemplate('drink-water')?.title).toBe('Drink more water');
    expect(findLibraryTemplate('nope')).toBeUndefined();
  });
});
