import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'auth:isPublic';

/**
 * Every route needs a valid access token (JwtAuthGuard is global). `@Public()` opts a route or
 * controller out, e.g. login, register and health checks.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
