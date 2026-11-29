import {
  applyHabitChanges,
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
  reorderSortOrders,
  HabitListResponseSchema,
  type Settings,
  SettingsSchema,
  type UpdateSettingsRequest,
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
};
