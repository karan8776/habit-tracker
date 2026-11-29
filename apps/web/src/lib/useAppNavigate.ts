import { useCallback } from 'react';
import { type NavigateFunction, type NavigateOptions, type To, useNavigate } from 'react-router';
import { VIEW_TRANSITIONS } from './view-transitions';

/**
 * `useNavigate()`, with a page transition (docs/08-mobile-app-experience.md §4.1), like the
 * app's `Link`. The direction (push, pop, tab) comes from where the two screens sit in the app
 * (app/page-transitions.ts), so call sites don't pass it. Going back (`navigate(-1)`) replays
 * the transition that opened the screen.
 */
export function useAppNavigate(): NavigateFunction {
  const navigate = useNavigate();
  return useCallback(
    (to: To | number, options?: NavigateOptions) =>
      typeof to === 'number'
        ? navigate(to)
        : navigate(to, { viewTransition: VIEW_TRANSITIONS, ...options }),
    [navigate],
  );
}
