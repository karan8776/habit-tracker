import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  type ExportFile,
  ExportFileSchema,
  IMPORT_MODES,
  type ImportQuery,
  ImportQuerySchema,
  type ImportResult,
  ImportResultSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { IMPORT_BODY_LIMIT } from '../../app.setup.js';
import { ExportService } from './export.service.js';

@ApiTags('Data')
@ApiBearerAuth()
@Controller()
export class ExportController {
  constructor(private readonly data: ExportService) {}

  @Get('export')
  @ApiOperation({ summary: 'All of the user’s data as one JSON file' })
  @ApiOkResponse({ schema: zodToOpenApi(ExportFileSchema) })
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ExportFile> {
    const file = await this.data.exportFile(user.id);
    const day = file.exportedAt.slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="habit-tracker-${day}.json"`);
    return file;
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: `Restore an export in one transaction. merge (default): add what’s missing. replace: delete the account’s identities, habits and check-ins first. Up to ${IMPORT_BODY_LIMIT}`,
  })
  @ApiQuery({ name: 'mode', enum: IMPORT_MODES, required: false })
  @ApiBody({ schema: zodToOpenApi(ExportFileSchema, 'input') })
  @ApiOkResponse({ schema: zodToOpenApi(ImportResultSchema) })
  @ApiBadRequestResponse({ description: 'The file is invalid; `details` lists every issue' })
  @ApiPayloadTooLargeResponse({ description: `Larger than ${IMPORT_BODY_LIMIT}` })
  importFile(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(ImportQuerySchema)) query: ImportQuery,
    @Body(new ZodValidationPipe(ExportFileSchema)) body: ExportFile,
  ): Promise<ImportResult> {
    return this.data.importFile(user.id, body, query.mode);
  }
}
