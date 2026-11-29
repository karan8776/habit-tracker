import { Body, Controller, Get, HttpStatus, Param, Put, Query, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type RecordIdParams,
  RecordIdParamsSchema,
  type SlipPatterns,
  SlipPatternsSchema,
  type SlipUp,
  type SlipUpInput,
  SlipUpInputSchema,
  type SlipUpListQuery,
  SlipUpListQuerySchema,
  type SlipUpListResponse,
  SlipUpListResponseSchema,
  SlipUpSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { SlipUpsService } from './slip-ups.service.js';

@ApiTags('Slip-ups')
@ApiBearerAuth()
@Controller('slip-ups')
export class SlipUpsController {
  constructor(private readonly slipUps: SlipUpsService) {}

  @Get()
  @ApiOperation({
    summary: 'The slip-up log in a date range (inclusive; default: the last 90 days), oldest first',
  })
  @ApiOkResponse({ schema: zodToOpenApi(SlipUpListResponseSchema) })
  @ApiNotFoundResponse({ description: '`habitId` is not one of the user’s habits' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(SlipUpListQuerySchema)) query: SlipUpListQuery,
  ): Promise<SlipUpListResponse> {
    return { items: await this.slipUps.list(user.id, query) };
  }

  @Get('patterns')
  @ApiOperation({
    summary:
      'Slip patterns in a date range: counts by category, weekday and weakest law, plus plan effectiveness',
  })
  @ApiOkResponse({ schema: zodToOpenApi(SlipPatternsSchema) })
  @ApiNotFoundResponse({ description: '`habitId` is not one of the user’s habits' })
  patterns(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(SlipUpListQuerySchema)) query: SlipUpListQuery,
  ): Promise<SlipPatterns> {
    return this.slipUps.patterns(user.id, query);
  }

  @Put(':id')
  @ApiOperation({
    summary:
      'Log a slip (idempotent). One transaction: the slip, the day’s check-in set to missed, the plan’s timesUsed, and `newPlan`',
  })
  @ApiBody({ schema: zodToOpenApi(SlipUpInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(SlipUpSchema) })
  @ApiOkResponse({
    description: 'It was already logged (a retry): nothing changed',
    schema: zodToOpenApi(SlipUpSchema),
  })
  @ApiNotFoundResponse({ description: 'The habit isn’t the user’s' })
  @ApiConflictResponse({
    description: 'ARCHIVED: restore the habit first (`current` is the habit)',
  })
  async log(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(SlipUpInputSchema)) body: SlipUpInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SlipUp> {
    const { record, created } = await this.slipUps.log(user.id, params.id, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }
}
