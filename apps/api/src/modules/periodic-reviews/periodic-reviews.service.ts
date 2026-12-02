import { ConflictException, Injectable } from '@nestjs/common';
import {
  buildPeriodStats,
  compareLocalDates,
  completePeriodIssues,
  ErrorCode,
  type PeriodCompleteBody,
  type PeriodDraftBody,
  type PeriodicReview,
  type PeriodicReviewList,
  type PeriodKind,
  type PeriodParams,
  PERIOD_ALREADY_COMPLETED,
  PERIOD_NOT_STARTED,
  type PeriodReflection,
  type PeriodStats,
  periodRange,
  previousPeriod,
  toLocalDate,
} from '@habit/shared';
import { ruleViolation } from '../../common/records/errors.js';
import { toEntryResponse } from '../entries/entries.mapper.js';
import { EntriesRepository } from '../entries/entries.repository.js';
import { toHabitResponse } from '../habits/habits.mapper.js';
import { HabitsRepository } from '../habits/habits.repository.js';
import { IdentitiesRepository } from '../identities/identities.repository.js';
import { toPlanResponse } from '../plans/plans.mapper.js';
import { PlansRepository } from '../plans/plans.repository.js';
import { toSlipUpResponse } from '../slip-ups/slip-ups.mapper.js';
import { SlipUpsRepository } from '../slip-ups/slip-ups.repository.js';
import { SettingsRepository } from '../users/settings.repository.js';
import {
  frozenStatsOf,
  reflectionOf,
  toPeriodicReviewResponse,
  toSavedResponse,
} from './periodic-reviews.mapper.js';
import { PeriodicReviewsRepository } from './periodic-reviews.repository.js';

const alreadyCompleted = () =>
  new ConflictException({ code: ErrorCode.Conflict, message: PERIOD_ALREADY_COMPLETED });

/**
 * Monthly and annual reviews (Phase 7). The stats are computed live from the same shared rules as
 * the Tracker and Insights while a review is a draft, and frozen by `complete()`.
 */
@Injectable()
export class PeriodicReviewsService {
  constructor(
    private readonly reviews: PeriodicReviewsRepository,
    private readonly habits: HabitsRepository,
    private readonly entries: EntriesRepository,
    private readonly slipUps: SlipUpsRepository,
    private readonly plans: PlansRepository,
    private readonly identities: IdentitiesRepository,
    private readonly settings: SettingsRepository,
  ) {}

  async list(userId: string): Promise<PeriodicReviewList> {
    return { items: (await this.reviews.list(userId)).map(toSavedResponse) };
  }

  /** `GET`: the saved review, or an empty draft with live stats if none was started. */
  async get(
    userId: string,
    { kind, period }: PeriodParams,
    now = new Date(),
  ): Promise<PeriodicReview> {
    const { today, weekStartsOn } = await this.context(userId, now);
    this.assertStarted(kind, period, today);
    const row = await this.reviews.find(userId, kind, period);
    // Frozen once completed, else live (the same rule as `periodStatsToShow`).
    const frozen = row ? frozenStatsOf(row) : null;
    const stats = frozen ?? (await this.liveStats(userId, kind, period, today, weekStartsOn));
    return toPeriodicReviewResponse(kind, period, row, stats, today);
  }

  /** `PUT`: save the reflection as a draft. A completed review can't be changed. */
  async saveDraft(
    userId: string,
    params: PeriodParams,
    body: PeriodDraftBody,
    now = new Date(),
  ): Promise<PeriodicReview> {
    const { kind, period } = params;
    const { today, weekStartsOn } = await this.context(userId, now);
    this.assertStarted(kind, period, today);
    if ((await this.reviews.find(userId, kind, period))?.status === 'completed') {
      throw alreadyCompleted();
    }
    await this.assertKnownIdentities(userId, body.reflection);
    const row = await this.reviews.saveDraft(userId, kind, period, body.reflection);
    const stats = await this.liveStats(userId, kind, period, today, weekStartsOn);
    return toPeriodicReviewResponse(kind, period, row, stats, today);
  }

  /** `POST …/complete`: freeze the stats and the reflection. */
  async complete(
    userId: string,
    params: PeriodParams,
    body: PeriodCompleteBody,
    now = new Date(),
  ): Promise<PeriodicReview> {
    const { kind, period } = params;
    const { today, weekStartsOn } = await this.context(userId, now);
    this.assertStarted(kind, period, today);
    const existing = await this.reviews.find(userId, kind, period);
    if (existing?.status === 'completed') throw alreadyCompleted();

    const reflection = body.reflection ?? reflectionOf(existing);
    const issues = completePeriodIssues(reflection);
    if (issues.length > 0) {
      throw ruleViolation(issues.map((message) => ({ path: ['reflection', 'focus'], message })));
    }
    await this.assertKnownIdentities(userId, reflection);

    const stats = await this.liveStats(userId, kind, period, today, weekStartsOn);
    const row = await this.reviews.complete(userId, kind, period, reflection, stats);
    if (!row) throw alreadyCompleted();
    return toPeriodicReviewResponse(kind, period, row, stats, today);
  }

  private async context(userId: string, now: Date) {
    const settings = await this.settings.get(userId);
    return {
      today: toLocalDate(now, settings.timezone),
      weekStartsOn: settings.weekStartsOn as 0 | 1,
    };
  }

  /** A month or year that hasn't begun has nothing to review. */
  private assertStarted(kind: PeriodKind, period: string, today: string) {
    if (compareLocalDates(periodRange(kind, period).from, today) > 0) {
      throw ruleViolation([{ path: ['period'], message: PERIOD_NOT_STARTED }]);
    }
  }

  /** The integrity answers can only be about the user's own identities. */
  private async assertKnownIdentities(userId: string, reflection: PeriodReflection) {
    if (reflection.integrity.length === 0) return;
    const known = new Set((await this.identities.list(userId)).map((identity) => identity.id));
    const issues = reflection.integrity.flatMap((item, index) =>
      known.has(item.identityId)
        ? []
        : [{ path: ['reflection', 'integrity', index, 'identityId'], message: 'Unknown identity' }],
    );
    if (issues.length > 0) throw ruleViolation(issues);
  }

  private async liveStats(
    userId: string,
    kind: PeriodKind,
    period: string,
    today: string,
    weekStartsOn: 0 | 1,
  ): Promise<PeriodStats> {
    // This period and the one before it, to compare with.
    const earliest = periodRange(kind, previousPeriod(kind, period)).from;
    const habits = (await this.habits.list(userId)).map(toHabitResponse);
    const entries = (await this.entries.list(userId, { from: earliest })).map(toEntryResponse);
    const slipUps = (await this.slipUps.list(userId, { from: earliest })).map(toSlipUpResponse);
    const plans = (await this.plans.list(userId)).map(toPlanResponse);
    const identities = (await this.identities.list(userId, 'active')).map((identity) => ({
      id: identity.id,
      statement: identity.statement,
    }));
    return buildPeriodStats(habits, entries, slipUps, plans, identities, {
      today,
      weekStartsOn,
      kind,
      period,
    });
  }
}
