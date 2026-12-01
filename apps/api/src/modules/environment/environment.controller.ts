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
  type EnvironmentCue,
  type EnvironmentCueInput,
  EnvironmentCueInputSchema,
  type EnvironmentCuePatch,
  EnvironmentCuePatchSchema,
  EnvironmentCueSchema,
  type EnvironmentOrder,
  EnvironmentOrderSchema,
  type EnvironmentResponse,
  EnvironmentResponseSchema,
  type EnvironmentSpace,
  type EnvironmentSpaceInput,
  EnvironmentSpaceInputSchema,
  type EnvironmentSpacePatch,
  EnvironmentSpacePatchSchema,
  EnvironmentSpaceSchema,
  type RecordIdParams,
  RecordIdParamsSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { EnvironmentService } from './environment.service.js';

@ApiTags('Environment audit')
@ApiBearerAuth()
@Controller('environment')
export class EnvironmentController {
  constructor(private readonly environment: EnvironmentService) {}

  @Get()
  @ApiOperation({ summary: 'The user’s spaces with their cues, in display order' })
  @ApiOkResponse({ schema: zodToOpenApi(EnvironmentResponseSchema) })
  async list(@CurrentUser() user: AuthUser): Promise<EnvironmentResponse> {
    return { spaces: await this.environment.list(user.id) };
  }

  // Declared before `PUT spaces/:id`, so "order" is never taken for an id.
  @Put('spaces/order')
  @ApiOperation({ summary: 'Reorder spaces (the listed ones swap the positions they hold)' })
  @ApiBody({ schema: zodToOpenApi(EnvironmentOrderSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(EnvironmentResponseSchema) })
  @ApiNotFoundResponse()
  async reorder(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(EnvironmentOrderSchema)) body: EnvironmentOrder,
  ): Promise<EnvironmentResponse> {
    return { spaces: await this.environment.reorderSpaces(user.id, body.ids) };
  }

  @Put('spaces/:id')
  @ApiOperation({
    summary: 'Add a space (idempotent: repeating it returns the existing space, 200)',
  })
  @ApiBody({ schema: zodToOpenApi(EnvironmentSpaceInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(EnvironmentSpaceSchema) })
  @ApiOkResponse({
    description: 'It already existed (a retry)',
    schema: zodToOpenApi(EnvironmentSpaceSchema),
  })
  async createSpace(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(EnvironmentSpaceInputSchema)) body: EnvironmentSpaceInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EnvironmentSpace> {
    const { record, created } = await this.environment.createSpace(user.id, params.id, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }

  @Patch('spaces/:id')
  @ApiOperation({ summary: 'Rename a space or change its kind' })
  @ApiBody({ schema: zodToOpenApi(EnvironmentSpacePatchSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(EnvironmentSpaceSchema) })
  @ApiNotFoundResponse()
  updateSpace(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(EnvironmentSpacePatchSchema)) body: EnvironmentSpacePatch,
  ): Promise<EnvironmentSpace> {
    return this.environment.updateSpace(user.id, params.id, body);
  }

  @Delete('spaces/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a space and its cues' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  removeSpace(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
  ): Promise<void> {
    return this.environment.removeSpace(user.id, params.id);
  }

  @Put('cues/:id')
  @ApiOperation({ summary: 'Add a cue (idempotent: repeating it returns the existing cue, 200)' })
  @ApiBody({ schema: zodToOpenApi(EnvironmentCueInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(EnvironmentCueSchema) })
  @ApiOkResponse({
    description: 'It already existed (a retry)',
    schema: zodToOpenApi(EnvironmentCueSchema),
  })
  @ApiNotFoundResponse({ description: 'The space is missing or someone else’s' })
  async createCue(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(EnvironmentCueInputSchema)) body: EnvironmentCueInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<EnvironmentCue> {
    const { record, created } = await this.environment.createCue(user.id, params.id, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }

  @Patch('cues/:id')
  @ApiOperation({ summary: 'Change a cue, its change, or tick the change done' })
  @ApiBody({ schema: zodToOpenApi(EnvironmentCuePatchSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(EnvironmentCueSchema) })
  @ApiNotFoundResponse()
  updateCue(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(EnvironmentCuePatchSchema)) body: EnvironmentCuePatch,
  ): Promise<EnvironmentCue> {
    return this.environment.updateCue(user.id, params.id, body);
  }

  @Delete('cues/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a cue' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  removeCue(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
  ): Promise<void> {
    return this.environment.removeCue(user.id, params.id);
  }
}
