import {
  type ContractData,
  ContractListResponseSchema,
  type HabitContract,
  HabitContractSchema,
} from '@habit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, NoContentSchema } from './client';
import { queryKeys } from './query-keys';

/*
 * Resource hooks for habit contracts. A contract is written once in a while, so it is online only
 * (not queued in the outbox); the last loaded contracts stay readable offline.
 */

/** Every contract of the user. */
export function useContracts() {
  return useQuery({
    queryKey: queryKeys.contracts,
    queryFn: async ({ signal }) =>
      (await apiRequest('/contracts', ContractListResponseSchema, { signal })).items,
  });
}

/** Write (create or replace) and tear up a habit's contract, keeping the cached list current. */
export function useContractActions(habitId: string) {
  const queryClient = useQueryClient();
  const write = (change: (items: HabitContract[]) => HabitContract[]) =>
    queryClient.setQueryData<HabitContract[]>(queryKeys.contracts, (items) => change(items ?? []));

  const save = useMutation({
    mutationFn: (input: ContractData) =>
      apiRequest(`/habits/${habitId}/contract`, HabitContractSchema, {
        method: 'PUT',
        json: input,
      }),
    onSuccess: (contract) =>
      write((items) => [...items.filter((item) => item.habitId !== habitId), contract]),
  });

  const tearUp = useMutation({
    mutationFn: () =>
      apiRequest(`/habits/${habitId}/contract`, NoContentSchema, { method: 'DELETE' }),
    onSuccess: () => write((items) => items.filter((item) => item.habitId !== habitId)),
  });

  return { save, tearUp };
}
