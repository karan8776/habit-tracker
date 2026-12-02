import { buildPeriodStats, EMPTY_PERIOD_REFLECTION } from '@habit/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { testIdentity } from '../../test/mock-designer-api';
import { periodicReviewRoutes } from '../../test/mock-periodic-review-api';
import {
  dailyTestHabit,
  testLog,
  type TrackerState,
  trackerRoutes,
} from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

const runner = testIdentity({ statement: 'I am a runner' });
// Started Fri 2 Oct: October 21 of 30 (70%), November 24 of 30 (80%).
const run = dailyTestHabit({ startDate: '2026-10-02', identityId: runner.id });
const state = (): TrackerState => ({
  identities: [runner],
  habits: [run],
  entries: [
    ...testLog(run.id, '2026-10-02', 'd'.repeat(21) + 'x'.repeat(9)),
    ...testLog(run.id, '2026-11-01', 'd'.repeat(24) + 'x'.repeat(6)),
  ],
});

function setup(saved = periodicReviewRoutes(state())) {
  const api = signedInApi({ ...trackerRoutes(saved.state).routes, ...saved.routes });
  return { api, store: saved };
}

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

describe('Monthly & annual review', () => {
  // Saturday 5 December 2026.
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date(2026, 11, 5, 10, 0)),
  );
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens on last month with the facts and the integrity report, computed on the device', async () => {
    const { api } = setup();
    renderApp('/review/periodic');

    expect(await screen.findByRole('heading', { name: 'November 2026' })).toBeInTheDocument();
    const summary = await screen.findByRole('region', { name: 'Summary' });
    expect(within(summary).getByText('80%')).toBeInTheDocument();
    expect(within(summary).getByText(/up 10 points from last month/)).toBeInTheDocument();
    expect(screen.getByText(/I am a runner/)).toBeInTheDocument();
    expect(screen.getByText(/Your actions backed this up: 24 votes/)).toBeInTheDocument();
    expect(api.callsTo('GET /periodic-reviews/:kind/:period')).toHaveLength(0);
  });

  it('shows a completed review’s frozen facts, not today’s', async () => {
    const stats = buildPeriodStats([], [], [], [], [], {
      today: '2026-12-01',
      kind: 'monthly',
      period: '2026-11',
    });
    const frozen = {
      ...stats,
      insights: {
        ...stats.insights,
        overall: { ...stats.insights.overall, rate: 0.5, completed: 15, due: 30 },
      },
    };
    setup(
      periodicReviewRoutes(state(), [
        {
          kind: 'monthly',
          period: '2026-11',
          status: 'completed',
          reflection: { ...EMPTY_PERIOD_REFLECTION, focus: 'Run before work' },
          stats: frozen,
          rate: 0.5,
          completedAt: '2026-12-01T09:00:00.000Z',
          updatedAt: '2026-12-01T09:00:00.000Z',
        },
      ]),
    );
    renderApp('/review/periodic');
    const summary = await screen.findByRole('region', { name: 'Summary' });
    expect(within(summary).getByText('50%')).toBeInTheDocument();
    expect(screen.getByText(/A finished review can’t be changed/)).toBeInTheDocument();
    expect(screen.getByLabelText('My one focus for next month')).toHaveValue('Run before work');
  });

  it('needs a focus, then completes and locks the review', async () => {
    const { store } = setup();
    renderApp('/review/periodic');
    await screen.findByRole('region', { name: 'Summary' });

    await userEvent.click(screen.getByRole('button', { name: 'Complete review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Write one focus');
    expect(store.saved).toHaveLength(0);

    await userEvent.type(screen.getByLabelText('My one focus for next month'), 'Run before work');
    await userEvent.click(screen.getByRole('button', { name: 'Complete review' }));
    expect(await screen.findByText(/A finished review can’t be changed/)).toBeInTheDocument();
    expect(store.saved[0]).toMatchObject({
      kind: 'monthly',
      period: '2026-11',
      status: 'completed',
      reflection: { focus: 'Run before work' },
    });
    expect(screen.queryByRole('button', { name: 'Complete review' })).not.toBeInTheDocument();
  });

  it('saves a draft', async () => {
    const { store } = setup();
    renderApp('/review/periodic');
    await userEvent.type(await screen.findByLabelText('What went well?'), 'Ran every week');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved')).toBeInTheDocument();
    await waitFor(() =>
      expect(store.saved[0]).toMatchObject({
        status: 'draft',
        reflection: { wins: 'Ran every week' },
      }),
    );
  });

  it('saves a draft offline, keeps it on screen, and sends it once back online', async () => {
    const { api, store } = setup();
    renderApp('/review/periodic');
    await screen.findByRole('region', { name: 'Summary' });
    setOnline(false);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Complete review' })).toBeDisabled(),
    );
    expect(screen.getByText(/Completing is available when online/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('What went well?'), 'Ran every week');
    await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved')).toBeInTheDocument();
    expect(
      await screen.findByRole('status', { name: 'Sync status: Offline · 1 change waiting' }),
    ).toBeInTheDocument();

    // Away and back: the draft is still there.
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }));
    expect(await screen.findByRole('heading', { name: 'October 2026' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(await screen.findByLabelText('What went well?')).toHaveValue('Ran every week');
    expect(api.callsTo('PUT /periodic-reviews/:kind/:period')).toHaveLength(0);

    setOnline(true);
    await waitFor(() => expect(store.saved).toHaveLength(1));
    expect(api.callsTo('PUT /periodic-reviews/:kind/:period')).toHaveLength(1);
    expect(store.saved[0]).toMatchObject({ reflection: { wins: 'Ran every week' } });
  });

  it('asks the annual questions: values and an answer per identity', async () => {
    const { store } = setup();
    renderApp('/review/periodic');
    await userEvent.click(await screen.findByRole('radio', { name: 'Annual' }));

    expect(await screen.findByRole('heading', { name: '2026' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Core values'), 'health, craft');
    await userEvent.click(screen.getByRole('radio', { name: 'Partly' }));
    await userEvent.type(screen.getByLabelText('My one focus for next year'), 'Race in spring');
    await userEvent.click(screen.getByRole('button', { name: 'Complete review' }));

    await screen.findByText(/A finished review can’t be changed/);
    expect(store.saved[0]).toMatchObject({
      kind: 'annual',
      period: '2026',
      reflection: {
        values: ['health', 'craft'],
        integrity: [{ identityId: runner.id, answer: 'partly' }],
      },
    });
  });

  it('steps back to an earlier month', async () => {
    setup();
    renderApp('/review/periodic');
    await screen.findByRole('region', { name: 'Summary' });
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }));
    expect(await screen.findByRole('heading', { name: 'October 2026' })).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Summary' });
    expect(within(summary).getByText('70%')).toBeInTheDocument();
  });
});
