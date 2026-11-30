import { useEffect } from 'react';
import { Outlet, ScrollRestoration, type ScrollRestorationProps } from 'react-router';
import { useSettings } from '../api/account';
import { ConflictDialog } from '../components/ConflictDialog';
import { BrandMark } from '../components/icons';
import { Link } from '../components/Link';
import { ToastProvider } from '../components/Toaster';
import { MilestoneProvider } from '../features/tracker/MilestoneSheet';
import { SidebarNav, TabBar } from './MainNav';
import { screenOf } from './navigation';
import { usePageTransitions, useScreen } from './page-transitions';
import { applyTheme } from './theme';

/**
 * Scroll memory: each tab's first screen remembers where you were, however you come back to it
 * (the tab bar, a back button, browser back). Other screens remember per history entry, so back
 * returns to where you left them and a new visit starts at the top.
 */
const scrollKey: NonNullable<ScrollRestorationProps['getKey']> = (location, matches) =>
  screenOf(matches).kind === 'tab' ? location.pathname : location.key;

/**
 * App shell (docs/08-mobile-app-experience.md §4.1). Phones: no brand bar (each screen starts
 * with its own large title) and a bottom tab bar within thumb reach, hidden in focused flows.
 * From the md breakpoint up: a left sidebar.
 */
export function AppLayout() {
  const flow = useScreen().kind === 'flow';
  usePageTransitions();

  return (
    <ToastProvider>
      <MilestoneProvider>
        <div className="min-h-dvh md:flex">
          <ThemeSync />
          <ConflictDialog />
          <ScrollRestoration getKey={scrollKey} />
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
          >
            Skip to content
          </a>

          {/* Sidebar: tablet and desktop */}
          <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-8 border-r border-line bg-surface px-4 py-6 select-none [view-transition-name:sidebar] md:flex">
            <Brand />
            <SidebarNav />
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            {/* Clipped at the sides (overflow-x: clip, which isn't a scroll container, so sticky
                bars still stick): a swiped card, a check-in's burst or confetti never widen the
                page. */}
            <main
              id="main"
              className={`mx-auto w-full max-w-3xl flex-1 overflow-x-clip px-4 md:px-8 md:pt-4 md:pb-10 ${
                flow ? '' : 'pb-28'
              }`}
            >
              <Outlet />
            </main>
          </div>

          {!flow && <TabBar />}
        </div>
      </MilestoneProvider>
    </ToastProvider>
  );
}

/** Applies the synced theme preference (it can change on another device). */
function ThemeSync() {
  const theme = useSettings().data?.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);
  return null;
}

function Brand() {
  return (
    <Link
      to="/"
      className="press flex items-center gap-2.5 rounded-md font-semibold tracking-tight"
    >
      <BrandMark className="size-7" />
      Habit Tracker
    </Link>
  );
}
