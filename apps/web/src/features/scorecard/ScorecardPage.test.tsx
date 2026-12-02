import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { scorecardRoutes, testScorecardItem } from '../../test/mock-scorecard-api';
import { renderApp } from '../../test/render-app';

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

describe('Habits Scorecard', () => {
  afterEach(() => vi.restoreAllMocks());

  it('starts empty, and adds a rated behaviour', async () => {
    const backend = scorecardRoutes();
    const api = signedInApi(backend.routes);
    renderApp('/habits/scorecard');
    expect(await screen.findByText('Your scorecard is empty.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('What do you do?'), 'Drink a glass of water');
    await userEvent.click(screen.getByRole('radio', { name: '+ Good habit' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add to scorecard' }));

    const list = await screen.findByRole('region', { name: 'Your scorecard' });
    expect(within(list).getByText('Drink a glass of water')).toBeInTheDocument();
    expect(within(list).getByRole('status')).toHaveTextContent(
      '1 good · 0 bad · 0 neutral (100% good)',
    );
    expect(api.callsTo('PUT /scorecard/:id')[0]?.body).toMatchObject({
      behavior: 'Drink a glass of water',
      rating: 'positive',
    });
  });

  it('asks what the behaviour is before adding', async () => {
    signedInApi(scorecardRoutes().routes);
    renderApp('/habits/scorecard');
    await userEvent.click(await screen.findByRole('button', { name: 'Add to scorecard' }));
    expect(await screen.findByText('What do you do?', { selector: 'p' })).toBeInTheDocument();
  });

  it('re-rates and removes a behaviour', async () => {
    const backend = scorecardRoutes([testScorecardItem()]);
    const api = signedInApi(backend.routes);
    renderApp('/habits/scorecard');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Neutral (=) for Check my phone' }),
    );
    expect(
      await screen.findByRole('button', { name: 'Neutral (=) for Check my phone', pressed: true }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo('PATCH /scorecard/:id')[0]?.body).toEqual({ rating: 'neutral' }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Remove Check my phone' }));
    expect(await screen.findByText('Your scorecard is empty.')).toBeInTheDocument();
  });

  it('works offline: changes show at once and are sent in order once back online', async () => {
    const backend = scorecardRoutes([testScorecardItem()]);
    const api = signedInApi(backend.routes);
    renderApp('/habits/scorecard');
    await screen.findByRole('region', { name: 'Your scorecard' });
    setOnline(false);

    await userEvent.type(screen.getByLabelText('What do you do?'), 'Make coffee');
    await userEvent.click(screen.getByRole('button', { name: 'Add to scorecard' }));
    await userEvent.click(screen.getByRole('button', { name: 'Good habit (+) for Make coffee' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove Check my phone' }));

    const list = screen.getByRole('region', { name: 'Your scorecard' });
    expect(within(list).getByRole('status')).toHaveTextContent('1 good · 0 bad · 0 neutral');
    expect(
      await screen.findByRole('status', { name: 'Sync status: Offline · 3 changes waiting' }),
    ).toBeInTheDocument();
    expect(api.calls.filter((call) => call.path.startsWith('/scorecard/'))).toEqual([]);

    setOnline(true);
    await waitFor(() =>
      expect(
        api.calls.filter((call) => call.path.startsWith('/scorecard/')).map((call) => call.method),
      ).toEqual(['PUT', 'PATCH', 'DELETE']),
    );
    expect(backend.items.map(({ behavior, rating }) => [behavior, rating])).toEqual([
      ['Make coffee', 'positive'],
    ]);
  });

  it('lists the day in time order', async () => {
    signedInApi(
      scorecardRoutes([
        testScorecardItem({
          id: '3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a11',
          behavior: 'Lunch',
          timeOfDay: '12:30',
        }),
        testScorecardItem({
          id: '3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a12',
          behavior: 'Wake up',
          timeOfDay: '06:30',
        }),
      ]).routes,
    );
    renderApp('/habits/scorecard');
    const region = await screen.findByRole('region', { name: 'Your scorecard' });
    const items = within(region).getAllByRole('listitem');
    expect(items.map((li) => li.querySelector('p')?.textContent)).toEqual(['Wake up', 'Lunch']);
  });

  it('opens the Designer from a behaviour: a − to break, a + or = as an anchor (SC-6)', async () => {
    signedInApi(
      scorecardRoutes([
        testScorecardItem({ behavior: 'Check my phone', rating: 'negative' }),
        testScorecardItem({
          id: '3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a13',
          behavior: 'Make coffee',
          rating: 'positive',
        }),
      ]).routes,
    );
    renderApp('/habits/scorecard');
    expect(
      await screen.findByRole('link', { name: 'Design a habit to break it: Check my phone' }),
    ).toHaveAttribute('href', '/habits/new?kind=break&name=Check%20my%20phone');
    expect(
      screen.getByRole('link', { name: 'Design a habit after it: Make coffee' }),
    ).toHaveAttribute('href', '/habits/new?anchor=Make%20coffee');
  });

  it('is reachable from the Habits screen', async () => {
    signedInApi(scorecardRoutes().routes);
    renderApp('/habits');
    await userEvent.click(await screen.findByRole('link', { name: /Habits Scorecard/ }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Habits Scorecard' }),
    ).toBeInTheDocument();
  });
});
