import { describe, expect, it } from 'vitest';
import {
  designLinkForBehavior,
  hasPrefill,
  parseDesignerPrefill,
  scorecardAnchors,
} from './design.js';
import type { ScorecardItem } from './schemas.js';

const item = (
  id: string,
  rating: ScorecardItem['rating'],
  timeOfDay: string | null = null,
  createdAt = '2026-12-01T08:00:00.000Z',
): ScorecardItem => ({
  id,
  behavior: id,
  timeOfDay,
  rating,
  createdAt,
  updatedAt: createdAt,
});

/** A minimal stand-in for URLSearchParams (this package has no DOM types). */
const query = (text: string) => {
  const map = new Map(
    text.split('&').map((pair) => {
      const [key = '', value = ''] = pair.split('=');
      return [key, decodeURIComponent(value.replace(/\+/g, ' '))] as const;
    }),
  );
  return { get: (name: string) => map.get(name) ?? null };
};

describe('scorecardAnchors', () => {
  it('keeps + and = behaviours, drops −, in the order of the day', () => {
    const anchors = scorecardAnchors([
      item('late', 'positive', '21:00'),
      item('phone', 'negative', '07:00'),
      item('untimed', 'neutral'),
      item('coffee', 'neutral', '07:30'),
    ]);
    expect(anchors.map((a) => a.id)).toEqual(['coffee', 'late', 'untimed']);
  });

  it('is empty with nothing to build on', () => {
    expect(scorecardAnchors([item('a', 'negative')])).toEqual([]);
  });
});

describe('parseDesignerPrefill', () => {
  it('reads the four known parameters and ignores the rest', () => {
    expect(
      parseDesignerPrefill(query('kind=break&name=Doomscroll&anchor=wake+up&cue=phone&x=1')),
    ).toEqual({ kind: 'break', name: 'Doomscroll', anchor: 'wake up', cue: 'phone' });
  });

  it('trims, collapses spaces and drops empty values', () => {
    expect(parseDesignerPrefill(query('name=%20%20Read%20%20more%20&anchor=%20&cue='))).toEqual({
      name: 'Read more',
    });
  });

  it('cuts each field to its limit', () => {
    const prefill = parseDesignerPrefill(
      query(`name=${'n'.repeat(100)}&anchor=${'a'.repeat(200)}&cue=${'c'.repeat(300)}`),
    );
    expect(prefill.name).toHaveLength(60);
    expect(prefill.anchor).toHaveLength(120);
    expect(prefill.cue).toHaveLength(200);
  });

  it('refuses an unknown kind', () => {
    expect(parseDesignerPrefill(query('kind=other'))).toEqual({});
    expect(hasPrefill({})).toBe(false);
    expect(hasPrefill({ kind: 'break' })).toBe(true);
  });

  it('never splits a character at the cut, even across the Basic Multilingual Plane boundary', () => {
    // 60 ASCII characters (the limit) then an emoji (two UTF-16 code units): a plain
    // slice(0, 60) would split the emoji and leave a lone surrogate.
    const name = `${'a'.repeat(60)}🎯`;
    const prefill = parseDesignerPrefill(query(`name=${encodeURIComponent(name)}`));
    expect(prefill.name).toBe('a'.repeat(60));
    expect(prefill.name).not.toMatch(/[\uD800-\uDFFF]/);
  });
});

describe('hasPrefill', () => {
  it('ignores a key explicitly set to undefined', () => {
    expect(hasPrefill({ kind: undefined, name: undefined })).toBe(false);
    expect(hasPrefill({ kind: undefined, cue: 'phone' })).toBe(true);
  });
});

describe('designLinkForBehavior', () => {
  it('breaks a − behaviour and anchors on a + or =', () => {
    expect(designLinkForBehavior({ behavior: 'Check my phone', rating: 'negative' })).toBe(
      '/habits/new?kind=break&name=Check%20my%20phone',
    );
    expect(designLinkForBehavior({ behavior: 'Make coffee', rating: 'positive' })).toBe(
      '/habits/new?anchor=Make%20coffee',
    );
    expect(designLinkForBehavior({ behavior: 'Shower', rating: 'neutral' })).toBe(
      '/habits/new?anchor=Shower',
    );
  });

  it('round-trips through the parser', () => {
    const link = designLinkForBehavior({ behavior: 'Tea & toast', rating: 'neutral' });
    expect(parseDesignerPrefill(query(link.split('?')[1] ?? ''))).toEqual({
      anchor: 'Tea & toast',
    });
  });
});
