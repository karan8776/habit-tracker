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
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type HabitPlansParams,
  HabitPlansParamsSchema,
  type ObstaclePlan,
  type ObstaclePlanInput,
  ObstaclePlanInputSchema,
  type ObstaclePlanListResponse,
  ObstaclePlanListResponseSchema,
  type ObstaclePlanPatch,
  ObstaclePlanPatchSchema,
  ObstaclePlanSchema,
  type PlanListQuery,
  PlanListQuerySchema,
  type RecordIdParams,
  RecordIdParamsSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { IfMatchVersion } from '../../common/records/if-match.js';
import { PlansService } from './plans.service.js';

const IF_MATCH = {
  name: 'If-Match',
  required: true,
  description: 'The version you edited. 409 VERSION_CONFLICT (with `current`) if it changed since.',
};

@ApiTags('If-then plans')
@ApiBearerAuth()
@Controller()
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get('plans')
  @ApiOperation({ summary: 'Every live if-then plan of the user (optionally one habit’s)' })
  @ApiOkResponse({ schema: zodToOpenApi(ObstaclePlanListResponseSchema) })
  @ApiNotFoundResponse({ description: '`habitId` is not one of the user’s habits' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(PlanListQuerySchema)) query: PlanListQuery,
  ): Promise<ObstaclePlanListResponse> {
    return { items: await this.plans.list(user.id, query.habitId) };
  }

  @Get('habits/:habitId/plans')
  @ApiOperation({ summary: 'A habit’s if-then plans, oldest first' })
  @ApiOkResponse({ schema: zodToOpenApi(ObstaclePlanListResponseSchema) })
  @ApiNotFoundResponse()
  async listForHabit(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(HabitPlansParamsSchema)) params: HabitPlansParams,
  ): Promise<ObstaclePlanListResponse> {
    return { items: await this.plans.list(user.id, params.habitId) };
  }

  @Put('plans/:id')
  @ApiOperation({
    summary: 'Create an if-then plan (idempotent: repeating it returns the existing one, 200)',
  })
  @ApiBody({ schema: zodToOpenApi(ObstaclePlanInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(ObstaclePlanSchema) })
  @ApiOkResponse({
    description: 'It already existed (a retry)',
    schema: zodToOpenApi(ObstaclePlanSchema),
  })
  @ApiNotFoundResponse({ description: 'The habit isn’t the user’s, or the plan was deleted' })
  @ApiConflictResponse({ description: 'ARCHIVED: restore the habit first' })
  async create(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(ObstaclePlanInputSchema)) body: ObstaclePlanInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ObstaclePlan> {
    const { record, created } = await this.plans.create(user.id, params.id, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }

  @Patch('plans/:id')
  @ApiOperation({ summary: 'Change, disable or re-enable a plan (send only the changed fields)' })
  @ApiHeader(IF_MATCH)
  @ApiBody({ schema: zodToOpenApi(ObstaclePlanPatchSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(ObstaclePlanSchema) })
  @ApiNotFoundResponse({ description: 'Unknown, or deleted' })
  @ApiConflictResponse({ description: 'VERSION_CONFLICT (with `current`), or ARCHIVED habit' })
  update(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @IfMatchVersion() version: number,
    @Body(new ZodValidationPipe(ObstaclePlanPatchSchema)) body: ObstaclePlanPatch,
  ): Promise<ObstaclePlan> {
    return this.plans.update(user.id, params.id, version, body);
  }

  @Delete('plans/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a plan (idempotent). Slip-ups that used it keep their link',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'ARCHIVED: restore the habit first' })
  remove(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
  ): Promise<void> {
    return this.plans.remove(user.id, params.id);
  }
}
