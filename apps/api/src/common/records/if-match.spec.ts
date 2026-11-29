import { BadRequestException, HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parseIfMatch } from './if-match.js';

describe('parseIfMatch', () => {
  it.each([
    ['3', 3],
    ['"3"', 3],
    ['W/"12"', 12],
    [' 7 ', 7],
    [['4', '5'], 4],
  ])('reads %j as version %i', (header, version) => {
    expect(parseIfMatch(header)).toBe(version);
  });

  it('answers 428 PRECONDITION_REQUIRED when it is missing', () => {
    for (const header of [undefined, '', '  ']) {
      const error = (() => {
        try {
          parseIfMatch(header);
        } catch (caught) {
          return caught;
        }
      })();
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(428);
      expect((error as HttpException).getResponse()).toMatchObject({
        code: 'PRECONDITION_REQUIRED',
      });
    }
  });

  it.each(['abc', '0', '-1', '1.5', '*', '"3', '12345678901'])('rejects %j', (header) => {
    expect(() => parseIfMatch(header)).toThrow(BadRequestException);
  });
});
