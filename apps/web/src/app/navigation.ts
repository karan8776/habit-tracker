import type { ComponentType, SVGProps } from 'react';
import {
  HabitsIcon,
  HabitsIconFilled,
  ReviewIcon,
  ReviewIconFilled,
  SettingsIcon,
  SettingsIconFilled,
  TodayIcon,
  TodayIconFilled,
} from '../components/icons';

export type TabId = 'today' | 'habits' | 'review' | 'settings';

export interface NavItem {
  tab: TabId;
  to: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** The filled icon shown on the active tab. */
  ActiveIcon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** The four main tabs (docs/04-ux-and-navigation.md §1). */
export const NAV_ITEMS: NavItem[] = [
  { tab: 'today', to: '/', label: 'Today', Icon: TodayIcon, ActiveIcon: TodayIconFilled },
  {
    tab: 'habits',
    to: '/habits',
    label: 'Habits',
    Icon: HabitsIcon,
    ActiveIcon: HabitsIconFilled,
  },
  {
    tab: 'review',
    to: '/review',
    label: 'Review',
    Icon: ReviewIcon,
    ActiveIcon: ReviewIconFilled,
  },
  {
    tab: 'settings',
    to: '/settings',
    label: 'Settings',
    Icon: SettingsIcon,
    ActiveIcon: SettingsIconFilled,
  },
];

/**
 * What kind of screen a route is (docs/08-mobile-app-experience.md §4.1), set as the route's
 * `handle` in app/routes.tsx:
 * - `tab`: a tab's first screen (Today, Habits, Review, Settings), with the tab bar;
 * - `detail`: a screen opened from one (Habit detail, Identity, Devices), with the tab bar;
 * - `flow`: a focused task (Designer, new identity, slip-up), full screen without the tab bar.
 * `tab` is the tab it belongs to, which the tab bar shows as active.
 */
export interface ScreenHandle {
  kind: 'tab' | 'detail' | 'flow';
  tab?: TabId;
}

export const tabScreen = (tab: TabId): ScreenHandle => ({ kind: 'tab', tab });
export const detailScreen = (tab: TabId): ScreenHandle => ({ kind: 'detail', tab });
export const flowScreen = (tab: TabId): ScreenHandle => ({ kind: 'flow', tab });
/** Log in and Sign up: first screens of their own (no tab bar), so switching crossfades. */
export const signedOutScreen: ScreenHandle = { kind: 'tab' };

/** A page that isn't in the route table (not found) behaves like a detail screen. */
export const UNKNOWN_SCREEN: ScreenHandle = { kind: 'detail' };

const isScreenHandle = (handle: unknown): handle is ScreenHandle =>
  typeof handle === 'object' && handle !== null && 'kind' in handle;

/** The screen for a list of route matches: the deepest route that says what it is. */
export function screenOf(matches: readonly { handle?: unknown }[]): ScreenHandle {
  for (let index = matches.length - 1; index >= 0; index--) {
    const handle = matches[index]?.handle;
    if (isScreenHandle(handle)) return handle;
  }
  return UNKNOWN_SCREEN;
}

/** Which way a page transition moves (styles/index.css reads it from `<html data-nav>`). */
export type NavDirection = 'push' | 'pop' | 'tab' | 'none';

export interface Screen extends ScreenHandle {
  pathname: string;
}

export interface HistoryMove {
  action: 'PUSH' | 'POP' | 'REPLACE';
  /**
   * For POP: how many history entries it moved (negative is back), when the browser history
   * tells us. Unknown in a memory router.
   */
  delta?: number;
}

const DEPTH: Record<ScreenHandle['kind'], number> = { tab: 0, detail: 1, flow: 2 };

/**
 * The direction of a page transition, from where the two screens sit in the app
 * (docs/08-mobile-app-experience.md §4.1): switching tabs crossfades; going deeper (a habit's
 * detail, then the Designer) pushes from the right; going back up, or finishing a flow, pops.
 * Browser back and forward follow the history: back pops, forward pushes. Staying on the same
 * screen (a filter in the query string) doesn't animate.
 */
export function navDirection(from: Screen, to: Screen, move: HistoryMove): NavDirection {
  if (from.pathname === to.pathname) return 'none';
  // Between two first screens, or tapping another tab from deep inside this one.
  if (from.kind === 'tab' && to.kind === 'tab') return 'tab';
  if (to.kind === 'tab' && from.tab !== to.tab && move.action !== 'POP') return 'tab';
  if (move.action === 'POP' && move.delta !== undefined && move.delta !== 0) {
    return move.delta < 0 ? 'pop' : 'push';
  }
  const [a, b] = [DEPTH[from.kind], DEPTH[to.kind]];
  if (b > a) return 'push';
  if (b < a) return 'pop';
  // Between two screens at the same level (a habit → its identity): forward, unless it's a
  // browser back whose direction we can't tell.
  return move.action === 'POP' ? 'pop' : 'push';
}
