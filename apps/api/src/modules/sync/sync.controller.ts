import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  type SyncPullQuery,
  SyncPullQuerySchema,
  type SyncPullResponse,
  SyncPullResponseSchema,
} from '@habit/shared';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { SyncService } from './sync.service.js';

@ApiTags('Sync')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Get('pull')
  @ApiOperation({
    summary: 'Everything that changed (and was deleted) since the cursor; everything without one',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'The previous pull’s `cursor`' })
  @ApiOkResponse({ schema: zodToOpenApi(SyncPullResponseSchema) })
  pull(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(SyncPullQuerySchema)) query: SyncPullQuery,
  ): Promise<SyncPullResponse> {
    return this.sync.pull(user.id, query.cursor);
  }
}
