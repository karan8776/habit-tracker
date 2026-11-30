import { describe, expect, it } from 'vitest';
import { testHabit, testIdentity } from '../../test/mock-designer-api';
import {
  consistencyLabel,
  groupByIdentity,
  moveId,
  percentText,
  recentDaysLabel,
  votesText,
} from './habit-list';

describe('groupByIdentity', () => {
  const reader = testIdentity({ id: 'b0000000-0000-4000-8000-000000000001', statement: 'Reader' });
  const old = testIdentity({
    id: 'b0000000-0000-4000-8000-000000000002',
    statement: 'Old',
    status: 'archived',
  });
  const read = testHabit({ id: 'a0000000-0000-4000-8000-000000000001', identityId: reader.id });
  const loose = testHabit({ id: 'a0000000-0000-4000-8000-000000000002', identityId: null });
  const paused = testHabit({
    id: 'a0000000-0000-4000-8000-000000000003',
    identityId: old.id,
    status: 'paused',
  });

  it('puts habits under their identity, loose ones last', () => {
    const groups = groupByIdentity([read, loose, paused], [old, reader], 'active');
    expect(groups.map((group) => [group.identity?.statement, group.habits.length])).toEqual([
      ['Reader', 1],
      [undefined, 1],
    ]);
  });

  it('shows an archived identity only with habits in the filter', () => {
    const groups = groupByIdentity([read, loose, paused], [old, reader], 'paused');
    expect(groups.map((group) => group.identity?.statement)).toEqual(['Old']);
  });
});

describe('moveId', () => {
  it('moves an id one place up or down', () => {
    expect(moveId(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveId(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
  });

  it('can’t go past either end, or move an id that isn’t there', () => {
    expect(moveId(['a', 'b'], 'a', -1)).toBeUndefined();
    expect(moveId(['a', 'b'], 'b', 1)).toBeUndefined();
    expect(moveId(['a', 'b'], 'z', 1)).toBeUndefined();
  });
});

describe('what the list says', () => {
  it('counts votes', () => {
    expect(votesText(0)).toBe('0 votes');
    expect(votesText(1)).toBe('1 vote');
    expect(votesText(84)).toBe('84 votes');
  });

  it('rounds consistency, with a dash before anything was due', () => {
    expect(percentText(0.857)).toBe('86%');
    expect(percentText(null)).toBe('–');
    expect(consistencyLabel(0.5, 30)).toBe('50% consistency, last 30 days');
    expect(consistencyLabel(null, 30)).toBe('No consistency yet: nothing was due');
  });

  it('reads the last 7 days out, today by name', () => {
    const days = [
      { date: '2026-11-11', status: 'done' },
      { date: '2026-11-12', status: 'missed' },
      { date: '2026-11-13', status: 'pending' },
    ] as const;
    expect(recentDaysLabel('build', days, '2026-11-13', 'en')).toBe(
      'Last 3 days: Wednesday done, Thursday missed, today not logged yet',
    );
    expect(recentDaysLabel('break', days, '2026-11-13', 'en')).toBe(
      'Last 3 days: Wednesday clean, Thursday slipped, today not logged yet',
    );
  });
});
