import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { useInstall } from '../lib/install';
import { BrandMark, ChevronRightIcon } from './icons';
import { Sheet } from './Sheet';

/**
 * "Install the app" (docs/08-mobile-app-experience.md §4.8): the browser's own prompt on Android
 * and desktop, a how-to sheet on iPhone and iPad. Nothing once the app is installed, or where the
 * browser can't install it.
 */
export function InstallCard() {
  const { state, install } = useInstall();
  const [howTo, setHowTo] = useState(false);

  if (state === 'installed' || state === 'none') return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (state === 'prompt' ? void install() : setHowTo(true))}
        className="press flex w-full items-center gap-3 rounded-card border border-line bg-brand-soft p-4 text-left"
      >
        <BrandMark aria-hidden="true" className="size-11 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-headline">Install the app</span>
          <span className="block text-sm text-ink-muted">
            Opens full screen from your home screen, and works offline.
          </span>
        </span>
        <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
      </button>

      <AnimatePresence>
        {howTo && (
          <Sheet
            key="install-how-to"
            title="Add Habit Tracker to your Home Screen"
            description="Safari has no install button, but it takes three taps."
            onClose={() => setHowTo(false)}
          >
            <ol className="flex list-decimal flex-col gap-3 pl-5 marker:font-semibold marker:text-brand">
              <li>
                Open this page in <strong>Safari</strong>, and tap the <strong>Share</strong> button{' '}
                <ShareGlyph /> in the toolbar.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong>. Habit Tracker now opens from your Home Screen like any
                other app.
              </li>
            </ol>
          </Sheet>
        )}
      </AnimatePresence>
    </>
  );
}

function ShareGlyph() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="inline size-5 -translate-y-px text-brand"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 15V3m0 0L8 7m4-4 4 4" />
      <path d="M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
    </svg>
  );
}
