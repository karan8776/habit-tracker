import { ConflictException, Injectable } from '@nestjs/common';
import {
  addDays,
  applyDecision,
  buildWeekSnapshot,
  compareLocalDates,
  compareWithPreviousWeek,
  completeReviewIssues,
  type DateRange,
  ErrorCode,
  goldilocksSuggestion,
  type LocalDate,
  type ReviewCompleteRequest,
  type ReviewDecision,
  type ReviewDraftInput,
  type ReviewListQuery,
  type ReviewListResponse,
  type ReviewPreview,
  REVIEW_ALREADY_COMPLETED,
  reviewDecisionIssues,
  reviewDecisionOf,
  slipPatterns,
  toLocalDate,
  type WeeklyReview,
  weekRange,
} from '@habit/shared';
import {
  assertPlausibleToday,
  recordNotFound,
  ruleViolation,
  versionConflict,
} from '../../common/records/errors.js';
import { parseIfMatch } from '../../common/records/if-match.js';
import { toEntryResponse } from '../entries/entries.mapper.js';
import { EntriesRepository } from '../entries/entries.repository.js';
import { toHabitColumns, toHabitResponse } from '../habits/habits.mapper.js';
import { HabitsRepository } from '../habits/habits.repository.js';
import type { CreateResult } from '../identities/identities.service.js';
import { toSlipUpResponse } from '../slip-ups/slip-ups.mapper.js';
import { SlipUpsRepository } from '../slip-ups/slip-ups.repository.js';
import { SettingsRepository } from '../users/settings.repository.js';
import { json, toDraftColumns, toReviewResponse } from './reviews.mapper.js';
import { type HabitPatch, ReviewsRepository } from './reviews.repository.js';

const WHAT = 'weekly review';

const alreadyCompleted = () =>
  new ConflictException({ code: ErrorCode.Conflict, message: REVIEW_ALREADY_COMPLETED });

const inRange = (date: LocalDate, range: DateRange) =>
  compareLocalDates(date, range.start) >= 0 && compareLocalDates(date, range.end) <= 0;

/**
 * Weekly reviews of the signed-in user (Module 4). The scoreboard and suggestions are computed
 * live from the same shared rules the Tracker and Slip-up Planner use; only `complete()` writes
 * anything (one transaction: the frozen snapshot, and every habit a decision touched).
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly reviews: ReviewsRepository,
    private readonly habits: HabitsRepository,
    private readonly entries: EntriesRepository,
    private readonly slipUps: SlipUpsRepository,
    private readonly settings: SettingsRepository,
  ) {}

  /** `GET /reviews`: saved reviews, newest first. */
  async list(userId: string, query: ReviewListQuery): Promise<ReviewListResponse> {
    const rows = await this.reviews.list(userId, query);
    const items = rows.map(toReviewResponse);
    return {
      items,
      nextCursor: rows.length === query.limit ? (items.at(-1)?.weekStart ?? null) : null,
    };
  }

  /** `GET /reviews/:weekStart`: the saved draft or completed review. */
  async get(userId: string, weekStart: LocalDate): Promise<WeeklyReview> {
    const row = await this.reviews.find(userId, weekStart);
    if (!row) throw recordNotFound(WHAT);
    return toReviewResponse(row);
  }

  /**
   * `GET /reviews/:weekStart/preview`: the live scoreboard and Goldilocks suggestions (never
   * saved). Rule 2: a week that hasn't ended yet is still shown, marked `inProgress`.
   */
  async preview(userId: string, weekStart: LocalDate, now = new Date()): Promise<ReviewPreview> {
    const settings = await this.settings.get(userId);
    const weekStartsOn = settings.weekStartsOn as 0 | 1;
    const today = toLocalDate(now, settings.timezone);
    const week = weekRange(weekStart, weekStartsOn);
    const previousWeek = weekRange(addDays(week.start, -7), weekStartsOn);

    const habits = (await this.habits.list(userId)).map(toHabitResponse);
    const from = previousWeek.start;
    const entries = (await this.entries.list(userId, { from })).map(toEntryResponse);
    const slipUps = (await this.slipUps.list(userId, { from })).map(toSlipUpResponse);

    const options = { today, weekStartsOn };
    const current = buildWeekSnapshot(habits, entries, slipUps, week, options);
    const previous = buildWeekSnapshot(habits, entries, slipUps, previousWeek, options);
    const comparison = compareWithPreviousWeek(current.habitStats, previous.habitStats);

    // "How it felt" (WR-11): this week's answers come from the saved draft (or review), last
    // week's only from a *completed* review: a draft you never finished doesn't count.
    const [thisRow, lastRow] = await Promise.all([
      this.reviews.find(userId, week.start),
      this.reviews.find(userId, previousWeek.start),
    ]);
    const thisWeekFelt = thisRow ? toReviewResponse(thisRow).decisions : [];
    const lastWeekFelt = lastRow?.status === 'completed' ? toReviewResponse(lastRow).decisions : [];
    const feltBy = (decisions: ReviewDecision[], habitId: string) =>
      decisions.find((decision) => decision.habitId === habitId)?.enjoyment ?? null;

    const suggestions = current.habitStats.map((stats) => {
      const prior = previous.habitStats.find((p) => p.habitId === stats.habitId);
      const habitSlips = slipUps.filter(
        (slip) => slip.habitId === stats.habitId && inRange(slip.date, week),
      );
      return {
        habitId: stats.habitId,
        ...goldilocksSuggestion(stats, prior, slipPatterns(habitSlips), {
          thisWeek: feltBy(thisWeekFelt, stats.habitId),
          lastWeek: feltBy(lastWeekFelt, stats.habitId),
        }),
      };
    });

    return {
      weekStart: week.start,
      weekEnd: week.end,
      inProgress: compareLocalDates(today, week.end) < 0,
      habitStats: current.habitStats,
      identityVotes: current.identityVotes,
      comparison,
      suggestions,
    };
  }

  /**
   * `PUT /reviews/:weekStart`: save the draft. The very first save needs no `If-Match` (there is
   * nothing yet to conflict with); every save after that does, like any other edit.
   */
  async saveDraft(
    userId: string,
    weekStart: LocalDate,
    ifMatchHeader: string | undefined,
    draft: ReviewDraftInput,
  ): Promise<CreateResult<WeeklyReview>> {
    const decisions = draft.decisions.map(reviewDecisionOf);
    const existing = await this.reviews.find(userId, weekStart);

    if (!existing) {
      const created = await this.reviews.create(
        userId,
        weekStart,
        toDraftColumns(draft, decisions),
      );
      return { record: toReviewResponse(created), created: true };
    }
    if (existing.status === 'completed') throw alreadyCompleted();

    const version = parseIfMatch(ifMatchHeader);
    if (existing.version !== version) throw versionConflict(WHAT, toReviewResponse(existing));

    const saved = await this.reviews.updateDraftIfVersion(
      userId,
      existing.id,
      version,
      toDraftColumns(draft, decisions),
    );
    if (saved) return { record: toReviewResponse(saved), created: false };
    throw versionConflict(WHAT, await this.get(userId, weekStart));
  }

  /**
   * `POST /reviews/:weekStart/complete`: freezes the snapshot and applies every decision, in one
   * transaction (§4). A completed review is immutable: completing it twice is a 409, not a retry.
   */
  async complete(
    userId: string,
    weekStart: LocalDate,
    ifMatchHeader: string | undefined,
    request: ReviewCompleteRequest,
    now = new Date(),
  ): Promise<WeeklyReview> {
    assertPlausibleToday(request.today);
    const version = parseIfMatch(ifMatchHeader);

    const existing = await this.reviews.find(userId, weekStart);
    if (!existing) throw recordNotFound(WHAT);
    if (existing.status === 'completed') throw alreadyCompleted();
    if (existing.version !== version) throw versionConflict(WHAT, toReviewResponse(existing));

    const habits = (await this.habits.list(userId)).map(toHabitResponse);
    const activeHabitIds = habits
      .filter((habit) => habit.status === 'active')
      .map((habit) => habit.id);

    const issues = [
      ...completeReviewIssues(activeHabitIds, request.decisions, request.focusNextWeek),
      ...request.decisions.flatMap((decision) => {
        const habit = habits.find((h) => h.id === decision.habitId);
        if (!habit) return [{ path: ['decisions'], message: 'Unknown habit' }];
        return reviewDecisionIssues(habit, decision);
      }),
    ];
    if (issues.length > 0) throw ruleViolation(issues);

    const settings = await this.settings.get(userId);
    const weekStartsOn = settings.weekStartsOn as 0 | 1;
    const week = weekRange(weekStart, weekStartsOn);
    const from = addDays(week.start, -7);
    const entries = (await this.entries.list(userId, { from })).map(toEntryResponse);
    const slipUps = (await this.slipUps.list(userId, { from })).map(toSlipUpResponse);
    const snapshot = buildWeekSnapshot(habits, entries, slipUps, week, {
      today: request.today,
      weekStartsOn,
    });

    const decisions = request.decisions.map(reviewDecisionOf);
    const habitPatches: HabitPatch[] = request.decisions.flatMap((decision) => {
      const habit = habits.find((h) => h.id === decision.habitId)!;
      const next = applyDecision(habit, decision, request.today);
      return next === habit ? [] : [{ id: habit.id, columns: toHabitColumns(next) }];
    });

    const saved = await this.reviews.complete(
      userId,
      existing.id,
      version,
      {
        habitStats: json(snapshot.habitStats),
        identityVotes: json(snapshot.identityVotes),
        reflection: json(request.reflection),
        decisions: json(decisions),
        focusNextWeek: request.focusNextWeek,
        weekRating: request.weekRating,
        completedAt: now,
      },
      habitPatches,
    );
    if (!saved) throw versionConflict(WHAT, await this.get(userId, weekStart));
    return toReviewResponse(saved);
  }
}
