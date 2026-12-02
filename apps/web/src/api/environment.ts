import {
  type EnvironmentCue,
  type EnvironmentCueInput,
  type EnvironmentCuePatch,
  type EnvironmentSpace,
  type EnvironmentSpaceInput,
  type EnvironmentSpacePatch,
  EnvironmentResponseSchema,
  sortCues,
  sortSpaces,
} from '@habit/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';
import { useOutbox } from './sync/outbox-context';
import { OutboxKind } from './sync/operations';

/*
 * Resource hooks for the Environment audit. Every change goes through the outbox: it shows at
 * once, works offline and is sent when the device is back online.
 */

/** Spaces in display order, each with its cues in the order added. */
const inOrder = (spaces: EnvironmentSpace[]) =>
  sortSpaces(spaces).map((space) => ({ ...space, cues: sortCues(space.cues) }));

/** The audit: spaces in display order, each with its cues in the order added. */
export function useEnvironment() {
  const outbox = useOutbox();
  return useQuery({
    queryKey: queryKeys.environment,
    queryFn: async ({ signal }) =>
      outbox.withPendingChanges(
        queryKeys.environment,
        (await apiRequest('/environment', EnvironmentResponseSchema, { signal })).spaces,
      ),
    select: inOrder,
  });
}

const warn = (error: unknown) => console.warn('Could not queue the audit change', error);

/** Add, change, reorder and remove spaces and cues. Each shows at once and is sent later. */
export function useEnvironmentActions() {
  const outbox = useOutbox();
  return useMemo(() => {
    const enqueue = (kind: string, variables: unknown) =>
      void outbox.enqueue(kind, variables).catch(warn);
    const now = () => new Date().toISOString();
    return {
      addSpace: (input: EnvironmentSpaceInput, id: string = crypto.randomUUID()): string => {
        enqueue(OutboxKind.CreateSpace, { id, input, createdAt: now() });
        return id;
      },
      updateSpace: (space: EnvironmentSpace, patch: EnvironmentSpacePatch) =>
        enqueue(OutboxKind.UpdateSpace, { id: space.id, patch, name: space.name }),
      removeSpace: (space: EnvironmentSpace) =>
        enqueue(OutboxKind.DeleteSpace, { id: space.id, name: space.name }),
      reorderSpaces: (ids: string[]) => enqueue(OutboxKind.ReorderSpaces, { ids }),
      addCue: (input: EnvironmentCueInput, id: string = crypto.randomUUID()): string => {
        enqueue(OutboxKind.CreateCue, { id, input, createdAt: now() });
        return id;
      },
      updateCue: (cue: EnvironmentCue, patch: EnvironmentCuePatch) =>
        enqueue(OutboxKind.UpdateCue, { id: cue.id, spaceId: cue.spaceId, patch, name: cue.text }),
      removeCue: (cue: EnvironmentCue) =>
        enqueue(OutboxKind.DeleteCue, { id: cue.id, spaceId: cue.spaceId, name: cue.text }),
    };
  }, [outbox]);
}
