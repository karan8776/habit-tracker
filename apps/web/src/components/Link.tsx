import {
  type LinkProps,
  type NavLinkProps,
  Link as RouterLink,
  NavLink as RouterNavLink,
} from 'react-router';
import { VIEW_TRANSITIONS } from '../lib/view-transitions';

/**
 * React Router's `Link`, animated: the screen it opens slides or fades in
 * (docs/08-mobile-app-experience.md §4.1; app/page-transitions.ts picks the direction). Use it
 * for every in-app link (ESLint enforces it). `viewTransition={false}` opts out.
 */
export function Link({ viewTransition = VIEW_TRANSITIONS, ...props }: LinkProps) {
  return <RouterLink viewTransition={viewTransition} {...props} />;
}

/** React Router's `NavLink`, animated like `Link`. */
export function NavLink({ viewTransition = VIEW_TRANSITIONS, ...props }: NavLinkProps) {
  return <RouterNavLink viewTransition={viewTransition} {...props} />;
}
