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
    expect(
      within(screen.getByRole('region', { name: 'Best and worst days' })).getByRole('status'),
    ).toHaveTextContent('Saturdays are your strongest day; Mondays are the hardest.');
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

  it('compares the parts of the day by planned time', async () => {
    signedInApi(insightsRoutes());
    renderApp('/habits/insights');
    const card = await screen.findByRole('region', { name: 'Time of day' });
    expect(within(card).getByRole('status')).toHaveTextContent(
      'Mornings are your strongest part of the day; evenings are the hardest.',
    );
    expect(within(card).getByRole('img', { name: 'Morning: 90% of 20 due' })).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: 'Afternoon: – of 0 due' })).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: 'Evening: 50% of 10 due' })).toBeInTheDocument();
    expect(within(card).getByText(/planned time, not when you checked it off/)).toBeInTheDocument();
  });

  it('says so when the parts of the day can’t be told apart yet', async () => {
    signedInApi(insightsRoutes(testInsights({ bestDayPart: null, worstDayPart: null })));
    renderApp('/habits/insights');
    const card = await screen.findByRole('region', { name: 'Time of day' });
    expect(within(card).getByRole('status')).toHaveTextContent(
      'Not enough yet to tell the parts of the day apart.',
    );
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
