import { describe, expect, it } from 'vitest';
import { EntryInputSchema, EntryListQuerySchema, EntryParamsSchema } from './schemas.js';

const pathsOf = (result: { error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path.join('.'));

describe('EntryInputSchema', () => {
  it('fills every field: a PUT replaces the whole check-in', () => {
    expect(EntryInputSchema.parse({ status: 'done' })).toEqual({
      status: 'done',
      value: null,
      note: null,
      skipReason: null,
    });
  });

  it('trims text; empty text means none', () => {
    expect(
      EntryInputSchema.parse({ status: 'skipped', note: '  ', skipReason: ' Travel ' }),
    ).toMatchObject({ note: null, skipReason: 'Travel' });
  });

  it('a value only goes with a completion, a skip reason only with a skip', () => {
    expect(pathsOf(EntryInputSchema.safeParse({ status: 'skipped', value: 3 }))).toEqual(['value']);
    expect(pathsOf(EntryInputSchema.safeParse({ status: 'done', skipReason: 'Sick' }))).toEqual([
      'skipReason',
    ]);
  });

  it.each([
    [{ status: 'great' }, 'status'],
    [{ status: 'done', value: -1 }, 'value'],
    [{ status: 'done', value: 100_001 }, 'value'],
    [{ status: 'done', note: 'x'.repeat(501) }, 'note'],
  ])('rejects %o', (body, path) => {
    expect(pathsOf(EntryInputSchema.safeParse(body))).toEqual([path]);
  });
});

describe('EntryListQuerySchema and EntryParamsSchema', () => {
  it('needs from ≤ to', () => {
    expect(EntryListQuerySchema.safeParse({ from: '2026-11-02', to: '2026-11-02' }).success).toBe(
      true,
    );
    expect(
      pathsOf(EntryListQuerySchema.safeParse({ from: '2026-11-03', to: '2026-11-02' })),
    ).toEqual(['to']);
  });

  it('a date must exist', () => {
    const habitId = '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e';
    expect(pathsOf(EntryParamsSchema.safeParse({ habitId, date: '2026-02-30' }))).toEqual(['date']);
    expect(pathsOf(EntryParamsSchema.safeParse({ habitId: 'nope', date: '2026-02-03' }))).toEqual([
      'habitId',
    ]);
  });
});
