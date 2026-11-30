import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { signedInApi } from '../../test/mock-api';
import { testHabit, testIdentity } from '../../test/mock-designer-api';
import { testEntry, trackerRoutes } from '../../test/mock-tracker-api';
import { renderApp } from '../../test/render-app';

const identity = testIdentity();
const habit = testHabit({ identityId: identity.id });
const entries = [
  testEntry(habit.id, '2026-11-02', 'done'),
  testEntry(habit.id, '2026-11-04', 'minimum'),
];

const exportFile = {
  format: 'habit-tracker-export',
  version: 1,
  exportedAt: '2026-11-28T08:00:00.000Z',
  identities: [identity],
  habits: [habit],
  entries,
};

const jsonFile = (content: unknown, name = 'backup.json') =>
  new File([typeof content === 'string' ? content : JSON.stringify(content)], name, {
    type: 'application/json',
  });

async function openData() {
  renderApp('/settings/data');
  return screen.findByRole('region', { name: 'Your data' });
}

describe('Settings → Your data', () => {
  it('exports everything as a JSON file', async () => {
    const backend = trackerRoutes({ identities: [identity], habits: [habit], entries });
    const api = signedInApi(backend.routes);
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:export');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const section = await openData();
    await userEvent.click(within(section).getByRole('button', { name: 'Export data' }));

    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(api.callsTo('GET /export')).toHaveLength(1);
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toMatch(/^habit-tracker-\d{4}-\d{2}-\d{2}\.json$/);
    const saved = JSON.parse(await createObjectURL.mock.calls[0]![0].text()) as typeof exportFile;
    expect(saved).toMatchObject({ format: 'habit-tracker-export', habits: [{ id: habit.id }] });
  });

  it('imports a file: shows what’s in it, then replaces after choosing so', async () => {
    const backend = trackerRoutes();
    const api = signedInApi(backend.routes);
    const section = await openData();

    await userEvent.upload(within(section).getByLabelText('Import a file'), jsonFile(exportFile));
    expect(
      await within(section).findByText(/1 habit, 1 identity and 2 check-ins/),
    ).toBeInTheDocument();
    expect(within(section).getByRole('radio', { name: 'Add what’s missing' })).toBeChecked();

    await userEvent.click(within(section).getByRole('radio', { name: 'Replace everything' }));
    expect(within(section).getByText(/This can’t be undone/)).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'Replace my data' }));

    expect(
      await within(section).findByText('Imported 1 habit, 1 identity and 2 check-ins.'),
    ).toBeInTheDocument();
    const [call] = api.callsTo('POST /import');
    expect(call?.query.get('mode')).toBe('replace');
    expect(backend.state.habits.map((h) => h.id)).toEqual([habit.id]);
  });

  it('says what’s wrong with a file that isn’t an export', async () => {
    const api = signedInApi(trackerRoutes().routes);
    const section = await openData();
    await userEvent.upload(within(section).getByLabelText('Import a file'), jsonFile('{ nope'));
    expect(await within(section).findByText('This file isn’t valid JSON.')).toBeInTheDocument();

    await userEvent.upload(
      within(section).getByLabelText('Import a file'),
      jsonFile({ ...exportFile, format: 'other' }),
    );
    expect(
      await within(section).findByText('This isn’t a Habit Tracker export file'),
    ).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
    expect(api.callsTo('POST /import')).toHaveLength(0);
  });

  it('is available only online', async () => {
    signedInApi(trackerRoutes().routes);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const section = await openData();
    expect(within(section).getByRole('button', { name: 'Export data' })).toBeDisabled();
    expect(within(section).getByLabelText('Import a file')).toBeDisabled();
    expect(within(section).getByText('Available when online')).toBeInTheDocument();
  });
});
