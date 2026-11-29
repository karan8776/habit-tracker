import '@testing-library/jest-dom/vitest';
// IndexedDB for the persisted query cache and outbox (jsdom has none).
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, vi } from 'vitest';
import { clearSession } from './src/api/auth-session';

// Motion animations jump to their end state, so tests see the result at once and never wait for
// a transition (docs/08-mobile-app-experience.md §5).
MotionGlobalConfig.skipAnimations = true;

// jsdom has no scrolling (it logs "Not implemented"). Screens scroll on navigation (scroll
// restoration) and the active tab scrolls to the top: a no-op that tests can spy on.
window.scrollTo = () => {};

afterEach(() => {
  cleanup();
  // The session and remembered account are module/browser state: start every test signed out.
  clearSession();
  localStorage.clear();
  delete document.documentElement.dataset['theme'];
  // A test that went offline must not leave TanStack Query (a global singleton) paused.
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
