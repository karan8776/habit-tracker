import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type EntryInput,
  EntryInputSchema,
  type EntryListQuery,
  EntryListQuerySchema,
  type EntryListResponse,
  EntryListResponseSchema,
  type EntryParams,
  EntryParamsSchema,
  type HabitEntry,
  HabitEntrySchema,
} from '@habit/shared';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { EntriesService } from './entries.service.js';

@ApiTags('Entries')
@ApiBearerAuth()
@Controller()
export class EntriesController {
  constructor(private readonly entries: EntriesService) {}

  @Get('entries')
  @ApiOperation({
    summary: 'Check-ins in a date range (inclusive; default: the last 90 days), oldest first',
  })
  @ApiOkResponse({ schema: zodToOpenApi(EntryListResponseSchema) })
  @ApiNotFoundResponse({ description: '`habitId` is not one of the user’s habits' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(EntryListQuerySchema)) query: EntryListQuery,
  ): Promise<EntryListResponse> {
    return { items: await this.entries.list(user.id, query) };
  }

  @Put('habits/:habitId/entries/:date')
  @ApiOperation({
    summary:
      'Check in: upsert the day’s entry as a whole (idempotent, the last write wins). For count and duration habits the value decides done or minimum',
  })
  @ApiBody({ schema: zodToOpenApi(EntryInputSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(HabitEntrySchema) })
  @ApiNotFoundResponse()
  @ApiConflictResponse({
    description: 'ARCHIVED: restore the habit first (`current` is the habit)',
  })
  put(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(EntryParamsSchema)) params: EntryParams,
    @Body(new ZodValidationPipe(EntryInputSchema)) body: EntryInput,
  ): Promise<HabitEntry> {
    return this.entries.put(user.id, params.habitId, params.date, body);
  }

  @Delete('habits/:habitId/entries/:date')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Undo: remove the day’s entry (idempotent)' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'ARCHIVED: restore the habit first' })
  remove(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(EntryParamsSchema)) params: EntryParams,
  ): Promise<void> {
    return this.entries.remove(user.id, params.habitId, params.date);
  }
}
