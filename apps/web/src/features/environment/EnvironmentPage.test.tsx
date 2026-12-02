import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { environmentRoutes, testCue, testSpace } from '../../test/mock-environment-api';
import { renderApp } from '../../test/render-app';

const BEDROOM = '9c1a2b34-1111-4c0d-9e5f-6a7b8c9d0001';
const PHONE = '9c1a2b34-1111-4c0d-9e5f-6a7b8c9d0002';

const bedroom = (cues = [testCue()]) => testSpace({ id: BEDROOM, name: 'Bedroom', cues });
const phone = () =>
  testSpace({
    id: PHONE,
    name: 'Phone home screen',
    kind: 'screen',
    sortOrder: 1,
    cues: [],
  });

describe('Environment audit', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 1, 9, 0));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('starts empty, and adds a space from a starter chip', async () => {
    const backend = environmentRoutes();
    const api = signedInApi(backend.routes);
    renderApp('/habits/environment');
    expect(await screen.findByText('Your audit is empty.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Add a space' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add a space' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Screen' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Phone home screen' }));
    expect(within(sheet).getByLabelText('Name')).toHaveValue('Phone home screen');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add space' }));

    const region = await screen.findByRole('region', { name: 'Phone home screen' });
    expect(region).toHaveTextContent('Screen');
    expect(api.callsTo('PUT /environment/spaces/:id')[0]?.body).toEqual({
      name: 'Phone home screen',
      kind: 'screen',
    });
    expect(screen.getByRole('status')).toHaveTextContent('1 space · 0 helping · 0 hurting');
  });

  it('asks for a name before adding a space', async () => {
    signedInApi(environmentRoutes().routes);
    renderApp('/habits/environment');
    await userEvent.click(await screen.findByRole('button', { name: 'Add a space' }));
    const sheet = await screen.findByRole('dialog', { name: 'Add a space' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add space' }));
    expect(await within(sheet).findByText('Name the space')).toBeInTheDocument();
  });

  it('adds a cue that hurts, with a change, and one that helps', async () => {
    const backend = environmentRoutes([bedroom([])]);
    const api = signedInApi(backend.routes);
    renderApp('/habits/environment');
    await userEvent.click(await screen.findByRole('button', { name: 'Add a cue to Bedroom' }));

    const sheet = await screen.findByRole('dialog', { name: 'Add a cue' });
    // Hurts is the default, and the change's hint follows the effect.
    expect(within(sheet).getByRole('radio', { name: '− Hurts' })).toBeChecked();
    expect(within(sheet).getByLabelText('One change (optional)')).toHaveAttribute(
      'placeholder',
      'Hide it, move it or add friction',
    );
    await userEvent.type(
      within(sheet).getByLabelText('What is there, and what does it prompt?'),
      'Charger by the bed → scrolling',
    );
    await userEvent.type(
      within(sheet).getByLabelText('One change (optional)'),
      'Charge it in the kitchen',
    );
    await userEvent.click(within(sheet).getByRole('button', { name: 'Add cue' }));

    const region = await screen.findByRole('region', { name: 'Bedroom' });
    expect(await within(region).findByText('Charger by the bed → scrolling')).toBeInTheDocument();
    expect(api.callsTo('PUT /environment/cues/:id')[0]?.body).toMatchObject({
      spaceId: BEDROOM,
      effect: 'hurts',
      change: 'Charge it in the kitchen',
    });

    await userEvent.click(screen.getByRole('button', { name: 'Add a cue to Bedroom' }));
    const second = await screen.findByRole('dialog', { name: 'Add a cue' });
    await userEvent.click(within(second).getByRole('radio', { name: '+ Helps' }));
    expect(within(second).getByLabelText('One change (optional)')).toHaveAttribute(
      'placeholder',
      'Make it more visible or easier',
    );
    await userEvent.type(
      within(second).getByLabelText('What is there, and what does it prompt?'),
      'Book on the pillow',
    );
    await userEvent.click(within(second).getByRole('button', { name: 'Add cue' }));
    expect(await within(region).findByText('Book on the pillow')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 space · 1 helping · 1 hurting · 0 changes done · 1 to do',
    );
  });

  it('ticks a change done (today’s date) and unticks it', async () => {
    const backend = environmentRoutes([bedroom([testCue({ change: 'Charge it in the kitchen' })])]);
    const api = signedInApi(backend.routes);
    renderApp('/habits/environment');
    const box = await screen.findByRole('checkbox', { name: 'Done: Charge it in the kitchen' });
    expect(screen.getByRole('status')).toHaveTextContent('0 changes done · 1 to do');

    await userEvent.click(box);
    await waitFor(() => expect(box).toBeChecked());
    expect(api.callsTo('PATCH /environment/cues/:id')[0]?.body).toEqual({
      changeDoneOn: '2026-12-01',
    });
    expect(screen.getByRole('status')).toHaveTextContent('1 change done · 0 to do');

    await userEvent.click(box);
    await waitFor(() => expect(box).not.toBeChecked());
    expect(api.callsTo('PATCH /environment/cues/:id')[1]?.body).toEqual({ changeDoneOn: null });
  });

  it('links a cue to the Designer: a hurting cue breaks a habit, a helping one builds one', async () => {
    signedInApi(
      environmentRoutes([
        bedroom([
          testCue({ change: 'Charge it in the kitchen' }),
          testCue({
            id: '5d8e0f14-7a42-4a07-8a54-0c52b1d3e002',
            effect: 'helps',
            text: 'Book on the pillow',
          }),
        ]),
      ]).routes,
    );
    renderApp('/habits/environment');
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for cue: Charger next to the bed → scrolling',
      }),
    );
    expect(await screen.findByRole('link', { name: /Design a habit/ })).toHaveAttribute(
      'href',
      '/habits/new?kind=break&cue=Charge%20it%20in%20the%20kitchen',
    );
  });

  it('opens the Designer on a helping cue with the cue as the environment cue', async () => {
    signedInApi(
      environmentRoutes([bedroom([testCue({ effect: 'helps', text: 'Book on the pillow' })])])
        .routes,
    );
    renderApp('/habits/environment');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions for cue: Book on the pillow' }),
    );
    expect(await screen.findByRole('link', { name: /Design a habit/ })).toHaveAttribute(
      'href',
      '/habits/new?cue=Book%20on%20the%20pillow',
    );
  });

  it('edits a cue and removes one without asking', async () => {
    const api = signedInApi(environmentRoutes([bedroom()]).routes);
    renderApp('/habits/environment');
    const menu = 'Actions for cue: Charger next to the bed → scrolling';
    await userEvent.click(await screen.findByRole('button', { name: menu }));
    await userEvent.click(await screen.findByRole('button', { name: /Edit cue/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Edit cue' });
    const text = within(sheet).getByLabelText('What is there, and what does it prompt?');
    await userEvent.clear(text);
    await userEvent.type(text, 'Phone under the pillow');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Phone under the pillow')).toBeInTheDocument();
    expect(api.callsTo('PATCH /environment/cues/:id')[0]?.body).toMatchObject({
      text: 'Phone under the pillow',
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Actions for cue: Phone under the pillow' }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Remove cue/ }));
    await waitFor(() => expect(screen.queryByText('Phone under the pillow')).toBeNull());
    expect(api.callsTo('DELETE /environment/cues/:id')).toHaveLength(1);
  });

  it('removes a space with cues only after confirming, and an empty one at once', async () => {
    const api = signedInApi(environmentRoutes([bedroom(), phone()]).routes);
    renderApp('/habits/environment');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Bedroom' }));
    await userEvent.click(await screen.findByRole('button', { name: /Remove space/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Remove “Bedroom”?' });
    expect(confirm).toHaveTextContent('Its 1 cue will be removed too');
    expect(api.callsTo('DELETE /environment/spaces/:id')).toHaveLength(0);
    await userEvent.click(within(confirm).getByRole('button', { name: /Remove space and cues/ }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Bedroom' })).toBeNull());

    await userEvent.click(
      await screen.findByRole('button', { name: 'Actions for Phone home screen' }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Remove space/ }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Phone home screen' })).toBeNull(),
    );
    expect(api.callsTo('DELETE /environment/spaces/:id')).toHaveLength(2);
  });

  it('moves a space down', async () => {
    const api = signedInApi(environmentRoutes([bedroom(), phone()]).routes);
    renderApp('/habits/environment');
    await userEvent.click(await screen.findByRole('button', { name: 'Actions for Bedroom' }));
    await userEvent.click(await screen.findByRole('button', { name: /Move down/ }));
    await waitFor(() =>
      expect(
        screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
      ).toEqual(['Phone home screen', 'Bedroom']),
    );
    expect(api.callsTo('PUT /environment/spaces/order')[0]?.body).toEqual({
      ids: [PHONE, BEDROOM],
    });
  });

  it('can’t be changed offline, but stays readable', async () => {
    signedInApi(environmentRoutes([bedroom()]).routes);
    renderApp('/habits/environment');
    await screen.findByRole('region', { name: 'Bedroom' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(await screen.findByText('Available when online')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a space' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add a cue to Bedroom' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Actions for Bedroom' })).toBeDisabled();
    expect(screen.getByText('Charger next to the bed → scrolling')).toBeInTheDocument();
  });

  it('is reachable from the Habits screen', async () => {
    signedInApi(environmentRoutes().routes);
    renderApp('/habits');
    await userEvent.click(await screen.findByRole('link', { name: /Environment audit/ }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Environment audit' }),
    ).toBeInTheDocument();
  });
});
