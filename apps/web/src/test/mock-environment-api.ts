import {
  type EnvironmentCue,
  type EnvironmentSpace,
  reorderSortOrders,
  sortSpaces,
  withCueChanges,
} from '@habit/shared';
import type { MockRoute } from './mock-api';

const notFound = { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Not found' } } };

export const testCue = (overrides: Partial<EnvironmentCue> = {}): EnvironmentCue => ({
  id: '5d8e0f14-7a42-4a07-8a54-0c52b1d3e001',
  spaceId: '9c1a2b34-1111-4c0d-9e5f-6a7b8c9d0001',
  text: 'Charger next to the bed → scrolling',
  effect: 'hurts',
  change: null,
  changeDoneOn: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  ...overrides,
});

export const testSpace = (overrides: Partial<EnvironmentSpace> = {}): EnvironmentSpace => ({
  id: '9c1a2b34-1111-4c0d-9e5f-6a7b8c9d0001',
  name: 'Bedroom',
  kind: 'place',
  sortOrder: 0,
  cues: [],
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  ...overrides,
});

/** Routes for the Environment audit, sharing one list of spaces (each with its cues). */
export function environmentRoutes(spaces: EnvironmentSpace[] = []) {
  const findCue = (id: string) => {
    for (const space of spaces) {
      const cue = space.cues.find((c) => c.id === id);
      if (cue) return { space, cue };
    }
    return undefined;
  };
  const routes: Record<string, MockRoute> = {
    'GET /environment': () => ({ body: { spaces: sortSpaces(spaces) } }),
    'PUT /environment/spaces/order': ({ body }) => {
      const { ids } = body as { ids: string[] };
      for (const [id, sortOrder] of reorderSortOrders(spaces, ids)) {
        const space = spaces.find((s) => s.id === id);
        if (space) space.sortOrder = sortOrder;
      }
      return { body: { spaces: sortSpaces(spaces) } };
    },
    'PUT /environment/spaces/:id': ({ params, body }) => {
      const now = new Date().toISOString();
      const space: EnvironmentSpace = {
        ...(body as Pick<EnvironmentSpace, 'name' | 'kind'>),
        id: params['id']!,
        sortOrder: spaces.length,
        cues: [],
        createdAt: now,
        updatedAt: now,
      };
      spaces.push(space);
      return { status: 201, body: space };
    },
    'PATCH /environment/spaces/:id': ({ params, body }) => {
      const space = spaces.find((s) => s.id === params['id']);
      if (!space) return notFound;
      Object.assign(space, body);
      return { body: space };
    },
    'DELETE /environment/spaces/:id': ({ params }) => {
      const index = spaces.findIndex((s) => s.id === params['id']);
      if (index >= 0) spaces.splice(index, 1);
      return { status: 204 };
    },
    'PUT /environment/cues/:id': ({ params, body }) => {
      const input = body as Pick<EnvironmentCue, 'spaceId' | 'text' | 'effect' | 'change'>;
      const space = spaces.find((s) => s.id === input.spaceId);
      if (!space) return notFound;
      const now = new Date().toISOString();
      const cue: EnvironmentCue = {
        ...input,
        change: input.change ?? null,
        changeDoneOn: null,
        id: params['id']!,
        createdAt: now,
        updatedAt: now,
      };
      space.cues.push(cue);
      return { status: 201, body: cue };
    },
    'PATCH /environment/cues/:id': ({ params, body }) => {
      const found = findCue(params['id']!);
      if (!found) return notFound;
      Object.assign(found.cue, withCueChanges(found.cue, body as never));
      return { body: found.cue };
    },
    'DELETE /environment/cues/:id': ({ params }) => {
      const found = findCue(params['id']!);
      if (found) found.space.cues = found.space.cues.filter((c) => c.id !== params['id']);
      return { status: 204 };
    },
  };
  return { routes, spaces };
}
