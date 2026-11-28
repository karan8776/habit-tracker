import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode } from '@habit/shared';
import { AccessTokenService } from '../../modules/auth/access-token.service.js';
import { SessionsRepository } from '../../modules/auth/sessions.repository.js';
import type { AuthenticatedRequest } from '../auth/auth-user.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

const BEARER = /^Bearer\s+(\S+)$/i;

/**
 * Global guard (APP_GUARD): every route needs `Authorization: Bearer <access token>` unless it is
 * marked `@Public()`. Besides checking the JWT, it checks that the token's device session is still
 * active, so signing a device out (or deleting the account) takes effect on its very next request
 * instead of when its access token expires. That's one primary-key lookup per request.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessTokens: AccessTokenService,
    private readonly sessions: SessionsRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
    if (!token) {
      throw new UnauthorizedException({
        code: ErrorCode.Unauthenticated,
        message: 'Log in to continue.',
      });
    }

    const user = await this.accessTokens.verify(token);
    if (!(await this.sessions.isActive(user.sessionId, user.id, new Date()))) {
      throw new UnauthorizedException({
        code: ErrorCode.Unauthenticated,
        message: 'This device was signed out. Log in again.',
      });
    }

    request.user = user;
    return true;
  }
}
