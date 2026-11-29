import { useSyncExternalStore } from 'react';

const queryList = (query: string): MediaQueryList | undefined =>
  typeof window === 'undefined' ? undefined : window.matchMedia?.(query);

/**
 * Whether a media query matches, kept up to date (e.g. `'(min-width: 40rem)'`, Tailwind's `sm`).
 * False where there's no `matchMedia` (jsdom in tests): the phone layout.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = queryList(query);
      list?.addEventListener('change', onChange);
      return () => list?.removeEventListener('change', onChange);
    },
    () => queryList(query)?.matches ?? false,
    () => false,
  );
}

/** Tailwind's `sm` breakpoint: sheets are centred dialogs from here up. */
export const SM_UP = '(min-width: 40rem)';
