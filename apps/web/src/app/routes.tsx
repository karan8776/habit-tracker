import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { TodayPage } from '../features/tracker/TodayPage';
import { AppLayout } from './AppLayout';
import { BootScreen } from './BootScreen';
import { GuestOnly, RequireAuth } from './auth/RequireAuth';
import { NotFoundPage, RouteErrorPage } from './NotFoundPage';

/**
 * A screen in its own chunk, loaded the first time it opens, so the app starts with less
 * JavaScript (docs/08-mobile-app-experience.md §5). Today, the most opened screen, and the shell
 * stay in the main bundle. The service worker precaches every chunk, so this works offline too.
 */
const screen =
  <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  async () => ({ Component: (await load())[name] });

/**
 * Route table (docs/04-ux-and-navigation.md §1). Log in and Sign up are the only screens
 * available when logged out. New screens are added here phase by phase.
 */
export const routes: RouteObject[] = [
  {
    element: <GuestOnly />,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <BootScreen />,
    children: [
      { path: '/login', lazy: screen(() => import('../features/auth/LoginPage'), 'LoginPage') },
      { path: '/signup', lazy: screen(() => import('../features/auth/SignupPage'), 'SignupPage') },
    ],
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <BootScreen />,
    children: [
      { index: true, element: <TodayPage /> },
      {
        path: 'habits',
        lazy: screen(() => import('../features/designer/HabitsPage'), 'HabitsPage'),
      },
      {
        path: 'habits/new',
        lazy: screen(() => import('../features/designer/DesignerPage'), 'DesignerPage'),
      },
      {
        path: 'habits/:id',
        lazy: screen(() => import('../features/designer/HabitDetailPage'), 'HabitDetailPage'),
      },
      {
        path: 'habits/:id/edit',
        lazy: screen(() => import('../features/designer/DesignerPage'), 'DesignerPage'),
      },
      {
        path: 'identities/new',
        lazy: screen(() => import('../features/identity/IdentityPage'), 'NewIdentityPage'),
      },
      {
        path: 'identities/:id',
        lazy: screen(() => import('../features/identity/IdentityPage'), 'IdentityPage'),
      },
      {
        path: 'slip/:habitId',
        lazy: screen(() => import('../features/slip-ups/SlipUpPage'), 'SlipUpPage'),
      },
      { path: 'review', lazy: screen(() => import('../features/review/ReviewPage'), 'ReviewPage') },
      {
        path: 'settings',
        lazy: screen(() => import('../features/settings/SettingsPage'), 'SettingsPage'),
      },
      {
        path: 'settings/devices',
        lazy: screen(() => import('../features/settings/DevicesPage'), 'DevicesPage'),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
