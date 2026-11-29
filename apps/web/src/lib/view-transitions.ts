/**
 * Whether this browser has same-document view transitions (Chrome, Edge, Safari 18+,
 * Firefox 144+). Without them, links ask for none and screens switch instantly, as before.
 * (jsdom has none either, so unit tests navigate exactly as they always did.)
 */
export const VIEW_TRANSITIONS =
  typeof document !== 'undefined' && typeof document.startViewTransition === 'function';
