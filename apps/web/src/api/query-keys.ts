/** Every cached query's key, in one place (docs/02-architecture.md §5: resource hooks in src/api). */
export const queryKeys = {
  me: ['me'],
  settings: ['me', 'settings'],
  sessions: ['auth', 'sessions'],
  /** Every identity (all statuses): the list is small, and filtering happens on the device. */
  identities: ['identities'],
  /** Every habit (all statuses), so pause / archive / restore never need another fetch. */
  habits: ['habits'],
  readiness: ['system', 'ready'],
} as const;
