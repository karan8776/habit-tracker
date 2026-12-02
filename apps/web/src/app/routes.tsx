import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { TodayPage } from '../features/tracker/TodayPage';
import { AppLayout } from './AppLayout';
import { BootScreen } from './BootScreen';
import { GuestOnly, RequireAuth } from './auth/RequireAuth';
import { detailScreen, flowScreen, signedOutScreen, tabScreen } from './navigation';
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
 *
 * Each screen's `handle` says what kind it is and which tab it belongs to (app/navigation.ts):
 * the tab bar, page transitions and scroll memory follow it, and flows hide the tab bar.
 */
export const routes: RouteObject[] = [
  {
    element: <GuestOnly />,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <BootScreen />,
    children: [
      {
        path: '/welcome',
        lazy: screen(() => import('../features/auth/WelcomePage'), 'WelcomePage'),
        handle: signedOutScreen,
      },
      {
        path: '/login',
        lazy: screen(() => import('../features/auth/LoginPage'), 'LoginPage'),
        handle: signedOutScreen,
      },
      {
        path: '/signup',
        lazy: screen(() => import('../features/auth/SignupPage'), 'SignupPage'),
        handle: signedOutScreen,
      },
      {
        path: '/forgot-password',
        lazy: screen(() => import('../features/auth/ForgotPasswordPage'), 'ForgotPasswordPage'),
        handle: signedOutScreen,
      },
    ],
  },
  {
    // The emailed link opens here, even on a device that is still logged in.
    element: <GuestOnly allowSignedIn />,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <BootScreen />,
    children: [
      {
        path: '/reset-password',
        lazy: screen(() => import('../features/auth/ResetPasswordPage'), 'ResetPasswordPage'),
        handle: signedOutScreen,
      },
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
      { index: true, element: <TodayPage />, handle: tabScreen('today') },
      {
        path: 'habits',
        lazy: screen(() => import('../features/designer/HabitsPage'), 'HabitsPage'),
        handle: tabScreen('habits'),
      },
      {
        path: 'habits/new',
        lazy: screen(() => import('../features/designer/DesignerPage'), 'DesignerPage'),
        handle: flowScreen('habits'),
      },
      {
        path: 'habits/scorecard',
        lazy: screen(() => import('../features/scorecard/ScorecardPage'), 'ScorecardPage'),
        handle: detailScreen('habits'),
      },
      {
        path: 'habits/insights',
        lazy: screen(() => import('../features/insights/InsightsPage'), 'InsightsPage'),
        handle: detailScreen('habits'),
      },
      {
        path: 'habits/environment',
        lazy: screen(() => import('../features/environment/EnvironmentPage'), 'EnvironmentPage'),
        handle: detailScreen('habits'),
      },
      {
        path: 'habits/:id',
        lazy: screen(() => import('../features/designer/HabitDetailPage'), 'HabitDetailPage'),
        handle: detailScreen('habits'),
      },
      {
        path: 'habits/:id/contract',
        lazy: screen(() => import('../features/contract/ContractPage'), 'ContractPage'),
        handle: detailScreen('habits'),
      },
      {
        path: 'habits/:id/edit',
        lazy: screen(() => import('../features/designer/DesignerPage'), 'DesignerPage'),
        handle: flowScreen('habits'),
      },
      {
        path: 'identities/new',
        lazy: screen(() => import('../features/identity/IdentityPage'), 'NewIdentityPage'),
        handle: flowScreen('habits'),
      },
      {
        path: 'identities/:id',
        lazy: screen(() => import('../features/identity/IdentityPage'), 'IdentityPage'),
        handle: detailScreen('habits'),
      },
      {
        path: 'slip/:habitId',
        lazy: screen(() => import('../features/slip-ups/SlipUpPage'), 'SlipUpPage'),
        handle: flowScreen('habits'),
      },
      {
        path: 'review',
        lazy: screen(() => import('../features/review/ReviewPage'), 'ReviewPage'),
        handle: tabScreen('review'),
      },
      {
        path: 'review/periodic',
        lazy: screen(() => import('../features/review/PeriodicReviewPage'), 'PeriodicReviewPage'),
        handle: detailScreen('review'),
      },
      {
        path: 'review/:weekStart',
        lazy: screen(() => import('../features/review/ReviewDetailPage'), 'ReviewDetailPage'),
        handle: detailScreen('review'),
      },
      {
        path: 'review/:weekStart/edit',
        lazy: screen(() => import('../features/review/ReviewWizardPage'), 'ReviewWizardPage'),
        handle: flowScreen('review'),
      },
      {
        path: 'settings',
        lazy: screen(() => import('../features/settings/SettingsPage'), 'SettingsPage'),
        handle: tabScreen('settings'),
      },
      {
        path: 'settings/account',
        lazy: screen(() => import('../features/settings/SettingsSubPages'), 'AccountPage'),
        handle: detailScreen('settings'),
      },
      {
        path: 'settings/preferences',
        lazy: screen(() => import('../features/settings/SettingsSubPages'), 'PreferencesPage'),
        handle: detailScreen('settings'),
      },
      {
        path: 'settings/notifications',
        lazy: screen(() => import('../features/settings/SettingsSubPages'), 'NotificationsPage'),
        handle: detailScreen('settings'),
      },
      {
        path: 'settings/data',
        lazy: screen(() => import('../features/settings/SettingsSubPages'), 'DataPage'),
        handle: detailScreen('settings'),
      },
      {
        path: 'settings/about',
        lazy: screen(() => import('../features/settings/SettingsSubPages'), 'AboutPage'),
        handle: detailScreen('settings'),
      },
      {
        path: 'settings/devices',
        lazy: screen(() => import('../features/settings/DevicesPage'), 'DevicesPage'),
        handle: detailScreen('settings'),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
