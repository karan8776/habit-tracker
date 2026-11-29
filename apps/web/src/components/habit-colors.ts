import type { HabitColor } from '@habit/shared';

/**
 * A habit's colour token → Tailwind classes (design tokens from styles/index.css, never raw
 * colours): the colour itself, a border, and a soft tint for fills. Written out in full so Tailwind
 * finds every class name.
 */
export const HABIT_COLOR_CLASSES: Record<
  HabitColor,
  { swatch: string; border: string; soft: string }
> = {
  teal: { swatch: 'bg-habit-teal', border: 'border-habit-teal', soft: 'bg-habit-teal-soft' },
  blue: { swatch: 'bg-habit-blue', border: 'border-habit-blue', soft: 'bg-habit-blue-soft' },
  violet: {
    swatch: 'bg-habit-violet',
    border: 'border-habit-violet',
    soft: 'bg-habit-violet-soft',
  },
  pink: { swatch: 'bg-habit-pink', border: 'border-habit-pink', soft: 'bg-habit-pink-soft' },
  red: { swatch: 'bg-habit-red', border: 'border-habit-red', soft: 'bg-habit-red-soft' },
  orange: {
    swatch: 'bg-habit-orange',
    border: 'border-habit-orange',
    soft: 'bg-habit-orange-soft',
  },
  amber: { swatch: 'bg-habit-amber', border: 'border-habit-amber', soft: 'bg-habit-amber-soft' },
  green: { swatch: 'bg-habit-green', border: 'border-habit-green', soft: 'bg-habit-green-soft' },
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
