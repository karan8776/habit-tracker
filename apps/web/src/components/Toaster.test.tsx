import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider } from './motion/MotionProvider';
import { useToast } from './toast-context';
import { ToastProvider } from './Toaster';

let shown = 0;

function ShowButton({ undo }: { undo?: () => void }) {
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() =>
        toast.show({
          message: `Toast ${++shown}`,
          ...(undo && { action: { label: 'Undo', onClick: undo } }),
        })
      }
    >
      Show
    </button>
  );
}

function renderToasts(undo?: () => void) {
  shown = 0;
  render(
    <MotionProvider>
      <ToastProvider>
        <ShowButton undo={undo} />
      </ToastProvider>
    </MotionProvider>,
  );
  return {
    show: () => fireEvent.click(screen.getByRole('button', { name: 'Show' })),
    region: () => screen.getByRole('region', { name: 'Notifications' }),
    messages: () =>
      within(screen.getByRole('region', { name: 'Notifications' }))
        .queryAllByRole('status')
        .map((toast) => toast.firstChild?.textContent),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Toasts', () => {
  it('stack with the newest on top, up to three', () => {
    const { show, messages } = renderToasts();
    show();
    show();
    expect(messages()).toEqual(['Toast 2', 'Toast 1']);
    show();
    show();
    // The oldest makes way.
    expect(messages()).toEqual(['Toast 4', 'Toast 3', 'Toast 2']);
  });

  it('go with × or after their action (Undo)', async () => {
    const undo = vi.fn();
    const { show, region, messages } = renderToasts(undo);
    show();
    show();
    await userEvent.click(within(region()).getAllByRole('button', { name: 'Dismiss' })[0]!);
    expect(messages()).toEqual(['Toast 1']);
    await userEvent.click(within(region()).getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledOnce();
    expect(messages()).toEqual([]);
  });

  it('go by themselves, but wait while touched, hovered or focused', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const { show, messages } = renderToasts();
    const wait = (ms: number) => {
      act(() => {
        vi.advanceTimersByTime(ms);
      });
    };

    show();
    const toast = screen.getByRole('status');
    // A finger on it (here, on its × before lifting).
    fireEvent.pointerDown(within(toast).getByRole('button', { name: 'Dismiss' }));
    wait(20_000);
    expect(messages()).toEqual(['Toast 1']);
    fireEvent.pointerUp(window);
    wait(5_900);
    expect(messages()).toEqual(['Toast 1']);

    // The mouse over it.
    fireEvent.pointerEnter(toast, { pointerType: 'mouse' });
    wait(20_000);
    expect(messages()).toEqual(['Toast 1']);
    fireEvent.pointerLeave(toast, { pointerType: 'mouse' });

    // Keyboard focus in it.
    act(() => {
      within(toast).getByRole('button', { name: 'Dismiss' }).focus();
    });
    wait(20_000);
    expect(messages()).toEqual(['Toast 1']);
    act(() => {
      within(toast).getByRole('button', { name: 'Dismiss' }).blur();
    });

    // The 6 seconds it shows for don't count the time it was held.
    wait(99);
    expect(messages()).toEqual(['Toast 1']);
    wait(1);
    expect(messages()).toEqual([]);
  });
});
