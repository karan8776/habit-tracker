import { Injectable } from '@nestjs/common';
import {
  addDays,
  checkInIssues,
  CHECK_IN_IN_FUTURE,
  ENTRY_LIST_DEFAULT_DAYS,
  type EntryInput,
  type EntryListQuery,
  type Habit,
  type HabitEntry,
  type LocalDate,
  normalizedCheckIn,
  toLocalDate,
} from '@habit/shared';
import {
  archivedConflict,
  assertNotInFuture,
  recordNotFound,
  ruleViolation,
} from '../../common/records/errors.js';
import { toHabitResponse } from '../habits/habits.mapper.js';
import { HabitsRepository } from '../habits/habits.repository.js';
import { sameCheckIn, toEntryResponse } from './entries.mapper.js';
import { EntriesRepository } from './entries.repository.js';

/**
 * Check-ins of the signed-in user (Module 2). One entry per habit per day; writes are idempotent
 * upserts and the last one wins (docs/06-api-and-sync.md §5). The rules are the shared ones
 * (`checkInIssues`, `normalizedCheckIn`), so the web app's optimistic update matches.
 */
@Injectable()
export class EntriesService {
  constructor(
    private readonly entries: EntriesRepository,
    private readonly habits: HabitsRepository,
  ) {}

  /**
   * `GET /entries`. Without `from`: the last 90 days (counted from today in UTC, so every time
   * zone gets at least 90). A `habitId` must be one of the user's habits (404 otherwise).
   */
  async list(userId: string, query: EntryListQuery, now = new Date()): Promise<HabitEntry[]> {
    if (query.habitId !== undefined && !(await this.habits.exists(userId, query.habitId))) {
      throw recordNotFound('Habit');
    }
    const from = query.from ?? addDays(toLocalDate(now, 'UTC'), -ENTRY_LIST_DEFAULT_DAYS);
    const rows = await this.entries.list(userId, { from, to: query.to, habitId: query.habitId });
    return rows.map(toEntryResponse);
  }

  /**
   * `PUT /habits/:habitId/entries/:date`: the day's check-in, as a whole. Idempotent: repeating it
   * changes nothing. An archived habit can't be checked in ("archive wins": restore it first).
   */
  async put(
    userId: string,
    habitId: string,
    date: LocalDate,
    input: EntryInput,
  ): Promise<HabitEntry> {
    assertNotInFuture(date, { path: ['date'], message: CHECK_IN_IN_FUTURE });
    const habit = await this.writableHabit(userId, habitId);
    const issues = checkInIssues(habit, date, input);
    if (issues.length > 0) throw ruleViolation(issues);

    const checkIn = normalizedCheckIn(habit, date, input);
    const existing = await this.entries.find(userId, habitId, date);
    if (existing && sameCheckIn(existing, checkIn)) return toEntryResponse(existing);
    return toEntryResponse(await this.entries.upsert(userId, habitId, date, checkIn));
  }

  /** `DELETE /habits/:habitId/entries/:date` (undo). Idempotent: no entry is fine too. */
  async remove(userId: string, habitId: string, date: LocalDate): Promise<void> {
    await this.writableHabit(userId, habitId);
    await this.entries.delete(userId, habitId, date);
  }

  private async writableHabit(userId: string, habitId: string): Promise<Habit> {
    const row = await this.habits.find(userId, habitId);
    if (!row) throw recordNotFound('Habit');
    const habit = toHabitResponse(row);
    if (habit.status === 'archived') throw archivedConflict('habit', habit);
    return habit;
  }
}
