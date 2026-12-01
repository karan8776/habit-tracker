import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Put,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type RecordIdParams,
  RecordIdParamsSchema,
  type ScorecardItem,
  type ScorecardItemInput,
  ScorecardItemInputSchema,
  type ScorecardItemPatch,
  ScorecardItemPatchSchema,
  ScorecardItemSchema,
  type ScorecardListResponse,
  ScorecardListResponseSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ScorecardService } from './scorecard.service.js';

@ApiTags('Scorecard')
@ApiBearerAuth()
@Controller('scorecard')
export class ScorecardController {
  constructor(private readonly scorecard: ScorecardService) {}

  @Get()
  @ApiOperation({ summary: 'The user’s Habits Scorecard, in the order the items were added' })
  @ApiOkResponse({ schema: zodToOpenApi(ScorecardListResponseSchema) })
  async list(@CurrentUser() user: AuthUser): Promise<ScorecardListResponse> {
    return { items: await this.scorecard.list(user.id) };
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Add a behaviour (idempotent: repeating it returns the existing item, 200)',
  })
  @ApiBody({ schema: zodToOpenApi(ScorecardItemInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(ScorecardItemSchema) })
  @ApiOkResponse({
    description: 'It already existed (a retry)',
    schema: zodToOpenApi(ScorecardItemSchema),
  })
  async create(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(ScorecardItemInputSchema)) body: ScorecardItemInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ScorecardItem> {
    const { record, created } = await this.scorecard.create(user.id, params.id, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a behaviour or its rating (send only the changed fields)' })
  @ApiBody({ schema: zodToOpenApi(ScorecardItemPatchSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(ScorecardItemSchema) })
  @ApiNotFoundResponse()
  update(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(ScorecardItemPatchSchema)) body: ScorecardItemPatch,
  ): Promise<ScorecardItem> {
    return this.scorecard.update(user.id, params.id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a behaviour from the scorecard' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  remove(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
  ): Promise<void> {
    return this.scorecard.remove(user.id, params.id);
  }
}
