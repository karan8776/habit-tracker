# Module 8 · Monthly & annual review

> "Reflection and review is a process that allows you to remain conscious of your performance over time." (*Atomic Habits*, ch. 20)

The weekly review fixes the system. The monthly review shows the trend across weeks, and the annual review asks the bigger question: do my actions match the person I say I want to be? That check is the **integrity report**.

## 1. User stories
| ID | Story | Acceptance criteria |
|----|-------|---------------------|
| PR-1 | See a month or a year at a glance | Consistency, completions, full vs minimum, slip-ups, and the change from the month or year before |
| PR-2 | Reflect briefly | Wins, what got in the way, lessons, one focus for next time and a 1–5 rating; all optional except the focus |
| PR-3 | Save a draft and finish later | Drafts save to the server; a completed review is frozen and can't be edited |
| PR-4 | See whether my actions back up my identities | Per identity: votes, consistency of its habits and an alignment (strong ≥ 80 %, mixed ≥ 50 %, weak, untested) |
| PR-5 | Answer the integrity question once a year | Annual only: "Did I live as …?" yes / partly / no with a note, per identity |
| PR-6 | Write my core values | Annual only: up to 7 short values |
| PR-7 | Go back to earlier months and years | Earlier / Later buttons; a month or year that hasn't started can't be reviewed |

## 2. Rules
- The month or year is a calendar one. The stats are `buildPeriodStats()`: `buildInsights()` over the whole period, so a past period counts its last day, and the current one stops at today (shown as in progress). Only settled days count.
- The previous month or year is computed the same way, for the comparison.
- The integrity report runs the same rules per identity over only its linked habits. Votes are the completions of those habits in the period.
- A draft shows live stats. **Complete** freezes the stats and the reflection together, and afterwards both PUT and complete are `409`.
- Integrity answers can only name the caller's own identities.
- **Works offline**, except completing: the saved reviews are one cached list (`GET /periodic-reviews`, whole), a draft's stats are computed on the device with `buildPeriodStats()`, and a draft is saved through the outbox (`periodic-review.save-draft`). **Complete** needs a connection (it freezes the stats on the server) and sends any queued draft first. **Not in the export file**, like the other Phase 7 extras. No `If-Match`: a later save wins.

## 3. Screen
`/review/periodic` (a detail screen of the Review tab, linked from it): Monthly / Annual switch, Earlier / Later, the facts, the integrity report, the reflection and Save draft · Complete review. It opens on last month.

## 4. API
See [API §2.13](../06-api-and-sync.md#213-monthly--annual-reviews-phase-7). Shared schemas and rules are in `packages/shared/src/periodic-review`.

## 5. Planned: adapting habits to life changes (Phase 7)
*From comparing the app with* The Atomic Habits Workbook *(2025), which has plans for adapting habits as life changes (see the [Roadmap](../05-roadmap.md)). Today a monthly review only reflects; this lets it change the system too.*

| ID | Story | Acceptance criteria |
|----|-------|---------------------|
| PR-8 | Note what changed in my life this month | Monthly only, optional: chips (New job or hours · Moved home · Travel · Illness or injury · Family · New season · Other) and a one-line note |
| PR-9 | Adapt several habits at once | Monthly only: each active habit can get a decision from the weekly review's set (keep · level up · scale down · redesign · pause · archive), **keep** by default. **Complete review** applies them with `applyDecision()` in the same transaction that freezes the review: all of them or none |

- Stored in the review's JSONB `reflection` as `lifeChanges` and `decisions` (the weekly review's slim decision shape), so no new column is needed. Older reviews have neither.
- Each habit's suggestion is `goldilocksSuggestion()` over the month's last two weeks, so it can't disagree with the weekly review. A life change doesn't alter the suggestion: it's context for choosing.
- A decision naming another user's habit is a `400` ("Unknown habit"), as in the weekly review. Completing still needs a connection (online only).
- Open question: should "pause" here take an end date ("pause until 1 March")? That would need a planned end on the pause period.
