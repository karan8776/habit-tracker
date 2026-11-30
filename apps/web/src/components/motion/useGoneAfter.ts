import { useEffect, useState } from 'react';

/**
 * True once `seconds` have passed. A one-off effect (a burst, confetti) unmounts then: its pieces
 * have faded, and they would otherwise stay in the page, positioned where they ended.
 */
export function useGoneAfter(seconds: number): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setGone(true), seconds * 1000 + 100);
    return () => clearTimeout(timer);
  }, [seconds]);
  return gone;
}
