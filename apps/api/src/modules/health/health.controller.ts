import { Controller, Get, HttpStatus, Res, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthCheckService, PrismaHealthIndicator } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import {
  type HealthResponse,
  HealthResponseSchema,
  type ReadinessResponse,
  ReadinessResponseSchema,
} from '@habit/shared';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { zodToOpenApi } from '../../common/openapi/zod-openapi.js';
import type { Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const DATABASE_PING_TIMEOUT_MS = 1500;

@ApiTags('System')
@Public()
// Platform probes call these every few seconds: never rate-limit them.
@SkipThrottle({ default: true, auth: true })
@Controller()
export class HealthController {
  constructor(
    private readonly healthCheck: HealthCheckService,
    private readonly prismaHealth: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('health')
  @ApiOperation({ summary: 'Liveness: the API process is running (does not check the database)' })
  @ApiOkResponse({ schema: zodToOpenApi(HealthResponseSchema) })
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      service: 'habit-tracker-api',
      version: this.config.get('APP_VERSION', { infer: true }),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness: the API can serve traffic (database reachable)' })
  @ApiOkResponse({ schema: zodToOpenApi(ReadinessResponseSchema) })
  @ApiServiceUnavailableResponse({ schema: zodToOpenApi(ReadinessResponseSchema) })
  async getReadiness(@Res({ passthrough: true }) res: Response): Promise<ReadinessResponse> {
    try {
      return await this.healthCheck.check([
        () =>
          this.prismaHealth
            .pingCheck('database', this.prisma)
            .withTimeout(DATABASE_PING_TIMEOUT_MS),
      ]);
    } catch (error) {
      // Keep the health-check body (which check failed) instead of the generic error format,
      // so load balancers and the web app can see what is down.
      if (error instanceof ServiceUnavailableException) {
        res.status(HttpStatus.SERVICE_UNAVAILABLE);
        return error.getResponse() as ReadinessResponse;
      }
      throw error;
    }
  }
}
