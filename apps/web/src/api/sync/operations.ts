import {
  applyHabitChanges,
  applyPlanChanges,
  type EntryInput,
  type HabitEntry,
  HabitEntrySchema,
  type Habit,
  type HabitAction,
  habitActions,
  type HabitChanges,
  type HabitInput,
  HabitSchema,
  type Identity,
  type IdentityInput,
  type IdentityPatch,
  IdentitySchema,
  type LocalDate,
  newHabit,
  newObstaclePlan,
  newSlipUp,
  type ObstaclePlan,
  type ObstaclePlanInput,
  type ObstaclePlanPatch,
  ObstaclePlanSchema,
  planFromSlip,
  reorderSortOrders,
  type ReviewDraftInput,
  reviewDecisionOf,
  HabitListResponseSchema,
  type Settings,
  SettingsSchema,
  type SlipUp,
  type SlipUpInput,
  SlipUpSchema,
  slipUpCheckIn,
  type UpdateSettingsRequest,
  type WeeklyReview,
  WeeklyReviewSchema,
} from '@habit/shared';
import { apiRequest, NoContentSchema } from '../client';
import { queryKeys } from '../query-keys';
import type { OutboxOperation } from './outbox';

/**
 * Every kind of change that goes through the outbox (works offline, survives restarts).
 * Kinds are stored on the device: never rename one.
 */
export const OutboxKind = {
  UpdateSettings: 'settings.update',
  CreateIdentity: 'identity.create',
  UpdateIdentity: 'identity.update',
  SetIdentityStatus: 'identity.status',
  CreateHabit: 'habit.create',
  UpdateHabit: 'habit.update',
  HabitAction: 'habit.action',
  ReorderHabits: 'habit.reorder',
  PutEntry: 'entry.put',
  DeleteEntry: 'entry.delete',
  CreatePlan: 'plan.create',
  UpdatePlan: 'plan.update',
  DeletePlan: 'plan.delete',
  LogSlipUp: 'slip-up.log',
  SaveReviewDraft: 'review.save-draft',
} as const;

const updateSettings: OutboxOperation<UpdateSettingsRequest, Settings> = {
  label: 'Preferences',
  send: (changes) => apiRequest('/me/settings', SettingsSchema, { method: 'PATCH', json: changes }),
  optimistic: {
    queryKey: queryKeys.settings,
    apply: (settings, changes) => ({ ...settings, ...changes }),
  },
};

const path = (base: string, id: string, ...rest: string[]) =>
  [base, encodeURIComponent(id), ...rest].join('/');

/** `If-Match` for edits of versioned records (docs/06-api-and-sync.md §1). */
const ifMatch = (version: number) => ({ 'If-Match': String(version) });

/**
 * The version an edit leaves behind. Re-applied on data the server has already updated (a refetch
 * landed before the outbox removed the sent change), it must not count the same edit twice.
 */
const versionAfterEdit = (record: { version: number }, baseVersion: number) =>
  Math.max(record.version, baseVersion + 1);

const quoted = (name: string) => `“${name}”`;

/**
 * "Keep my changes" after a 409: the same edit, based on the newest version known — the cached
 * record (refetched after the conflict) or the one the 409 carried, whichever is newer.
 */
function rebased<T extends { version: number }>(
  variables: T,
  cached: { version: number } | undefined,
  current: { version: number } | undefined,
): T | undefined {
  const versions = [cached?.version, current?.version].filter((v): v is number => v !== undefined);
  return versions.length === 0 ? undefined : { ...variables, version: Math.max(...versions) };
}

/* ---------- Identities ---------- */

export interface CreateIdentityVariables {
  id: string;
  input: IdentityInput;
  createdAt: string;
}

const createIdentity: OutboxOperation<CreateIdentityVariables, Identity[]> = {
  label: 'New identity',
  describe: ({ input }) => quoted(input.statement),
  send: ({ id, input }) =>
    apiRequest(path('/identities', id), IdentitySchema, { method: 'PUT', json: input }),
  optimistic: {
    queryKey: queryKeys.identities,
    apply: (identities, { id, input, createdAt }) =>
      identities.some((identity) => identity.id === id)
        ? identities
        : [
            ...identities,
            {
              id,
              statement: input.statement,
              why: input.why ?? null,
              goal: input.goal ?? null,
              status: 'active',
              version: 1,
              createdAt,
              updatedAt: createdAt,
            },
          ],
  },
};

export interface UpdateIdentityVariables {
  id: string;
  /** The version the edit was based on (sent as If-Match). */
  version: number;
  changes: IdentityPatch;
  /** The statement before the edit, to name it in messages. */
  name: string;
}

const updateIdentity: OutboxOperation<UpdateIdentityVariables, Identity[]> = {
  label: 'Identity changes',
  describe: ({ name }) => quoted(name),
  send: ({ id, version, changes }) =>
    apiRequest(path('/identities', id), IdentitySchema, {
      method: 'PATCH',
      json: changes,
      headers: ifMatch(version),
    }),
  optimistic: {
    queryKey: queryKeys.identities,
    apply: (identities, { id, version, changes }) =>
      identities.map((identity) => {
        if (identity.id !== id || identity.status === 'archived') return identity;
        const next = { ...identity };
        if (changes.statement !== undefined) next.statement = changes.statement;
        if (changes.why !== undefined) next.why = changes.why;
        if (changes.goal !== undefined) next.goal = changes.goal;
        return { ...next, version: versionAfterEdit(identity, version) };
      }),
  },
  rebase: (variables, { latest, current }) =>
    rebased(
      variables,
      latest?.find((identity) => identity.id === variables.id),
      IdentitySchema.safeParse(current).data,
    ),
};

export interface SetIdentityStatusVariables {
  id: string;
  status: Identity['status'];
  name: string;
}

const setIdentityStatus: OutboxOperation<SetIdentityStatusVariables, Identity[]> = {
  label: 'Identity',
  describe: ({ name }) => quoted(name),
  send: ({ id, status }) =>
    apiRequest(
      path('/identities', id, status === 'archived' ? 'archive' : 'restore'),
      IdentitySchema,
      {
        method: 'POST',
      },
    ),
  optimistic: {
    queryKey: queryKeys.identities,
    apply: (identities, { id, status }) =>
      identities.map((identity) =>
        identity.id === id && identity.status !== status
          ? { ...identity, status, version: identity.version + 1 }
          : identity,
      ),
  },
};

/* ---------- Habits ---------- */

export interface CreateHabitVariables {
  id: string;
  input: HabitInput;
  createdAt: string;
}

const createHabit: OutboxOperation<CreateHabitVariables, Habit[]> = {
  label: 'New habit',
  describe: ({ input }) => quoted(input.name),
  send: ({ id, input }) =>
    apiRequest(path('/habits', id), HabitSchema, { method: 'PUT', json: input }),
  optimistic: {
    queryKey: queryKeys.habits,
    apply: (habits, { id, input, createdAt }) => {
      if (habits.some((habit) => habit.id === id)) return habits;
      const sortOrder = Math.max(-1, ...habits.map((habit) => habit.sortOrder)) + 1;
      return [...habits, newHabit(id, input, { sortOrder, now: createdAt })];
    },
  },
};

export interface UpdateHabitVariables {
  id: string;
  /** The version the edit was based on (sent as If-Match). */
  version: number;
  /** The device's date when the change was made: schedule and measure changes apply from it. */
  today: LocalDate;
  changes: HabitChanges;
  /** The habit's name before the edit, to name it in messages. */
  name: string;
}

const updateHabit: OutboxOperation<UpdateHabitVariables, Habit[]> = {
  label: 'Habit changes',
  describe: ({ name }) => quoted(name),
  send: ({ id, version, today, changes }) =>
    apiRequest(path('/habits', id), HabitSchema, {
      method: 'PATCH',
      json: { ...changes, today },
      headers: ifMatch(version),
    }),
  optimistic: {
    queryKey: queryKeys.habits,
    apply: (habits, { id, version, today, changes }) =>
      habits.map((habit) => {
        // Mirrors the server: an archived habit can't be edited ("archive wins").
        if (habit.id !== id || habit.status === 'archived') return habit;
        const next = applyHabitChanges(habit, changes, today);
        return next === habit ? habit : { ...next, version: versionAfterEdit(habit, version) };
      }),
  },
  rebase: (variables, { latest, current }) =>
    rebased(
      variables,
      latest?.find((habit) => habit.id === variables.id),
      HabitSchema.safeParse(current).data,
    ),
};

export interface HabitActionVariables {
  id: string;
  action: HabitAction;
  today: LocalDate;
  name: string;
}

const habitAction: OutboxOperation<HabitActionVariables, Habit[]> = {
  label: 'Habit',
  describe: ({ name }) => quoted(name),
  send: ({ id, action, today }) =>
    apiRequest(path('/habits', id, action), HabitSchema, { method: 'POST', json: { today } }),
  optimistic: {
    queryKey: queryKeys.habits,
    apply: (habits, { id, action, today }) =>
      habits.map((habit) => {
        if (habit.id !== id) return habit;
        const next = habitActions[action](habit, today);
        return next === habit ? habit : { ...next, version: habit.version + 1 };
      }),
  },
};

export interface ReorderHabitsVariables {
  ids: string[];
}

const reorderHabits: OutboxOperation<ReorderHabitsVariables, Habit[]> = {
  label: 'Habit order',
  send: ({ ids }) =>
    apiRequest('/habits/order', HabitListResponseSchema, { method: 'PUT', json: { ids } }),
  optimistic: {
    queryKey: queryKeys.habits,
    apply: (habits, { ids }) => {
      const sortOrders = reorderSortOrders(habits, ids);
      return habits.map((habit) => {
        const sortOrder = sortOrders.get(habit.id);
        return sortOrder === undefined ? habit : { ...habit, sortOrder };
      });
    },
  },
};

/* ---------- Check-ins (Module 2) ---------- */

export interface PutEntryVariables {
  habitId: string;
  date: LocalDate;
  /** Already normalised with the shared rules (`normalizedCheckIn`), as the server will store it. */
  input: EntryInput;
  /** The habit's name, to name the check-in in messages. */
  name: string;
  /** Stands in for the server's id until the entry is refetched. */
  id: string;
  /** When the user checked in (the optimistic entry's timestamps). */
  at: string;
}

/**
 * The day's check-in, applied to the cached entries. Re-applying it (on top of a refetch that
 * already has it) changes nothing, so a background refresh never doubles it.
 */
function withEntry(entries: HabitEntry[], { habitId, date, input, id, at }: PutEntryVariables) {
  const existing = entries.find((e) => e.habitId === habitId && e.date === date);
  if (!existing) {
    return [...entries, { id, habitId, date, ...input, version: 1, createdAt: at, updatedAt: at }];
  }
  return entries.map((e) => (e === existing ? { ...e, ...input } : e));
}

const putEntry: OutboxOperation<PutEntryVariables, HabitEntry[]> = {
  label: 'Check-in',
  describe: ({ name }) => `Check-in for ${quoted(name)}`,
  send: ({ habitId, date, input }) =>
    apiRequest(path('/habits', habitId, 'entries', date), HabitEntrySchema, {
      method: 'PUT',
      json: input,
    }),
  optimistic: { queryKey: queryKeys.entries, apply: withEntry },
};

export interface DeleteEntryVariables {
  habitId: string;
  date: LocalDate;
  name: string;
}

const deleteEntry: OutboxOperation<DeleteEntryVariables, HabitEntry[]> = {
  label: 'Undo',
  describe: ({ name }) => `Undoing the check-in for ${quoted(name)}`,
  send: ({ habitId, date }) =>
    apiRequest(path('/habits', habitId, 'entries', date), NoContentSchema, { method: 'DELETE' }),
  optimistic: {
    queryKey: queryKeys.entries,
    apply: (entries, { habitId, date }) =>
      entries.filter((e) => e.habitId !== habitId || e.date !== date),
  },
};

/* ---------- If-then plans and slip-ups (Module 3) ---------- */

export interface CreatePlanVariables {
  id: string;
  input: ObstaclePlanInput;
  createdAt: string;
}

const createPlan: OutboxOperation<CreatePlanVariables, ObstaclePlan[]> = {
  label: 'New if-then plan',
  describe: ({ input }) => `The plan “If ${input.ifTrigger}…”`,
  send: ({ id, input }) =>
    apiRequest(path('/plans', id), ObstaclePlanSchema, { method: 'PUT', json: input }),
  optimistic: {
    queryKey: queryKeys.plans,
    apply: (plans, { id, input, createdAt }) =>
      plans.some((plan) => plan.id === id)
        ? plans
        : [...plans, newObstaclePlan(id, input, { now: createdAt })],
  },
};

export interface UpdatePlanVariables {
  id: string;
  /** The version the edit was based on (sent as If-Match). */
  version: number;
  changes: ObstaclePlanPatch;
  /** The plan's "If…" before the edit, to name it in messages. */
  name: string;
}

const updatePlan: OutboxOperation<UpdatePlanVariables, ObstaclePlan[]> = {
  label: 'Plan changes',
  describe: ({ name }) => `The plan “If ${name}…”`,
  send: ({ id, version, changes }) =>
    apiRequest(path('/plans', id), ObstaclePlanSchema, {
      method: 'PATCH',
      json: changes,
      headers: ifMatch(version),
    }),
  optimistic: {
    queryKey: queryKeys.plans,
    apply: (plans, { id, version, changes }) =>
      plans.map((plan) => {
        if (plan.id !== id) return plan;
        const next = applyPlanChanges(plan, changes);
        return next === plan ? plan : { ...next, version: versionAfterEdit(plan, version) };
      }),
  },
  rebase: (variables, { latest, current }) =>
    rebased(
      variables,
      latest?.find((plan) => plan.id === variables.id),
      ObstaclePlanSchema.safeParse(current).data,
    ),
};

export interface DeletePlanVariables {
  id: string;
  name: string;
}

const deletePlan: OutboxOperation<DeletePlanVariables, ObstaclePlan[]> = {
  label: 'Deleting a plan',
  describe: ({ name }) => `Deleting the plan “If ${name}…”`,
  send: ({ id }) => apiRequest(path('/plans', id), NoContentSchema, { method: 'DELETE' }),
  optimistic: {
    queryKey: queryKeys.plans,
    apply: (plans, { id }) => plans.filter((plan) => plan.id !== id),
  },
};

export interface LogSlipUpVariables {
  id: string;
  /** Already checked with the shared rules (`SlipUpInputSchema`, `slipUpIssues`). */
  input: SlipUpInput;
  /** When the slip was logged (the optimistic records' timestamps). */
  createdAt: string;
  /** Stands in for the server's id of the day's entry, if the slip creates it. */
  entryId: string;
  /** The habit's name, to name the slip in messages. */
  name: string;
}

/**
 * Logging a slip edits three cached queries at once, like the server's transaction: the slip-up
 * log, the day's check-in (missed, keeping its note) and, with "Save as a new if-then plan", the
 * plans. Each part is idempotent, so re-applying it on top of a refetch changes nothing. (A plan's
 * `timesUsed` isn't counted here: it can't be told apart from the server's count. The app shows
 * a plan's use from the slip-ups instead.)
 */
const logSlipUp: OutboxOperation<LogSlipUpVariables, SlipUp[]> = {
  label: 'Slip-up',
  describe: ({ name }) => `The slip-up for ${quoted(name)}`,
  send: ({ id, input }) =>
    apiRequest(path('/slip-ups', id), SlipUpSchema, { method: 'PUT', json: input }),
  optimistic: {
    queryKey: queryKeys.slipUps,
    apply: (slipUps, { id, input, createdAt }) =>
      slipUps.some((slip) => slip.id === id)
        ? slipUps
        : [...slipUps, newSlipUp(id, input, { now: createdAt })],
  },
  alsoUpdates: [
    {
      queryKey: queryKeys.entries,
      apply: (entries: HabitEntry[], { input, createdAt, entryId }: LogSlipUpVariables) => {
        const { habitId, date } = input;
        const existing = entries.find((e) => e.habitId === habitId && e.date === date);
        const checkIn = slipUpCheckIn(existing);
        if (!checkIn) return entries;
        if (existing) return entries.map((e) => (e === existing ? { ...e, ...checkIn } : e));
        const entry: HabitEntry = {
          id: entryId,
          habitId,
          date,
          ...checkIn,
          version: 1,
          createdAt,
          updatedAt: createdAt,
        };
        return [...entries, entry];
      },
    },
    {
      queryKey: queryKeys.plans,
      apply: (plans: ObstaclePlan[], { input, createdAt }: LogSlipUpVariables) => {
        const { newPlan } = input;
        if (!newPlan || plans.some((plan) => plan.id === newPlan.id)) return plans;
        return [...plans, planFromSlip(input.habitId, newPlan, { now: createdAt })];
      },
    },
  ],
};

/* ---------- Weekly review (Module 4) ---------- */

export interface SaveDraftVariables {
  weekStart: LocalDate;
  /** The version this save is based on; undefined for the very first save (no If-Match sent). */
  version: number | undefined;
  draft: ReviewDraftInput;
  /** Only used if this is the first save (a new draft, built optimistically). */
  createdAt: string;
}

/** A newly-started draft, as the server would create it: no snapshot yet (taken at `complete()`). */
function newDraftReview(
  { weekStart, draft, createdAt }: SaveDraftVariables,
  id: string,
): WeeklyReview {
  return {
    id,
    weekStart,
    status: 'draft',
    habitStats: [],
    identityVotes: [],
    reflection: draft.reflection,
    decisions: draft.decisions.map(reviewDecisionOf),
    focusNextWeek: draft.focusNextWeek,
    weekRating: draft.weekRating,
    version: 1,
    createdAt,
    updatedAt: createdAt,
    completedAt: null,
  };
}

const saveReviewDraft: OutboxOperation<SaveDraftVariables, WeeklyReview[]> = {
  label: 'Weekly review draft',
  describe: ({ weekStart }) => `The review for ${weekStart}`,
  send: ({ weekStart, version, draft }) =>
    apiRequest(path('/reviews', weekStart), WeeklyReviewSchema, {
      method: 'PUT',
      json: draft,
      ...(version !== undefined && { headers: ifMatch(version) }),
    }),
  optimistic: {
    queryKey: queryKeys.reviews,
    apply: (reviews, variables) => {
      const existing = reviews.find((review) => review.weekStart === variables.weekStart);
      // A completed review can't be re-drafted ("archive wins"): the send is rejected, and the
      // conflict is resolved like any other.
      if (!existing) return [...reviews, newDraftReview(variables, crypto.randomUUID())];
      if (existing.status === 'completed') return reviews;
      const { draft, version } = variables;
      return reviews.map((review) =>
        review === existing
          ? {
              ...review,
              reflection: draft.reflection,
              decisions: draft.decisions.map(reviewDecisionOf),
              focusNextWeek: draft.focusNextWeek,
              weekRating: draft.weekRating,
              version: versionAfterEdit(existing, version ?? existing.version),
            }
          : review,
      );
    },
  },
  rebase: (variables, { latest, current }) => {
    const existing = latest?.find((review) => review.weekStart === variables.weekStart);
    const parsed = WeeklyReviewSchema.safeParse(current).data;
    const versions = [existing?.version, parsed?.version].filter(
      (v): v is number => v !== undefined,
    );
    return versions.length === 0 ? undefined : { ...variables, version: Math.max(...versions) };
  },
};

export const outboxOperations = {
  [OutboxKind.UpdateSettings]: updateSettings,
  [OutboxKind.CreateIdentity]: createIdentity,
  [OutboxKind.UpdateIdentity]: updateIdentity,
  [OutboxKind.SetIdentityStatus]: setIdentityStatus,
  [OutboxKind.CreateHabit]: createHabit,
  [OutboxKind.UpdateHabit]: updateHabit,
  [OutboxKind.HabitAction]: habitAction,
  [OutboxKind.ReorderHabits]: reorderHabits,
  [OutboxKind.PutEntry]: putEntry,
  [OutboxKind.DeleteEntry]: deleteEntry,
  [OutboxKind.CreatePlan]: createPlan,
  [OutboxKind.UpdatePlan]: updatePlan,
  [OutboxKind.DeletePlan]: deletePlan,
  [OutboxKind.LogSlipUp]: logSlipUp,
  [OutboxKind.SaveReviewDraft]: saveReviewDraft,
};
