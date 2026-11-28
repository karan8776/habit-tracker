import { type ExecutionContext, SetMetadata } from '@nestjs/common';

const STRICT_RATE_LIMIT_KEY = 'rateLimit:strict';

/**
 * Applies the strict "auth" rate limit (RATE_LIMIT_AUTH_PER_MINUTE per IP) to a route, on top of
 * the default one. Use it on endpoints that check a password, to slow down guessing.
 */
export const StrictRateLimit = () => SetMetadata(STRICT_RATE_LIMIT_KEY, true);

export function hasStrictRateLimit(context: ExecutionContext): boolean {
  return (
    Reflect.getMetadata(STRICT_RATE_LIMIT_KEY, context.getHandler()) === true ||
    Reflect.getMetadata(STRICT_RATE_LIMIT_KEY, context.getClass()) === true
  );
}
