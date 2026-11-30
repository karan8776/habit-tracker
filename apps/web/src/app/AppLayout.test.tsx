import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../test/mock-api';
import { designerRoutes, testHabit, testIdentity } from '../test/mock-designer-api';
import { renderApp } from '../test/render-app';

const runner = testIdentity();
const run = testHabit({ identityId: runner.id });

function setup(path: string) {
  signedInApi(designerRoutes({ identities: [runner], habits: [run] }).routes);
  return renderApp(path);
}

const mainNavs = () => screen.getAllByRole('navigation', { name: 'Main' });
const tabBar = () => mainNavs()[1]!; // the sidebar comes first, then the bottom tab bar
const nav = () => document.documentElement.dataset['nav'];

afterEach(() => {
  delete document.documentElement.dataset['nav'];
});

describe('the tab bar', () => {
  it('shows the tab a screen belongs to as active, also deeper in it', async () => {
    setup('/settings/devices');
    await screen.findByRole('heading', { level: 1, name: 'Devices' });
    for (const tabs of mainNavs()) {
      expect(within(tabs).getByRole('link', { name: 'Settings' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
  });

  it('counts an identity’s page as part of Habits', async () => {
    setup(`/identities/${runner.id}`);
    await screen.findByRole('heading', { level: 1, name: runner.statement });
    expect(within(tabBar()).getByRole('link', { name: 'Habits' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('scrolls back to the top when the active tab is tapped, without navigating', async () => {
    const { router } = setup('/');
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    const scrollTo = vi.spyOn(window, 'scrollTo');
    const before = router.state.location.key;

    await userEvent.click(within(tabBar()).getByRole('link', { name: 'Today' }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(router.state.location.key).toBe(before);
  });

  it('goes back to the tab’s first screen when tapped deeper in it', async () => {
    const { router } = setup('/settings/devices');
    await screen.findByRole('heading', { level: 1, name: 'Devices' });
    await userEvent.click(within(tabBar()).getByRole('link', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings');
  });

  it('brings each tab back where it was scrolled to', async () => {
    let scrollY = 0;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY);
    const scrollTo = vi.spyOn(window, 'scrollTo');
    setup('/settings');
    await screen.findByRole('heading', { level: 1, name: 'Settings' });

    scrollY = 640;
    await userEvent.click(within(tabBar()).getByRole('link', { name: 'Today' }));
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0); // a tab not visited yet starts at the top

    scrollY = 0;
    await userEvent.click(within(tabBar()).getByRole('link', { name: 'Settings' }));
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    expect(scrollTo).toHaveBeenLastCalledWith(0, 640);
  });
});

describe('focused flows', () => {
  it('hide the tab bar, close with ×, and keep their buttons in the action bar', async () => {
    setup('/habits/new');
    await screen.findByRole('heading', { level: 1, name: 'New habit' });
    // Only the sidebar (shown from md up) is left.
    expect(mainNavs()).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/habits');
    const next = await screen.findByRole('button', { name: 'Next' });
    expect(next.closest('[data-action-bar]')).not.toBe(null);
  });

  it('bring the tab bar back when they close', async () => {
    const { router } = setup(`/habits/${run.id}/edit`);
    await screen.findByRole('heading', { level: 1, name: `Edit “${run.name}”` });
    await userEvent.click(screen.getByRole('link', { name: 'Close' }));
    expect(await screen.findByRole('heading', { level: 1, name: run.name })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/habits/${run.id}`);
    expect(mainNavs()).toHaveLength(2);
  });

  it('keep an inline form’s buttons in the page outside a flow', async () => {
    setup(`/identities/${runner.id}`);
    await userEvent.click(
      await screen.findByRole('button', { name: `More options for ${runner.statement}` }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('button', { name: 'Save changes' }).closest('[data-action-bar]')).toBe(
      null,
    );
  });
});

describe('page transitions', () => {
  it('slide in the direction the user moves: deeper pushes, back pops, tabs crossfade', async () => {
    const { router } = setup('/');
    await screen.findByRole('heading', { level: 1, name: 'Today' });

    await act(() => router.navigate(`/habits/${run.id}`));
    await screen.findByRole('heading', { level: 1, name: run.name });
    expect(nav()).toBe('push');

    await act(() => router.navigate(`/habits/${run.id}/edit`));
    await screen.findByRole('heading', { level: 1, name: `Edit “${run.name}”` });
    expect(nav()).toBe('push');

    await act(() => router.navigate(-1));
    await screen.findByRole('heading', { level: 1, name: run.name });
    expect(nav()).toBe('pop');

    await userEvent.click(screen.getByRole('link', { name: 'Back to Habits' }));
    await screen.findByRole('heading', { level: 1, name: 'Habits' });
    expect(nav()).toBe('pop');

    await userEvent.click(within(tabBar()).getByRole('link', { name: 'Settings' }));
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    expect(nav()).toBe('tab');
  });
});

describe('the screen header', () => {
  class FakeIntersectionObserver {
    static all: FakeIntersectionObserver[] = [];
    readonly targets: Element[] = [];
    constructor(readonly callback: IntersectionObserverCallback) {
      FakeIntersectionObserver.all.push(this);
    }
    observe(target: Element) {
      this.targets.push(target);
    }
    disconnect() {}
    /**
     * The browser reporting that `target` is (or isn't) in view, with its top at `top`. Several
     * states in one call are delivered together, oldest first, as browsers do.
     */
    static report(target: Element, ...states: [isIntersecting: boolean, top: number][]) {
      const observer = this.all.findLast((item) => item.targets.includes(target))!;
      const entries = states.map(([isIntersecting, top]) => ({
        target,
        isIntersecting,
        boundingClientRect: { top },
      }));
      act(() =>
        observer.callback(entries as unknown as IntersectionObserverEntry[], observer as never),
      );
    }
  }

  it('gets a background once content scrolls under it, and a small title once the large one is gone', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    setup('/');
    const title = await screen.findByRole('heading', { level: 1, name: 'Today' });
    const status = await screen.findByRole('status', { name: 'Sync status: Synced' });
    const bar = status.closest<HTMLElement>('[class*="sticky"]')!;
    const line = bar.previousElementSibling!;
    await waitFor(() => expect(FakeIntersectionObserver.all.length).toBeGreaterThan(0));
    expect(within(status).getByText('Synced')).toBeInTheDocument();

    FakeIntersectionObserver.report(line, [false, -12]);
    expect(bar).toHaveAttribute('data-scrolled');
    expect(bar).not.toHaveAttribute('data-collapsed');

    FakeIntersectionObserver.report(title, [false, -30]);
    expect(bar).toHaveAttribute('data-collapsed');
    // Only the icon now; screen readers still hear the full status.
    expect(within(status).queryByText('Synced')).not.toBeInTheDocument();
    expect(status).toHaveAccessibleName('Sync status: Synced');

    FakeIntersectionObserver.report(line, [true, 0]);
    FakeIntersectionObserver.report(title, [true, 60]);
    expect(bar).not.toHaveAttribute('data-scrolled');
    expect(bar).not.toHaveAttribute('data-collapsed');
  });

  it('opens collapsed when the screen comes back scrolled (the latest of several reports wins)', async () => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    setup('/');
    const title = await screen.findByRole('heading', { level: 1, name: 'Today' });
    const status = await screen.findByRole('status', { name: 'Sync status: Synced' });
    const bar = status.closest<HTMLElement>('[class*="sticky"]')!;
    await waitFor(() => expect(FakeIntersectionObserver.all.length).toBeGreaterThan(0));

    // The first look at the top of the page, then the restored scroll position, in one callback.
    FakeIntersectionObserver.report(bar.previousElementSibling!, [true, 0], [false, -400]);
    FakeIntersectionObserver.report(title, [true, 49], [false, -351]);
    expect(bar).toHaveAttribute('data-scrolled');
    expect(bar).toHaveAttribute('data-collapsed');
  });

  it('has a back button to the screen it belongs to', async () => {
    setup('/settings/devices');
    expect(await screen.findByRole('link', { name: 'Back to Settings' })).toHaveAttribute(
      'href',
      '/settings',
    );
  });
});
