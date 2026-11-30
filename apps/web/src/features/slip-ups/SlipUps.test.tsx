import {
  type Habit,
  ifThenSentence,
  MISSING_RECOVERY_ACTION,
  MISSING_WHAT_HAPPENED,
} from '@habit/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { testHabit, testIdentity } from '../../test/mock-designer-api';
import { testPlan, testSlipUp } from '../../test/mock-planner-api';
import { testEntry, type TrackerState, trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

/*
 * The Slip-up Planner (docs/modules/03-slip-up-planner.md §6) in the whole app, against the fake
 * API. The device's date is Tuesday 10 November 2026.
 */

const runner = testIdentity();

/** A daily build habit at 07:00 in the park, started on Monday 2 November. */
const run: Habit = (() => {
  const base = testHabit();
  const schedule = { type: 'daily' } as const;
  const measure = { type: 'check' } as const;
  return {
    ...base,
    id: '11111111-1111-4111-8111-111111111111',
    identityId: runner.id,
    schedule,
    scheduleHistory: [{ from: '2026-11-02', schedule }],
    measure,
    levelHistory: [{ date: '2026-11-02', level: 1, measure }],
    startDate: '2026-11-02',
    design: { ...base.design, obvious: { ...base.design.obvious, habitStack: undefined } },
  };
})();

function setup(state: Partial<TrackerState> = {}) {
  const backend = trackerRoutes({
    identities: [runner],
    habits: [run],
    // Done every day up to Sunday 8; Monday 9 (yesterday) was missed.
    entries: [
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
      '2026-11-08',
    ].map((date) => testEntry(run.id, date, 'done')),
    plans: [],
    slipUps: [],
    ...state,
  });
  const api = signedInApi(backend.routes);
  return { api, backend };
}

const click = (name: string | RegExp, within_: HTMLElement = document.body) =>
  userEvent.click(within(within_).getByRole('button', { name }));
const slipSheet = () => screen.findByRole('dialog', { name: 'What got in the way?' });
const banner = () => screen.findByRole('region', { name: 'Never miss twice: Morning run' });

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 10, 9, 0));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Slip-up sheet', () => {
  it('“I slipped” marks the day missed, then logs the slip in 4 steps, with a new plan', async () => {
    const plan = testPlan(run.id, {
      category: 'energy',
      ifTrigger: 'I’m exhausted after work',
      thenResponse: 'walk for 5 minutes',
    });
    const other = testPlan(run.id, { category: 'travel', ifTrigger: 'I’m travelling' });
    const { api, backend } = setup({ plans: [other, plan] });
    renderApp('/');
    await screen.findByRole('list', { name: 'Today’s habits' });

    await click('More options for Morning run');
    await click(/I slipped/);
    const sheet = await slipSheet();
    expect(within(sheet).getByText('Morning run · Today')).toBeInTheDocument();

    // 1. What happened? Both are needed.
    expect(within(sheet).getByText('Step 1 of 4')).toBeInTheDocument();
    expect(within(sheet).getByText('Facts, not blame.')).toBeInTheDocument();
    await click('Next', sheet);
    expect(within(sheet).getByText('Pick what got in the way')).toBeInTheDocument();
    expect(within(sheet).getByText(MISSING_WHAT_HAPPENED)).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Energy' }));
    await userEvent.type(within(sheet).getByLabelText('What happened'), 'Fell asleep on the sofa');
    await click('Next', sheet);

    // 2. Did a plan apply? Plans for the same kind of obstacle first.
    const planChoices = within(sheet).getByRole('group', { name: 'Which plan applied?' });
    expect(
      within(planChoices)
        .getAllByRole('radio')
        .map((radio) => radio.parentElement?.textContent),
    ).toEqual([ifThenSentence(plan), ifThenSentence(other), 'No plan covered this']);
    await userEvent.click(within(sheet).getByRole('radio', { name: ifThenSentence(plan) }));
    await click('Next', sheet);
    expect(within(sheet).getByText('Say how the plan went')).toBeInTheDocument();
    await userEvent.click(
      within(sheet).getByRole('radio', { name: 'I used it, but it didn’t help this time' }),
    );
    await click('Next', sheet);

    // 3. Which law was weakest?
    await userEvent.click(
      within(sheet).getByRole('radio', { name: 'Easy: Was it too big, or too much hassle?' }),
    );
    await click('Next', sheet);

    // 4. The recovery action, pre-filled; and "Save as a new if-then plan".
    expect(within(sheet).getByLabelText('Recovery action')).toHaveValue(
      'Tomorrow: put on running shoes at 7:00 in the park',
    );
    await userEvent.click(
      within(sheet).getByRole('checkbox', { name: 'Save as a new if-then plan' }),
    );
    expect(within(sheet).getByLabelText('If…')).toHaveValue('fell asleep on the sofa');
    expect(within(sheet).getByLabelText('then I will…')).toHaveValue(
      'do the 2-minute version: put on running shoes',
    );
    await click('Save', sheet);

    // Done: the weakest law links to its Designer step.
    expect(
      await within(sheet).findByText('Logged. Every slip makes the system stronger.'),
    ).toBeInTheDocument();
    expect(
      within(sheet).getByRole('link', { name: 'Strengthen “Easy” in the Designer' }),
    ).toHaveAttribute('href', `/habits/${run.id}/edit?step=easy`);
    await click('Done', sheet);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await waitFor(() => expect(api.callsTo('PUT /slip-ups/:id')).toHaveLength(1));
    const entryCall = api.callsTo('PUT /habits/:habitId/entries/:date')[0]!;
    const slipCall = api.callsTo('PUT /slip-ups/:id')[0]!;
    expect(entryCall.body).toMatchObject({ status: 'missed' });
    expect(api.calls.indexOf(entryCall)).toBeLessThan(api.calls.indexOf(slipCall));
    expect(slipCall.body).toMatchObject({
      habitId: run.id,
      date: '2026-11-10',
      category: 'energy',
      whatHappened: 'Fell asleep on the sofa',
      obstaclePlanId: plan.id,
      planOutcome: 'used-failed',
      lawToStrengthen: 'easy',
      recoveryAction: 'Tomorrow: put on running shoes at 7:00 in the park',
      newPlan: {
        category: 'energy',
        ifTrigger: 'fell asleep on the sofa',
        thenResponse: 'do the 2-minute version: put on running shoes',
      },
    });
    expect(backend.state.plans).toHaveLength(3);
    expect(backend.state.plans!.find((p) => p.id === plan.id)?.timesUsed).toBe(1);
  });

  it('every slip ends with a recovery action', async () => {
    const { api } = setup();
    renderApp('/');
    await click('What got in the way of Morning run?', await banner());
    const sheet = await slipSheet();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Time' }));
    await userEvent.type(within(sheet).getByLabelText('What happened'), 'Overslept');
    await click('Next', sheet);
    // No plans yet: the step says so.
    expect(within(sheet).getByText(/No if-then plans for this habit yet/)).toBeInTheDocument();
    await click('Next', sheet);
    await click('Next', sheet);
    await userEvent.clear(within(sheet).getByLabelText('Recovery action'));
    await click('Save', sheet);
    expect(within(sheet).getByText(MISSING_RECOVERY_ACTION)).toBeInTheDocument();
    expect(api.callsTo('PUT /slip-ups/:id')).toHaveLength(0);
  });
});

describe('Never miss twice + slip-ups (§3.3)', () => {
  it('“What got in the way?” logs yesterday’s slip; the banner then shows its next step, offline too', async () => {
    const { api } = setup();
    renderApp('/');
    expect(await banner()).toHaveTextContent(
      'You missed “Morning run” yesterday. Do the 2-minute version today: Put on running shoes.',
    );

    setOnline(false);
    await click('What got in the way of Morning run?', await banner());
    const sheet = await slipSheet();
    expect(
      within(sheet).getByText(/^Morning run · Monday, (9 November|November 9)$/),
    ).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Time' }));
    await userEvent.type(within(sheet).getByLabelText('What happened'), 'Overslept');
    await click('Next', sheet);
    await click('Next', sheet);
    await click('Next', sheet);
    // Slipped yesterday, and today is due: the next chance is today.
    const action = within(sheet).getByLabelText('Recovery action');
    expect(action).toHaveValue('Today: put on running shoes at 7:00 in the park');
    await userEvent.clear(action);
    await userEvent.type(action, 'Today at lunch: shoes on, 5-minute walk');
    await click('Save', sheet);
    await click('Done', sheet);

    expect(await banner()).toHaveTextContent(
      'You missed “Morning run” yesterday. Your next step: Today at lunch: shoes on, 5-minute walk',
    );
    expect(
      screen.queryByRole('button', { name: 'What got in the way of Morning run?' }),
    ).not.toBeInTheDocument();
    expect(api.callsTo('PUT /slip-ups/:id')).toHaveLength(0);

    setOnline(true);
    await waitFor(() => expect(api.callsTo('PUT /slip-ups/:id')).toHaveLength(1));
    expect(api.callsTo('PUT /slip-ups/:id')[0]!.body).toMatchObject({ date: '2026-11-09' });
  });

  it('a slip already logged for the missed day: its recovery action is shown straight away', async () => {
    setup({
      slipUps: [
        testSlipUp(run.id, '2026-11-09', { recoveryAction: 'Run at lunch instead, 10 minutes' }),
      ],
    });
    renderApp('/');
    expect(await banner()).toHaveTextContent('Your next step: Run at lunch instead, 10 minutes');
  });
});

describe('If-then plans on the habit’s page (SP-1, SP-2)', () => {
  it('add from a starter example, edit, disable and delete a plan', async () => {
    const { api } = setup();
    // The link to #plans (the restart-small card's "Add an if-then plan") opens Plans.
    renderApp(`/habits/${run.id}#plans`);
    let card = await screen.findByRole('region', { name: 'If-then plans' });
    expect(screen.getByRole('tab', { name: 'Plans' })).toHaveAttribute('aria-selected', 'true');
    expect(within(card).getByText(/No if-then plans yet/)).toBeInTheDocument();

    await click('Add an if-then plan', card);
    // The "then" starts as the habit's 2-minute version.
    expect(within(card).getByLabelText('then I will…')).toHaveValue(
      'do the 2-minute version: put on running shoes',
    );
    await userEvent.click(within(card).getByRole('radio', { name: 'Travel' }));
    await click('Use this example', card);
    await click('Add plan', card);

    const sentence = 'If I’m travelling, then I will do a 10-minute hotel-room version.';
    const list = within(card).getByRole('list', { name: 'If-then plans for Morning run' });
    expect(within(list).getByText(sentence)).toBeInTheDocument();
    expect(within(list).getByText('Not used yet')).toBeInTheDocument();
    // The Habit Card (Design) lists it too.
    await userEvent.click(screen.getByRole('tab', { name: 'Design' }));
    expect(
      screen.getByText('If I’m travelling → do a 10-minute hotel-room version.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Plans' }));
    card = screen.getByRole('region', { name: 'If-then plans' });
    await waitFor(() => expect(api.callsTo('PUT /plans/:id')).toHaveLength(1));
    expect(api.callsTo('PUT /plans/:id')[0]!.body).toEqual({
      habitId: run.id,
      category: 'travel',
      ifTrigger: 'I’m travelling',
      thenResponse: 'do a 10-minute hotel-room version',
      active: true,
    });

    await click(`Edit: ${sentence}`, card);
    const then = within(card).getByLabelText('then I will…');
    await userEvent.clear(then);
    await userEvent.type(then, 'do 10 push-ups in the hotel room');
    await click('Save plan', card);
    const edited = 'If I’m travelling, then I will do 10 push-ups in the hotel room.';
    expect(await within(card).findByText(edited)).toBeInTheDocument();

    await click(`Disable: ${edited}`, card);
    expect(await within(card).findByText('Disabled')).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo('PATCH /plans/:id')).toHaveLength(2));
    expect(
      api.callsTo('PATCH /plans/:id').map((call) => [call.headers.get('If-Match'), call.body]),
    ).toEqual([
      [
        '1',
        {
          category: 'travel',
          ifTrigger: 'I’m travelling',
          thenResponse: 'do 10 push-ups in the hotel room',
        },
      ],
      ['2', { active: false }],
    ]);

    await click(`Delete: ${edited}`, card);
    expect(await within(card).findByText(/No if-then plans yet/)).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo('DELETE /plans/:id')).toHaveLength(1));
  });

  it('the slip-up log: newest first, deleted plans named, the law links to its Designer step', async () => {
    const live = testPlan(run.id, { ifTrigger: 'it rains', thenResponse: 'run on the treadmill' });
    const gone = { ...testPlan(run.id, { ifTrigger: 'I oversleep' }), deleted: true };
    setup({
      plans: [live, gone],
      slipUps: [
        testSlipUp(run.id, '2026-11-03', {
          whatHappened: 'Overslept again',
          obstaclePlanId: gone.id,
          planOutcome: 'used-failed',
        }),
        testSlipUp(run.id, '2026-11-09', {
          whatHappened: 'Heavy rain',
          obstaclePlanId: live.id,
          planOutcome: 'used-worked',
          lawToStrengthen: 'obvious',
          recoveryAction: 'Today: treadmill at 7:00',
        }),
      ],
    });
    renderApp(`/habits/${run.id}#slip-ups`);
    const log = await screen.findByRole('list', { name: 'Slip-ups for Morning run' });
    const items = within(log).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Heavy rain');
    expect(items[0]).toHaveTextContent(
      'Plan used, and it helped: If it rains, then I will run on the treadmill.',
    );
    expect(items[0]).toHaveTextContent('Next step: Today: treadmill at 7:00');
    expect(within(items[0]!).getByRole('link', { name: 'Strengthen it' })).toHaveAttribute(
      'href',
      `/habits/${run.id}/edit?step=obvious`,
    );
    expect(items[1]).toHaveTextContent('Plan used, but it didn’t help this time (a deleted plan)');

    const patterns = screen.getByRole('region', { name: 'Slip patterns' });
    expect(patterns).toHaveTextContent('Time (2)');
    expect(patterns).toHaveTextContent('Weakest lawObvious');
    expect(patterns).toHaveTextContent('Plans, when usedHelped 1 of 2 times');
    // The plan's use comes from the slip-ups.
    await userEvent.click(screen.getByRole('tab', { name: 'Plans' }));
    const plans = screen.getByRole('list', { name: 'If-then plans for Morning run' });
    expect(within(plans).getByText('Used once · helped 1')).toBeInTheDocument();
  });

  it('the Designer’s step 7 changes a saved habit’s plans directly', async () => {
    setup({
      plans: [testPlan(run.id, { ifTrigger: 'it rains', thenResponse: 'skip rope inside' })],
    });
    renderApp(`/habits/${run.id}/edit?step=plans`);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Slip-up plans' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('list', { name: 'If-then plans for Morning run' }),
    ).toHaveTextContent('If it rains, then I will skip rope inside.');
    expect(screen.getByRole('button', { name: 'Add an if-then plan' })).toBeInTheDocument();
  });
});
