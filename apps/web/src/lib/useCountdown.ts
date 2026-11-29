import { useEffect, useRef } from 'react';

/**
 * Calls `onDone` once `duration` ms have passed while not `paused`: pausing keeps the time left,
 * so a toast you held for a while still gets its full time on screen.
 */
export function useCountdown(duration: number, paused: boolean, onDone: () => void): void {
  const remaining = useRef(duration);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (paused) return;
    const started = performance.now();
    const timer = setTimeout(() => done.current(), Math.max(remaining.current, 0));
    return () => {
      clearTimeout(timer);
      remaining.current -= performance.now() - started;
    };
  }, [paused]);
}
