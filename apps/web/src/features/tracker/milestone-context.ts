import type { CompletionMilestone, Habit } from '@habit/shared';
import { createContext, useContext } from 'react';

export interface MilestoneCelebration {
  milestone: CompletionMilestone;
  habit: Pick<Habit, 'name' | 'icon' | 'color'>;
  /** The identity the habit votes for. */
  identity?: string;
}

export const MilestoneContext = createContext<((celebration: MilestoneCelebration) => void) | null>(
  null,
);

/** Opens the milestone sheet (7, 21, 30, 66, 100 votes): a moment worth more than a toast. */
export function useCelebrateMilestone(): (celebration: MilestoneCelebration) => void {
  const celebrate = useContext(MilestoneContext);
  if (!celebrate) throw new Error('useCelebrateMilestone must be used inside <MilestoneProvider>');
  return celebrate;
}
