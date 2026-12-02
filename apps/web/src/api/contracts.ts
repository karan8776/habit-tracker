import { type ContractData, ContractListResponseSchema } from '@habit/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';
import { useOutbox } from './sync/outbox-context';
import { OutboxKind } from './sync/operations';

/*
 * Resource hooks for habit contracts. Writing, signing and tearing up a contract go through the
 * outbox: they show at once, work offline and are sent when back online.
 */

/** Every contract of the user. */
export function useContracts() {
  const outbox = useOutbox();
  return useQuery({
    queryKey: queryKeys.contracts,
    queryFn: async ({ signal }) =>
      outbox.withPendingChanges(
        queryKeys.contracts,
        (await apiRequest('/contracts', ContractListResponseSchema, { signal })).items,
      ),
  });
}

const warn = (error: unknown) => console.warn('Could not queue the contract change', error);

/** Write (create or replace) and tear up a habit's contract. */
export function useContractActions(habit: { id: string; name: string }) {
  const outbox = useOutbox();
  const { id: habitId, name } = habit;
  return useMemo(
    () => ({
      save: (input: ContractData) => {
        const variables = { habitId, input, savedAt: new Date().toISOString(), name };
        void outbox.enqueue(OutboxKind.SaveContract, variables).catch(warn);
      },
      tearUp: () => void outbox.enqueue(OutboxKind.DeleteContract, { habitId, name }).catch(warn),
    }),
    [outbox, habitId, name],
  );
}
