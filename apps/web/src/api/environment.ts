import {
  type EnvironmentCue,
  type EnvironmentCueInput,
  EnvironmentCueSchema,
  type EnvironmentCuePatch,
  type EnvironmentSpace,
  type EnvironmentSpaceInput,
  type EnvironmentSpacePatch,
  EnvironmentResponseSchema,
  EnvironmentSpaceSchema,
  sortCues,
  sortSpaces,
} from '@habit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, NoContentSchema } from './client';
import { queryKeys } from './query-keys';

/*
 * Resource hooks for the Environment audit. Like the Scorecard it is an awareness exercise done
 * once in a while, so it is online only (changes are not queued in the outbox); the last audit
 * stays readable offline.
 */

/** The audit: spaces in display order, each with its cues in the order added. */
export function useEnvironment() {
  return useQuery({
    queryKey: queryKeys.environment,
    queryFn: async ({ signal }) =>
      sortSpaces((await apiRequest('/environment', EnvironmentResponseSchema, { signal })).spaces),
  });
}

/** Add, change, reorder and remove spaces and cues. Each writes the server's answer into the cache. */
export function useEnvironmentActions() {
  const queryClient = useQueryClient();
  const write = (change: (spaces: EnvironmentSpace[]) => EnvironmentSpace[]) =>
    queryClient.setQueryData<EnvironmentSpace[]>(queryKeys.environment, (spaces) =>
      sortSpaces(change(spaces ?? [])),
    );
  const writeCues = (spaceId: string, change: (cues: EnvironmentCue[]) => EnvironmentCue[]) =>
    write((spaces) =>
      spaces.map((space) =>
        space.id === spaceId ? { ...space, cues: sortCues(change(space.cues)) } : space,
      ),
    );

  const addSpace = useMutation({
    mutationFn: ({ id, input }: { id: string; input: EnvironmentSpaceInput }) =>
      apiRequest(`/environment/spaces/${id}`, EnvironmentSpaceSchema, {
        method: 'PUT',
        json: input,
      }),
    onSuccess: (space) => write((spaces) => [...spaces.filter((s) => s.id !== space.id), space]),
  });

  const updateSpace = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: EnvironmentSpacePatch }) =>
      apiRequest(`/environment/spaces/${id}`, EnvironmentSpaceSchema, {
        method: 'PATCH',
        json: patch,
      }),
    onSuccess: (space) => write((spaces) => spaces.map((s) => (s.id === space.id ? space : s))),
  });

  const removeSpace = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/environment/spaces/${id}`, NoContentSchema, { method: 'DELETE' }),
    onSuccess: (_data, id) => write((spaces) => spaces.filter((s) => s.id !== id)),
  });

  const reorderSpaces = useMutation({
    mutationFn: (ids: string[]) =>
      apiRequest('/environment/spaces/order', EnvironmentResponseSchema, {
        method: 'PUT',
        json: { ids },
      }),
    onSuccess: ({ spaces }) => write(() => spaces),
  });

  const addCue = useMutation({
    mutationFn: ({ id, input }: { id: string; input: EnvironmentCueInput }) =>
      apiRequest(`/environment/cues/${id}`, EnvironmentCueSchema, { method: 'PUT', json: input }),
    onSuccess: (cue) =>
      writeCues(cue.spaceId, (cues) => [...cues.filter((c) => c.id !== cue.id), cue]),
  });

  const updateCue = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: EnvironmentCuePatch }) =>
      apiRequest(`/environment/cues/${id}`, EnvironmentCueSchema, {
        method: 'PATCH',
        json: patch,
      }),
    onSuccess: (cue) =>
      writeCues(cue.spaceId, (cues) => cues.map((c) => (c.id === cue.id ? cue : c))),
  });

  const removeCue = useMutation({
    mutationFn: ({ id }: { id: string; spaceId: string }) =>
      apiRequest(`/environment/cues/${id}`, NoContentSchema, { method: 'DELETE' }),
    onSuccess: (_data, { id, spaceId }) =>
      writeCues(spaceId, (cues) => cues.filter((c) => c.id !== id)),
  });

  return { addSpace, updateSpace, removeSpace, reorderSpaces, addCue, updateCue, removeCue };
}
