import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { assertPlausibleToday } from './errors.js';

describe('assertPlausibleToday', () => {
  const now = new Date('2026-11-29T12:00:00.000Z');

  it('accepts today anywhere on Earth, and past days (changes queued offline)', () => {
    expect(() => assertPlausibleToday('2026-11-30', now)).not.toThrow(); // UTC+14
    expect(() => assertPlausibleToday('2026-11-28', now)).not.toThrow(); // UTC-12
    expect(() => assertPlausibleToday('2026-10-01', now)).not.toThrow();
  });

  it('refuses a day that hasn’t started anywhere yet', () => {
    expect(() => assertPlausibleToday('2026-12-01', now)).toThrow(BadRequestException);
  });
});
