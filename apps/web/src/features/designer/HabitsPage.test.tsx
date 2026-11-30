import type { Habit } from '@habit/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import {
  type DesignerState,
  designerRoutes,
  testHabit,
  testIdentity,
} from '../../test/mock-designer-api';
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

function setup(state: DesignerState = { identities: [runner], habits: [run, stretch, phone] }) {
  const backend = designerRoutes(state);
  const api = signedInApi(backend.routes);
  return { backend, api };
}

const group = (name: string) => screen.findByRole('region', { name });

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

  it('reorders habits within an identity', async () => {
    const { api, backend } = setup();
    renderApp('/habits');
    const runnerGroup = await group('I am a runner');
    expect(within(runnerGroup).getByRole('button', { name: 'Move Morning run up' })).toBeDisabled();

    await userEvent.click(
      within(runnerGroup).getByRole('button', { name: 'Move Morning run down' }),
    );
    await waitFor(() => expect(api.callsTo('PUT /habits/order')).toHaveLength(1));
    expect(api.callsTo('PUT /habits/order')[0]!.body).toEqual({ ids: [stretch.id, run.id] });
    const names = within(runnerGroup)
      .getAllByRole('listitem')
      .map((item) => within(item).getByRole('link').textContent);
    expect(names).toEqual(['🧘 Stretch', '🏃 Morning run']);
    await waitFor(() =>
      expect(backend.state.habits.find((h) => h.id === run.id)?.sortOrder).toBe(1),
    );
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
  });
});

describe('Habit page: pause, archive and restore', () => {
  it('shows the Habit Card and the identity it votes for', async () => {
    setup();
    renderApp(`/habits/${run.id}`);
    const card = await screen.findByRole('region', { name: '🏃 Morning run' });
    expect(within(card).getByText('I will run 2 km at 7:00 in the park.')).toBeInTheDocument();
    expect(within(card).getByText('Identity:')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'I am a runner' })).toBeInTheDocument();
  });

  it('pauses and resumes', async () => {
    const { api, backend } = setup();
    renderApp(`/habits/${run.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    expect(await screen.findByText(/Paused: no days are due/)).toBeInTheDocument();
    await waitFor(() => expect(backend.state.habits[0]?.status).toBe('paused'));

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
    // Archiving asks first; Cancel leaves the habit as it was.
    await userEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    const confirm = screen.getByRole('dialog', { name: 'Archive “Morning run”?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/· Active/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Archive' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Archive “Morning run”?' })).getByRole('button', {
        name: 'Archive habit',
      }),
    );
    expect(await screen.findByText(/Archived: hidden from Today/)).toBeInTheDocument();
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

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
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

    await userEvent.click(screen.getByRole('button', { name: 'Archive' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Archive “I am a marathon runner”?' })).getByRole(
        'button',
        { name: 'Archive identity' },
      ),
    );
    expect(await screen.findByText('Archived')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(await screen.findByRole('button', { name: 'Archive' })).toBeInTheDocument();
  });
});
