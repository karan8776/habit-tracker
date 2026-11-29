import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import { ErrorCode } from '@habit/shared';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user.js';
import type { Env } from '../../config/env.js';

const ClaimsSchema = z.object({ sub: z.uuid(), sid: z.uuid() });

/**
 * Short-lived JWT access tokens (HS256, 15 minutes by default). They name the user (`sub`) and
 * the device session (`sid`), so a revoked device is refused straight away (see JwtAuthGuard).
 */
@Injectable()
export class AccessTokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Lifetime of a new access token, in seconds. */
  get ttlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  sign(user: AuthUser): Promise<string> {
    return this.jwt.signAsync(
      { sid: user.sessionId },
      { subject: user.id, expiresIn: this.ttlSeconds },
    );
  }

  /** Throws 401 `TOKEN_EXPIRED` (refresh and retry) or 401 `UNAUTHENTICATED` (log in again). */
  async verify(token: string): Promise<AuthUser> {
    let payload: unknown;
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch (error) {
      if (error instanceof TokenExpiredError) {
        throw new UnauthorizedException({
          code: ErrorCode.TokenExpired,
          message: 'Your access token has expired. Refresh it and try again.',
        });
      }
      throw invalidToken();
    }
    const claims = ClaimsSchema.safeParse(payload);
    if (!claims.success) throw invalidToken();
    return { id: claims.data.sub, sessionId: claims.data.sid };
  }
}

const invalidToken = () =>
  new UnauthorizedException({ code: ErrorCode.Unauthenticated, message: 'Log in to continue.' });
