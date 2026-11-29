import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useMatches, useNavigationType } from 'react-router';
import { navDirection, type Screen, type ScreenHandle, screenOf } from './navigation';

/**
 * Page transitions with the View Transitions API (docs/08-mobile-app-experience.md §5).
 *
 * Every in-app link and `useAppNavigate()` asks React Router for a view transition, and React
 * Router replays it for back and forward between the same two screens. This module decides the
 * direction (tab, push or pop) and puts it on `<html data-nav>`, where the `::view-transition-*`
 * styles in styles/index.css read it. Browsers without view transitions just switch screens.
 */

/**
 * Safari's back swipe (and Chrome's on Android) already animates the page: when the browser says
 * so (`hasUAVisualTransition`), ours is skipped so the screen doesn't slide twice.
 */
let browserAnimatedLastPop = false;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (event) => {
    browserAnimatedLastPop =
      (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true;
  });
}

/** React Router's browser history numbers its entries; a memory router (tests) doesn't. */
function historyIndex(): number | undefined {
  const state: unknown = typeof window === 'undefined' ? undefined : window.history.state;
  const idx = (state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' ? idx : undefined;
}

/** The current screen's kind and tab (from the route's `handle`). */
export function useScreen(): ScreenHandle {
  return screenOf(useMatches());
}

/**
 * Sets `<html data-nav>` for the transition to the screen being shown. It runs while React
 * Router renders the new screen inside `document.startViewTransition()`, before the animation
 * starts, so the transition reads the right direction.
 */
export function usePageTransitions(): void {
  const { key, pathname } = useLocation();
  const action = useNavigationType();
  // The route's handle: the same object for as long as the screen is shown.
  const screen = useScreen();
  const previous = useRef<{ screen: Screen; index: number | undefined }>(undefined);

  useLayoutEffect(() => {
    const current: Screen = { ...screen, pathname };
    const index = historyIndex();
    const from = previous.current;
    if (from) {
      const delta =
        index !== undefined && from.index !== undefined ? index - from.index : undefined;
      document.documentElement.dataset['nav'] =
        action === NavigationType.Pop && browserAnimatedLastPop
          ? 'none'
          : navDirection(from.screen, current, { action, delta });
    }
    browserAnimatedLastPop = false;
    previous.current = { screen: current, index };
  }, [key, pathname, action, screen]);
}
