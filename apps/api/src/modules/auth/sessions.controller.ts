import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  SessionIdParamsSchema,
  type SessionListResponse,
  SessionListResponseSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { clearRefreshCookie } from '../../common/auth/refresh-cookie.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { Env } from '../../config/env.js';
import { AuthService } from './auth.service.js';

/** Settings → Devices: the user's logged-in devices, and signing them out. */
@ApiTags('Auth')
@ApiBearerAuth()
@Controller('auth/sessions')
export class SessionsController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Logged-in devices, most recently used first' })
  @ApiOkResponse({ schema: zodToOpenApi(SessionListResponseSchema) })
  list(@CurrentUser() user: AuthUser): Promise<SessionListResponse> {
    return this.auth.listSessions(user);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out all other devices (keeps this one)' })
  @ApiNoContentResponse()
  revokeOthers(@CurrentUser() user: AuthUser): Promise<void> {
    return this.auth.revokeOtherSessions(user);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out one device' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'No such device for this user' })
  async revoke(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(SessionIdParamsSchema)) params: { id: string },
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.revokeSession(user, params.id);
    if (params.id === user.sessionId) {
      clearRefreshCookie(res, { secure: this.config.get('COOKIE_SECURE', { infer: true }) });
    }
  }
}
