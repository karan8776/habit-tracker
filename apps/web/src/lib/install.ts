import { useSyncExternalStore } from 'react';

/**
 * Installing the app (docs/08-mobile-app-experience.md §4.8).
 * - Android and desktop Chrome / Edge: the browser offers an install prompt once (the
 *   `beforeinstallprompt` event). It is kept here, from the moment the app starts, so Settings can
 *   offer it later.
 * - iPhone and iPad: there is no prompt; Safari's Share menu has "Add to Home Screen", so the card
 *   opens a short how-to.
 */
export type InstallState = 'installed' | 'prompt' | 'ios' | 'none';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

export const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    // iPadOS reports itself as a Mac, with a touch screen.
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

function stateOf(): InstallState {
  if (installed || isStandalone()) return 'installed';
  if (deferred) return 'prompt';
  if (isIos()) return 'ios';
  return 'none';
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    notify();
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Shows the browser's install prompt (Android). Resolves to whether the person accepted. */
async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  // The browser allows each event to be used once.
  deferred = null;
  notify();
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') {
    installed = true;
    notify();
  }
  return outcome === 'accepted';
}

export function useInstall(): { state: InstallState; install: () => Promise<boolean> } {
  const state = useSyncExternalStore(subscribe, stateOf, () => 'none' as const);
  return { state, install: promptInstall };
}
