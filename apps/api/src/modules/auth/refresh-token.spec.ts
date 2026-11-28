import { describe, expect, it } from 'vitest';
import {
  formatRefreshToken,
  generateRefreshSecret,
  hashRefreshSecret,
  parseRefreshToken,
  sameHash,
} from './refresh-token.js';

const SESSION_ID = '0b9c8f4e-6a0d-4b5e-9a37-2f1c5d7e8a90';

describe('refresh tokens', () => {
  it('round-trips the session id and secret', () => {
    const secret = generateRefreshSecret();
    expect(parseRefreshToken(formatRefreshToken(SESSION_ID, secret))).toEqual({
      sessionId: SESSION_ID,
      secret,
    });
  });

  it('generates a different 256-bit secret every time', () => {
    const secrets = new Set(Array.from({ length: 50 }, generateRefreshSecret));
    expect(secrets.size).toBe(50);
    expect(Buffer.from([...secrets][0]!, 'base64url')).toHaveLength(32);
  });

  it.each([
    undefined,
    '',
    'not-a-token',
    `${SESSION_ID}`,
    `${SESSION_ID}.`,
    `not-a-uuid.${generateRefreshSecret()}`,
    `${SESSION_ID}.too-short`,
    `${SESSION_ID}.${generateRefreshSecret()}.extra`,
  ])('rejects malformed token %j', (token) => {
    expect(parseRefreshToken(token)).toBeUndefined();
  });

  it('hashes deterministically and compares in constant time', () => {
    const secret = generateRefreshSecret();
    const hash = hashRefreshSecret(secret);
    expect(hashRefreshSecret(secret)).toBe(hash);
    expect(hash).not.toContain(secret);
    expect(sameHash(hash, hash)).toBe(true);
    expect(sameHash(hash, hashRefreshSecret(generateRefreshSecret()))).toBe(false);
    expect(sameHash(hash, null)).toBe(false);
    expect(sameHash(hash, 'short')).toBe(false);
  });
});
