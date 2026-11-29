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
  ApiTags,
} from '@nestjs/swagger';
import {
  type Identity,
  type IdentityInput,
  IdentityInputSchema,
  type IdentityListResponse,
  IdentityListResponseSchema,
  IdentityListQuerySchema,
  type IdentityPatch,
  IdentityPatchSchema,
  IdentitySchema,
  type IdentityStatus,
  type RecordIdParams,
  RecordIdParamsSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { IfMatchVersion } from '../../common/records/if-match.js';
import { IdentitiesService } from './identities.service.js';

const IF_MATCH = {
  name: 'If-Match',
  required: true,
  description: 'The version you edited. 409 VERSION_CONFLICT (with `current`) if it changed since.',
};

@ApiTags('Identities')
@ApiBearerAuth()
@Controller('identities')
export class IdentitiesController {
  constructor(private readonly identities: IdentitiesService) {}

  @Get()
  @ApiOperation({ summary: 'The user’s identities, oldest first (optionally one status)' })
  @ApiOkResponse({ schema: zodToOpenApi(IdentityListResponseSchema) })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(IdentityListQuerySchema)) query: { status?: IdentityStatus },
  ): Promise<IdentityListResponse> {
    return { items: await this.identities.list(user.id, query.status) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'One identity' })
  @ApiOkResponse({ schema: zodToOpenApi(IdentitySchema) })
  @ApiNotFoundResponse()
  get(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
  ): Promise<Identity> {
    return this.identities.get(user.id, params.id);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Create an identity (idempotent: repeating it returns the existing one, 200)',
  })
  @ApiBody({ schema: zodToOpenApi(IdentityInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(IdentitySchema) })
  @ApiOkResponse({
    description: 'It already existed (a retry)',
    schema: zodToOpenApi(IdentitySchema),
  })
  async create(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @Body(new ZodValidationPipe(IdentityInputSchema)) body: IdentityInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Identity> {
    const { record, created } = await this.identities.create(user.id, params.id, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change an identity (send only the changed fields)' })
  @ApiHeader(IF_MATCH)
  @ApiBody({ schema: zodToOpenApi(IdentityPatchSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(IdentitySchema) })
  @ApiConflictResponse({ description: 'VERSION_CONFLICT or ARCHIVED, with `current`' })
  update(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
    @IfMatchVersion() version: number,
    @Body(new ZodValidationPipe(IdentityPatchSchema)) body: IdentityPatch,
  ): Promise<Identity> {
    return this.identities.update(user.id, params.id, version, body);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive an identity (its habits keep the link)' })
  @ApiOkResponse({ schema: zodToOpenApi(IdentitySchema) })
  archive(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
  ): Promise<Identity> {
    return this.identities.setStatus(user.id, params.id, 'archived');
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore an archived identity' })
  @ApiOkResponse({ schema: zodToOpenApi(IdentitySchema) })
  restore(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(RecordIdParamsSchema)) params: RecordIdParams,
  ): Promise<Identity> {
    return this.identities.setStatus(user.id, params.id, 'active');
  }
}
