import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Refresh tokens are `<session id>.<secret>`: the session id finds the device's session row, and
 * the 256-bit random secret proves possession. Only a SHA-256 hash of the secret is stored
 * (a slow hash isn't needed: the secret is random, not a password).
 *
 * Because every token names its session, presenting an old (already rotated) token is detected
 * and that session is revoked (docs/02-architecture.md §4.3).
 */
export interface ParsedRefreshToken {
  sessionId: string;
  secret: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url without padding

export function generateRefreshSecret(): string {
  return randomBytes(32).toString('base64url');
}

export function formatRefreshToken(sessionId: string, secret: string): string {
  return `${sessionId}.${secret}`;
}

export function parseRefreshToken(token: string | undefined): ParsedRefreshToken | undefined {
  if (!token) return undefined;
  const [sessionId, secret, ...rest] = token.split('.');
  if (rest.length > 0 || !sessionId || !secret) return undefined;
  if (!UUID.test(sessionId) || !SECRET.test(secret)) return undefined;
  return { sessionId: sessionId.toLowerCase(), secret };
}

export function hashRefreshSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('base64url');
}

/** Constant-time comparison of two hashes. */
export function sameHash(a: string, b: string | null | undefined): boolean {
  if (b == null) return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
