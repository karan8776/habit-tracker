import type { Request } from 'express';

/** Who is calling: set on the request by JwtAuthGuard from a verified access token. */
export interface AuthUser {
  /** User id: scope every query by it. */
  id: string;
  /** The device session the access token belongs to ("This device" in Settings → Devices). */
  sessionId: string;
}

export type AuthenticatedRequest = Request & { user: AuthUser };
