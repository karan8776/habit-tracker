import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthResponse,
  AuthResponseSchema,
  type ChangePasswordRequest,
  ChangePasswordRequestSchema,
  describeUserAgent,
  type ForgotPasswordRequest,
  ForgotPasswordRequestSchema,
  type LoginRequest,
  LoginRequestSchema,
  type RegisterRequest,
  RegisterRequestSchema,
  type ResetPasswordRequest,
  ResetPasswordRequestSchema,
} from '@habit/shared';
import type { Request, Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import {
  clearRefreshCookie,
  readRefreshCookie,
  type RefreshCookieSettings,
  setRefreshCookie,
} from '../../common/auth/refresh-cookie.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { StrictRateLimit } from '../../common/decorators/strict-rate-limit.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { Env } from '../../config/env.js';
import { AuthService, type ClientInfo, type IssuedSession } from './auth.service.js';
import { PasswordResetService } from './password-reset.service.js';

const MAX_USER_AGENT_LENGTH = 512;

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Post('register')
  @Public()
  @StrictRateLimit()
  @ApiOperation({ summary: 'Create an account and log this device in (sets the refresh cookie)' })
  @ApiBody({ schema: zodToOpenApi(RegisterRequestSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(AuthResponseSchema) })
  async register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.register(body, clientInfo(req, body.deviceName)));
  }

  @Post('login')
  @Public()
  @StrictRateLimit()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log this device in (sets the refresh cookie)' })
  @ApiBody({ schema: zodToOpenApi(LoginRequestSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(AuthResponseSchema) })
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.login(body, clientInfo(req, body.deviceName)));
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'New access token from the refresh cookie. Rotates the cookie; reusing an old one revokes the session',
  })
  @ApiOkResponse({ schema: zodToOpenApi(AuthResponseSchema) })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    try {
      return this.respond(res, await this.auth.refresh(readRefreshCookie(req)));
    } catch (error) {
      // Only when the session is over. A server error (e.g. the database is briefly down)
      // must not log the device out.
      if (error instanceof UnauthorizedException) clearRefreshCookie(res, this.cookieSettings);
      throw error;
    }
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Log this device out (revokes its session, clears the cookie)' })
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res, this.cookieSettings);
  }

  @Post('password/change')
  @StrictRateLimit()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change the password. Every other device is signed out' })
  @ApiBody({ schema: zodToOpenApi(ChangePasswordRequestSchema, 'input') })
  @ApiNoContentResponse()
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ChangePasswordRequestSchema)) body: ChangePasswordRequest,
  ): Promise<void> {
    return this.auth.changePassword(user, body);
  }

  @Post('password/forgot')
  @Public()
  @StrictRateLimit()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Email a password-reset link. Always 204, whether or not the address has an account',
  })
  @ApiBody({ schema: zodToOpenApi(ForgotPasswordRequestSchema, 'input') })
  @ApiNoContentResponse()
  forgotPassword(
    @Body(new ZodValidationPipe(ForgotPasswordRequestSchema)) body: ForgotPasswordRequest,
  ): Promise<void> {
    return this.passwordReset.requestReset(body);
  }

  @Post('password/reset')
  @Public()
  @StrictRateLimit()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Set a new password with the emailed token. Signs out every device',
  })
  @ApiBody({ schema: zodToOpenApi(ResetPasswordRequestSchema, 'input') })
  @ApiNoContentResponse()
  resetPassword(
    @Body(new ZodValidationPipe(ResetPasswordRequestSchema)) body: ResetPasswordRequest,
  ): Promise<void> {
    return this.passwordReset.reset(body);
  }

  private get cookieSettings(): RefreshCookieSettings {
    return { secure: this.config.get('COOKIE_SECURE', { infer: true }) };
  }

  private respond(res: Response, issued: IssuedSession): AuthResponse {
    if (issued.refresh) {
      setRefreshCookie(res, issued.refresh.token, issued.refresh.expiresAt, this.cookieSettings);
    }
    return issued.body;
  }
}

function clientInfo(req: Request, deviceName: string | undefined): ClientInfo {
  const userAgent = req.headers['user-agent']?.slice(0, MAX_USER_AGENT_LENGTH);
  const name = deviceName ?? describeUserAgent(userAgent);
  return { ...(name && { deviceName: name }), ...(userAgent && { userAgent }) };
}
