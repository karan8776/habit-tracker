import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.js';
import { ZodValidationException } from '../pipes/zod-validation.pipe.js';
import { toErrorResponse } from './error-response.js';

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('db error', { code, clientVersion: 'test' });

describe('toErrorResponse', () => {
  it('maps HTTP exceptions to a code from their status', () => {
    expect(toErrorResponse(new NotFoundException('Cannot GET /nope'))).toEqual({
      status: 404,
      body: { error: { code: 'NOT_FOUND', message: 'Cannot GET /nope' } },
    });
    expect(toErrorResponse(new UnauthorizedException()).body.error.code).toBe('UNAUTHENTICATED');
    expect(toErrorResponse(new ServiceUnavailableException()).body.error.code).toBe(
      'SERVICE_UNAVAILABLE',
    );
  });

  it('keeps a specific code and details passed by a service', () => {
    const response = toErrorResponse(
      new ConflictException({ code: 'VERSION_CONFLICT', message: 'Updated on another device' }),
    );
    expect(response).toEqual({
      status: 409,
      body: { error: { code: 'VERSION_CONFLICT', message: 'Updated on another device' } },
    });
  });

  it('passes the current record of a 409 through, so the client can resolve the conflict', () => {
    const current = { id: 'h1', version: 2 };
    expect(
      toErrorResponse(
        new ConflictException({ code: 'VERSION_CONFLICT', message: 'Changed elsewhere', current }),
      ).body.error,
    ).toEqual({ code: 'VERSION_CONFLICT', message: 'Changed elsewhere', current });
    // Only conflicts carry it.
    expect(
      toErrorResponse(new BadRequestException({ message: 'Bad', current })).body.error,
    ).not.toHaveProperty('current');
  });

  it('includes field details for validation errors', () => {
    const schema = z.object({ name: z.string().min(1, 'Name is required') });
    const zodError = schema.safeParse({ name: '' }).error!;
    expect(toErrorResponse(new ZodValidationException(zodError))).toEqual({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Name is required',
          details: [{ path: 'name', issue: 'Name is required' }],
        },
      },
    });
  });

  it('joins Nest-style message arrays', () => {
    const response = toErrorResponse(new BadRequestException(['a is wrong', 'b is wrong']));
    expect(response.body.error.message).toBe('a is wrong; b is wrong');
  });

  it('maps known Prisma errors', () => {
    expect(toErrorResponse(prismaError('P2002'))).toMatchObject({
      status: 409,
      body: { error: { code: 'ALREADY_EXISTS' } },
    });
    expect(toErrorResponse(prismaError('P2025'))).toMatchObject({
      status: 404,
      body: { error: { code: 'NOT_FOUND' } },
    });
  });

  it('hides internals of unexpected errors', () => {
    for (const error of [new Error('password=hunter2'), prismaError('P1001'), 'boom', undefined]) {
      expect(toErrorResponse(error)).toEqual({
        status: 500,
        body: { error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } },
      });
    }
  });
});
