import type { HabitColor } from '@habit/shared';

/**
 * A habit's colour token → Tailwind classes (design tokens from styles/index.css, never raw
 * colours): the colour itself, a border, a soft tint for fills, the colour as text, and a faint
 * track for rings. Written out in full so Tailwind finds every class name.
 */
export const HABIT_COLOR_CLASSES: Record<
  HabitColor,
  {
    swatch: string;
    border: string;
    soft: string;
    /** The colour as text (and `currentColor`, which rings draw with). */
    text: string;
    /** A faint border, for a card tinted with `soft`. */
    softBorder: string;
    /** A faint `currentColor`: the track under a ring that fills in the habit's colour. */
    track: string;
  }
> = {
  teal: {
    swatch: 'bg-habit-teal',
    border: 'border-habit-teal',
    soft: 'bg-habit-teal-soft',
    text: 'text-habit-teal',
    softBorder: 'border-habit-teal/30',
    track: 'text-habit-teal/35',
  },
  blue: {
    swatch: 'bg-habit-blue',
    border: 'border-habit-blue',
    soft: 'bg-habit-blue-soft',
    text: 'text-habit-blue',
    softBorder: 'border-habit-blue/30',
    track: 'text-habit-blue/35',
  },
  violet: {
    swatch: 'bg-habit-violet',
    border: 'border-habit-violet',
    soft: 'bg-habit-violet-soft',
    text: 'text-habit-violet',
    softBorder: 'border-habit-violet/30',
    track: 'text-habit-violet/35',
  },
  pink: {
    swatch: 'bg-habit-pink',
    border: 'border-habit-pink',
    soft: 'bg-habit-pink-soft',
    text: 'text-habit-pink',
    softBorder: 'border-habit-pink/30',
    track: 'text-habit-pink/35',
  },
  red: {
    swatch: 'bg-habit-red',
    border: 'border-habit-red',
    soft: 'bg-habit-red-soft',
    text: 'text-habit-red',
    softBorder: 'border-habit-red/30',
    track: 'text-habit-red/35',
  },
  orange: {
    swatch: 'bg-habit-orange',
    border: 'border-habit-orange',
    soft: 'bg-habit-orange-soft',
    text: 'text-habit-orange',
    softBorder: 'border-habit-orange/30',
    track: 'text-habit-orange/35',
  },
  amber: {
    swatch: 'bg-habit-amber',
    border: 'border-habit-amber',
    soft: 'bg-habit-amber-soft',
    text: 'text-habit-amber',
    softBorder: 'border-habit-amber/30',
    track: 'text-habit-amber/35',
  },
  green: {
    swatch: 'bg-habit-green',
    border: 'border-habit-green',
    soft: 'bg-habit-green-soft',
    text: 'text-habit-green',
    softBorder: 'border-habit-green/30',
    track: 'text-habit-green/35',
  },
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
