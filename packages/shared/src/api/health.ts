import { z } from 'zod';

/** `GET /api/v1/health`: liveness. The process is up. Does not touch the database. */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  version: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.iso.datetime(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

const IndicatorResultSchema = z.partialRecord(
  z.string(),
  z.looseObject({ status: z.enum(['up', 'down', 'degraded']) }),
);

/**
 * `GET /api/v1/ready`: readiness. The API can serve traffic, which means the database is
 * reachable. Same shape as @nestjs/terminus health checks. Returns HTTP 503 when not ready.
 */
export const ReadinessResponseSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error', 'shutting_down']),
  info: IndicatorResultSchema.optional(),
  error: IndicatorResultSchema.optional(),
  details: IndicatorResultSchema,
});

export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;
