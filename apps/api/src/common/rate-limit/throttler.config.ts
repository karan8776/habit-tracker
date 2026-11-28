import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { hasStrictRateLimit } from '../decorators/strict-rate-limit.decorator.js';

const ONE_MINUTE_MS = 60_000;

export interface RateLimits {
  /** Requests per minute per IP on every route. */
  perMinute: number;
  /** Requests per minute per IP on `@StrictRateLimit()` routes (each route counted separately). */
  authPerMinute: number;
}

/**
 * Two named limits (docs/06-api-and-sync.md §1): a generous default on every route, and a strict
 * one only on routes marked `@StrictRateLimit()`. In-memory storage: use a Redis store when the
 * API runs as several instances.
 */
export function throttlerOptions({ perMinute, authPerMinute }: RateLimits): ThrottlerModuleOptions {
  return {
    errorMessage: 'Too many requests. Please wait a minute and try again.',
    // AppThrottlerGuard sets the one header clients need (Retry-After) itself.
    setHeaders: false,
    throttlers: [
      { name: 'default', ttl: ONE_MINUTE_MS, limit: perMinute },
      {
        name: 'auth',
        ttl: ONE_MINUTE_MS,
        limit: authPerMinute,
        skipIf: (context) => !hasStrictRateLimit(context),
      },
    ],
  };
}
