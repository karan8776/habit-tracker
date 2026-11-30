import { screen, within } from '@testing-library/react';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { StepFlow } from './StepFlow';

const STEPS = [
  { id: 'one', title: 'First' },
  { id: 'two', title: 'Second' },
  { id: 'three', title: 'Third' },
] as const;

type Id = (typeof STEPS)[number]['id'];

/** A three-step flow that moves on with Next (or Enter) and back with Back. */
function Flow({ onCancel, jump = false }: { onCancel?: () => void; jump?: boolean }) {
  const [index, setIndex] = useState(0);
  const [reached, setReached] = useState(0);
  const go = (to: number) => {
    setIndex(to);
    setReached((value) => Math.max(value, to));
  };
  return (
    <StepFlow<Id>
      label="Test steps"
      steps={STEPS}
      step={STEPS[index]!.id}
      reached={reached}
      onSelectStep={jump ? (id) => go(STEPS.findIndex((s) => s.id === id)) : undefined}
      description={`About step ${index + 1}`}
      onNext={() => go(Math.min(index + 1, STEPS.length - 1))}
      nextLabel={index === STEPS.length - 1 ? 'Finish' : 'Next'}
      onBack={() => go(index - 1)}
      onCancel={onCancel}
    >
      <label>
        Answer {index + 1}
        <input />
      </label>
    </StepFlow>
  );
}

describe('StepFlow', () => {
  it('moves forward and back; the new step’s heading takes focus, the old one is gone', async () => {
    render(<Flow />);
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'First' })).not.toHaveFocus();
    expect(screen.getByText('About step 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Second' })).toHaveFocus();
    expect(screen.queryByRole('heading', { name: 'First' })).not.toBeInTheDocument();
    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();

    // Enter in a field moves on too (it's the form's submit).
    await userEvent.type(screen.getByLabelText('Answer 2'), 'yes{Enter}');
    expect(screen.getByRole('heading', { level: 2, name: 'Third' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Second' })).toHaveFocus();
  });

  it('on the first step, the left button can cancel the flow', async () => {
    const onCancel = vi.fn();
    render(<Flow onCancel={onCancel} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();
  });

  it('without onSelectStep the progress is only a picture; with it, reached steps are buttons', async () => {
    const { unmount } = render(<Flow />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    unmount();

    render(<Flow jump />);
    const steps = screen.getByRole('navigation', { name: 'Test steps' });
    const [first, second, third] = within(steps).getAllByRole('button');
    expect(first).toHaveAccessibleName('1. First');
    expect(first).toHaveAttribute('aria-current', 'step');
    expect(second).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(third).toHaveAttribute('aria-current', 'step');
    await userEvent.click(first!);
    expect(screen.getByRole('heading', { level: 2, name: 'First' })).toHaveFocus();
    // Steps already reached stay reachable.
    expect(third).toBeEnabled();
  });
});
