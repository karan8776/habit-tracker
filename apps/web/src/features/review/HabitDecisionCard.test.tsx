import type {
  GoldilocksSuggestionResponse,
  HabitWeekStats,
  ReviewDecisionInput,
} from '@habit/shared';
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
  suggestion,
  initial,
}: {
  habit?: ReturnType<typeof testHabit>;
  onChange?: (input: ReviewDecisionInput) => void;
  suggestion?: GoldilocksSuggestionResponse;
  initial?: ReviewDecisionInput;
}) {
  const [value, setValue] = useState<ReviewDecisionInput | undefined>(initial);
  return (
    <HabitDecisionCard
      habit={habit}
      stats={stats}
      comparison={undefined}
      suggestion={suggestion}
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

  describe('how it felt', () => {
    const keep: ReviewDecisionInput = { habitId: stats.habitId, decision: 'keep', note: null };
    const redesignSuggestion: GoldilocksSuggestionResponse = {
      habitId: stats.habitId,
      decision: 'redesign',
      lawToFix: 'attractive',
      reason: 'It’s felt like a chore two weeks running.',
    };

    it('asks how it felt with three chips, none chosen to begin with', () => {
      render(<Controlled />);
      const group = screen.getByRole('group', { name: 'How did it feel?' });
      for (const name of ['A chore', 'OK', 'Enjoyable']) {
        expect(within(group).getByRole('radio', { name })).not.toBeChecked();
      }
      expect(screen.queryByRole('button', { name: 'Clear answer' })).not.toBeInTheDocument();
    });

    it('reports the answer with the decision, and can clear it again', async () => {
      const onChange = vi.fn();
      render(<Controlled onChange={onChange} />);
      await userEvent.click(screen.getByRole('radio', { name: 'A chore' }));
      expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ enjoyment: 'chore' }));

      await userEvent.click(screen.getByRole('button', { name: 'Clear answer' }));
      const cleared = onChange.mock.lastCall?.[0] as ReviewDecisionInput;
      expect(cleared.enjoyment ?? null).toBeNull();
      expect(screen.getByRole('radio', { name: 'A chore' })).not.toBeChecked();
    });

    it('keeps the answer when the decision, the note or the level change', async () => {
      const habit = testHabit({
        id: stats.habitId,
        measure: { type: 'count', target: 20, unit: 'push-ups' },
      });
      const onChange = vi.fn();
      render(<Controlled habit={habit} onChange={onChange} />);
      await userEvent.click(screen.getByRole('radio', { name: 'Enjoyable' }));

      await userEvent.click(screen.getByRole('radio', { name: 'Level up' }));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ enjoyment: 'enjoyable' }),
      );

      await userEvent.type(screen.getByRole('textbox', { name: /Note/ }), 'x');
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ enjoyment: 'enjoyable' }),
      );

      await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
      const dialog = screen.getByRole('dialog');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ decision: 'level-up', enjoyment: 'enjoyable' }),
      );
      expect(screen.getByRole('radio', { name: 'Enjoyable' })).toBeChecked();
    });

    it('shows a resumed draft’s answer', () => {
      render(<Controlled initial={{ ...keep, enjoyment: 'ok' }} />);
      expect(screen.getByRole('radio', { name: 'OK' })).toBeChecked();
    });

    it('offers a redesign suggestion as a button, without switching the decision itself', async () => {
      const onChange = vi.fn();
      render(<Controlled initial={keep} suggestion={redesignSuggestion} onChange={onChange} />);
      expect(screen.getByText(/Suggested: Redesign · Attractive/)).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Keep' })).toBeChecked();
      expect(onChange).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole('button', { name: 'Use suggestion' }));
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ decision: 'redesign', lawToFix: 'attractive' }),
      );
      expect(screen.getByRole('radio', { name: 'Redesign' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'Attractive' })).toBeChecked();
      expect(screen.queryByRole('button', { name: 'Use suggestion' })).not.toBeInTheDocument();
    });

    it('shows no Use suggestion button when the decision already matches', () => {
      render(
        <Controlled
          initial={keep}
          suggestion={{ habitId: stats.habitId, decision: 'keep', reason: 'Steady.' }}
        />,
      );
      expect(screen.queryByRole('button', { name: 'Use suggestion' })).not.toBeInTheDocument();
    });

    it('shows the extra line under a level-up that felt dull', () => {
      render(
        <Controlled
          suggestion={{
            habitId: stats.habitId,
            decision: 'level-up',
            reason: 'Almost every time.',
            note: 'Too easy can feel dull: a bit more challenge keeps it interesting.',
          }}
        />,
      );
      expect(screen.getByText(/Too easy can feel dull/)).toBeInTheDocument();
    });
  });
});
