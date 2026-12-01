import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
  ContractInputSchema,
  type ContractData,
  type ContractListResponse,
  ContractListResponseSchema,
  type HabitContract,
  type HabitContractParams,
  HabitContractParamsSchema,
  HabitContractSchema,
} from '@habit/shared';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { ContractsService } from './contracts.service.js';

@ApiTags('Contracts')
@ApiBearerAuth()
@Controller()
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get('contracts')
  @ApiOperation({ summary: 'All the user’s habit contracts' })
  @ApiOkResponse({ schema: zodToOpenApi(ContractListResponseSchema) })
  async list(@CurrentUser() user: AuthUser): Promise<ContractListResponse> {
    return { items: await this.contracts.list(user.id) };
  }

  @Get('habits/:habitId/contract')
  @ApiOperation({ summary: 'A habit’s contract' })
  @ApiOkResponse({ schema: zodToOpenApi(HabitContractSchema) })
  @ApiNotFoundResponse()
  get(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(HabitContractParamsSchema)) params: HabitContractParams,
  ): Promise<HabitContract> {
    return this.contracts.get(user.id, params.habitId);
  }

  @Put('habits/:habitId/contract')
  @ApiOperation({
    summary: 'Write or replace a habit’s contract (201 the first time, 200 after; idempotent)',
  })
  @ApiBody({ schema: zodToOpenApi(ContractInputSchema, 'input') })
  @ApiCreatedResponse({ schema: zodToOpenApi(HabitContractSchema) })
  @ApiOkResponse({ schema: zodToOpenApi(HabitContractSchema) })
  @ApiNotFoundResponse()
  async save(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(HabitContractParamsSchema)) params: HabitContractParams,
    @Body(new ZodValidationPipe(ContractInputSchema)) body: ContractData,
    @Res({ passthrough: true }) res: Response,
  ): Promise<HabitContract> {
    const { record, created } = await this.contracts.save(user.id, params.habitId, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return record;
  }

  @Delete('habits/:habitId/contract')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Tear up a habit’s contract' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  remove(
    @CurrentUser() user: AuthUser,
    @Param(new ZodValidationPipe(HabitContractParamsSchema)) params: HabitContractParams,
  ): Promise<void> {
    return this.contracts.remove(user.id, params.habitId);
  }
}
