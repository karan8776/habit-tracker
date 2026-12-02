import { z } from 'zod';
import { LocalDateSchema, WeekdaySchema } from '../dates.js';
import { SlipCategorySchema } from '../slip-ups/schemas.js';

/*
 * Insights dashboard (docs/modules/07-insights.md): trends, best and worst weekdays, full versus
 * minimum, and how well the if-then plans work. Everything is computed from check-ins and slip-ups
 * with the same rules as the Tracker, so the numbers always agree with the habit pages.
 */

/** The windows the dashboard offers, in days. */
export const INSIGHT_WINDOWS = [30, 90, 180, 365] as const;
export const DEFAULT_INSIGHT_DAYS = 90;

export const InsightsQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine(
      (days): days is (typeof INSIGHT_WINDOWS)[number] => INSIGHT_WINDOWS.some((w) => w === days),
      {
        error: `Choose ${INSIGHT_WINDOWS.join(', ')} days`,
      },
    )
    .default(DEFAULT_INSIGHT_DAYS),
});
export type InsightsQuery = z.infer<typeof InsightsQuerySchema>;

const rate = z.number().min(0).max(1).nullable();

export const InsightWeekSchema = z.object({
  weekStart: LocalDateSchema,
  /** completed / due for the week; null when nothing was due. */
  rate,
  due: z.number().int().nonnegative(),
});
export type InsightWeek = z.infer<typeof InsightWeekSchema>;

export const InsightWeekdaySchema = z.object({
  weekday: WeekdaySchema,
  rate,
  due: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
});
export type InsightWeekday = z.infer<typeof InsightWeekdaySchema>;

/**
 * The parts of the day Insights compares (IN-7), with Today's boundaries (`dayPartOf()`). "Anytime"
 * is left out: a habit with no time can't be placed.
 */
export const INSIGHT_DAY_PARTS = ['morning', 'afternoon', 'evening'] as const;
export const InsightDayPartNameSchema = z.enum(INSIGHT_DAY_PARTS);
export type InsightDayPartName = z.infer<typeof InsightDayPartNameSchema>;

export const InsightDayPartSchema = z.object({
  part: InsightDayPartNameSchema,
  rate,
  /** Settled periods (a day, or a week for a "times per week" habit) behind the rate. */
  periods: z.number().int().nonnegative(),
  due: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
});
export type InsightDayPart = z.infer<typeof InsightDayPartSchema>;

/** Nothing counted yet: what a monthly or annual review frozen before IN-7 reads as. */
export const EMPTY_DAY_PARTS: InsightDayPart[] = INSIGHT_DAY_PARTS.map((part) => ({
  part,
  rate: null,
  periods: 0,
  due: 0,
  completed: 0,
}));

export const InsightHabitSchema = z.object({
  habitId: z.uuid(),
  name: z.string(),
  rate,
  due: z.number().int().nonnegative(),
  full: z.number().int().nonnegative(),
  minimum: z.number().int().nonnegative(),
  slips: z.number().int().nonnegative(),
});
export type InsightHabit = z.infer<typeof InsightHabitSchema>;

export const InsightPlanSchema = z.object({
  planId: z.uuid(),
  habitName: z.string(),
  category: SlipCategorySchema,
  ifTrigger: z.string(),
  thenResponse: z.string(),
  used: z.number().int().nonnegative(),
  worked: z.number().int().nonnegative(),
  rate,
});
export type InsightPlan = z.infer<typeof InsightPlanSchema>;

export const InsightsSchema = z.object({
  days: z.number().int().positive(),
  from: LocalDateSchema,
  to: LocalDateSchema,
  overall: z.object({
    rate,
    completed: z.number().int().nonnegative(),
    due: z.number().int().nonnegative(),
    full: z.number().int().nonnegative(),
    minimum: z.number().int().nonnegative(),
    /** Share of completions that were the full version; null when nothing was completed. */
    fullShare: rate,
    slips: z.number().int().nonnegative(),
    /** "Never miss twice": misses followed by a completion. Null when there was no miss. */
    recoveryRate: rate,
  }),
  weeks: z.array(InsightWeekSchema),
  weekdays: z.array(InsightWeekdaySchema).length(7),
  /** Null until there is enough data (see `MIN_WEEKDAY_DUE`) and the days differ. */
  bestWeekday: WeekdaySchema.nullable(),
  worstWeekday: WeekdaySchema.nullable(),
  /**
   * Morning, afternoon and evening, by each build habit's planned time (IN-7). Optional on input so
   * a stored monthly or annual review from before it existed still parses.
   */
  dayParts: z.array(InsightDayPartSchema).length(3).default(EMPTY_DAY_PARTS),
  /** Null until at least two parts have enough periods and differ (see `MIN_DAY_PART_PERIODS`). */
  bestDayPart: InsightDayPartNameSchema.nullable().default(null),
  worstDayPart: InsightDayPartNameSchema.nullable().default(null),
  habits: z.array(InsightHabitSchema),
  plans: z.object({
    used: z.number().int().nonnegative(),
    worked: z.number().int().nonnegative(),
    rate,
    items: z.array(InsightPlanSchema),
  }),
});
export type Insights = z.infer<typeof InsightsSchema>;
