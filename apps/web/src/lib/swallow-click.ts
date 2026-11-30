/** ms. A browser sends the click that ends a touch right after the finger lifts. */
const CLICK_AFTER_RELEASE_MS = 350;

/**
 * Swallows the click that ends the current touch, if the browser sends one, wherever it lands:
 * after a swipe or a long press, the finger lifts over something a click would activate (Chrome
 * turns a hold whose menu was cancelled into a click, which could land on a new sheet's backdrop
 * and close it). `released`: the finger has already lifted.
 *
 * Returns the listener's controller: `abort()` stops it early, and `signal.aborted` says it's over.
 */
export function swallowTouchClick(released = false): AbortController {
  const listening = new AbortController();
  const { signal } = listening;
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    listening.abort();
  };
  const release = () => setTimeout(() => listening.abort(), CLICK_AFTER_RELEASE_MS);
  window.addEventListener('click', swallow, { capture: true, signal });
  // Another touch has started: this one's click isn't coming any more (and that one's is real).
  window.addEventListener('pointerdown', () => listening.abort(), { capture: true, signal });
  if (released) {
    release();
  } else {
    window.addEventListener('pointerup', release, { once: true, signal });
    window.addEventListener('pointercancel', release, { once: true, signal });
  }
  return listening;
}
