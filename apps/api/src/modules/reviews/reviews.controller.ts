import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type ReviewCompleteRequest,
  ReviewCompleteRequestSchema,
  type ReviewDraftInput,
  ReviewDraftInputSchema,
  type ReviewListQuery,
  ReviewListQuerySchema,
  type ReviewListResponse,
  ReviewListResponseSchema,
  type ReviewPreview,
  ReviewPreviewSchema,
  type WeeklyReview,
  type WeekStartParams,
  WeekStartParamsSchema,
  WeeklyReviewSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ReviewsService } from './reviews.service.js';

const IF_MATCH = {
  name: 'If-Match',
  required: false,
  description:
    'The version you edited. Required once a draft exists (428 without it); the very first save ' +
    'needs none. 409 VERSION_CONFLICT (with `current`) if it changed since.',
};

@ApiTags('Weekly review')
@ApiBearerAuth()
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @ApiOperation({ summary: 'Saved reviews, newest first' })
  @ApiOkResponse({ schema: zodToOpenApi(ReviewListResponseSchema) })
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ReviewListQuerySchema)) query: ReviewListQuery,
  ): Promise<ReviewListResponse> {
    return this.reviews.list(user.id, query);
  }

  @Get(':weekStart/preview')
  @ApiOperation({ summary: 'The live scoreboard and Goldilocks suggestions (never saved)' })
  @ApiOkResponse({ schema: zodToOpenApi(ReviewPreviewSchema) })
  preview(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(WeekStartParamsSchema)) params: WeekStartParams,
  ): Promise<ReviewPreview> {
    return this.reviews.preview(user.id, params.weekStart);
  }

  @Get(':weekStart')
  @ApiOperation({ summary: 'The saved draft or completed review for this week' })
  @ApiOkResponse({ schema: zodToOpenApi(WeeklyReviewSchema) })
  @ApiNotFoundResponse({ description: 'Nothing saved yet for this week' })
  get(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(WeekStartParamsSchema)) params: WeekStartParams,
  ): Promise<WeeklyReview> {
    return this.reviews.get(user.id, params.weekStart);
  }

  @Put(':weekStart')
  @ApiOperation({ summary: 'Save the draft (auto-saved at every wizard step)' })
  @ApiHeader(IF_MATCH)
  @ApiBody({ schema: zodToOpenApi(ReviewDraftInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(WeeklyReviewSchema) })
  @ApiOkResponse({ schema: zodToOpenApi(WeeklyReviewSchema) })
  @ApiConflictResponse({ description: 'VERSION_CONFLICT (with `current`), or already completed' })
  async saveDraft(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(WeekStartParamsSchema)) params: WeekStartParams,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodValidationPipe(ReviewDraftInputSchema)) body: ReviewDraftInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<WeeklyReview> {
    const { record, created } = await this.reviews.saveDraft(
      user.id,
      params.weekStart,
      ifMatch,
      body,
    );
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }

  @Post(':weekStart/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Apply every decision and freeze the snapshot, in one transaction. Immutable afterwards',
  })
  @ApiHeader({ ...IF_MATCH, required: true, description: 'The draft’s version.' })
  @ApiBody({ schema: zodToOpenApi(ReviewCompleteRequestSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(WeeklyReviewSchema) })
  @ApiNotFoundResponse({ description: 'No draft saved for this week yet' })
  @ApiConflictResponse({ description: 'VERSION_CONFLICT (with `current`), or already completed' })
  complete(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(WeekStartParamsSchema)) params: WeekStartParams,
    @Headers('if-match') ifMatch: string | undefined,
    @Body(new ZodValidationPipe(ReviewCompleteRequestSchema)) body: ReviewCompleteRequest,
  ): Promise<WeeklyReview> {
    return this.reviews.complete(user.id, params.weekStart, ifMatch, body);
  }
}
