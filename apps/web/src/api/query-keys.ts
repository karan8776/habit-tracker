/** Every cached query's key, in one place (docs/02-architecture.md §5: resource hooks in src/api). */
export const queryKeys = {
  me: ['me'],
  settings: ['me', 'settings'],
  sessions: ['auth', 'sessions'],
  /** Every identity (all statuses): the list is small, and filtering happens on the device. */
  identities: ['identities'],
  /** Every habit (all statuses), so pause / archive / restore never need another fetch. */
  habits: ['habits'],
  /** Every check-in of every habit, so stats and streaks are computed on the device (offline too). */
  entries: ['entries'],
  /** Every live if-then plan of every habit (a short list: filtered on the device). */
  plans: ['plans'],
  /** Every slip-up, so the log, the patterns and the recovery actions work offline. */
  slipUps: ['slip-ups'],
  /** Saved weekly reviews (drafts and completed), newest first: a short list, kept whole. */
  reviews: ['reviews'],
  /** The Habits Scorecard (awareness exercise): a short list, online only. */
  contracts: ['contracts'],
  scorecard: ['scorecard'],
  /** The Environment audit (spaces with their cues): a short list, online only. */
  environment: ['environment'],
  /** The Insights dashboard for one window (days): computed on the server, online only. */
  insights: (days: number) => ['insights', days] as const,
  periodicReviews: ['periodic-reviews'] as const,
  periodicReview: (kind: string, period: string) => ['periodic-reviews', kind, period] as const,
  readiness: ['system', 'ready'],
  pushConfig: ['push', 'config'],
} as const;
