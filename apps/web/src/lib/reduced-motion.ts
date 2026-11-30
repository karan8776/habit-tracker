/**
 * Whether the device asks for reduced motion, right now (for code outside React's render, e.g. a
 * scroll's `behavior`; components use Motion's `useReducedMotion()`). False without `matchMedia`.
 */
export const prefersReducedMotion = (): boolean =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
