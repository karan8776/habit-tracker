import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type PeriodCompleteBody,
  PeriodCompleteBodySchema,
  type PeriodDraftBody,
  PeriodDraftBodySchema,
  type PeriodicReview,
  type PeriodicReviewList,
  PeriodicReviewListSchema,
  PeriodicReviewSchema,
  type PeriodParams,
  PeriodParamsSchema,
} from '@habit/shared';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { PeriodicReviewsService } from './periodic-reviews.service.js';

@ApiTags('Periodic reviews')
@ApiBearerAuth()
@Controller('periodic-reviews')
export class PeriodicReviewsController {
  constructor(private readonly reviews: PeriodicReviewsService) {}

  @Get()
  @ApiOperation({ summary: 'Saved monthly and annual reviews, newest first' })
  @ApiOkResponse({ schema: zodToOpenApi(PeriodicReviewListSchema) })
  list(@CurrentUser() user: AuthUser): Promise<PeriodicReviewList> {
    return this.reviews.list(user.id);
  }

  @Get(':kind/:period')
  @ApiOperation({ summary: 'A month or year to review: the saved review, or live stats' })
  @ApiOkResponse({ schema: zodToOpenApi(PeriodicReviewSchema) })
  get(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(PeriodParamsSchema)) params: PeriodParams,
  ): Promise<PeriodicReview> {
    return this.reviews.get(user.id, params);
  }

  @Put(':kind/:period')
  @ApiOperation({ summary: 'Save the reflection as a draft (idempotent)' })
  @ApiBody({ schema: zodToOpenApi(PeriodDraftBodySchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(PeriodicReviewSchema) })
  @ApiConflictResponse({ description: 'The review is already completed' })
  saveDraft(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(PeriodParamsSchema)) params: PeriodParams,
    @Body(new ZodValidationPipe(PeriodDraftBodySchema)) body: PeriodDraftBody,
  ): Promise<PeriodicReview> {
    return this.reviews.saveDraft(user.id, params, body);
  }

  @Post(':kind/:period/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete the review: freeze the stats and the reflection' })
  @ApiBody({ schema: zodToOpenApi(PeriodCompleteBodySchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(PeriodicReviewSchema) })
  @ApiConflictResponse({ description: 'The review is already completed' })
  complete(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(PeriodParamsSchema)) params: PeriodParams,
    @Body(new ZodValidationPipe(PeriodCompleteBodySchema)) body: PeriodCompleteBody,
  ): Promise<PeriodicReview> {
    return this.reviews.complete(user.id, params, body);
  }
}
