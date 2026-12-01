import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { IDENTITY_ID, periodicReviewRoutes } from '../../test/mock-periodic-review-api';
import { renderApp } from '../../test/render-app';

describe('Monthly & annual review', () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2026-12-05T10:00:00Z')),
  );
  afterEach(() => vi.useRealTimers());

  it('opens on last month with the facts and the integrity report', async () => {
    const store = periodicReviewRoutes();
    const api = signedInApi(store.routes);
    renderApp('/review/periodic');

    expect(await screen.findByRole('heading', { name: 'November 2026' })).toBeInTheDocument();
    const summary = await screen.findByRole('region', { name: 'Summary' });
    expect(within(summary).getByText('80%')).toBeInTheDocument();
    expect(within(summary).getByText(/up 10 points from last month/)).toBeInTheDocument();
    expect(screen.getByText(/I am a runner/)).toBeInTheDocument();
    expect(screen.getByText(/Your actions backed this up: 24 votes/)).toBeInTheDocument();
    expect(api.callsTo('GET /periodic-reviews/:kind/:period')[0]?.params).toMatchObject({
      kind: 'monthly',
      period: '2026-11',
    });
  });

  it('needs a focus, then completes and locks the review', async () => {
    const store = periodicReviewRoutes();
    signedInApi(store.routes);
    renderApp('/review/periodic');
    await screen.findByRole('region', { name: 'Summary' });

    await userEvent.click(screen.getByRole('button', { name: 'Complete review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Write one focus');
    expect(store.saved.size).toBe(0);

    await userEvent.type(screen.getByLabelText('My one focus for next month'), 'Run before work');
    await userEvent.click(screen.getByRole('button', { name: 'Complete review' }));
    expect(await screen.findByText(/A finished review can’t be changed/)).toBeInTheDocument();
    expect(store.saved.get('monthly/2026-11')?.reflection.focus).toBe('Run before work');
    expect(screen.queryByRole('button', { name: 'Complete review' })).not.toBeInTheDocument();
  });

  it('saves a draft', async () => {
    const store = periodicReviewRoutes();
    signedInApi(store.routes);
    renderApp('/review/periodic');
    await userEvent.type(await screen.findByLabelText('What went well?'), 'Ran every week');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved')).toBeInTheDocument();
    expect(store.saved.get('monthly/2026-11')).toMatchObject({
      status: 'draft',
      reflection: { wins: 'Ran every week' },
    });
  });

  it('asks the annual questions: values and an answer per identity', async () => {
    const store = periodicReviewRoutes();
    signedInApi(store.routes);
    renderApp('/review/periodic');
    await userEvent.click(await screen.findByRole('radio', { name: 'Annual' }));

    expect(await screen.findByRole('heading', { name: '2026' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Core values'), 'health, craft');
    await userEvent.click(screen.getByRole('radio', { name: 'Partly' }));
    await userEvent.type(screen.getByLabelText('My one focus for next year'), 'Race in spring');
    await userEvent.click(screen.getByRole('button', { name: 'Complete review' }));

    await screen.findByText(/A finished review can’t be changed/);
    expect(store.saved.get('annual/2026')?.reflection).toMatchObject({
      values: ['health', 'craft'],
      integrity: [{ identityId: IDENTITY_ID, answer: 'partly' }],
    });
  });

  it('steps back to an earlier month', async () => {
    const api = signedInApi(periodicReviewRoutes().routes);
    renderApp('/review/periodic');
    await screen.findByRole('region', { name: 'Summary' });
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }));
    expect(await screen.findByRole('heading', { name: 'October 2026' })).toBeInTheDocument();
    expect(api.callsTo('GET /periodic-reviews/:kind/:period').at(-1)?.params['period']).toBe(
      '2026-10',
    );
  });
});
