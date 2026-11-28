import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Converts a shared Zod schema to an OpenAPI schema for Swagger decorators, so the API docs
 * are generated from the same schemas that validate requests.
 *
 * @example @ApiOkResponse({ schema: zodToOpenApi(HealthResponseSchema) })
 */
export function zodToOpenApi(schema: z.ZodType): SchemaObject {
  return z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'output' }) as SchemaObject;
}
