import { useEffect } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useSettings } from '../api/account';
import { ConflictDialog } from '../components/ConflictDialog';
import { BrandMark } from '../components/icons';
import { ToastProvider } from '../components/Toaster';
import { NAV_ITEMS } from './navigation';
import { applyTheme } from './theme';

/**
 * App shell. Mobile: top bar and a bottom tab bar within thumb reach.
 * From the md breakpoint up: a left sidebar.
 */
export function AppLayout() {
  return (
    <ToastProvider>
      <div className="min-h-dvh md:flex">
        <ThemeSync />
        <ConflictDialog />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
        >
          Skip to content
        </a>

        {/* Sidebar: tablet and desktop */}
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-8 border-r border-line bg-surface px-4 py-6 md:flex">
          <Brand />
          <nav aria-label="Main">
            <ul className="flex flex-col gap-1">
              {NAV_ITEMS.map(({ to, label, Icon }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      `press flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                        isActive
                          ? 'bg-brand-soft text-brand-strong'
                          : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                      }`
                    }
                  >
                    <Icon className="size-5" />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar: phones */}
          <header className="sticky top-0 z-10 flex h-14 items-center border-b border-line bg-surface/90 px-4 backdrop-blur md:hidden">
            <Brand />
          </header>

          <main
            id="main"
            className="mx-auto w-full max-w-3xl flex-1 px-4 pt-6 pb-28 md:px-8 md:py-10"
          >
            <Outlet />
          </main>
        </div>

        {/* Bottom tab bar: phones */}
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          <ul className="grid grid-cols-4">
            {NAV_ITEMS.map(({ to, label, Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    `press flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${
                      isActive ? 'text-brand' : 'text-ink-muted'
                    }`
                  }
                >
                  <Icon className="size-6" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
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
    <NavLink
      to="/"
      className="press flex items-center gap-2.5 rounded-md font-semibold tracking-tight"
    >
      <BrandMark className="size-7" />
      Habit Tracker
    </NavLink>
  );
}
