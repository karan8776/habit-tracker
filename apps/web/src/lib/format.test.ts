import { describe, expect, it } from 'vitest';
import { formatTimeAgo, weekdayNames } from './format';

describe('formatTimeAgo', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  it.each([
    ['2026-11-28T11:59:30Z', 'just now'],
    ['2026-11-28T11:55:00Z', '5 minutes ago'],
    ['2026-11-28T10:00:00Z', '2 hours ago'],
    ['2026-11-27T11:00:00Z', 'yesterday'],
    ['2026-11-14T12:00:00Z', '2 weeks ago'],
    ['2025-11-01T12:00:00Z', 'last year'],
  ])('%s → %s', (iso, expected) => {
    expect(formatTimeAgo(iso, now, 'en')).toBe(expected);
  });
});

describe('weekdayNames', () => {
  it('starts on Sunday like the API', () => {
    expect(weekdayNames('en')).toEqual([
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ]);
  });
});
