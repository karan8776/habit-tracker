import type { ComponentType, SVGProps } from 'react';
import { HabitsIcon, ReviewIcon, SettingsIcon, TodayIcon } from '../components/icons';

export interface NavItem {
  to: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/** The four main tabs (docs/04-ux-and-navigation.md §1). */
export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Today', Icon: TodayIcon },
  { to: '/habits', label: 'Habits', Icon: HabitsIcon },
  { to: '/review', label: 'Review', Icon: ReviewIcon },
  { to: '/settings', label: 'Settings', Icon: SettingsIcon },
];
