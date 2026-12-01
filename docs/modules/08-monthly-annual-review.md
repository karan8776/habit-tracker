# Module 8 · Monthly & annual review

> **Status: planned (Phase 7).** Not built yet. The tables and endpoints below are a proposal: when it's built, write the final ones into the [Data Model](../03-data-model.md) and [API](../06-api-and-sync.md) docs.

*Atomic Habits*, chapter 20: James Clear looks back on his year in an **Annual Review** (What went well this year? What didn't go so well? What did I learn?). Six months later he checks his values in an **Integrity Report** (What are the core values that drive my life and work? How am I living and working with integrity right now? How can I set a higher standard in the future?). The [Weekly Review](04-weekly-review.md) is the short loop. This module adds the two longer loops the book describes, plus a **monthly review** between them, where habits are adapted to a life that has changed. *The Atomic Habits Workbook* (2025) also has plans for adapting habits as life changes.

## 1. Kinds
| Kind | Covers | Offered | Ends with |
|------|--------|---------|-----------|
| **Monthly review** | a calendar month | from the month's last day to the end of the following month | a decision for each active habit, and one focus for next month |
| **Annual review** | a calendar year | 1 December to 31 January (December's days are marked "in progress", like the weekly review's rule 2) | one theme for next year |
| **Integrity report** | the last 12 months, for context | 1 June to 31 July | the identities kept, reworded or archived |

## 2. User stories
| ID | Story | Acceptance criteria |
|----|-------|---------------------|
| MR-1 | As a user, I review the month that just ended | Four steps in a `StepFlow`: **Month at a glance** → **What changed?** → **Habit by habit** → **Focus**. The glance shows each habit's consistency for every week of the month (the same `trackingPeriods()` numbers as everywhere else), its level changes and slip-ups by category, and that month's weekly-review focuses and ratings |
| MR-2 | I note what changed in my life | Chips (New job or hours · Moved home · Travel · Illness or injury · Family · New season · Other) and a one-line note. Both are optional |
| MR-3 | I adapt several habits at once | Every active habit gets a decision from the weekly review's set (keep · level up · scale down · redesign · pause · archive), with a suggestion from the month's numbers. **Complete review** applies them all in one transaction, as in a weekly review |
| MR-4 | I do an annual review | First the year in numbers: completions and votes per identity, consistency per month for each habit, best streaks, the share of 2-minute versions, and slip-ups by category. Then the three questions, then one theme for next year. Nothing is applied to habits |
| MR-5 | I write an integrity report | Name 1–5 core values (up to 60 characters each) and answer the three questions. Then, for each active identity, choose **Still me**, **Reword it** (edit the statement) or **Archive it**. Rewording and archiving are applied when the report is completed |
| MR-6 | I read past reviews | Review home lists months, years and integrity reports next to the weekly reviews, newest first. A completed one is read-only, and its numbers are frozen |

## 3. Rules
- One review per kind and period: `UNIQUE(user_id, kind, period_start)`. `period_start` is the 1st of the month for a monthly review and 1 January for an annual review or an integrity report, so there is one of each per year.
- The month's suggestion reuses `goldilocksSuggestion()` over the month's last two weeks, so it can't disagree with the weekly review.
- **Online only.** Drafts and completing need a connection (`useMutation`, "Available when online"), and the last loaded review stays readable offline. These reviews are occasional, so they don't need the outbox. A draft saved on one device can be finished on another (`If-Match` after the first save, `409` on a conflict).
- Completing a review freezes its snapshot. After that it can't change, like a completed weekly review.
- Required: a decision for every active habit and a focus (monthly), a theme (annual), and at least one value (integrity). Every other prompt is optional.
- Today shows at most one review banner, and the weekly one comes first. The longer reviews can always be reached from Review home. There is no push reminder in the first version.
- Not in the export file (weekly reviews aren't either).

## 4. Screens
- `/review` (Review home) gets a **Longer reviews** section with the open window (this month, the annual review, the integrity report) and the past ones.
- `/review/month/:month` (`YYYY-MM`), `/review/year/:year` and `/review/integrity/:year` show a completed review read-only, or a launcher. Each has an `/edit` route for its wizard: a `flowScreen` in a `FlowLayout` with a `StepFlow`, like the weekly wizard.

## 5. Shared rules & API (proposed)
- `packages/shared/src/period-review/`: schemas, `monthRange()`, `buildMonthSnapshot()` (built from `buildWeekSnapshot()` for each week, so the numbers match the weekly reviews), `buildYearSnapshot()`, `monthlySuggestion()` and `periodReviewIssues()`, with tests (month and year boundaries, a habit started or archived mid-month, `timesPerWeek` weeks that cross the month's edge).
- Table `period_reviews`: `id`, `user_id → users` (`ON DELETE CASCADE`), `kind` (`month` · `year` · `integrity`), `period_start date`, `status` (`draft` · `completed`), `version`. **JSONB**: `snapshot`, `reflection`, `decisions`, `identity_changes`. Constraints: `UNIQUE(user_id, kind, period_start)` and `CHECK` on `kind`, `status` and `version`.
- Endpoints: `GET /period-reviews?kind=`, `GET/PUT /period-reviews/:kind/:periodStart` (the draft), and `POST /period-reviews/:kind/:periodStart/complete`, which runs **one transaction**: freeze the snapshot, apply the decisions (`applyDecision()`) and the identity changes. Each route gets a user-isolation test.

## 6. Open questions
- Should the review windows (December–January, June–July) be preferences?
- Should "pause" in a monthly review take an end date ("pause until 1 March")? That would need a planned end on the pause period.
- Printing or exporting a review as Markdown or PDF ([Module 4 §9](04-weekly-review.md#9-later-extensions)): here, or later for every kind?
