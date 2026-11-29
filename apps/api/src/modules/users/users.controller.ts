import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type DeleteAccountRequest,
  DeleteAccountRequestSchema,
  type Settings,
  SettingsSchema,
  type UpdateProfileRequest,
  UpdateProfileRequestSchema,
  type UpdateSettingsRequest,
  UpdateSettingsRequestSchema,
  type User,
  UserSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { clearRefreshCookie } from '../../common/auth/refresh-cookie.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { StrictRateLimit } from '../../common/decorators/strict-rate-limit.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { Env } from '../../config/env.js';
import { UsersService } from './users.service.js';

@ApiTags('Account')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The signed-in user’s profile' })
  @ApiOkResponse({ schema: zodToOpenApi(UserSchema) })
  getProfile(@CurrentUser() user: AuthUser): Promise<User> {
    return this.users.getProfile(user.id);
  }

  @Patch()
  @StrictRateLimit()
  @ApiOperation({ summary: 'Change name or email (email needs the current password)' })
  @ApiBody({ schema: zodToOpenApi(UpdateProfileRequestSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(UserSchema) })
  updateProfile(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(UpdateProfileRequestSchema)) body: UpdateProfileRequest,
  ): Promise<User> {
    return this.users.updateProfile(user.id, body);
  }

  @Delete()
  @StrictRateLimit()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete the account and all of its data (confirm with the password)' })
  @ApiBody({ schema: zodToOpenApi(DeleteAccountRequestSchema, 'input') })
  @ApiNoContentResponse()
  async deleteAccount(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(DeleteAccountRequestSchema)) body: DeleteAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.users.deleteAccount(user.id, body.password);
    clearRefreshCookie(res, { secure: this.config.get('COOKIE_SECURE', { infer: true }) });
  }

  @Get('settings')
  @ApiOperation({ summary: 'Preferences, synced to every device' })
  @ApiOkResponse({ schema: zodToOpenApi(SettingsSchema) })
  getSettings(@CurrentUser() user: AuthUser): Promise<Settings> {
    return this.users.getSettings(user.id);
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Change preferences (send only the changed fields)' })
  @ApiBody({ schema: zodToOpenApi(UpdateSettingsRequestSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(SettingsSchema) })
  updateSettings(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(UpdateSettingsRequestSchema)) body: UpdateSettingsRequest,
  ): Promise<Settings> {
    return this.users.updateSettings(user.id, body);
  }
}
