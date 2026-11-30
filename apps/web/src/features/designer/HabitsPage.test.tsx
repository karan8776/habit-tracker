import type { Habit } from '@habit/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { testHabit, testIdentity } from '../../test/mock-designer-api';
import { testEntry, type TrackerState, trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

const runner = testIdentity();
const run = testHabit({ identityId: runner.id });
const stretch = testHabit({
  id: '1b2c3d4e-5f60-4718-9a2b-3c4d5e6f7081',
  identityId: runner.id,
  name: 'Stretch',
  icon: '🧘',
  sortOrder: 1,
});
const phone: Habit = testHabit({
  id: '2c3d4e5f-6071-4829-8b3c-4d5e6f708192',
  kind: 'break',
  name: 'No phone in bed',
  icon: '📵',
  design: {
    obvious: { environmentCue: 'Charge it in the kitchen' },
    attractive: {},
    easy: { frictionReducers: [] },
    satisfying: {},
  },
  schedule: { type: 'daily' },
  scheduleHistory: [{ from: '2026-11-01', schedule: { type: 'daily' } }],
  measure: { type: 'check' },
  sortOrder: 2,
});

function setup(
  state: Omit<TrackerState, 'entries'> & Partial<Pick<TrackerState, 'entries'>> = {
    identities: [runner],
    habits: [run, stretch, phone],
  },
) {
  const backend = trackerRoutes({ entries: [], ...state });
  const api = signedInApi(backend.routes);
  return { backend, api };
}

const group = (name: string) => screen.findByRole('region', { name });
const card = async (name: RegExp) => {
  const link = await screen.findByRole('link', { name });
  return link.closest('li')!;
};

beforeEach(() => {
  // Only the clock is fake: timers (and so React, the outbox and user-event) run for real.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 13, 9, 0)); // Friday 13 November 2026
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Habits list', () => {
  it('groups habits by identity, with their cue and schedule', async () => {
    setup();
    renderApp('/habits');

    const runnerGroup = await group('I am a runner');
    const [first] = within(runnerGroup).getAllByRole('listitem');
    expect(within(first!).getByRole('link', { name: /Morning run/ })).toBeInTheDocument();
    expect(
      within(first!).getByText('7:00 · the park · after: I pour my morning coffee'),
    ).toBeInTheDocument();
    expect(within(first!).getByText('Mon · Wed · Fri · 2 km')).toBeInTheDocument();

    const loose = await group('Habits without an identity');
    expect(within(loose).getByRole('link', { name: /No phone in bed/ })).toBeInTheDocument();
    expect(within(loose).getByText('Every day · stay clean')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Active (3)' })).toBeChecked();
  });

  it('shows each habit’s last 7 days, consistency and never miss twice, and each identity’s votes', async () => {
    setup({
      identities: [runner],
      habits: [run, stretch, phone],
      entries: [
        // Morning run (Mon · Wed · Fri): done Mon 2, Wed 4, Fri 6, a 2-minute version Mon 9;
        // Wed 11 missed. Today is Friday 13.
        testEntry(run.id, '2026-11-02', 'done', { value: 2 }),
        testEntry(run.id, '2026-11-04', 'done', { value: 2 }),
        testEntry(run.id, '2026-11-06', 'done', { value: 2 }),
        testEntry(run.id, '2026-11-09', 'minimum'),
        // Stretch (also Mon · Wed · Fri): nothing since the start.
        // No phone in bed: clean every day so far.
        ...Array.from({ length: 12 }, (_, i) =>
          testEntry(phone.id, `2026-11-${String(i + 1).padStart(2, '0')}`, 'done'),
        ),
      ],
    });
    renderApp('/habits');

    const runCard = await card(/Morning run/);
    // Seven days, today last, each with its state (never colour alone).
    expect(
      await within(runCard).findByRole('img', {
        name: 'Last 7 days: Saturday not due, Sunday not due, Monday 2-minute version, Tuesday not due, Wednesday missed, Thursday not due, today not logged yet',
      }),
    ).toBeInTheDocument();
    // 4 of the 5 due days before today (2, 4, 6 and 9 of 2, 4, 6, 9 and 11 November).
    expect(within(runCard).getByText('80% consistency, last 30 days')).toBeInTheDocument();
    expect(within(runCard).getByText('Never miss twice')).toBeInTheDocument();

    const stretchCard = await card(/Stretch/);
    expect(within(stretchCard).getByText('0% consistency, last 30 days')).toBeInTheDocument();
    expect(within(stretchCard).getByText('Restart small')).toBeInTheDocument();

    const phoneCard = await card(/No phone in bed/);
    expect(within(phoneCard).getByText('100% consistency, last 30 days')).toBeInTheDocument();
    expect(within(phoneCard).queryByText(/Never miss twice|Restart small/)).toBeNull();

    // Every completion of the identity's habits is a vote (the 2-minute version too).
    expect(within(await group('I am a runner')).getByText('4 votes')).toBeInTheDocument();
  });

  it('filters by Active, Paused and Archived, and resumes or restores from the list', async () => {
    const { api } = setup({
      identities: [runner],
      habits: [run, { ...stretch, status: 'paused' }, { ...phone, status: 'archived' }],
    });
    const { router } = renderApp('/habits');
    await group('I am a runner');
    expect(screen.queryByRole('link', { name: /Stretch/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Paused (1)' }));
    expect(router.state.location.search).toBe('?show=paused');
    await userEvent.click(await screen.findByRole('button', { name: 'Resume Stretch' }));
    await waitFor(() => expect(api.callsTo('POST /habits/:id/:action')).toHaveLength(1));
    expect(api.callsTo('POST /habits/:id/:action')[0]).toMatchObject({
      path: `/habits/${stretch.id}/resume`,
    });
    expect(await screen.findByText(/No paused habits/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Archived (1)' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Restore No phone in bed' }));
    expect(await screen.findByRole('radio', { name: 'Active (3)' })).toBeInTheDocument();
  });

  it('keeps the filter in the URL', async () => {
    setup({ identities: [runner], habits: [run, { ...stretch, status: 'paused' }] });
    renderApp('/habits?show=paused');
    expect(await screen.findByRole('radio', { name: 'Paused (1)' })).toBeChecked();
    expect(await screen.findByRole('button', { name: 'Resume Stretch' })).toBeInTheDocument();
  });

  it('reorders habits within an identity from a card’s actions (Move up / Move down)', async () => {
    const { api, backend } = setup();
    renderApp('/habits');
    const runnerGroup = await group('I am a runner');
    // Dragging is a touch gesture: the items themselves aren't extra tab stops.
    for (const item of within(runnerGroup).getAllByRole('listitem')) {
      expect(item).not.toHaveAttribute('tabindex');
    }

    // The first card can only go down.
    await userEvent.click(
      within(runnerGroup).getByRole('button', { name: 'More options for Morning run' }),
    );
    const sheet = screen.getByRole('dialog', { name: 'Morning run' });
    expect(within(sheet).queryByRole('button', { name: 'Move up' })).toBeNull();
    expect(within(sheet).getByRole('link', { name: 'Edit design' })).toHaveAttribute(
      'href',
      `/habits/${run.id}/edit`,
    );
    await userEvent.click(within(sheet).getByRole('button', { name: 'Move down' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await waitFor(() => expect(api.callsTo('PUT /habits/order')).toHaveLength(1));
    expect(api.callsTo('PUT /habits/order')[0]!.body).toEqual({ ids: [stretch.id, run.id] });
    const names = within(runnerGroup)
      .getAllByRole('listitem')
      .map((item) => within(item).getByRole('link').textContent);
    expect(names).toEqual(['🧘 Stretch', '🏃 Morning run']);
    await waitFor(() =>
      expect(backend.state.habits.find((h) => h.id === run.id)?.sortOrder).toBe(1),
    );

    // Now last, it can only go back up.
    await userEvent.click(
      within(runnerGroup).getByRole('button', { name: 'More options for Morning run' }),
    );
    const again = screen.getByRole('dialog', { name: 'Morning run' });
    expect(within(again).queryByRole('button', { name: 'Move down' })).toBeNull();
    await userEvent.click(within(again).getByRole('button', { name: 'Move up' }));
    await waitFor(() => expect(api.callsTo('PUT /habits/order')).toHaveLength(2));
    expect(api.callsTo('PUT /habits/order')[1]!.body).toEqual({ ids: [run.id, stretch.id] });
  });

  it('a habit alone in its group has no moves', async () => {
    setup();
    renderApp('/habits');
    const loose = await group('Habits without an identity');
    await userEvent.click(
      within(loose).getByRole('button', { name: 'More options for No phone in bed' }),
    );
    const sheet = screen.getByRole('dialog', { name: 'No phone in bed' });
    expect(within(sheet).queryByRole('button', { name: /Move/ })).toBeNull();
    expect(within(sheet).getByRole('link', { name: 'Edit design' })).toBeInTheDocument();
  });

  it('holding a card (touch) opens its actions; a mouse doesn’t', async () => {
    setup();
    renderApp('/habits');
    const loose = await group('Habits without an identity');
    const [item] = within(loose).getAllByRole('listitem');
    const link = within(item!).getByRole('link');

    fireEvent.pointerDown(link, { pointerType: 'mouse', isPrimary: true });
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    fireEvent.pointerUp(window, { pointerType: 'mouse' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.pointerDown(link, { pointerType: 'touch', isPrimary: true });
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.getByRole('dialog', { name: 'No phone in bed' })).toBeInTheDocument();
  });

  it('"+" offers a new habit or a new identity', async () => {
    setup();
    const { router } = renderApp('/habits');
    await group('I am a runner');
    await userEvent.click(screen.getByRole('button', { name: 'New habit or identity' }));
    const sheet = screen.getByRole('dialog', { name: 'Create' });
    expect(within(sheet).getByRole('link', { name: 'New identity' })).toHaveAttribute(
      'href',
      '/identities/new',
    );
    await userEvent.click(within(sheet).getByRole('link', { name: 'New habit' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'New habit' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/habits/new');
  });

  it('explains how to start when there is nothing yet', async () => {
    setup({ identities: [], habits: [] });
    renderApp('/habits');
    expect(
      await screen.findByRole('heading', { name: 'Design your first habit' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Make it obvious/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New habit' })).toHaveAttribute('href', '/habits/new');
  });

  it('invites a first habit for an identity that has none', async () => {
    setup({ identities: [runner], habits: [] });
    renderApp('/habits');
    const runnerGroup = await group('I am a runner');
    expect(within(runnerGroup).getByRole('link', { name: 'Design one' })).toHaveAttribute(
      'href',
      `/habits/new?identity=${runner.id}`,
    );
    expect(within(runnerGroup).getByText('0 votes')).toBeInTheDocument();
  });
});

/** The habit page's ⋯: its actions sheet. */
async function openActions(name = 'Morning run') {
  await userEvent.click(await screen.findByRole('button', { name: `More options for ${name}` }));
  return screen.getByRole('dialog', { name });
}

describe('Habit page: pause, archive and restore', () => {
  it('shows the Habit Card (Design) and the identity it votes for (the hero)', async () => {
    setup();
    renderApp(`/habits/${run.id}`);
    expect(await screen.findByRole('link', { name: 'I am a runner' })).toHaveAttribute(
      'href',
      `/identities/${runner.id}`,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Design' }));
    const card = await screen.findByRole('region', { name: '🏃 Morning run' });
    expect(within(card).getByText('I will run 2 km at 7:00 in the park.')).toBeInTheDocument();
    expect(within(card).getByText('Identity:')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit design' })).toHaveAttribute(
      'href',
      `/habits/${run.id}/edit`,
    );
  });

  it('⋯ offers what fits the habit’s status', async () => {
    setup({
      identities: [runner],
      habits: [run, { ...stretch, status: 'paused' }, { ...phone, status: 'archived' }],
    });
    const names = async (path: string, habitName: string) => {
      const { unmount } = renderApp(path);
      const sheet = await openActions(habitName);
      const actions = within(sheet)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('button, a')!.getAttribute('aria-labelledby'))
        .map((id) => document.getElementById(id!)!.textContent);
      unmount();
      return actions;
    };
    expect(await names(`/habits/${run.id}`, 'Morning run')).toEqual([
      'Edit design',
      'Pause',
      'Archive',
    ]);
    expect(await names(`/habits/${stretch.id}`, 'Stretch')).toEqual([
      'Edit design',
      'Resume',
      'Archive',
    ]);
    expect(await names(`/habits/${phone.id}`, 'No phone in bed')).toEqual(['Restore']);
  });

  it('pauses and resumes', async () => {
    const { api, backend } = setup();
    renderApp(`/habits/${run.id}`);
    await userEvent.click(within(await openActions()).getByRole('button', { name: 'Pause' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/Paused: no days are due/)).toBeInTheDocument();
    await waitFor(() => expect(backend.state.habits[0]?.status).toBe('paused'));

    // The status line under the hero has the way back.
    await userEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(await screen.findByText(/· Active/)).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo('POST /habits/:id/:action')).toHaveLength(2));
    expect(api.callsTo('POST /habits/:id/:action').map((call) => call.body)).toEqual([
      { today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
      { today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    ]);
  });

  it('an archived habit disappears from Today, and comes back when restored', async () => {
    const everyDay = { type: 'daily' } as const;
    const { backend } = setup({
      identities: [runner],
      habits: [
        {
          ...run,
          schedule: everyDay,
          scheduleHistory: [{ from: run.startDate, schedule: everyDay }],
        },
        phone,
      ],
    });
    const { router } = renderApp('/');
    const today = await screen.findByRole('list', { name: 'Today’s habits' });
    expect(within(today).getByRole('link', { name: /Morning run/ })).toBeInTheDocument();

    await router.navigate(`/habits/${run.id}`);
    // (Today has a ⋯ with the same name: wait for the habit's page.)
    await screen.findByRole('tab', { name: 'Progress' });
    // Archiving asks first; Cancel leaves the habit as it was.
    await userEvent.click(within(await openActions()).getByRole('button', { name: 'Archive' }));
    const confirm = screen.getByRole('dialog', { name: 'Archive “Morning run”?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/· Active/)).toBeInTheDocument();

    await userEvent.click(within(await openActions()).getByRole('button', { name: 'Archive' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Archive “Morning run”?' })).getByRole('button', {
        name: 'Archive habit',
      }),
    );
    expect(await screen.findByText(/Archived: hidden from Today/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Design' }));
    expect(screen.queryByRole('link', { name: 'Edit design' })).not.toBeInTheDocument();
    await waitFor(() => expect(backend.state.habits[0]?.status).toBe('archived'));

    await router.navigate('/');
    const list = await screen.findByRole('list', { name: 'Today’s habits' });
    expect(within(list).queryByRole('link', { name: /Morning run/ })).not.toBeInTheDocument();

    await router.navigate(`/habits/${run.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    await router.navigate('/');
    expect(
      within(await screen.findByRole('list', { name: 'Today’s habits' })).getByRole('link', {
        name: /Morning run/,
      }),
    ).toBeInTheDocument();
  });

  it('a paused habit isn’t on Today either', async () => {
    setup({ identities: [], habits: [{ ...run, status: 'paused' }] });
    renderApp('/');
    expect(await screen.findByText(/No active habits yet/)).toBeInTheDocument();
  });

  it('says so for an unknown habit', async () => {
    setup();
    renderApp('/habits/7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2910');
    expect(await screen.findByRole('heading', { name: 'Habit not found' })).toBeInTheDocument();
  });
});

describe('Identities', () => {
  it('creates an identity, then offers to design a habit for it', async () => {
    const { api, backend } = setup({ identities: [], habits: [] });
    const { router } = renderApp('/identities/new');
    await userEvent.type(await screen.findByLabelText('Identity statement'), '  I am a reader ');
    await userEvent.type(screen.getByLabelText('Why it matters (optional)'), 'To learn every day');
    await userEvent.click(screen.getByRole('button', { name: 'Save identity' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'I am a reader' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/identities\/[0-9a-f-]{36}$/);
    await waitFor(() => expect(backend.state.identities).toHaveLength(1));
    expect(api.callsTo('PUT /identities/:id')[0]!.body).toEqual({
      statement: 'I am a reader',
      why: 'To learn every day',
      goal: null,
    });
    expect(screen.getByRole('link', { name: 'Design a habit for it' })).toHaveAttribute(
      'href',
      `/habits/new?identity=${backend.state.identities[0]!.id}`,
    );
  });

  it('needs a statement', async () => {
    const { api } = setup({ identities: [], habits: [] });
    renderApp('/identities/new');
    await userEvent.click(await screen.findByRole('button', { name: 'Save identity' }));
    expect(await screen.findByText(/Write who you want to become/)).toBeInTheDocument();
    expect(api.callsTo('PUT /identities/:id')).toHaveLength(0);
  });

  it('× asks before throwing away what was typed (and leaves at once when nothing was)', async () => {
    setup({ identities: [], habits: [] });
    const { router } = renderApp('/identities/new');
    await userEvent.type(await screen.findByLabelText('Identity statement'), 'I am a reader');
    await userEvent.click(screen.getByRole('link', { name: 'Close' }));
    const ask = screen.getByRole('dialog', { name: 'Discard this identity?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Keep writing' }));
    expect(screen.getByLabelText('Identity statement')).toHaveValue('I am a reader');
    expect(router.state.location.pathname).toBe('/identities/new');

    await userEvent.click(screen.getByRole('link', { name: 'Close' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Discard this identity?' })).getByRole('button', {
        name: 'Discard',
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Habits' })).toBeInTheDocument();

    await act(() => router.navigate('/identities/new'));
    await screen.findByLabelText('Identity statement');
    await userEvent.click(screen.getByRole('link', { name: 'Close' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Habits' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('edits with If-Match, lists its habits, archives and restores', async () => {
    const { api } = setup();
    renderApp(`/identities/${runner.id}`);
    const habits = await screen.findByRole('region', { name: 'Habits that vote for it' });
    expect(within(habits).getAllByRole('listitem')).toHaveLength(2);
    // As cards, like on Habits: each opens its habit.
    expect(within(habits).getByRole('link', { name: /Morning run/ })).toHaveAttribute(
      'href',
      `/habits/${run.id}`,
    );

    await userEvent.click(
      within(await openActions(runner.statement)).getByRole('button', { name: 'Edit' }),
    );
    const statement = screen.getByLabelText('Identity statement');
    await userEvent.clear(statement);
    await userEvent.type(statement, 'I am a marathon runner');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'I am a marathon runner' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo('PATCH /identities/:id')).toHaveLength(1));
    const patch = api.callsTo('PATCH /identities/:id')[0]!;
    expect(patch.headers.get('If-Match')).toBe('1');
    expect(patch.body).toEqual({ statement: 'I am a marathon runner' });

    await userEvent.click(
      within(await openActions('I am a marathon runner')).getByRole('button', {
        name: 'Archive',
      }),
    );
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Archive “I am a marathon runner”?' })).getByRole(
        'button',
        { name: 'Archive identity' },
      ),
    );
    expect(await screen.findByText(/Archived: its habits keep going/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Design a habit for it' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(screen.queryByText(/Archived: its habits keep going/)).not.toBeInTheDocument(),
    );
    expect(
      within(await openActions('I am a marathon runner')).getByRole('button', { name: 'Archive' }),
    ).toBeInTheDocument();
  });
});
