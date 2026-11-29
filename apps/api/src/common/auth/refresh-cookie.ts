import { API_PREFIX } from '@habit/shared';
import type { CookieOptions, Request, Response } from 'express';

/**
 * The refresh token lives in an httpOnly cookie that only `/api/v1/auth/*` receives, so page
 * scripts can't read it and ordinary API calls don't carry it (docs/02-architecture.md §4.3).
 */
export const REFRESH_COOKIE_NAME = 'refresh_token';
export const REFRESH_COOKIE_PATH = `${API_PREFIX}/auth`;

export interface RefreshCookieSettings {
  /** `Secure` flag. On in production; browsers accept it on http://localhost too. */
  secure: boolean;
}

function baseOptions({ secure }: RefreshCookieSettings): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'lax', path: REFRESH_COOKIE_PATH };
}

export function setRefreshCookie(
  res: Response,
  token: string,
  expiresAt: Date,
  settings: RefreshCookieSettings,
): void {
  res.cookie(REFRESH_COOKIE_NAME, token, { ...baseOptions(settings), expires: expiresAt });
}

export function clearRefreshCookie(res: Response, settings: RefreshCookieSettings): void {
  res.clearCookie(REFRESH_COOKIE_NAME, baseOptions(settings));
}

export function readRefreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
