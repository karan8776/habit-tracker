import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from './routes';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('app shell', () => {
  beforeEach(() => {
    // The Settings page checks the API; keep tests offline and deterministic.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ status: 'ok', details: {} })))),
    );
  });

  it('opens on Today with the four main tabs', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();

    // Rendered twice: bottom tab bar (phones) and sidebar (larger screens).
    const navs = screen.getAllByRole('navigation', { name: 'Main' });
    expect(navs).toHaveLength(2);
    for (const nav of navs) {
      const links = within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent);
      expect(links).toEqual(['Today', 'Habits', 'Review', 'Settings']);
    }
  });

  it('marks only the current tab as active', () => {
    renderAt('/review');
    const [firstNav] = screen.getAllByRole('navigation', { name: 'Main' });
    expect(within(firstNav!).getByRole('link', { name: 'Review' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(firstNav!).getByRole('link', { name: 'Today' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('navigates between tabs', async () => {
    const router = renderAt('/');
    const [firstNav] = screen.getAllByRole('navigation', { name: 'Main' });

    await userEvent.click(within(firstNav!).getByRole('link', { name: 'Habits' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Habits' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/habits');

    await userEvent.click(within(firstNav!).getByRole('link', { name: 'Settings' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(await screen.findByText('API: healthy')).toBeInTheDocument();
  });

  it('shows a not-found page for unknown addresses', () => {
    renderAt('/nowhere');
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Today' })).toHaveAttribute('href', '/');
  });
});
