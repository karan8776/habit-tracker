import { useMotionValue } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import {
  pullDistance,
  pullOutcome,
  PULL_REFRESH_PX,
  PULL_REST_PX,
} from '../components/motion/gestures';
import { haptic } from './haptics';

/**
 * - `idle`: nothing showing · `pulling`: following the finger · `armed`: let go to refresh
 * - `refreshing`: waiting for it · `done`: showing how it went, for a moment
 */
export type PullPhase = 'idle' | 'pulling' | 'armed' | 'refreshing' | 'done';

/** px a finger moves down before it counts as a pull (not a tap, or a swipe sideways). */
const PULL_SLOP_PX = 10;
/** ms the spinner shows at least, so a quick refresh still reads as one. */
const MIN_REFRESH_MS = 500;
/** ms the result stays before the indicator goes. */
const RESULT_MS = 1200;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A touch on a sheet or a dialog belongs to it, not to the page behind. */
const inDialog = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]') !== null;

/**
 * Pull to refresh (docs/08-mobile-app-experience.md §2): at the top of the page, a finger pulled
 * down drags an indicator down with it (harder and harder: `pullDistance`), and letting go past
 * `PULL_REFRESH_PX` runs `onRefresh` while the indicator spins, then shows its result for a
 * moment. The page itself doesn't move, bounce or reload, on iPhones and Android alike.
 *
 * Touch only. The page refreshes by itself too (returning to it, reconnecting, every minute), so
 * nothing depends on the gesture. A touch that something on the page has claimed (its `touchmove`
 * was `preventDefault`ed first, like a card lifted to be moved) is never a pull. Render `PullIndicator` with what this returns: `distance` is
 * where it is (it follows the finger, then moves with a CSS transition, so the first screen needs
 * no animation engine).
 */
export function usePullToRefresh<T>(onRefresh: () => Promise<T>) {
  const distance = useMotionValue(0);
  const [phase, setPhase] = useState<PullPhase>('idle');
  const [result, setResult] = useState<T>();
  const refresh = useRef(onRefresh);
  useEffect(() => {
    refresh.current = onRefresh;
  });

  useEffect(() => {
    let alive = true;
    /** Refreshing, or showing the result: a new pull waits until it's gone. */
    let busy = false;
    let start: { x: number; y: number } | null = null;
    let pulling = false;
    let armed = false;

    const run = async () => {
      busy = true;
      setPhase('refreshing');
      distance.set(PULL_REST_PX);
      try {
        const [value] = await Promise.all([refresh.current(), wait(MIN_REFRESH_MS)]);
        if (!alive) return;
        setResult(value);
        setPhase('done');
        await wait(RESULT_MS);
      } finally {
        if (alive) {
          setPhase('idle');
          distance.set(0);
        }
        busy = false;
      }
    };

    const onStart = (event: TouchEvent) => {
      start = null;
      pulling = false;
      armed = false;
      const touch = event.touches[0];
      if (busy || !touch || event.touches.length > 1 || window.scrollY > 0) return;
      if (inDialog(event.target)) return;
      start = { x: touch.clientX, y: touch.clientY };
    };

    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch) return;
      // Something on the page took this touch (a card lifted to be moved): it isn't a pull.
      if (event.defaultPrevented) {
        start = null;
        if (pulling) {
          pulling = false;
          armed = false;
          setPhase('idle');
          distance.set(0);
        }
        return;
      }
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!pulling) {
        // Up is a scroll, sideways is a swipe: not a pull.
        if (dy < 0 || (Math.abs(dx) > PULL_SLOP_PX && Math.abs(dx) >= dy)) {
          start = null;
          return;
        }
        // Down at the top of the page: the page stays still (no bounce, no browser refresh).
        if (event.cancelable) event.preventDefault();
        if (dy < PULL_SLOP_PX) return;
        pulling = true;
        setPhase('pulling');
      }
      if (event.cancelable) event.preventDefault();
      const pulled = pullDistance(dy - PULL_SLOP_PX);
      distance.set(pulled);
      const nowArmed = pulled >= PULL_REFRESH_PX;
      if (nowArmed !== armed) {
        armed = nowArmed;
        setPhase(nowArmed ? 'armed' : 'pulling');
        if (nowArmed) haptic();
      }
    };

    const onEnd = () => {
      const wasPulling = pulling;
      start = null;
      pulling = false;
      armed = false;
      if (!wasPulling) return;
      if (pullOutcome(distance.get()) === 'refresh') {
        void run();
      } else {
        setPhase('idle');
        distance.set(0);
      }
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    // Not passive: it has to stop the page from scrolling while it pulls.
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      alive = false;
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
  }, [distance]);

  return { distance, phase, result };
}
