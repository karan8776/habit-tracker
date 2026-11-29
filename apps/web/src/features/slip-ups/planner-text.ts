import {
  type HabitKind,
  type Law,
  type PlanOutcome,
  type SlipCategory,
  type SlipUp,
} from '@habit/shared';

/*
 * The Slip-up Planner's words (docs/modules/03-slip-up-planner.md). Facts, not blame: the copy
 * never says "fail", "failure" or "broken streak" (§4, rule 5).
 */

export const CATEGORY_LABELS: Record<SlipCategory, string> = {
  time: 'Time',
  energy: 'Energy',
  environment: 'Environment',
  social: 'Social',
  emotional: 'Emotional',
  travel: 'Travel',
  health: 'Health',
  forgot: 'Forgot',
  other: 'Other',
};

export interface PlanExample {
  ifTrigger: string;
  thenResponse: string;
}

/** Starter examples for each category (§3.1). */
export const CATEGORY_EXAMPLES: Record<SlipCategory, PlanExample | undefined> = {
  time: {
    ifTrigger: 'I’m running late in the morning',
    thenResponse: 'do the 2-minute version at lunch',
  },
  energy: { ifTrigger: 'I’m exhausted after work', thenResponse: 'do only the 2-minute version' },
  travel: { ifTrigger: 'I’m travelling', thenResponse: 'do a 10-minute hotel-room version' },
  social: {
    ifTrigger: 'friends invite me out at habit time',
    thenResponse: 'do it before I leave',
  },
  emotional: {
    ifTrigger: 'I feel stressed and want to skip',
    thenResponse: 'take 3 deep breaths, then just start for 2 minutes',
  },
  environment: {
    ifTrigger: 'my usual place isn’t available',
    thenResponse: 'use my backup location: ___',
  },
  health: {
    ifTrigger: 'I’m sick',
    thenResponse: 'log a skip and rest. Restart with the 2-minute version',
  },
  forgot: {
    ifTrigger: 'I reach 9pm and haven’t done it',
    thenResponse: 'do the 2-minute version before bed',
  },
  other: undefined,
};

/** The example for a habit to break (§3.1, last row). */
export const BREAK_EXAMPLE: PlanExample = {
  ifTrigger: 'I feel the urge to scroll in bed',
  thenResponse: 'put the phone in the other room',
};

export const exampleFor = (category: SlipCategory, kind: HabitKind): PlanExample | undefined =>
  kind === 'break' ? BREAK_EXAMPLE : CATEGORY_EXAMPLES[category];

/** "Did a plan apply?" (§3.2 step 2). */
export const OUTCOME_LABELS: Record<Exclude<PlanOutcome, 'no-plan'>, string> = {
  'used-worked': 'I used it, and it helped',
  'used-failed': 'I used it, but it didn’t help this time',
  'not-used': 'It applied, but I didn’t use it',
};

/** How the log names an outcome. */
export function outcomeText(slip: Pick<SlipUp, 'planOutcome'>): string {
  switch (slip.planOutcome) {
    case 'used-worked':
      return 'Plan used, and it helped';
    case 'used-failed':
      return 'Plan used, but it didn’t help this time';
    case 'not-used':
      return 'A plan applied, but wasn’t used';
    case 'no-plan':
      return 'No plan covered this';
  }
}

/** The 4-question diagnostic (§3.2 step 3): which law was weakest? */
export const LAW_QUESTIONS: Record<HabitKind, Record<Law, string>> = {
  build: {
    obvious: 'Did I notice the cue at the right time?',
    attractive: 'Did I want to do it?',
    easy: 'Was it too big, or too much hassle?',
    satisfying: 'Did it feel rewarding?',
  },
  break: {
    obvious: 'Was the cue too easy to see?',
    attractive: 'Was it too tempting?',
    easy: 'Was it too easy to do?',
    satisfying: 'Did it feel too rewarding?',
  },
};

/** The Designer step that strengthens a law (the step ids are the laws' names). */
export const designerStepUrl = (habitId: string, law: Law) => `/habits/${habitId}/edit?step=${law}`;

/** "Not used yet", "Used 3 times · helped 2". From the slip-ups, so it is right offline too. */
export function usageText({ used, worked }: { used: number; worked: number }): string {
  if (used === 0) return 'Not used yet';
  return `Used ${used === 1 ? 'once' : `${used} times`} · helped ${worked}`;
}
