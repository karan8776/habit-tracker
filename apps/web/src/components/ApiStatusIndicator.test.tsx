import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiStatusIndicator } from './ApiStatusIndicator';

const respond = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function renderIndicator() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiStatusIndicator />
    </QueryClientProvider>,
  );
}

describe('ApiStatusIndicator', () => {
  it('shows healthy when the API and database are ready', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => respond({ status: 'ok', details: { database: { status: 'up' } } })),
    );
    renderIndicator();
    expect(screen.getByRole('status')).toHaveTextContent('API: checking');
    expect(await screen.findByText('API: healthy')).toBeInTheDocument();
  });

  it('names the failing dependency when the API is degraded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        respond(
          {
            status: 'error',
            error: { database: { status: 'down' } },
            details: { database: { status: 'down' } },
          },
          503,
        ),
      ),
    );
    renderIndicator();
    expect(await screen.findByText('API: degraded')).toBeInTheDocument();
    expect(screen.getByText('(database unavailable)')).toBeInTheDocument();
  });

  it('offers a retry when the API cannot be reached', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementation(() => respond({ status: 'ok', details: {} }));
    vi.stubGlobal('fetch', fetchMock);

    renderIndicator();
    expect(await screen.findByText('API: unreachable')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('API: healthy')).toBeInTheDocument();
  });
});
