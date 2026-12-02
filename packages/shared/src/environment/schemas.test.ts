import { describe, expect, it } from 'vitest';
import {
  EnvironmentCueInputSchema,
  EnvironmentCuePatchSchema,
  EnvironmentSpaceInputSchema,
  EnvironmentSpacePatchSchema,
} from './schemas.js';

const SPACE = '0190a000-0000-7000-8000-000000000001';

describe('EnvironmentSpaceInputSchema', () => {
  it('trims the name', () => {
    expect(EnvironmentSpaceInputSchema.parse({ name: '  Desk ', kind: 'place' })).toEqual({
      name: 'Desk',
      kind: 'place',
    });
  });

  it('refuses a blank or long name and an unknown kind', () => {
    const result = EnvironmentSpaceInputSchema.safeParse({ name: ' ', kind: 'room' });
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual(['kind', 'name']);
    expect(
      EnvironmentSpaceInputSchema.safeParse({ name: 'x'.repeat(61), kind: 'screen' }).success,
    ).toBe(false);
  });
});

describe('EnvironmentSpacePatchSchema', () => {
  it('needs at least one change', () => {
    expect(EnvironmentSpacePatchSchema.safeParse({}).success).toBe(false);
    expect(EnvironmentSpacePatchSchema.safeParse({ kind: 'people' }).success).toBe(true);
  });
});

describe('EnvironmentCueInputSchema', () => {
  it('treats a blank change as none', () => {
    expect(
      EnvironmentCueInputSchema.parse({
        spaceId: SPACE,
        text: ' Charger by the bed → scrolling ',
        effect: 'hurts',
        change: '  ',
      }),
    ).toMatchObject({ text: 'Charger by the bed → scrolling', change: null });
    expect(
      EnvironmentCueInputSchema.parse({ spaceId: SPACE, text: 'Book on pillow', effect: 'helps' })
        .change,
    ).toBeNull();
  });

  it('limits the text and the change to 120 characters', () => {
    const base = { spaceId: SPACE, text: 'ok', effect: 'helps' };
    expect(EnvironmentCueInputSchema.safeParse({ ...base, text: 'x'.repeat(121) }).success).toBe(
      false,
    );
    expect(EnvironmentCueInputSchema.safeParse({ ...base, change: 'x'.repeat(121) }).success).toBe(
      false,
    );
    expect(EnvironmentCueInputSchema.safeParse({ ...base, text: 'x'.repeat(120) }).success).toBe(
      true,
    );
  });

  it('refuses an unknown effect', () => {
    expect(
      EnvironmentCueInputSchema.safeParse({ spaceId: SPACE, text: 'a', effect: 'neutral' }).success,
    ).toBe(false);
  });
});

describe('EnvironmentCuePatchSchema', () => {
  it('needs at least one change, and null clears', () => {
    expect(EnvironmentCuePatchSchema.safeParse({}).success).toBe(false);
    expect(EnvironmentCuePatchSchema.parse({ change: null })).toEqual({ change: null });
    expect(EnvironmentCuePatchSchema.parse({ changeDoneOn: null })).toEqual({
      changeDoneOn: null,
    });
  });

  it('checks the done date', () => {
    expect(EnvironmentCuePatchSchema.safeParse({ changeDoneOn: '2026-02-30' }).success).toBe(false);
    expect(EnvironmentCuePatchSchema.safeParse({ changeDoneOn: '2026-12-01' }).success).toBe(true);
  });
});
