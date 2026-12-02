import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../test/axe';
import { signedInApi, signedOutApi } from '../test/mock-api';
import { testHabit, testIdentity } from '../test/mock-designer-api';
import { environmentRoutes, testCue, testSpace } from '../test/mock-environment-api';
import { reviewRoutes } from '../test/mock-review-api';
import { testEntry, trackerRoutes } from '../test/mock-tracker-api';
import { renderApp } from '../test/render-app';

const runner = testIdentity();
const run = testHabit({ identityId: runner.id });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 13, 9, 0));
});
afterEach(() => vi.useRealTimers());

function signedIn() {
  const backend = trackerRoutes({
    identities: [runner],
    habits: [run],
    entries: [testEntry(run.id, '2026-11-12', 'done')],
  });
  signedInApi({ ...backend.routes, ...reviewRoutes() });
}

describe('accessibility (axe) — signed out', () => {
  it.each<[string, string | RegExp]>([
    ['/welcome', 'Welcome to Habit Tracker'],
    ['/login', 'Log in'],
    ['/signup', 'Create your account'],
    ['/forgot-password', /password/i],
  ])('%s has no violations', async (path, heading) => {
    signedOutApi();
    renderApp(path);
    await screen.findByRole('heading', { level: 1, name: heading });
    expect(await axeViolations()).toEqual([]);
  });
});

describe('accessibility (axe) — signed in', () => {
  it.each<[string, string | RegExp]>([
    ['/', 'Today'],
    ['/habits', 'Habits'],
    ['/habits/new', /habit|identity|set up/i],
    ['/review', 'Weekly review'],
    ['/settings', 'Settings'],
    ['/settings/account', /account/i],
    ['/settings/preferences', /preferences/i],
    ['/settings/notifications', /reminders|notifications/i],
    ['/settings/data', /data/i],
    ['/settings/about', 'About'],
    ['/settings/devices', /devices/i],
  ])('%s has no violations', async (path, heading) => {
    signedIn();
    renderApp(path);
    await screen.findByRole('heading', { level: 1, name: heading });
    expect(await axeViolations()).toEqual([]);
  });

  it('a habit page has no violations', async () => {
    signedIn();
    renderApp(`/habits/${run.id}`);
    await screen.findByRole('heading', { level: 1 });
    expect(await axeViolations()).toEqual([]);
  });

  it('the Environment audit has no violations, with a cue and with its sheet open', async () => {
    signedInApi(
      environmentRoutes([testSpace({ cues: [testCue({ change: 'Charge it in the kitchen' })] })])
        .routes,
    );
    renderApp('/habits/environment');
    await screen.findByRole('heading', { level: 1, name: 'Environment audit' });
    await screen.findByRole('region', { name: 'Bedroom' });
    expect(await axeViolations()).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Add a cue to Bedroom' }));
    await screen.findByRole('dialog', { name: 'Add a cue' });
    expect(await axeViolations()).toEqual([]);
  });
});
