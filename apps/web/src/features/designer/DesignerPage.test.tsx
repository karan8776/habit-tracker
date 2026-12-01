import { addDays, MISSING_TWO_MINUTE_VERSION, toLocalDate } from '@habit/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { designerRoutes, testHabit, testIdentity } from '../../test/mock-designer-api';
import { scorecardRoutes, testScorecardItem } from '../../test/mock-scorecard-api';
import { trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

const next = () => userEvent.click(screen.getByRole('button', { name: 'Next' }));
const stepHeading = (name: string) => screen.findByRole('heading', { level: 2, name });
const preview = () => screen.getByRole('region', { name: 'Habit Card preview' });

async function openNewHabit(path = '/habits/new') {
  const view = renderApp(path);
  await stepHeading('Identity');
  return view;
}

/** Fills in the minimum of a build habit, from Identity to the Habit Card step. */
async function designBuildHabit({ plans }: { plans?: () => Promise<void> } = {}) {
  await userEvent.type(screen.getByLabelText('Identity statement'), 'I am a reader');
  await next();
  await stepHeading('Basics');
  await userEvent.type(screen.getByLabelText('Habit name'), 'Read');
  await next();
  await stepHeading('Obvious');
  await userEvent.type(screen.getByLabelText('I will…'), 'read 10 pages');
  fireEvent.change(screen.getByLabelText('At'), { target: { value: '21:30' } });
  await userEvent.type(screen.getByLabelText('In'), 'bed');
  await next();
  await stepHeading('Attractive');
  await next();
  await stepHeading('Easy');
  await userEvent.type(screen.getByLabelText('2-minute version'), 'Read one page');
  await next();
  await stepHeading('Satisfying');
  await next();
  await stepHeading('Schedule');
  await next();
  await stepHeading('Slip-up plans');
  await plans?.();
  await next();
  await stepHeading('Habit Card');
}

describe('Designer: a new build habit', () => {
  it('step 7: if-then plans drafted with the habit are created right after it', async () => {
    const backend = trackerRoutes({ identities: [], habits: [], entries: [], plans: [] });
    const api = signedInApi(backend.routes);
    await openNewHabit();

    await designBuildHabit({
      plans: async () => {
        // The "then" starts as the habit's 2-minute version.
        expect(screen.getByLabelText('then I will…')).toHaveValue(
          'do the 2-minute version: read one page',
        );
        await userEvent.click(screen.getByRole('radio', { name: 'Energy' }));
        await userEvent.click(screen.getByRole('button', { name: 'Use this example' }));
        await userEvent.click(screen.getByRole('button', { name: 'Add plan' }));
        expect(
          within(screen.getByRole('list', { name: 'Your if-then plans' })).getByText(
            'If I’m exhausted after work, then I will do only the 2-minute version.',
          ),
        ).toBeInTheDocument();
      },
    });
    const card = screen.getByRole('region', { name: 'Your Habit Card' });
    expect(
      within(card).getByText('If I’m exhausted after work → do only the 2-minute version.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save habit' }));

    await waitFor(() => expect(api.callsTo('PUT /plans/:id')).toHaveLength(1));
    const habitCall = api.callsTo('PUT /habits/:id')[0]!;
    const planCall = api.callsTo('PUT /plans/:id')[0]!;
    expect(api.calls.indexOf(habitCall)).toBeLessThan(api.calls.indexOf(planCall));
    expect(planCall.body).toEqual({
      habitId: habitCall.params['id'],
      category: 'energy',
      ifTrigger: 'I’m exhausted after work',
      thenResponse: 'do only the 2-minute version',
      active: true,
    });
    expect(backend.state.plans).toHaveLength(1);
    // The habit's page (from the saved toast on Today) opens on its Habit Card, which lists it,
    // and its Plans too.
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }));
    expect(await screen.findByRole('tab', { name: 'Design' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByText('If I’m exhausted after work → do only the 2-minute version.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Plans' }));
    expect(
      await screen.findByText(
        'If I’m exhausted after work, then I will do only the 2-minute version.',
      ),
    ).toBeInTheDocument();
  });

  it('creates an identity and a habit end to end, then shows it on Today, highlighted', async () => {
    const backend = trackerRoutes({ identities: [], habits: [], entries: [] });
    const api = signedInApi(backend.routes);
    const { router } = await openNewHabit();

    await designBuildHabit();
    const card = screen.getByRole('region', { name: 'Your Habit Card' });
    expect(within(card).getByText('I will read 10 pages at 21:30 in bed.')).toBeInTheDocument();
    expect(within(card).getByText('2-minute version: Read one page.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save habit' }));

    // Today, with the new habit in its list (and highlighted), and a toast that says it's saved.
    expect(await screen.findByText(/Habit saved/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    const today = await screen.findByRole('list', { name: 'Today’s habits' });
    expect(within(today).getByRole('link', { name: 'Read' })).toBeInTheDocument();
    // The flow is done: back doesn't reopen it.
    expect(router.state.historyAction).toBe('REPLACE');
    await waitFor(() => expect(api.callsTo('PUT /habits/:id')).toHaveLength(1));
    // In order: the identity first, then the habit that votes for it.
    const identityCall = api.callsTo('PUT /identities/:id')[0]!;
    const habitCall = api.callsTo('PUT /habits/:id')[0]!;
    expect(api.calls.indexOf(identityCall)).toBeLessThan(api.calls.indexOf(habitCall));
    expect(identityCall.body).toEqual({ statement: 'I am a reader', why: null, goal: null });
    expect(habitCall.body).toMatchObject({
      identityId: identityCall.params['id'],
      kind: 'build',
      name: 'Read',
      design: {
        obvious: {
          implementationIntention: { behavior: 'read 10 pages', time: '21:30', location: 'bed' },
        },
        easy: { twoMinuteVersion: 'Read one page' },
      },
      startDate: toLocalDate(),
    });
    expect(backend.state.habits).toHaveLength(1);

    // The toast opens the saved habit, with its Habit Card (the Design section).
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Read' })).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/habits\/[0-9a-f-]{36}$/);
    expect(router.state.location.hash).toBe('#design');
    expect(screen.getByRole('tab', { name: 'Design' })).toHaveAttribute('aria-selected', 'true');
  });

  it('a new habit that isn’t due today opens its page instead', async () => {
    signedInApi(designerRoutes().routes);
    const { router } = await openNewHabit();
    await userEvent.click(screen.getByRole('radio', { name: 'Skip for now' }));
    await next();
    await userEvent.type(await screen.findByLabelText('Habit name'), 'Read');
    await next();
    await userEvent.type(await screen.findByLabelText('I will…'), 'read 10 pages');
    fireEvent.change(screen.getByLabelText('At'), { target: { value: '21:30' } });
    await userEvent.type(screen.getByLabelText('In'), 'bed');
    await next();
    await next();
    await userEvent.type(await screen.findByLabelText('2-minute version'), 'Read one page');
    await next();
    await next();
    await stepHeading('Schedule');
    // Starting tomorrow.
    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: addDays(toLocalDate(), 1) },
    });
    await next();
    await next();
    await stepHeading('Habit Card');
    await userEvent.click(screen.getByRole('button', { name: 'Save habit' }));

    expect(await screen.findByText(/Habit saved/)).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/habits\/[0-9a-f-]{36}$/);
    expect(screen.getByRole('heading', { level: 1, name: 'Read' })).toBeInTheDocument();
    // On its Habit Card.
    expect(router.state.location.hash).toBe('#design');
  });

  it('won’t go past Obvious and Easy without the intention and the 2-minute version', async () => {
    signedInApi();
    await openNewHabit();
    await userEvent.click(screen.getByRole('radio', { name: 'Skip for now' }));
    await next();
    await userEvent.type(await screen.findByLabelText('Habit name'), 'Read');
    await next();
    await stepHeading('Obvious');

    await next();
    expect(await screen.findByText('What will you do?')).toBeInTheDocument();
    expect(screen.getByText('When will you do it?')).toBeInTheDocument();
    expect(screen.getByText('Where will you do it?')).toBeInTheDocument();
    expect(screen.getByLabelText('I will…')).toHaveFocus();
    expect(screen.getByRole('heading', { level: 2, name: 'Obvious' })).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('I will…'), 'read');
    fireEvent.change(screen.getByLabelText('At'), { target: { value: '07:00' } });
    await userEvent.type(screen.getByLabelText('In'), 'bed');
    await next();
    await next();
    await stepHeading('Easy');
    await next();
    expect(await screen.findByText(MISSING_TWO_MINUTE_VERSION)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Easy' })).toBeInTheDocument();
  });

  it('updates the Habit Card preview live', async () => {
    signedInApi();
    await openNewHabit();
    await userEvent.type(screen.getByLabelText('Identity statement'), 'I am a runner');
    expect(within(preview()).getByText('I am a runner')).toBeInTheDocument();
    await next();
    await userEvent.type(await screen.findByLabelText('Habit name'), 'Run');
    expect(within(preview()).getByRole('heading', { name: 'Run' })).toBeInTheDocument();
    await next();
    await userEvent.type(await screen.findByLabelText('I will…'), 'run 2 km');
    expect(within(preview()).getByText('I will run 2 km.')).toBeInTheDocument();
  });

  it('fills a field from an example, ready to edit', async () => {
    signedInApi();
    await openNewHabit();
    await userEvent.click(
      screen.getByRole('button', { name: 'Use example: I am someone who moves every day' }),
    );
    expect(screen.getByLabelText('Identity statement')).toHaveValue(
      'I am someone who moves every day',
    );
    expect(screen.getByLabelText('Identity statement')).toHaveFocus();
  });

  it('starts from a common habit: its name, icon and examples', async () => {
    signedInApi();
    await openNewHabit();
    await userEvent.click(screen.getByRole('radio', { name: 'Skip for now' }));
    await next();
    await userEvent.click(await screen.findByRole('button', { name: /Reading/ }));
    expect(screen.getByLabelText('Habit name')).toHaveValue('Read');
    // The icon field opens a grid sheet, on the icon chosen.
    await userEvent.click(screen.getByRole('button', { name: /^Icon/ }));
    const icons = await screen.findByRole('dialog', { name: 'Icon' });
    expect(within(icons).getByRole('radio', { name: 'Icon 📖' })).toBeChecked();
    expect(within(icons).getByRole('radio', { name: 'Icon 📖' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await next();
    expect(
      await screen.findByRole('button', { name: 'Use example: read 10 pages' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('At')).toHaveValue('21:30');
  });

  it('starts from a library template: the whole design is filled in to edit', async () => {
    signedInApi();
    await openNewHabit();
    await userEvent.click(screen.getByRole('radio', { name: 'Skip for now' }));
    await next();
    await userEvent.click(screen.getByRole('button', { name: 'Browse the template library' }));
    const library = await screen.findByRole('dialog', { name: 'Template library' });
    await userEvent.click(within(library).getByRole('button', { name: /Drink more water/ }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Template library' })).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText('Habit name')).toHaveValue('Drink water');
    await next();
    expect(await screen.findByLabelText('I will…')).toHaveValue('drink a glass of water');
    expect(screen.getByLabelText('At')).toHaveValue('07:30');
    expect(screen.getByLabelText('In')).toHaveValue('the kitchen');
  });

  it('links an existing identity, preselected from the identity page', async () => {
    const runner = testIdentity();
    const reader = testIdentity({
      id: '5d6e7f80-9a1b-4c2d-8e3f-4a5b6c7d8e9f',
      statement: 'I am a reader',
    });
    const api = signedInApi(designerRoutes({ identities: [runner, reader], habits: [] }).routes);
    await openNewHabit(`/habits/new?identity=${reader.id}`);
    expect(screen.getByRole('radio', { name: 'I am a reader' })).toBeChecked();
    expect(within(preview()).getByText('I am a reader')).toBeInTheDocument();
    expect(api.callsTo('PUT /identities/:id')).toHaveLength(0);
  });
});

describe('Designer: the soft limit on new habits', () => {
  const startedToday = (index: number) =>
    testHabit({
      id: `9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c0${index}`,
      name: `New habit ${index}`,
      startDate: toLocalDate(new Date()),
    });
  const warning = /habits in their first two weeks/;

  it('warns gently before a fourth habit in its first two weeks, but doesn’t block it', async () => {
    const habits = [1, 2, 3].map(startedToday);
    signedInApi(designerRoutes({ identities: [testIdentity()], habits }).routes);
    await openNewHabit();
    expect(screen.getByText(warning)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('says nothing with fewer than three', async () => {
    const habits = [1, 2].map(startedToday);
    signedInApi(designerRoutes({ identities: [testIdentity()], habits }).routes);
    await openNewHabit();
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });
});

describe('Designer: the flow', () => {
  it('shows its steps as a segmented progress: reached steps can be jumped to', async () => {
    signedInApi();
    await openNewHabit();
    const steps = screen.getByRole('navigation', { name: 'Designer steps' });
    expect(within(steps).getByText('Step 1 of 9')).toBeInTheDocument();
    expect(within(steps).getByRole('button', { name: '1. Identity' })).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(within(steps).getByRole('button', { name: '2. Basics' })).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Identity statement'), 'I am a reader');
    await next();
    // The new step's heading takes focus.
    expect(await stepHeading('Basics')).toHaveFocus();
    expect(within(steps).getByText('Step 2 of 9')).toBeInTheDocument();
    await userEvent.click(within(steps).getByRole('button', { name: '1. Identity' }));
    expect(await stepHeading('Identity')).toHaveFocus();
    expect(within(steps).getByRole('button', { name: '2. Basics' })).toBeEnabled();
  });

  it('× leaves at once without a draft', async () => {
    signedInApi();
    const { router } = await openNewHabit();
    await userEvent.click(screen.getByRole('link', { name: 'Close' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Habits' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/habits');
  });

  it('× asks before leaving a draft, which stays on the device unless discarded', async () => {
    signedInApi();
    const first = await openNewHabit();
    await userEvent.type(screen.getByLabelText('Identity statement'), 'I am a writer');

    await userEvent.click(screen.getByRole('link', { name: 'Close' }));
    const ask = screen.getByRole('dialog', { name: 'Leave the Designer?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Keep designing' }));
    expect(screen.getByLabelText('Identity statement')).toHaveValue('I am a writer');

    await userEvent.click(screen.getByRole('link', { name: 'Close' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Leave the Designer?' })).getByRole('button', {
        name: 'Leave',
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Habits' })).toBeInTheDocument();
    expect(first.router.state.location.pathname).toBe('/habits');
    first.unmount();

    // The draft was kept…
    const second = renderApp('/habits/new');
    expect(await screen.findByText('We restored your unsaved draft.')).toBeInTheDocument();
    expect(screen.getByLabelText('Identity statement')).toHaveValue('I am a writer');
    // …until it's discarded on the way out.
    await userEvent.click(screen.getByRole('link', { name: 'Close' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Leave the Designer?' })).getByRole('button', {
        name: 'Discard draft',
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Habits' })).toBeInTheDocument();
    second.unmount();
    renderApp('/habits/new');
    await stepHeading('Identity');
    expect(screen.queryByText('We restored your unsaved draft.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Identity statement')).toHaveValue('');
  });

  it('picks a colour from a grid sheet: a tap chooses it and closes the sheet', async () => {
    signedInApi();
    await openNewHabit();
    await userEvent.click(screen.getByRole('radio', { name: 'Skip for now' }));
    await next();
    await stepHeading('Basics');
    const colour = screen.getByRole('button', { name: /^Colour/ });
    expect(colour).toHaveTextContent('Teal');
    await userEvent.click(colour);
    const sheet = await screen.findByRole('dialog', { name: 'Colour' });
    expect(within(sheet).getByRole('radio', { name: 'Teal' })).toBeChecked();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Violet' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(colour).toHaveTextContent('Violet');
    expect(colour).toHaveFocus();
  });

  it('the Habit Card preview peeks above the buttons, and opens', async () => {
    signedInApi();
    await openNewHabit();
    const handle = screen.getByRole('button', { name: 'Preview' });
    expect(handle).toHaveAttribute('aria-expanded', 'false');
    // Its content is always there for screen readers.
    expect(preview()).toBeInTheDocument();
    await userEvent.click(handle);
    expect(handle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    expect(handle).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('Designer: a habit to break', () => {
  it('switches every law to its inversion, and needs one strategy', async () => {
    signedInApi();
    await openNewHabit();
    await userEvent.click(screen.getByRole('radio', { name: 'Skip for now' }));
    await next();
    await userEvent.click(await screen.findByRole('radio', { name: 'Break a habit' }));
    expect(screen.getByLabelText('Habit to break')).toBeInTheDocument();
    for (const law of ['Invisible', 'Unattractive', 'Difficult', 'Unsatisfying']) {
      expect(screen.getByRole('button', { name: new RegExp(law) })).toBeInTheDocument();
    }
    await userEvent.type(screen.getByLabelText('Habit to break'), 'No phone in bed');
    await next();

    await stepHeading('Invisible');
    expect(screen.getByText(/how will you remove or hide the cue/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('I will…')).not.toBeInTheDocument();
    await next();
    await stepHeading('Unattractive');
    expect(screen.getByLabelText('The real costs')).toBeInTheDocument();
    await next();
    await stepHeading('Difficult');
    expect(screen.queryByLabelText('2-minute version')).not.toBeInTheDocument();
    await next();
    expect(await screen.findByText(/Add at least one way to break it/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Friction added 1'), 'Log out of social apps');
    await next();
    await stepHeading('Unsatisfying');
    expect(screen.getByLabelText('Immediate cost')).toBeInTheDocument();
    await next();
    expect(await screen.findByText('Tracked as clean days.')).toBeInTheDocument();
    expect(
      within(preview()).getByText('Friction added: Log out of social apps.'),
    ).toBeInTheDocument();
  });
});

describe('Designer: the draft', () => {
  it('survives leaving the page (or a reload), and can be started over', async () => {
    signedInApi();
    const first = await openNewHabit();
    await userEvent.type(screen.getByLabelText('Identity statement'), 'I am a writer');
    await next();
    await userEvent.type(await screen.findByLabelText('Habit name'), 'Journal');
    first.unmount();

    await act(async () => {
      renderApp('/habits/new');
      await Promise.resolve();
    });
    expect(await screen.findByText('We restored your unsaved draft.')).toBeInTheDocument();
    expect(await screen.findByLabelText('Habit name')).toHaveValue('Journal');

    // Starting over throws the draft away, so it asks first.
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    const confirm = screen.getByRole('dialog', { name: 'Start over?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByLabelText('Habit name')).toHaveValue('Journal');

    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Start over?' })).getByRole('button', {
        name: 'Discard draft',
      }),
    );
    expect(await screen.findByLabelText('Identity statement')).toHaveValue('');
    expect(screen.queryByText('We restored your unsaved draft.')).not.toBeInTheDocument();
  });

  it('is deleted once the habit is saved', async () => {
    signedInApi();
    const first = await openNewHabit();
    await designBuildHabit();
    await userEvent.click(screen.getByRole('button', { name: 'Save habit' }));
    await screen.findByText(/Habit saved/);
    first.unmount();

    renderApp('/habits/new');
    await stepHeading('Identity');
    expect(screen.queryByText('We restored your unsaved draft.')).not.toBeInTheDocument();
  });
});

describe('Designer: editing', () => {
  const started = testHabit(); // started 2026-11-01

  it('sends only the changed fields with If-Match and today', async () => {
    const api = signedInApi(designerRoutes({ identities: [], habits: [started] }).routes);
    const { router } = renderApp(`/habits/${started.id}/edit`);
    await stepHeading('Basics');
    expect(screen.getByRole('radio', { name: 'Build a habit' })).toBeDisabled();

    const name = screen.getByLabelText('Habit name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Evening run');
    await userEvent.click(screen.getByRole('button', { name: /Schedule/ }));
    expect(await screen.findByLabelText('Start date')).toHaveAttribute('readonly');
    await userEvent.click(screen.getByRole('radio', { name: 'Every day' }));
    await userEvent.click(screen.getByRole('button', { name: /Habit Card/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/Changes saved/)).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo('PATCH /habits/:id')).toHaveLength(1));
    const call = api.callsTo('PATCH /habits/:id')[0]!;
    expect(call.headers.get('If-Match')).toBe('1');
    expect(call.body).toEqual({
      name: 'Evening run',
      schedule: { type: 'daily' },
      today: toLocalDate(),
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Evening run' }),
    ).toBeInTheDocument();
    // Its page opens on the Habit Card, which shows the change.
    expect(router.state.location.hash).toBe('#design');
    expect(screen.getByRole('tab', { name: 'Design' })).toHaveAttribute('aria-selected', 'true');
  });

  it('opens on the step asked for (e.g. from a slip-up diagnostic)', async () => {
    signedInApi(designerRoutes({ identities: [], habits: [started] }).routes);
    renderApp(`/habits/${started.id}/edit?step=easy`);
    expect(await stepHeading('Easy')).toBeInTheDocument();
    expect(screen.getByLabelText('2-minute version')).toHaveValue('Put on running shoes');
  });

  it('shows the conflict prompt when another device saved first, and can keep my changes', async () => {
    const backend = designerRoutes({ identities: [], habits: [started] });
    const api = signedInApi(backend.routes);
    renderApp(`/habits/${started.id}/edit`);
    await stepHeading('Basics');

    // Meanwhile, the phone renames it.
    backend.state.habits = [{ ...started, name: 'Run on the phone', version: 2 }];

    const name = screen.getByLabelText('Habit name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Run on the laptop');
    await userEvent.click(screen.getByRole('button', { name: /Habit Card/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Updated on another device' });
    expect(dialog).toHaveTextContent('“Morning run” was changed on another device');
    expect(within(dialog).getByRole('button', { name: 'Use the latest version' })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep my changes' }));

    await waitFor(() => expect(api.callsTo('PATCH /habits/:id')).toHaveLength(2));
    const [refused, kept] = api.callsTo('PATCH /habits/:id');
    expect(refused!.headers.get('If-Match')).toBe('1');
    expect(kept!.headers.get('If-Match')).toBe('2');
    expect(kept!.body).toMatchObject({ name: 'Run on the laptop' });
    await waitFor(() =>
      expect(backend.state.habits[0]).toMatchObject({ name: 'Run on the laptop', version: 3 }),
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('"Use the latest version" keeps the other device’s change', async () => {
    const backend = designerRoutes({ identities: [], habits: [started] });
    const api = signedInApi(backend.routes);
    renderApp(`/habits/${started.id}/edit`);
    await stepHeading('Basics');
    backend.state.habits = [{ ...started, name: 'Run on the phone', version: 2 }];

    const name = screen.getByLabelText('Habit name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Run on the laptop');
    await userEvent.click(screen.getByRole('button', { name: /Habit Card/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Use the latest version' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Run on the phone' }),
    ).toBeInTheDocument();
    expect(api.callsTo('PATCH /habits/:id')).toHaveLength(1);
  });

  it('an archived habit must be restored before it can be edited', async () => {
    signedInApi(
      designerRoutes({ identities: [], habits: [{ ...started, status: 'archived' }] }).routes,
    );
    renderApp(`/habits/${started.id}/edit`);
    expect(await screen.findByText(/This habit is archived/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });
});

describe('Designer: from the Scorecard', () => {
  it('opens on Basics with the prefill applied, cut to the limits (§10)', async () => {
    signedInApi();
    const { router } = renderApp(`/habits/new?kind=break&name=${'x'.repeat(80)}&nonsense=1`);
    expect(await stepHeading('Basics')).toBeInTheDocument();
    expect(await screen.findByLabelText('Habit to break')).toHaveValue('x'.repeat(60));
    expect(screen.getByRole('radio', { name: /Break/ })).toBeChecked();
    // Consumed at once (nothing to ask about): dropped from the URL, so a reload doesn't re-ask.
    // Unrelated params (here, the unknown one) are left alone.
    await waitFor(() => expect(router.state.location.search).toBe('?nonsense=1'));
  });

  it('can still be saved with no identity to link, though Identity is skipped', async () => {
    // No identities exist: without the fix, the skipped Identity step defaults to a *new*
    // identity with no statement typed, which fails validation, invisibly, at Save.
    const backend = trackerRoutes({ identities: [], habits: [], entries: [] });
    const api = signedInApi(backend.routes);
    renderApp('/habits/new?kind=break&name=Doomscroll');
    await stepHeading('Basics');
    expect(screen.getByLabelText('Habit to break')).toHaveValue('Doomscroll');
    await next();
    await stepHeading('Invisible');
    await userEvent.type(screen.getByLabelText('Hide the cue'), 'Leave the phone in another room');
    await next();
    await stepHeading('Unattractive');
    await next();
    await stepHeading('Difficult');
    await next();
    await stepHeading('Unsatisfying');
    await next();
    await stepHeading('Schedule');
    await next();
    await stepHeading('Slip-up plans');
    await next();
    await stepHeading('Habit Card');
    await userEvent.click(screen.getByRole('button', { name: 'Save habit' }));

    await waitFor(() => expect(api.callsTo('PUT /habits/:id')).toHaveLength(1));
    expect(backend.state.habits).toHaveLength(1);
    expect(screen.queryByText('Something still needs your attention on this step.')).toBeNull();
  });

  it('asks before replacing a draft; keeping it drops the prefill for good', async () => {
    signedInApi();
    const first = await openNewHabit();
    await userEvent.type(screen.getByLabelText('Identity statement'), 'I am a writer');
    await next();
    await userEvent.type(await screen.findByLabelText('Habit name'), 'Journal');
    first.unmount();

    const second = await act(async () => {
      const view = renderApp('/habits/new?name=Doomscroll&kind=break');
      await Promise.resolve();
      return view;
    });
    const ask = await screen.findByRole('dialog', { name: 'Replace your draft?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Keep my draft' }));
    expect(screen.getByLabelText('Habit name')).toHaveValue('Journal');
    // Kept, not applied: still dropped from the URL, so a reload doesn't ask again either.
    await waitFor(() => expect(second.router.state.location.search).toBe(''));

    // Starting over afterwards must not bring the dropped prefill back.
    await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Start over?' })).getByRole('button', {
        name: 'Discard draft',
      }),
    );
    expect(await screen.findByLabelText('Identity statement')).toHaveValue('');
    expect(await stepHeading('Identity')).toBeInTheDocument();
  });

  it('replaces the draft with the prefill when asked', async () => {
    signedInApi();
    const first = await openNewHabit();
    await userEvent.type(screen.getByLabelText('Identity statement'), 'I am a writer');
    await next();
    await userEvent.type(await screen.findByLabelText('Habit name'), 'Journal');
    first.unmount();

    const second = await act(async () => {
      const view = renderApp('/habits/new?name=Doomscroll&kind=break');
      await Promise.resolve();
      return view;
    });
    const ask = await screen.findByRole('dialog', { name: 'Replace your draft?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Discard draft' }));
    expect(await screen.findByLabelText('Habit to break')).toHaveValue('Doomscroll');
    await waitFor(() => expect(second.router.state.location.search).toBe(''));
  });

  it('offers + and = behaviours as stack anchors, copied as text (SC-5)', async () => {
    const day = (id: string, behavior: string, rating: 'positive' | 'negative' | 'neutral') =>
      testScorecardItem({ id: `3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a${id}`, behavior, rating });
    signedInApi({
      ...trackerRoutes({ identities: [], habits: [], entries: [] }).routes,
      ...scorecardRoutes([
        day('21', 'Check my phone', 'negative'),
        day('22', 'Make coffee', 'positive'),
        day('23', 'Take a shower', 'neutral'),
      ]).routes,
    });
    renderApp('/habits/new?anchor=Take%20a%20shower');
    await stepHeading('Basics');
    await userEvent.type(screen.getByLabelText('Habit name'), 'Stretch');
    await next();
    await stepHeading('Obvious');
    // The link prefilled the anchor.
    expect(screen.getByLabelText('After I…')).toHaveValue('Take a shower');

    const picker = await screen.findByLabelText('Or start from your Scorecard');
    expect(within(picker).queryByRole('option', { name: 'Check my phone' })).toBeNull();
    await userEvent.selectOptions(picker, 'Make coffee');
    expect(screen.getByLabelText('After I…')).toHaveValue('Make coffee');
    // The select itself reflects the choice, not the placeholder: it stays navigable (a select
    // stuck showing the placeholder re-fires its first option on every arrow key on Windows).
    expect(picker).toHaveValue('3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a22');

    // Picking a second behaviour (not just re-picking the same one) updates the anchor again.
    await userEvent.selectOptions(picker, 'Take a shower');
    expect(screen.getByLabelText('After I…')).toHaveValue('Take a shower');
    expect(picker).toHaveValue('3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a23');

    // Editing the anchor by hand drops the picker back to its placeholder.
    await userEvent.type(screen.getByLabelText('After I…'), ', slowly');
    expect(picker).toHaveValue('');
  });
});
