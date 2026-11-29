import { describe, expect, it } from 'vitest';
import { greeting, progressText, weekDayLabel } from './today-text';

describe('Today’s header text', () => {
  it('greets by the time of day (the sections’ boundaries), with the name when there is one', () => {
    expect(greeting(new Date(2026, 10, 10, 6, 30), 'Demo')).toBe('Good morning, Demo');
    expect(greeting(new Date(2026, 10, 10, 11, 59), 'Demo')).toBe('Good morning, Demo');
    expect(greeting(new Date(2026, 10, 10, 12, 0), ' Demo ')).toBe('Good afternoon, Demo');
    expect(greeting(new Date(2026, 10, 10, 17, 0), null)).toBe('Good evening');
    expect(greeting(new Date(2026, 10, 10, 23, 15), '')).toBe('Good evening');
  });

  it('says how the day is going, and when it’s all done', () => {
    expect(progressText({ completed: 0, due: 3 })).toBe('0 of 3 done today');
    expect(progressText({ completed: 2, due: 3 })).toBe('2 of 3 done today');
    expect(progressText({ completed: 3, due: 3 })).toBe('All 3 done today');
  });

  it('names each day of the week strip for screen readers', () => {
    const day = { date: '2026-11-09', future: false, completed: 2, due: 3 };
    expect(weekDayLabel(day, 'en')).toBe('Monday: 2 of 3 done');
    expect(weekDayLabel({ ...day, completed: 0, due: 0 }, 'en')).toBe('Monday: nothing due');
    expect(weekDayLabel({ ...day, future: true, completed: 0, due: 0 }, 'en')).toBe(
      'Monday: to come',
    );
  });
});
