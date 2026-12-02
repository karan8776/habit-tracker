import { describe, expect, it } from 'vitest';
import { parseDesignerPrefill } from '../scorecard/design.js';
import {
  cueChangePlaceholder,
  designLinkForCue,
  environmentSummary,
  sortSpaces,
  withCueChanges,
} from './audit.js';
import type { EnvironmentCue } from './schemas.js';

const cue = (over: Partial<EnvironmentCue> = {}): EnvironmentCue => ({
  id: 'c',
  spaceId: 's',
  text: 'Charger next to the bed',
  effect: 'hurts',
  change: null,
  changeDoneOn: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  ...over,
});

const query = (text: string) => {
  const map = new Map(
    text.split('&').map((pair) => {
      const [key = '', value = ''] = pair.split('=');
      return [key, decodeURIComponent(value.replace(/\+/g, ' '))] as const;
    }),
  );
  return { get: (name: string) => map.get(name) ?? null };
};

describe('environmentSummary', () => {
  it('counts spaces, cues by effect, and changes done vs still to do', () => {
    const summary = environmentSummary([
      {
        cues: [
          cue({ effect: 'hurts', change: 'Charge in the kitchen', changeDoneOn: '2026-12-01' }),
          cue({ effect: 'hurts', change: 'Hide the app' }),
          cue({ effect: 'helps' }),
        ],
      },
      { cues: [cue({ effect: 'helps', change: 'Put it on the desk' })] },
    ]);
    expect(summary).toEqual({
      spaces: 2,
      cues: 4,
      helps: 2,
      hurts: 2,
      changesDone: 1,
      changesToDo: 2,
    });
  });

  it('is all zeros when empty', () => {
    expect(environmentSummary([])).toEqual({
      spaces: 0,
      cues: 0,
      helps: 0,
      hurts: 0,
      changesDone: 0,
      changesToDo: 0,
    });
  });
});

describe('sortSpaces', () => {
  it('orders by sortOrder, then oldest', () => {
    const at = (id: string, sortOrder: number, createdAt: string) => ({ id, sortOrder, createdAt });
    const sorted = sortSpaces([
      at('c', 1, '2026-12-01T09:00:00.000Z'),
      at('b', 0, '2026-12-01T10:00:00.000Z'),
      at('a', 0, '2026-12-01T08:00:00.000Z'),
    ]);
    expect(sorted.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('withCueChanges', () => {
  it('clearing the change clears the done date', () => {
    const done = cue({ change: 'Move it', changeDoneOn: '2026-12-01' });
    expect(withCueChanges(done, { change: null })).toMatchObject({
      change: null,
      changeDoneOn: null,
    });
  });

  it('refuses a done date on a cue with no change', () => {
    expect(withCueChanges(cue(), { changeDoneOn: '2026-12-01' }).changeDoneOn).toBeNull();
  });

  it('stamps and unstamps a change', () => {
    const planned = cue({ change: 'Move it' });
    const done = withCueChanges(planned, { changeDoneOn: '2026-12-01' });
    expect(done.changeDoneOn).toBe('2026-12-01');
    expect(withCueChanges(done, { changeDoneOn: null }).changeDoneOn).toBeNull();
  });

  it('keeps the date when only the text changes', () => {
    const done = cue({ change: 'Move it', changeDoneOn: '2026-12-01' });
    expect(withCueChanges(done, { text: 'New text' })).toMatchObject({
      text: 'New text',
      changeDoneOn: '2026-12-01',
    });
  });
});

describe('cueChangePlaceholder', () => {
  it('depends on the effect', () => {
    expect(cueChangePlaceholder('helps')).toBe('Make it more visible or easier');
    expect(cueChangePlaceholder('hurts')).toBe('Hide it, move it or add friction');
  });
});

describe('designLinkForCue', () => {
  it('starts a break habit from a cue that hurts, using the change when there is one', () => {
    const withChange = designLinkForCue(cue({ change: 'Charge it in the kitchen' }));
    expect(parseDesignerPrefill(query(withChange.split('?')[1] ?? ''))).toEqual({
      kind: 'break',
      cue: 'Charge it in the kitchen',
    });
    const without = designLinkForCue(cue());
    expect(parseDesignerPrefill(query(without.split('?')[1] ?? ''))).toEqual({
      kind: 'break',
      cue: 'Charger next to the bed',
    });
  });

  it('starts a build habit from a cue that helps, with the cue as the environment cue', () => {
    const link = designLinkForCue(cue({ effect: 'helps', text: 'Tea & book on the pillow' }));
    expect(link.startsWith('/habits/new?')).toBe(true);
    expect(parseDesignerPrefill(query(link.split('?')[1] ?? ''))).toEqual({
      cue: 'Tea & book on the pillow',
    });
  });
});
