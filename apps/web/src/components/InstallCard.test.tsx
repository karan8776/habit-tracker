import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MotionProvider } from './motion/MotionProvider';

async function renderCard() {
  // The install state is module-level (it listens from the moment the app starts).
  vi.resetModules();
  const { InstallCard } = await import('./InstallCard');
  return render(
    <MotionProvider>
      <InstallCard />
    </MotionProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('InstallCard', () => {
  it('shows nothing where the browser can’t install the app', async () => {
    const { container } = await renderCard();
    expect(container).toBeEmptyDOMElement();
  });

  it('on an iPhone opens a how-to with the Add to Home Screen steps', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)',
    );
    await renderCard();
    await userEvent.click(screen.getByRole('button', { name: /Install the app/ }));
    expect(await screen.findByRole('dialog', { name: /Add Habit Tracker/ })).toHaveTextContent(
      'Add to Home Screen',
    );
  });

  it('on Android uses the browser’s install prompt, once', async () => {
    await renderCard();
    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    act(() => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);

    await userEvent.click(await screen.findByRole('button', { name: /Install the app/ }));
    expect(prompt).toHaveBeenCalledOnce();
    // Installed: the card goes away.
    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: /Install the app/ })).toBeNull(),
    );
  });
});
