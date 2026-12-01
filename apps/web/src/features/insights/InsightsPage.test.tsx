import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { insightsRoutes, testInsights } from '../../test/mock-insights-api';
import { renderApp } from '../../test/render-app';

describe('Insights', () => {
  it('shows the summary, the best and worst day, and the plan results', async () => {
    signedInApi(insightsRoutes());
    renderApp('/habits/insights');

    const summary = await screen.findByRole('region', { name: 'Summary' });
    expect(within(summary).getByText('80%')).toBeInTheDocument();
    expect(within(summary).getByText('75%')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Saturdays are your strongest day; Mondays are the hardest.',
    );
    expect(screen.getByRole('img', { name: 'Monday: 40% of 6 due' })).toBeInTheDocument();
    expect(screen.getByText('Your plans worked 1 of 2 times (50%).')).toBeInTheDocument();
    expect(screen.getByText(/worked 1 of 2 \(50%\)/)).toBeInTheDocument();
    expect(screen.getByText('Morning run')).toBeInTheDocument();
  });

  it('asks the server for the window you pick', async () => {
    const api = signedInApi(insightsRoutes());
    renderApp('/habits/insights');
    await screen.findByRole('region', { name: 'Summary' });
    expect(api.callsTo('GET /insights')[0]?.query.get('days')).toBe('90');

    await userEvent.click(screen.getByRole('radio', { name: '30 days' }));
    await screen.findByRole('region', { name: 'Summary' });
    expect(api.callsTo('GET /insights').at(-1)?.query.get('days')).toBe('30');
  });

  it('says so when the days can’t be told apart yet', async () => {
    signedInApi(insightsRoutes(testInsights({ bestWeekday: null, worstWeekday: null })));
    renderApp('/habits/insights');
    expect(await screen.findByText('Not enough days yet to tell them apart.')).toBeInTheDocument();
  });

  it('shows an empty state before anything was due', async () => {
    signedInApi(
      insightsRoutes(
        testInsights({
          habits: [],
          overall: { ...testInsights().overall, due: 0, completed: 0, rate: null },
        }),
      ),
    );
    renderApp('/habits/insights');
    expect(await screen.findByText('Not enough to show yet')).toBeInTheDocument();
  });
});
