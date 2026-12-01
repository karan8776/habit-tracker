import { describe, expect, it } from 'vitest';
import { contractText, ContractInputSchema, nextSignedAt } from './schemas.js';

describe('ContractInputSchema', () => {
  it('trims the text, treats an empty partner as none and defaults to unsigned', () => {
    expect(
      ContractInputSchema.parse({
        commitment: ' Run 3x a week ',
        consequence: ' Pay $20 ',
        partnerName: ' ',
      }),
    ).toEqual({
      commitment: 'Run 3x a week',
      consequence: 'Pay $20',
      partnerName: null,
      signed: false,
    });
  });

  it('needs a commitment and a consequence, and caps their length', () => {
    const result = ContractInputSchema.safeParse({ commitment: ' ', consequence: 'x'.repeat(301) });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([
      'commitment',
      'consequence',
    ]);
  });
});

describe('nextSignedAt', () => {
  const now = new Date('2026-12-01T10:00:00.000Z');

  it('stamps a new signature, keeps an existing one and clears it when unsigned', () => {
    expect(nextSignedAt(null, true, now)).toBe('2026-12-01T10:00:00.000Z');
    expect(nextSignedAt('2026-11-01T08:00:00.000Z', true, now)).toBe('2026-11-01T08:00:00.000Z');
    expect(nextSignedAt('2026-11-01T08:00:00.000Z', false, now)).toBeNull();
    expect(nextSignedAt(undefined, false, now)).toBeNull();
  });
});

describe('contractText', () => {
  it('writes the contract out, with or without a partner and a signature', () => {
    expect(
      contractText(
        {
          commitment: 'Run',
          consequence: 'Pay',
          partnerName: 'Sam',
          signedAt: '2026-12-01T10:00:00.000Z',
        },
        'Run',
      ),
    ).toBe(
      'Habit contract: Run\n\nI commit to: Run\nIf I break it: Pay\nHeld to account by: Sam\n\nSigned on 2026-12-01',
    );
    expect(
      contractText({ commitment: 'a', consequence: 'b', partnerName: null, signedAt: null }, 'H'),
    ).toBe('Habit contract: H\n\nI commit to: a\nIf I break it: b\n\nNot signed yet');
  });
});
