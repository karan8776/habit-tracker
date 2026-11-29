import type { RouteObject } from 'react-router';
import { LoginPage } from '../features/auth/LoginPage';
import { SignupPage } from '../features/auth/SignupPage';
import { DesignerPage } from '../features/designer/DesignerPage';
import { HabitDetailPage } from '../features/designer/HabitDetailPage';
import { HabitsPage } from '../features/designer/HabitsPage';
import { IdentityPage, NewIdentityPage } from '../features/identity/IdentityPage';
import { ReviewPage } from '../features/review/ReviewPage';
import { DevicesPage } from '../features/settings/DevicesPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { SlipUpPage } from '../features/slip-ups/SlipUpPage';
import { TodayPage } from '../features/tracker/TodayPage';
import { AppLayout } from './AppLayout';
import { GuestOnly, RequireAuth } from './auth/RequireAuth';
import { NotFoundPage, RouteErrorPage } from './NotFoundPage';

/**
 * Route table (docs/04-ux-and-navigation.md §1). Log in and Sign up are the only screens
 * available when logged out. New screens are added here phase by phase.
 */
export const routes: RouteObject[] = [
  {
    element: <GuestOnly />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/signup', element: <SignupPage /> },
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
    children: [
      { index: true, element: <TodayPage /> },
      { path: 'habits', element: <HabitsPage /> },
      { path: 'habits/new', element: <DesignerPage /> },
      { path: 'habits/:id', element: <HabitDetailPage /> },
      { path: 'habits/:id/edit', element: <DesignerPage /> },
      { path: 'identities/new', element: <NewIdentityPage /> },
      { path: 'identities/:id', element: <IdentityPage /> },
      { path: 'slip/:habitId', element: <SlipUpPage /> },
      { path: 'review', element: <ReviewPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'settings/devices', element: <DevicesPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
