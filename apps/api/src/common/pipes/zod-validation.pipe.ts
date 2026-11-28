import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import { ErrorCode, type ErrorDetail } from '@habit/shared';
import type { z } from 'zod';

/** Thrown when a request body, query or params object fails its Zod schema. */
export class ZodValidationException extends BadRequestException {
  constructor(readonly zodError: z.ZodError) {
    super({
      code: ErrorCode.ValidationFailed,
      message: zodError.issues[0]?.message ?? 'Request validation failed',
      details: toErrorDetails(zodError),
    });
  }
}

export function toErrorDetails(error: z.ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    issue: issue.message,
  }));
}

/**
 * Validates and parses input with a schema from @habit/shared, so the API and the web forms
 * enforce exactly the same rules. Returns the parsed value (defaults applied, unknown keys stripped).
 *
 * @example
 *   @Post()
 *   create(@Body(new ZodValidationPipe(CreateHabitSchema)) body: CreateHabitInput) { … }
 */
@Injectable()
export class ZodValidationPipe<TSchema extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<TSchema>
> {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown): z.output<TSchema> {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new ZodValidationException(result.error);
    return result.data;
  }
}
