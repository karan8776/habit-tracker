import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type Insights,
  type InsightsQuery,
  InsightsQuerySchema,
  InsightsSchema,
} from '@habit/shared';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { InsightsService } from './insights.service.js';

@ApiTags('Insights')
@ApiBearerAuth()
@Controller('insights')
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get()
  @ApiOperation({
    summary: 'Trends, best and worst weekdays, full vs minimum and plan effectiveness',
  })
  @ApiOkResponse({ schema: zodToOpenApi(InsightsSchema) })
  get(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(InsightsQuerySchema)) query: InsightsQuery,
  ): Promise<Insights> {
    return this.insights.get(user.id, query);
  }
}
