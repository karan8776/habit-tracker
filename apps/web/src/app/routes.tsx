import type { RouteObject } from 'react-router';
import { HabitsPage } from '../features/designer/HabitsPage';
import { ReviewPage } from '../features/review/ReviewPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { TodayPage } from '../features/tracker/TodayPage';
import { AppLayout } from './AppLayout';
import { NotFoundPage, RouteErrorPage } from './NotFoundPage';

/** Route table (docs/04-ux-and-navigation.md §1). New screens are added here phase by phase. */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <TodayPage /> },
      { path: 'habits', element: <HabitsPage /> },
      { path: 'review', element: <ReviewPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
