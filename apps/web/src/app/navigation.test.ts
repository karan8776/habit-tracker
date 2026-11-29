import { describe, expect, it } from 'vitest';
import {
  detailScreen,
  flowScreen,
  navDirection,
  type Screen,
  screenOf,
  signedOutScreen,
  tabScreen,
  UNKNOWN_SCREEN,
} from './navigation';

const today: Screen = { ...tabScreen('today'), pathname: '/' };
const habits: Screen = { ...tabScreen('habits'), pathname: '/habits' };
const settings: Screen = { ...tabScreen('settings'), pathname: '/settings' };
const habit: Screen = { ...detailScreen('habits'), pathname: '/habits/h1' };
const identity: Screen = { ...detailScreen('habits'), pathname: '/identities/i1' };
const devices: Screen = { ...detailScreen('settings'), pathname: '/settings/devices' };
const designer: Screen = { ...flowScreen('habits'), pathname: '/habits/new' };
const editor: Screen = { ...flowScreen('habits'), pathname: '/habits/h1/edit' };
const login: Screen = { ...signedOutScreen, pathname: '/login' };
const signup: Screen = { ...signedOutScreen, pathname: '/signup' };

const push = { action: 'PUSH' } as const;

describe('navDirection', () => {
  it('crossfades between tabs, whichever way', () => {
    expect(navDirection(today, habits, push)).toBe('tab');
    expect(navDirection(habits, settings, { action: 'POP', delta: -1 })).toBe('tab');
    expect(navDirection(login, signup, push)).toBe('tab');
  });

  it('crossfades when another tab is tapped from deep inside one', () => {
    expect(navDirection(habit, today, push)).toBe('tab');
    expect(navDirection(devices, habits, push)).toBe('tab');
  });

  it('pushes going deeper, and pops going back up', () => {
    expect(navDirection(today, habit, push)).toBe('push');
    expect(navDirection(habit, editor, push)).toBe('push');
    expect(navDirection(today, designer, push)).toBe('push');
    expect(navDirection(habit, habits, push)).toBe('pop'); // ‹ Habits, or tapping the Habits tab
    expect(navDirection(devices, settings, push)).toBe('pop');
  });

  it('pops when a flow finishes or is closed, even onto a new screen', () => {
    expect(navDirection(designer, habit, push)).toBe('pop'); // saved: the new habit's page
    expect(navDirection(designer, habits, push)).toBe('pop'); // ×
    expect(navDirection(editor, habit, { action: 'REPLACE' })).toBe('pop');
  });

  it('pushes between two screens at the same level', () => {
    expect(navDirection(habit, identity, push)).toBe('push');
  });

  it('follows the browser history for back and forward', () => {
    expect(navDirection(habit, today, { action: 'POP', delta: -1 })).toBe('pop');
    expect(navDirection(today, habit, { action: 'POP', delta: 1 })).toBe('push');
    // Forward to a shallower screen is still forward.
    expect(navDirection(editor, habit, { action: 'POP', delta: 1 })).toBe('push');
  });

  it('guesses back when the history doesn’t say (a memory router)', () => {
    expect(navDirection(habit, today, { action: 'POP' })).toBe('pop');
    expect(navDirection(identity, habit, { action: 'POP' })).toBe('pop');
    expect(navDirection(today, habit, { action: 'POP' })).toBe('push');
  });

  it('doesn’t animate on the same screen (a filter in the query string)', () => {
    expect(navDirection(habits, habits, { action: 'REPLACE' })).toBe('none');
  });
});

describe('screenOf', () => {
  it('takes the deepest route that says what it is', () => {
    expect(
      screenOf([{ handle: undefined }, { handle: detailScreen('habits') }, { handle: undefined }]),
    ).toEqual({ kind: 'detail', tab: 'habits' });
    expect(screenOf([{ handle: tabScreen('today') }, { handle: flowScreen('habits') }])).toEqual({
      kind: 'flow',
      tab: 'habits',
    });
  });

  it('treats a page that isn’t in the route table as a detail screen', () => {
    expect(screenOf([{}, { handle: { other: true } }])).toBe(UNKNOWN_SCREEN);
  });
});
