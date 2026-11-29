import { Injectable } from '@nestjs/common';
import {
  applyHabitChanges,
  type Habit,
  type HabitAction,
  habitActions,
  habitChangeIssues,
  type HabitChanges,
  type HabitInput,
  HabitInputSchema,
  habitInputOf,
  type HabitPatch,
  type HabitStatus,
  type LocalDate,
  newHabit,
  reorderSortOrders,
  type RuleIssue,
  sameValue,
} from '@habit/shared';
import {
  archivedConflict,
  assertPlausibleToday,
  recordNotFound,
  ruleViolation,
  versionConflict,
} from '../../common/records/errors.js';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import { ZodValidationException } from '../../common/pipes/zod-validation.pipe.js';
import { IdentitiesRepository } from '../identities/identities.repository.js';
import type { CreateResult } from '../identities/identities.service.js';
import { toHabitResponse } from './habits.mapper.js';
import { HabitsRepository } from './habits.repository.js';

const WHAT = 'habit';
/** Status changes retry this many times if another device changes the habit at the same moment. */
const MAX_ATTEMPTS = 3;

const STACK_PATH = ['design', 'obvious', 'habitStack', 'afterHabitId'];

/**
 * Habits of the signed-in user (Module 1). The rules themselves are pure functions in
 * @habit/shared (the web app runs the same ones for its optimistic updates); this service loads
 * the habit, applies them, checks references, and saves with optimistic concurrency.
 */
@Injectable()
export class HabitsService {
  constructor(
    private readonly habits: HabitsRepository,
    private readonly identities: IdentitiesRepository,
  ) {}

  async list(userId: string, status?: HabitStatus): Promise<Habit[]> {
    return (await this.habits.list(userId, status)).map(toHabitResponse);
  }

  async get(userId: string, id: string): Promise<Habit> {
    const row = await this.habits.find(userId, id);
    if (!row) throw recordNotFound('Habit');
    return toHabitResponse(row);
  }

  /**
   * Idempotent create (`PUT /habits/:id`, client-generated id): if this user already has a habit
   * with this id, the request is a retry and the habit is returned unchanged.
   */
  async create(userId: string, id: string, input: HabitInput): Promise<CreateResult<Habit>> {
    const existing = await this.habits.find(userId, id);
    if (existing) return { record: toHabitResponse(existing), created: false };

    await this.checkReferences(userId, id, input);
    const habit = newHabit(id, input, {
      sortOrder: await this.habits.nextSortOrder(userId),
      now: new Date().toISOString(),
    });

    try {
      return { record: toHabitResponse(await this.habits.create(userId, habit)), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Two retries raced, or the id belongs to another user (never revealed: 404).
      return { record: await this.get(userId, id), created: false };
    }
  }

  /**
   * `PATCH` with `If-Match`. 409 if another device changed the habit since, or if it is archived.
   * Schedule and measure changes apply from `today` (rule 4: history is never rewritten).
   */
  async update(userId: string, id: string, version: number, patch: HabitPatch): Promise<Habit> {
    const { today, ...changes } = patch;
    assertPlausibleToday(today);

    const current = await this.get(userId, id);
    if (current.status === 'archived') throw archivedConflict(WHAT, current);
    if (current.version !== version) throw versionConflict(WHAT, current);

    const issues = habitChangeIssues(current, changes, today);
    if (issues.length > 0) throw ruleViolation(issues);
    // The merged habit must pass every rule a new habit must pass (e.g. a build habit keeps its
    // 2-minute version): same schema as the create.
    const merged = HabitInputSchema.safeParse({
      ...habitInputOf(current),
      ...definedOnly(changes),
    });
    if (!merged.success) throw new ZodValidationException(merged.error);
    await this.checkReferences(userId, id, merged.data, current);

    const next = applyHabitChanges(current, changes, today);
    if (next === current) return current;
    const saved = await this.habits.updateIfVersion(userId, version, next);
    if (saved) return toHabitResponse(saved);
    throw versionConflict(WHAT, await this.get(userId, id));
  }

  /**
   * Pause / resume / archive / restore (rules 5 and 6). Idempotent and doesn't need If-Match:
   * repeating one changes nothing. Resuming an archived habit is refused ("archive wins").
   */
  async act(userId: string, id: string, action: HabitAction, today: LocalDate): Promise<Habit> {
    assertPlausibleToday(today);
    for (let attempt = 1; ; attempt++) {
      const current = await this.get(userId, id);
      if (action === 'resume' && current.status === 'archived') {
        throw archivedConflict(WHAT, current);
      }
      const next = habitActions[action](current, today);
      if (next === current) return current;
      const saved = await this.habits.updateIfVersion(userId, current.version, next);
      if (saved) return toHabitResponse(saved);
      if (attempt >= MAX_ATTEMPTS) throw versionConflict(WHAT, await this.get(userId, id));
    }
  }

  /** `PUT /habits/order`. Every id must be one of the user's habits. Returns the new list. */
  async reorder(userId: string, ids: readonly string[]): Promise<Habit[]> {
    const habits = await this.habits.findMany(userId, ids);
    if (habits.length !== ids.length) throw recordNotFound('Habit');
    await this.habits.setSortOrders(userId, reorderSortOrders(habits, ids));
    return this.list(userId);
  }

  /** The identity and the stacked-after habit must be the user's own (checked only if changed). */
  private async checkReferences(
    userId: string,
    id: string,
    input: Pick<HabitInput, 'identityId' | 'design'>,
    current?: Habit,
  ): Promise<void> {
    const issues: RuleIssue[] = [];
    const identityId = input.identityId ?? null;
    if (
      identityId !== null &&
      identityId !== current?.identityId &&
      !(await this.identities.exists(userId, identityId))
    ) {
      issues.push({ path: ['identityId'], message: 'Unknown identity' });
    }

    const afterHabitId = input.design.obvious.habitStack?.afterHabitId;
    const previous = current?.design.obvious.habitStack?.afterHabitId;
    if (afterHabitId !== undefined && !sameValue(afterHabitId, previous)) {
      if (afterHabitId === id) {
        issues.push({ path: STACK_PATH, message: 'A habit can’t be stacked on itself' });
      } else if (!(await this.habits.exists(userId, afterHabitId))) {
        issues.push({ path: STACK_PATH, message: 'Unknown habit' });
      }
    }
    if (issues.length > 0) throw ruleViolation(issues);
  }
}

/** Only the fields a PATCH actually sent (`undefined` means "leave it"). */
function definedOnly(changes: HabitChanges): Partial<HabitInput> {
  return Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
}
