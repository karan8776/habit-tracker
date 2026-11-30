import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  ErrorCode,
  type PushConfigResponse,
  PushConfigResponseSchema,
  PushSubscriptionIdParamsSchema,
  type PushSubscriptionRequest,
  PushSubscriptionRequestSchema,
  type PushSubscriptionResponse,
  PushSubscriptionResponseSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PushService } from './push.service.js';

@ApiTags('Push')
@ApiBearerAuth()
@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('config')
  @ApiOperation({ summary: 'Whether reminders are available, and the VAPID public key to use' })
  @ApiOkResponse({ schema: zodToOpenApi(PushConfigResponseSchema) })
  config(): PushConfigResponse {
    return this.push.config();
  }

  @Post('subscriptions')
  @ApiOperation({
    summary: 'Register this browser for reminders (idempotent by endpoint: 201 new, 200 known)',
  })
  @ApiBody({ schema: zodToOpenApi(PushSubscriptionRequestSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(PushSubscriptionResponseSchema) })
  async register(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(PushSubscriptionRequestSchema)) body: PushSubscriptionRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PushSubscriptionResponse> {
    const { id, created } = await this.push.register(user, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return { id };
  }

  @Delete('subscriptions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop reminders on this browser' })
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(PushSubscriptionIdParamsSchema)) params: { id: string },
  ): Promise<void> {
    if (!(await this.push.remove(user, params.id))) {
      throw new NotFoundException({
        code: ErrorCode.NotFound,
        message: 'Subscription not found.',
      });
    }
  }
}
