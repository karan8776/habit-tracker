/** Every cached query's key, in one place (docs/02-architecture.md §5: resource hooks in src/api). */
export const queryKeys = {
  me: ['me'],
  settings: ['me', 'settings'],
  sessions: ['auth', 'sessions'],
  readiness: ['system', 'ready'],
} as const;
