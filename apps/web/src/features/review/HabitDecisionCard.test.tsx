import type { HabitWeekStats, ReviewDecisionInput } from '@habit/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { testHabit } from '../../test/mock-designer-api';
import { HabitDecisionCard } from './HabitDecisionCard';

const stats: HabitWeekStats = {
  habitId: 'habit-1',
  habitName: 'Morning run',
  due: 5,
  done: 3,
  minimum: 1,
  skipped: 0,
  missed: 1,
  consistency: 0.8,
  recoveries: 1,
  slipUps: 1,
};

/** Controlled like the real wizard: the parent owns `value` and passes the latest one back. */
function Controlled({
  habit = testHabit({ id: stats.habitId }),
  onChange,
}: {
  habit?: ReturnType<typeof testHabit>;
  onChange?: (input: ReviewDecisionInput) => void;
}) {
  const [value, setValue] = useState<ReviewDecisionInput>();
  return (
    <HabitDecisionCard
      habit={habit}
      stats={stats}
      comparison={undefined}
      suggestion={undefined}
      weekStartsOn={1}
      value={value}
      onChange={(input) => {
        setValue(input);
        onChange?.(input);
      }}
    />
  );
}

describe('HabitDecisionCard', () => {
  it('defaults to keep, and shows the numbers once expanded', async () => {
    render(<Controlled />);
    expect(screen.getByRole('radio', { name: 'Keep' })).toBeChecked();
    expect(screen.queryByText('80%')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Show .* numbers/ }));
    expect(screen.getByText('80%')).toBeInTheDocument();
  });

  it('picking pause reports a plain decision with no note', async () => {
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Pause' }));
    expect(onChange).toHaveBeenCalledWith({
      habitId: stats.habitId,
      decision: 'pause',
      note: null,
    });
  });

  it('picking level up suggests a bigger target you can edit', async () => {
    const habit = testHabit({
      id: stats.habitId,
      measure: { type: 'count', target: 20, unit: 'push-ups' },
    });
    const onChange = vi.fn();
    render(<Controlled habit={habit} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Level up' }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        habitId: stats.habitId,
        decision: 'level-up',
        measure: { type: 'count', target: 22, unit: 'push-ups' },
      }),
    );
    expect(screen.getByText('22 push-ups')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    const target = within(dialog).getByLabelText('Target');
    await userEvent.clear(target);
    await userEvent.type(target, '25');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ measure: { type: 'count', target: 25, unit: 'push-ups' } }),
    );
    expect(screen.getByText('25 push-ups')).toBeInTheDocument();
  });

  it('picking redesign offers the four laws', async () => {
    const habit = testHabit({ id: stats.habitId, kind: 'build' });
    render(<Controlled habit={habit} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Redesign' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Satisfying' }));
    expect(screen.getByRole('radio', { name: 'Satisfying' })).toBeChecked();
  });

  it('shows a validation error from the shared rules', () => {
    render(
      <HabitDecisionCard
        habit={testHabit({ id: stats.habitId })}
        stats={stats}
        comparison={undefined}
        suggestion={undefined}
        weekStartsOn={1}
        value={{ habitId: stats.habitId, decision: 'keep', note: null }}
        error="Choose a smaller target, fewer days, or both"
        onChange={() => {}}
      />,
    );
    expect(screen.getByText('Choose a smaller target, fewer days, or both')).toBeInTheDocument();
  });
});
