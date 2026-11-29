import {
  type Habit,
  type HabitAction,
  type HabitChanges,
  type HabitInput,
  HabitListResponseSchema,
  type Identity,
  type IdentityInput,
  IdentityListResponseSchema,
  type IdentityPatch,
  sortHabits,
  toLocalDate,
} from '@habit/shared';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';
import type { Outbox } from './sync/outbox';
import { useOutbox } from './sync/outbox-context';
import { OutboxKind } from './sync/operations';

/*
 * Resource hooks for Module 1 (identities and habits). Reads come from the cache (persisted, so
 * they work offline) and are refreshed from the server; every change goes through the outbox, so it
 * shows at once, works offline and syncs to the other devices.
 */

/** Every identity, oldest first. */
export function useIdentities() {
  const outbox = useOutbox();
  return useQuery({
    queryKey: queryKeys.identities,
    queryFn: async ({ signal }) =>
      outbox.withPendingChanges(
        queryKeys.identities,
        (await apiRequest('/identities', IdentityListResponseSchema, { signal })).items,
      ),
  });
}

const sorted = (habits: Habit[]) => sortHabits(habits);

/** The habits query, also used where another query needs the habits first (check-ins). */
export const habitsQuery = (outbox: Outbox) =>
  queryOptions({
    queryKey: queryKeys.habits,
    queryFn: async ({ signal }) =>
      outbox.withPendingChanges(
        queryKeys.habits,
        (await apiRequest('/habits', HabitListResponseSchema, { signal })).items,
      ),
  });

/** Every habit (all statuses), in display order. */
export function useHabits() {
  const outbox = useOutbox();
  return useQuery({ ...habitsQuery(outbox), select: sorted });
}

/** One habit, from the list (so it is there offline and after an optimistic create). */
export function useHabit(id: string | undefined) {
  const habits = useHabits();
  return {
    ...habits,
    data: habits.data?.find((habit) => habit.id === id),
  };
}

/** "Today" on this device: the date changes that apply "from today" carry. */
export const deviceToday = () => toLocalDate();

const warn = (error: unknown) => console.warn('Could not queue the change', error);

/**
 * Every Designer change. Each returns at once (the screen updates optimistically) and the change
 * is sent in the background. Creates return the new record's id.
 */
export function useDesignerActions() {
  const outbox = useOutbox();
  return useMemo(() => {
    const enqueue = (kind: string, variables: unknown) =>
      outbox.enqueue(kind, variables).catch(warn);
    return {
      createIdentity(input: IdentityInput, id: string = crypto.randomUUID()): string {
        void enqueue(OutboxKind.CreateIdentity, { id, input, createdAt: new Date().toISOString() });
        return id;
      },
      updateIdentity(identity: Identity, changes: IdentityPatch, baseVersion = identity.version) {
        void enqueue(OutboxKind.UpdateIdentity, {
          id: identity.id,
          version: baseVersion,
          changes,
          name: identity.statement,
        });
      },
      setIdentityStatus(identity: Identity, status: Identity['status']) {
        void enqueue(OutboxKind.SetIdentityStatus, {
          id: identity.id,
          status,
          name: identity.statement,
        });
      },
      createHabit(input: HabitInput, id: string = crypto.randomUUID()): string {
        void enqueue(OutboxKind.CreateHabit, { id, input, createdAt: new Date().toISOString() });
        return id;
      },
      /** `baseVersion`: the version the user started editing (sent as If-Match). */
      updateHabit(habit: Habit, changes: HabitChanges, baseVersion = habit.version) {
        void enqueue(OutboxKind.UpdateHabit, {
          id: habit.id,
          version: baseVersion,
          today: deviceToday(),
          changes,
          name: habit.name,
        });
      },
      habitAction(habit: Habit, action: HabitAction) {
        void enqueue(OutboxKind.HabitAction, {
          id: habit.id,
          action,
          today: deviceToday(),
          name: habit.name,
        });
      },
      reorderHabits(ids: string[]) {
        void enqueue(OutboxKind.ReorderHabits, { ids });
      },
    };
  }, [outbox]);
}
