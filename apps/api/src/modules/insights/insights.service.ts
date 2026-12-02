import { Injectable } from '@nestjs/common';
import {
  buildWindowInsights,
  type Insights,
  type InsightsQuery,
  insightsWindowStart,
  toLocalDate,
} from '@habit/shared';
import { toEntryResponse } from '../entries/entries.mapper.js';
import { EntriesRepository } from '../entries/entries.repository.js';
import { toHabitResponse } from '../habits/habits.mapper.js';
import { HabitsRepository } from '../habits/habits.repository.js';
import { toPlanResponse } from '../plans/plans.mapper.js';
import { PlansRepository } from '../plans/plans.repository.js';
import { toSlipUpResponse } from '../slip-ups/slip-ups.mapper.js';
import { SlipUpsRepository } from '../slip-ups/slip-ups.repository.js';
import { SettingsRepository } from '../users/settings.repository.js';

/**
 * The Insights dashboard (Phase 7). Read-only: it reads the user's habits, check-ins, slip-ups and
 * plans through their own repositories and hands them to the shared rules, so every number agrees
 * with the Tracker and the Weekly Review.
 */
@Injectable()
export class InsightsService {
  constructor(
    private readonly habits: HabitsRepository,
    private readonly entries: EntriesRepository,
    private readonly slipUps: SlipUpsRepository,
    private readonly plans: PlansRepository,
    private readonly settings: SettingsRepository,
  ) {}

  /** `GET /insights?days=`: the last `days` days, today (in the user's time zone) included. */
  async get(userId: string, { days }: InsightsQuery, now = new Date()): Promise<Insights> {
    const settings = await this.settings.get(userId);
    const today = toLocalDate(now, settings.timezone);
    const from = insightsWindowStart(today, days);

    const habits = (await this.habits.list(userId)).map(toHabitResponse);
    const entries = (await this.entries.list(userId, { from })).map(toEntryResponse);
    const slipUps = (await this.slipUps.list(userId, { from })).map(toSlipUpResponse);
    const plans = (await this.plans.list(userId)).map(toPlanResponse);

    return buildWindowInsights(habits, entries, slipUps, plans, {
      today,
      weekStartsOn: settings.weekStartsOn as 0 | 1,
      days,
    });
  }
}
