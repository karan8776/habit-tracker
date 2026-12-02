import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testInsights } from '../../test/insights-fixtures';
import { signedInApi } from '../../test/mock-api';
import { testPlan, testSlipUp } from '../../test/mock-planner-api';
import { dailyTestHabit, testLog, trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';
import { Dashboard } from './InsightsPage';

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

describe('Insights, computed on the device', () => {
  // Wednesday 2 December 2026.
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date(2026, 11, 2, 10, 0)),
  );
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Started Mon 2 Nov: done the first 24 days, then missed 6 (to Tue 1 Dec). Today doesn't count.
  const habit = dailyTestHabit({ startDate: '2026-11-02' });
  const plan = testPlan(habit.id);
  const state = () => ({
    identities: [],
    habits: [habit],
    entries: testLog(habit.id, '2026-11-02', 'd'.repeat(24) + 'x'.repeat(6)),
    plans: [plan],
    slipUps: [
      testSlipUp(habit.id, '2026-11-26', { obstaclePlanId: plan.id, planOutcome: 'used-worked' }),
      testSlipUp(habit.id, '2026-11-27', { obstaclePlanId: plan.id, planOutcome: 'used-failed' }),
    ],
  });

  it('uses the check-ins, slip-ups and plans already on the device: no request of its own', async () => {
    const api = signedInApi(trackerRoutes(state()).routes);
    renderApp('/habits/insights');

    const summary = await screen.findByRole('region', { name: 'Summary' });
    // 24 of the 30 due days (2 Nov – 1 Dec).
    expect(within(summary).getByText('80%')).toBeInTheDocument();
    expect(within(summary).getByText('2')).toBeInTheDocument(); // slip-ups
    expect(screen.getByText('Your plans worked 1 of 2 times (50%).')).toBeInTheDocument();
    expect(api.callsTo('GET /insights')).toHaveLength(0);
  });

  it('recomputes for the window you pick, offline too', async () => {
    signedInApi(trackerRoutes(state()).routes);
    renderApp('/habits/insights');
    await screen.findByRole('region', { name: 'Summary' });

    setOnline(false);
    await userEvent.click(screen.getByRole('radio', { name: '30 days' }));
    // From Tue 3 Nov: 23 of 29.
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Summary' })).getByText('79%'),
      ).toBeInTheDocument(),
    );
  });

  it('shows an empty state before anything was due', async () => {
    signedInApi(
      trackerRoutes({
        identities: [],
        habits: [dailyTestHabit({ startDate: '2026-12-02' })],
        entries: [],
      }).routes,
    );
    renderApp('/habits/insights');
    expect(await screen.findByText('Not enough to show yet')).toBeInTheDocument();
  });
});

describe('Insights dashboard', () => {
  it('shows the summary, the best and worst day, and the plan results', () => {
    render(<Dashboard data={testInsights()} />);

    const summary = screen.getByRole('region', { name: 'Summary' });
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

  it('compares the parts of the day by planned time', () => {
    render(<Dashboard data={testInsights()} />);
    const card = screen.getByRole('region', { name: 'Time of day' });
    expect(within(card).getByRole('status')).toHaveTextContent(
      'Mornings are your strongest part of the day; evenings are the hardest.',
    );
    expect(within(card).getByRole('img', { name: 'Morning: 90% of 20 due' })).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: 'Afternoon: – of 0 due' })).toBeInTheDocument();
    expect(within(card).getByRole('img', { name: 'Evening: 50% of 10 due' })).toBeInTheDocument();
    expect(within(card).getByText(/planned time, not when you checked it off/)).toBeInTheDocument();
  });

  it('says so when the parts of the day can’t be told apart yet', () => {
    render(<Dashboard data={testInsights({ bestDayPart: null, worstDayPart: null })} />);
    const card = screen.getByRole('region', { name: 'Time of day' });
    expect(within(card).getByRole('status')).toHaveTextContent(
      'Not enough yet to tell the parts of the day apart.',
    );
  });

  it('says so when the days can’t be told apart yet', () => {
    render(<Dashboard data={testInsights({ bestWeekday: null, worstWeekday: null })} />);
    expect(screen.getByText('Not enough days yet to tell them apart.')).toBeInTheDocument();
  });
});
