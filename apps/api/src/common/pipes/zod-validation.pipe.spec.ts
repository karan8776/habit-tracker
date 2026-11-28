import { LocalDateSchema } from '@habit/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ZodValidationException, ZodValidationPipe } from './zod-validation.pipe.js';

const CheckInSchema = z.object({
  date: LocalDateSchema,
  status: z.enum(['done', 'minimum', 'skipped', 'missed']),
  note: z.string().max(500).optional(),
});

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(CheckInSchema);

  it('returns the parsed value and strips unknown keys', () => {
    expect(pipe.transform({ date: '2026-11-28', status: 'done', extra: true })).toEqual({
      date: '2026-11-28',
      status: 'done',
    });
  });

  it('throws a 400 with one detail per invalid field', () => {
    let thrown: unknown;
    try {
      pipe.transform({ date: '2026-02-30', status: 'nope' });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ZodValidationException);
    const exception = thrown as ZodValidationException;
    expect(exception.getStatus()).toBe(400);
    expect(exception.getResponse()).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: [
        { path: 'date', issue: expect.stringContaining('YYYY-MM-DD') as string },
        { path: 'status', issue: expect.any(String) as string },
      ],
    });
  });

  it('reports nested paths with dots', () => {
    const nested = new ZodValidationPipe(
      z.object({ design: z.object({ easy: z.object({ twoMinuteVersion: z.string() }) }) }),
    );
    try {
      nested.transform({ design: { easy: {} } });
      expect.unreachable();
    } catch (error) {
      expect((error as ZodValidationException).getResponse()).toMatchObject({
        details: [{ path: 'design.easy.twoMinuteVersion' }],
      });
    }
  });
});
