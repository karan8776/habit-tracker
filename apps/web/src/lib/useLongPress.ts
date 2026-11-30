import { type MouseEvent, type PointerEvent, useEffect, useRef } from 'react';
import { LONG_PRESS_MS, LONG_PRESS_TOLERANCE_PX } from '../components/motion/gestures';
import { haptic } from './haptics';
import { swallowTouchClick } from './swallow-click';

/** Things inside the element that keep their own tap: a long press never starts on them. */
const OWN_TAP = 'button, input, select, textarea';

/**
 * Holding an element (docs/08-mobile-app-experience.md §4.4): a finger that stays still for
 * `LONG_PRESS_MS` calls `onLongPress` with the touch's `pointerdown` (to start a drag from it),
 * with a haptic tick. The click that ends the touch is swallowed, and the browser's own long-press
 * menu doesn't open. Spread what it returns on the element.
 *
 * Touch and pen only: a mouse and a keyboard use the element's buttons, which every gesture has.
 * Never on the element's own buttons. Leave `onLongPress` out to turn it off.
 */
export function useLongPress(
  onLongPress: ((event: PointerEvent<HTMLElement>) => void) | undefined,
) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const swallowing = useRef<AbortController | null>(null);
  const callback = useRef(onLongPress);
  useEffect(() => {
    callback.current = onLongPress;
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!callback.current || event.pointerType === 'mouse' || !event.isPrimary) return;
    if ((event.target as Element).closest(OWN_TAP)) return;
    const start = { x: event.clientX, y: event.clientY };
    const listening = new AbortController();
    const { signal } = listening;
    const stop = () => {
      clearTimeout(timer.current);
      timer.current = undefined;
      listening.abort();
    };
    // Moving (a scroll), lifting or the browser taking the touch over: not a long press.
    window.addEventListener(
      'pointermove',
      (move) => {
        if (Math.hypot(move.clientX - start.x, move.clientY - start.y) > LONG_PRESS_TOLERANCE_PX) {
          stop();
        }
      },
      { signal },
    );
    window.addEventListener('pointerup', stop, { signal });
    window.addEventListener('pointercancel', stop, { signal });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      listening.abort();
      swallowing.current?.abort();
      swallowing.current = swallowTouchClick();
      haptic();
      callback.current?.(event);
    }, LONG_PRESS_MS);
  };

  const onContextMenu = (event: MouseEvent) => {
    // A long press on a phone is ours, not the browser's link menu. A right click still opens it.
    if (
      event.nativeEvent instanceof globalThis.PointerEvent &&
      event.nativeEvent.pointerType === 'mouse'
    ) {
      return;
    }
    const pressed = swallowing.current && !swallowing.current.signal.aborted;
    if (pressed || timer.current !== undefined) event.preventDefault();
  };

  return { onPointerDown, onContextMenu };
}
