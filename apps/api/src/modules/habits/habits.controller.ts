import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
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
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  type Habit,
  HABIT_ACTIONS,
  type HabitActionParams,
  HabitActionParamsSchema,
  type HabitActionRequest,
  HabitActionRequestSchema,
  type HabitInput,
  HabitInputSchema,
  type HabitListResponse,
  HabitListResponseSchema,
  HabitListQuerySchema,
  type HabitPatch,
  HabitPatchSchema,
  HabitSchema,
  type HabitStatus,
  type RecordIdParams,
  RecordIdParamsSchema,
  type ReorderHabitsRequest,
  ReorderHabitsRequestSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { IfMatchVersion } from '../../common/records/if-match.js';
import { HabitsService } from './habits.service.js';

@ApiTags('Habits')
@ApiBearerAuth()
@Controller('habits')
export class HabitsController {
  constructor(private readonly habits: HabitsService) {}

  @Get()
  @ApiOperation({ summary: 'The user’s habits in display order (optionally one status)' })
  @ApiOkResponse({ schema: zodToOpenApi(HabitListResponseSchema) })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(HabitListQuerySchema)) query: { status?: HabitStatus },
  ): Promise<HabitListResponse> {
    return { items: await this.habits.list(user.id, query.status) };
  }

  // Declared before `PUT :id`, so "order" is never taken for an id.
  @Put('order')
  @ApiOperation({ summary: 'Reorder habits (the listed ones swap the positions they hold)' })
  @ApiBody({ schema: zodToOpenApi(ReorderHabitsRequestSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(HabitListResponseSchema) })
  async reorder(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ReorderHabitsRequestSchema)) body: ReorderHabitsRequest,
  ): Promise<HabitListResponse> {
    return { items: await this.habits.reorder(user.id, body.ids) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'One habit' })
  @ApiOkResponse({ schema: zodToOpenApi(HabitSchema) })
  @ApiNotFoundResponse()
  get(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
  ): Promise<Habit> {
    return this.habits.get(user.id, params.id);
  }

  @Put(':id')
  @ApiOperation({
    summary:
      'Create a habit (idempotent: repeating it returns the existing one, 200). The Four Laws rules are checked',
  })
  @ApiBody({ schema: zodToOpenApi(HabitInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(HabitSchema) })
  @ApiOkResponse({ description: 'It already existed (a retry)', schema: zodToOpenApi(HabitSchema) })
  async create(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(HabitInputSchema)) body: HabitInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Habit> {
    const { record, created } = await this.habits.create(user.id, params.id, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Change a habit (only the changed fields, plus today). Schedule and measure changes apply from today',
  })
  @ApiHeader({
    name: 'If-Match',
    required: true,
    description:
      'The version you edited. 409 VERSION_CONFLICT (with `current`) if it changed since.',
  })
  @ApiBody({ schema: zodToOpenApi(HabitPatchSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(HabitSchema) })
  @ApiConflictResponse({ description: 'VERSION_CONFLICT or ARCHIVED, with `current`' })
  update(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @IfMatchVersion() version: number,
    @Body(new ZodValidationPipe(HabitPatchSchema)) body: HabitPatch,
  ): Promise<Habit> {
    return this.habits.update(user.id, params.id, version, body);
  }

  @Post(':id/:action')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Pause, resume, archive or restore a habit (idempotent; maintains pausePeriods)',
  })
  @ApiParam({ name: 'action', enum: HABIT_ACTIONS })
  @ApiBody({ schema: zodToOpenApi(HabitActionRequestSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(HabitSchema) })
  @ApiConflictResponse({ description: 'ARCHIVED: resume an archived habit (restore it instead)' })
  act(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(HabitActionParamsSchema)) params: HabitActionParams,
    @Body(new ZodValidationPipe(HabitActionRequestSchema)) body: HabitActionRequest,
  ): Promise<Habit> {
    return this.habits.act(user.id, params.id, params.action, body.today);
  }
}
