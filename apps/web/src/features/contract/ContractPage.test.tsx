import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { contractRoutes, testContract } from '../../test/mock-contract-api';
import { designerRoutes, testHabit } from '../../test/mock-designer-api';
import { renderApp } from '../../test/render-app';

const habit = testHabit();

function setup(contracts = contractRoutes()) {
  const designer = designerRoutes({ identities: [], habits: [habit] });
  const api = signedInApi({ ...designer.routes, ...contracts.routes });
  return { api, contracts };
}

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

describe('Habit contract', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is written from the habit’s Design tab, then signed', async () => {
    const { api, contracts } = setup();
    renderApp(`/habits/${habit.id}#design`);
    await userEvent.click(await screen.findByRole('link', { name: 'Write a contract' }));

    await userEvent.type(await screen.findByLabelText('I commit to'), 'Run three times a week');
    await userEvent.type(screen.getByLabelText('If I break it'), 'Donate $20');
    await userEvent.type(screen.getByLabelText('Held to account by (optional)'), 'Sam');
    await userEvent.click(screen.getByRole('button', { name: 'Sign the contract' }));

    const sheet = await screen.findByRole('article', { name: 'The contract' });
    expect(within(sheet).getByText(/Run three times a week/)).toBeInTheDocument();
    expect(within(sheet).getByText(/Held to account by:/)).toBeInTheDocument();
    expect(within(sheet).getByText(/^Signed on /)).toBeInTheDocument();
    await waitFor(() => expect(contracts.items).toHaveLength(1));
    expect(api.callsTo('PUT /habits/:habitId/contract')[0]?.body).toMatchObject({
      commitment: 'Run three times a week',
      consequence: 'Donate $20',
      partnerName: 'Sam',
      signed: true,
    });
  });

  it('asks for both a commitment and a consequence before saving', async () => {
    const { api } = setup();
    renderApp(`/habits/${habit.id}/contract`);
    await userEvent.click(await screen.findByRole('button', { name: 'Sign the contract' }));
    expect(await screen.findByText('What do you commit to?')).toBeInTheDocument();
    expect(screen.getByText('What happens if you break it?')).toBeInTheDocument();
    expect(api.callsTo('PUT /habits/:habitId/contract')).toHaveLength(0);
  });

  it('keeps a draft unsigned until it is signed', async () => {
    const { api } = setup();
    renderApp(`/habits/${habit.id}/contract`);
    await userEvent.type(await screen.findByLabelText('I commit to'), 'Stretch daily');
    await userEvent.type(screen.getByLabelText('If I break it'), 'No coffee');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(
      await screen.findByText('Not signed yet: sign it to make it count.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo('PUT /habits/:habitId/contract')[0]?.body).toMatchObject({
        signed: false,
      }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Sign the contract' }));
    expect(await screen.findByText(/^Signed on /)).toBeInTheDocument();
  });

  it('shows an existing contract on the Design tab, and tears it up', async () => {
    const { contracts } = setup(
      contractRoutes([testContract({ habitId: habit.id, signedAt: '2026-11-20T09:00:00.000Z' })]),
    );
    renderApp(`/habits/${habit.id}#design`);
    expect(await screen.findByText(/Run three times a week · Signed/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Open the contract' }));

    expect(await screen.findByText('Signed on 2026-11-20')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Tear up the contract' }));
    expect(await screen.findByRole('link', { name: 'Write a contract' })).toBeInTheDocument();
    await waitFor(() => expect(contracts.items).toHaveLength(0));
  });

  it('is written and signed offline, and sent once back online', async () => {
    const { api, contracts } = setup();
    renderApp(`/habits/${habit.id}/contract`);
    await screen.findByLabelText('I commit to');
    setOnline(false);

    await userEvent.type(screen.getByLabelText('I commit to'), 'Run three times a week');
    await userEvent.type(screen.getByLabelText('If I break it'), 'Donate $20');
    await userEvent.click(screen.getByRole('button', { name: 'Sign the contract' }));

    const sheet = await screen.findByRole('article', { name: 'The contract' });
    expect(within(sheet).getByText(/^Signed on /)).toBeInTheDocument();
    expect(
      await screen.findByRole('status', { name: 'Sync status: Offline · 1 change waiting' }),
    ).toBeInTheDocument();
    expect(api.callsTo('PUT /habits/:habitId/contract')).toHaveLength(0);

    setOnline(true);
    await waitFor(() => expect(contracts.items).toHaveLength(1));
    expect(api.callsTo('PUT /habits/:habitId/contract')).toHaveLength(1);
    expect(contracts.items[0]).toMatchObject({ commitment: 'Run three times a week' });
  });

  it('copies the contract as text to share it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    setup(contractRoutes([testContract({ habitId: habit.id, partnerName: 'Sam' })]));
    renderApp(`/habits/${habit.id}/contract`);
    await userEvent.click(await screen.findByRole('button', { name: 'Copy text' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('I commit to: Run three times a week'),
    );
  });
});
