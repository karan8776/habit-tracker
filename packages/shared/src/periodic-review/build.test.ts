import { describe, expect, it } from 'vitest';
import { log, trackedHabit } from '../tracker/fixtures.test-utils.js';
import {
  alignmentOf,
  buildPeriodStats,
  completePeriodIssues,
  periodOf,
  periodRange,
  previousPeriod,
} from './build.js';
import {
  EMPTY_PERIOD_REFLECTION,
  PeriodParamsSchema,
  PeriodReflectionSchema,
  PeriodStatsSchema,
} from './schemas.js';

const ID = '0197c8a0-0000-7000-8000-000000000001';

describe('periods', () => {
  it('finds the key and range of a month and a year', () => {
    expect(periodOf('monthly', '2026-11-27')).toBe('2026-11');
    expect(periodOf('annual', '2026-11-27')).toBe('2026');
    expect(periodRange('monthly', '2026-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodRange('monthly', '2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodRange('annual', '2026')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  it('steps back a month (across a year) and a year', () => {
    expect(previousPeriod('monthly', '2026-11')).toBe('2026-10');
    expect(previousPeriod('monthly', '2026-01')).toBe('2025-12');
    expect(previousPeriod('annual', '2026')).toBe('2025');
  });

  it('validates the period against its kind', () => {
    expect(PeriodParamsSchema.safeParse({ kind: 'monthly', period: '2026-11' }).success).toBe(true);
    expect(PeriodParamsSchema.safeParse({ kind: 'monthly', period: '2026' }).success).toBe(false);
    expect(PeriodParamsSchema.safeParse({ kind: 'annual', period: '2026-11' }).success).toBe(false);
    expect(PeriodParamsSchema.safeParse({ kind: 'monthly', period: '2026-13' }).success).toBe(
      false,
    );
  });
});

describe('alignmentOf', () => {
  it('follows the thresholds', () => {
    expect(alignmentOf(null)).toBe('untested');
    expect(alignmentOf(0.8)).toBe('strong');
    expect(alignmentOf(0.79)).toBe('mixed');
    expect(alignmentOf(0.5)).toBe('mixed');
    expect(alignmentOf(0.49)).toBe('weak');
  });
});

describe('buildPeriodStats', () => {
  const linked = trackedHabit({ identityId: ID, startDate: '2026-10-01' });
  const loose = { ...trackedHabit({ startDate: '2026-10-01' }), id: ID.replace('1', '2') };
  const identities = [{ id: ID, statement: 'I am a runner' }];

  it('counts the whole month, last day included, and compares with the month before', () => {
    // October all done (31 days); November: 25 done then 5 missed → 25/30.
    const entries = [
      ...log('2026-10-01', 'd'.repeat(31)),
      ...log('2026-11-01', 'd'.repeat(25) + 'x'.repeat(5)),
    ];
    const stats = buildPeriodStats([linked], entries, [], [], identities, {
      today: '2026-12-01',
      kind: 'monthly',
      period: '2026-11',
    });
    expect(PeriodStatsSchema.parse(stats)).toEqual(stats);
    expect(stats.insights).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(stats.insights.overall).toMatchObject({ completed: 25, due: 30 });
    expect(stats.previousRate).toBe(1);
  });

  it('is in progress for the current month: today never counts', () => {
    const entries = log('2026-12-01', '');
    const stats = buildPeriodStats([linked], entries, [], [], identities, {
      today: '2026-12-03',
      kind: 'monthly',
      period: '2026-12',
    });
    expect(stats.insights.to).toBe('2026-12-03');
    expect(stats.insights.overall.due).toBe(2); // 1 and 2 December; the 3rd is today
  });

  it('reports each identity from its own habits only', () => {
    const entries = [
      ...log('2026-11-01', 'd'.repeat(24) + 'x'.repeat(6), linked.id),
      ...log('2026-11-01', 'x'.repeat(30), loose.id),
    ];
    const stats = buildPeriodStats([linked, loose], entries, [], [], identities, {
      today: '2026-12-01',
      kind: 'monthly',
      period: '2026-11',
    });
    expect(stats.identities).toEqual([
      expect.objectContaining({
        identityId: ID,
        statement: 'I am a runner',
        votes: 24,
        completed: 24,
        due: 30,
        rate: 0.8,
        alignment: 'strong',
      }),
    ]);
  });

  it('marks an identity with no habits as untested', () => {
    const stats = buildPeriodStats([], [], [], [], identities, {
      today: '2026-12-01',
      kind: 'annual',
      period: '2026',
    });
    expect(stats.identities[0]).toMatchObject({ votes: 0, rate: null, alignment: 'untested' });
  });
});

describe('reflection', () => {
  it('trims, dedupes values and defaults the rest', () => {
    const reflection = PeriodReflectionSchema.parse({
      wins: '  steady ',
      values: ['health', 'health', ' craft '],
    });
    expect(reflection).toMatchObject({
      wins: 'steady',
      values: ['health', 'craft'],
      integrity: [],
      rating: null,
    });
  });

  it('limits values and rating', () => {
    expect(
      PeriodReflectionSchema.safeParse({
        values: Array.from({ length: 8 }, (_, i) => `value ${i}`),
      }).success,
    ).toBe(false);
    expect(PeriodReflectionSchema.safeParse({ rating: 6 }).success).toBe(false);
  });

  it('needs a focus to complete', () => {
    expect(completePeriodIssues(EMPTY_PERIOD_REFLECTION)).toHaveLength(1);
    expect(completePeriodIssues({ ...EMPTY_PERIOD_REFLECTION, focus: 'Run more' })).toEqual([]);
  });
});
