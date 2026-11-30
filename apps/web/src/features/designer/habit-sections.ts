/**
 * The sections of a habit's page (docs/08-mobile-app-experience.md §4.5), each with its own URL
 * hash, so a link can open one: `/habits/:id#plans`. No hash is Progress.
 */
export const HABIT_SECTIONS = ['progress', 'design', 'plans', 'slip-ups'] as const;
export type HabitSection = (typeof HABIT_SECTIONS)[number];

export const SECTION_LABELS: Record<HabitSection, string> = {
  progress: 'Progress',
  design: 'Design',
  plans: 'Plans',
  'slip-ups': 'Slip-ups',
};

/** `#plans` → Plans. No hash (or one that isn't a section) is Progress. */
export const sectionOf = (hash: string): HabitSection =>
  HABIT_SECTIONS.find((section) => `#${section}` === hash) ?? 'progress';

/** The hash for a section: none for Progress. */
export const sectionHash = (section: HabitSection) => (section === 'progress' ? '' : `#${section}`);

/** The link to a section of a habit's page: `/habits/:id#plans`. */
export const habitSectionUrl = (habitId: string, section: HabitSection) =>
  `/habits/${habitId}${sectionHash(section)}`;
