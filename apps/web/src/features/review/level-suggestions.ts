import type { Measure, Schedule } from '@habit/shared';

/*
 * Starting points for the level-up / scale-down dialogs (§4: "suggested at +5–10%"). The user can
 * always fine-tune or replace them; a `check` measure has no number to scale, so only its schedule
 * (for scale-down) offers a smaller default.
 */

const clampCount = (value: number) => Math.min(100_000, Math.max(1, value));
const clampMinutes = (value: number) => Math.min(1440, Math.max(1, value));

/** A bigger target, about 10% more (at least 1 more). */
export function suggestedLevelUpMeasure(measure: Measure): Measure {
  switch (measure.type) {
    case 'check':
      return measure;
    case 'count':
      return {
        ...measure,
        target: clampCount(Math.max(measure.target + 1, Math.ceil(measure.target * 1.1))),
      };
    case 'duration':
      return {
        ...measure,
        targetMinutes: clampMinutes(
          Math.max(measure.targetMinutes + 1, Math.ceil(measure.targetMinutes * 1.1)),
        ),
      };
  }
}

/** A smaller target, about 20% less. Undefined for a `check` measure: there's no number to shrink. */
export function suggestedScaleDownMeasure(measure: Measure): Measure | undefined {
  switch (measure.type) {
    case 'check':
      return undefined;
    case 'count': {
      const target = clampCount(Math.min(measure.target - 1, Math.floor(measure.target * 0.8)));
      return target === measure.target ? undefined : { ...measure, target };
    }
    case 'duration': {
      const targetMinutes = clampMinutes(
        Math.min(measure.targetMinutes - 1, Math.floor(measure.targetMinutes * 0.8)),
      );
      return targetMinutes === measure.targetMinutes ? undefined : { ...measure, targetMinutes };
    }
  }
}

/** Fewer days (or times a week). Undefined once it's already down to the minimum. */
export function suggestedScaleDownSchedule(schedule: Schedule): Schedule | undefined {
  switch (schedule.type) {
    case 'daily':
      return { type: 'timesPerWeek', times: 5 };
    case 'specificDays':
      return schedule.days.length > 1
        ? { type: 'specificDays', days: schedule.days.slice(0, -1) }
        : undefined;
    case 'timesPerWeek':
      return schedule.times > 1 ? { type: 'timesPerWeek', times: schedule.times - 1 } : undefined;
  }
}
