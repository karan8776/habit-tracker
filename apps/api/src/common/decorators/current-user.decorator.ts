import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest, AuthUser } from '../auth/auth-user.js';

/**
 * The signed-in user (`{ id, sessionId }`), set by JwtAuthGuard.
 *
 * @example
 *   @Get()
 *   list(@CurrentUser() user: AuthUser) { return this.service.list(user.id); }
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
