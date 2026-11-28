import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Converts a shared Zod schema to an OpenAPI schema for Swagger decorators, so the API docs
 * are generated from the same schemas that validate requests.
 * Use `io: 'input'` for request bodies (what the client sends) and the default `'output'` for responses.
 *
 * @example @ApiOkResponse({ schema: zodToOpenApi(HealthResponseSchema) })
 * @example @ApiBody({ schema: zodToOpenApi(LoginRequestSchema, 'input') })
 */
export function zodToOpenApi(schema: z.ZodType, io: 'input' | 'output' = 'output'): SchemaObject {
  return z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io,
    unrepresentable: 'any',
  }) as SchemaObject;
}
