import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AnimatePresence } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ActionSheet } from './ActionSheet';
import { MotionProvider } from './motion/MotionProvider';
import { Sheet } from './Sheet';

/** A button that opens `sheet` (give it a key), the way screens do. */
function Opener({ sheet }: { sheet: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <MotionProvider>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <AnimatePresence>{open && sheet(() => setOpen(false))}</AnimatePresence>
    </MotionProvider>
  );
}

const open = () => userEvent.click(screen.getByRole('button', { name: 'Open' }));

describe('ActionSheet', () => {
  const actions = (onSelect = vi.fn()) => [
    { label: 'Done', detail: 'Run 2 km', current: true, onSelect },
    { label: 'Clear this day', detail: 'Removes the check-in.', destructive: true, onSelect },
    { label: 'Skip', onSelect },
  ];

  it('is a dialog named by its title, with each action and Cancel', async () => {
    const select = vi.fn();
    render(
      <Opener
        sheet={(close) => (
          <ActionSheet
            key="menu"
            title="Morning run"
            description="Today · Done"
            actions={actions(select)}
            onClose={close}
          />
        )}
      />,
    );
    await open();

    const sheet = screen.getByRole('dialog', { name: 'Morning run' });
    expect(sheet).toHaveAccessibleDescription('Today · Done');
    // An action is named by its label; its second line describes it.
    const done = within(sheet).getByRole('button', { name: 'Done' });
    expect(done).toHaveAccessibleDescription('Run 2 km');
    expect(done).toHaveAttribute('aria-current', 'true');
    // Focus starts on the first action.
    expect(done).toHaveFocus();

    // Destructive actions come last, in a group of their own.
    const [main, destructive] = within(sheet).getAllByRole('list');
    expect(
      within(main!)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['DoneCurrentRun 2 km', 'Skip']);
    expect(within(destructive!).getByRole('button')).toHaveAccessibleName('Clear this day');

    // Choosing an action runs it; closing is up to the screen.
    await userEvent.click(within(sheet).getByRole('button', { name: 'Skip' }));
    expect(select).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Cancel closes it and gives focus back; it leaves the accessibility tree at once', async () => {
    render(
      <Opener
        sheet={(close) => (
          <ActionSheet key="menu" title="Morning run" actions={actions()} onClose={close} />
        )}
      />,
    );
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Hidden from screen readers (and inert) while it slides away, then removed.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  });
});

describe('Sheet', () => {
  it('traps Tab, closes with Escape or ×, and gives focus back', async () => {
    render(
      <Opener
        sheet={(close) => (
          <Sheet key="note" title="Note" onClose={close}>
            <input aria-label="Note text" />
            <button type="button">Save</button>
          </Sheet>
        )}
      />,
    );
    await open();
    const sheet = screen.getByRole('dialog', { name: 'Note' });
    // The first thing in the sheet's body, not Close.
    expect(within(sheet).getByLabelText('Note text')).toHaveFocus();

    await userEvent.tab();
    expect(within(sheet).getByRole('button', { name: 'Save' })).toHaveFocus();
    await userEvent.tab();
    expect(within(sheet).getByRole('button', { name: 'Close' })).toHaveFocus();
    await userEvent.tab();
    expect(within(sheet).getByLabelText('Note text')).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();

    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a question that needs an answer has no ×, and Escape leaves it open', async () => {
    render(
      <Opener
        sheet={() => (
          <Sheet key="conflict" role="alertdialog" title="Updated on another device">
            <button type="button">Use the latest version</button>
          </Sheet>
        )}
      />,
    );
    await open();
    const dialog = screen.getByRole('alertdialog', { name: 'Updated on another device' });
    expect(within(dialog).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(dialog).toBeInTheDocument();
  });

  it('only the top sheet answers Escape', async () => {
    function Stacked() {
      const [second, setSecond] = useState(false);
      return (
        <Opener
          sheet={(close) => (
            <Sheet key="first" title="First" onClose={close}>
              <button type="button" onClick={() => setSecond(true)}>
                More
              </button>
              <AnimatePresence>
                {second && (
                  <Sheet key="second" title="Second" onClose={() => setSecond(false)}>
                    <button type="button">Inside</button>
                  </Sheet>
                )}
              </AnimatePresence>
            </Sheet>
          )}
        />
      );
    }
    render(<Stacked />);
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Second' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'First' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More' })).toHaveFocus();
  });

  it('opened from an action sheet that closes (⋯ → Add note), it gives focus back to ⋯', async () => {
    function Menu({ onClose }: { onClose: () => void }) {
      const [view, setView] = useState<'menu' | 'note'>('menu');
      return (
        <AnimatePresence propagate>
          {view === 'menu' ? (
            <ActionSheet
              key="menu"
              title="Morning run"
              actions={[{ label: 'Add note', onSelect: () => setView('note') }]}
              onClose={onClose}
            />
          ) : (
            <Sheet key="note" title="Morning run" onClose={onClose}>
              <input aria-label="Note" autoFocus />
            </Sheet>
          )}
        </AnimatePresence>
      );
    }
    render(<Opener sheet={(close) => <Menu key="menu" onClose={close} />} />);
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }));
    // The note's field keeps the focus it asked for.
    expect(screen.getByLabelText('Note')).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });
});
