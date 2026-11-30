import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadState } from '../features/designer/LoadState';

describe('LoadState', () => {
  it('shows skeleton cards, not "Loading…" text, while data loads', () => {
    render(<LoadState rows={2} />);
    const status = screen.getByRole('status', { name: 'Loading' });
    expect(status).toBeInTheDocument();
    expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument();
    expect(
      status.querySelectorAll('[aria-hidden="true"].animate-pulse, .motion-safe\\:animate-pulse'),
    ).not.toHaveLength(0);
  });
});
