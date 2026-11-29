import type { HabitColor } from '@habit/shared';

/**
 * A habit's colour token → Tailwind classes (design tokens from styles/index.css, never raw
 * colours). Written out in full so Tailwind finds every class name.
 */
export const HABIT_COLOR_CLASSES: Record<HabitColor, { swatch: string; border: string }> = {
  teal: { swatch: 'bg-habit-teal', border: 'border-habit-teal' },
  blue: { swatch: 'bg-habit-blue', border: 'border-habit-blue' },
  violet: { swatch: 'bg-habit-violet', border: 'border-habit-violet' },
  pink: { swatch: 'bg-habit-pink', border: 'border-habit-pink' },
  red: { swatch: 'bg-habit-red', border: 'border-habit-red' },
  orange: { swatch: 'bg-habit-orange', border: 'border-habit-orange' },
  amber: { swatch: 'bg-habit-amber', border: 'border-habit-amber' },
  green: { swatch: 'bg-habit-green', border: 'border-habit-green' },
};

export const HABIT_COLOR_LABELS: Record<HabitColor, string> = {
  teal: 'Teal',
  blue: 'Blue',
  violet: 'Violet',
  pink: 'Pink',
  red: 'Red',
  orange: 'Orange',
  amber: 'Amber',
  green: 'Green',
};
