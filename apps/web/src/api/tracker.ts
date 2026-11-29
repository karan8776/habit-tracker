import {
  type CheckInRequest,
  checkInIssues,
  compareLocalDates,
  type EntryInput,
  EntryInputSchema,
  EntryListResponseSchema,
  type ExportFile,
  ExportFileSchema,
  type Habit,
  type HabitEntry,
  type ImportMode,
  ImportResultSchema,
  type LocalDate,
  normalizedCheckIn,
  type RuleIssue,
} from '@habit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { apiRequest } from './client';
import { habitsQuery } from './designer';
import { queryKeys } from './query-keys';
import { useOutbox } from './sync/outbox-context';
import { type DeleteEntryVariables, OutboxKind, type PutEntryVariables } from './sync/operations';

/*
 * Resource hooks for Module 2 (check-ins). The device keeps every check-in of the user in one
 * cached query (about 2,000 a year for 5 habits), so streaks, stats and the heatmap are computed
 * on the device with the shared rules, instantly and offline. Refetches are cheap: the API answers
 * 304 when nothing changed. Every check-in goes through the outbox.
 */

/** The earliest start date: no habit has check-ins before its start. */
export const earliestStart = (habits: readonly Habit[]) =>
  habits
    .map((habit) => habit.startDate)
    .reduce<LocalDate | undefined>(
      (earliest, date) => (!earliest || compareLocalDates(date, earliest) < 0 ? date : earliest),
      undefined,
    );

/** Every check-in of every habit (refetched on focus, on reconnect and every 60 s). */
export function useEntries() {
  const outbox = useOutbox();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.entries,
    queryFn: async ({ signal }) => {
      const from = earliestStart(await queryClient.ensureQueryData(habitsQuery(outbox)));
      const items = from
        ? (await apiRequest(`/entries?from=${from}`, EntryListResponseSchema, { signal })).items
        : [];
      return outbox.withPendingChanges(queryKeys.entries, items);
    },
  });
}

const warn = (error: unknown) => console.warn('Could not queue the check-in', error);

/** What was queued (normalised, as the server will store it), or why nothing was. */
export type CheckInResult = { ok: true; input: EntryInput } | { ok: false; issues: RuleIssue[] };

/**
 * Check-ins. Each one shows at once (optimistic) and is sent in the background, in order, also
 * after being offline. `checkIn` returns the rule issues instead of queueing an invalid one.
 */
export function useTrackerActions() {
  const outbox = useOutbox();
  return useMemo(() => {
    const checkIn = (
      habit: Habit,
      date: LocalDate,
      request: CheckInRequest,
      today: LocalDate,
    ): CheckInResult => {
      const parsed = EntryInputSchema.safeParse(request);
      if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => ({
          path: i.path.map(String),
          message: i.message,
        }));
        return { ok: false, issues };
      }
      const issues = checkInIssues(habit, date, parsed.data, today);
      if (issues.length > 0) return { ok: false, issues };
      const input = normalizedCheckIn(habit, date, parsed.data);
      const variables: PutEntryVariables = {
        habitId: habit.id,
        date,
        input,
        name: habit.name,
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
      };
      outbox.enqueue(OutboxKind.PutEntry, variables).catch(warn);
      return { ok: true, input };
    };

    const clear = (habit: Habit, date: LocalDate) => {
      const variables: DeleteEntryVariables = { habitId: habit.id, date, name: habit.name };
      outbox.enqueue(OutboxKind.DeleteEntry, variables).catch(warn);
    };

    return {
      checkIn,
      /** Removes the day's check-in. */
      clear,
      /** Undo: puts the day back as it was before (`previous`), or clears it. */
      restore(habit: Habit, date: LocalDate, previous: HabitEntry | undefined, today: LocalDate) {
        if (!previous) return clear(habit, date);
        checkIn(habit, date, previous, today);
      },
    };
  }, [outbox]);
}

/* ---------- Export / import (online only) ---------- */

/** `GET /export`: everything, as the file to save. */
export function useExportData() {
  return useMutation({ mutationFn: () => apiRequest('/export', ExportFileSchema) });
}

/** `POST /import`. Afterwards every cached query is refetched. */
export function useImportData() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, mode }: { file: ExportFile; mode: ImportMode }) =>
      apiRequest(`/import?mode=${mode}`, ImportResultSchema, { method: 'POST', json: file }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
