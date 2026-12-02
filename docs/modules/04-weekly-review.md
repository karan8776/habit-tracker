# Module 4 · Weekly Review

> "Reflection and review is a process that allows you to remain conscious of your performance over time." (Ch. 20)
> "The greatest threat to success is not failure but boredom." Stay in the Goldilocks zone. (Ch. 19)

## 1. Purpose
A guided **10-minute weekly ritual**. Look at the facts (pre-filled), reflect briefly, and leave with **one concrete decision for each habit** and **one focus for next week**. This is the step that makes the system get better over time.

*(The book recommends an annual review and integrity report. A weekly cadence is this app's adaptation for habits that are still forming. Monthly and annual reviews are in [Module 8](08-periodic-review.md).)*

## 2. User stories
| ID | As a user I want to… | So that… |
|----|----------------------|----------|
| WR-1 | get a reminder banner on my review day | I don't forget the ritual |
| WR-2 | see an auto-generated scoreboard for the week | I spend time reflecting, not counting |
| WR-3 | write wins, challenges and lessons in short prompts | reflection is quick |
| WR-4 | see slip-up patterns for the week | I notice triggers |
| WR-5 | get a Goldilocks suggestion for each habit (level up / keep / scale down) | difficulty stays "just right" |
| WR-6 | choose and **apply** a decision for each habit | the review actually changes my system |
| WR-7 | reflect on identity votes | I stay connected to who I'm becoming |
| WR-8 | set one focus for next week | I have a clear priority |
| WR-9 | save a draft and resume later | I can review in two sittings |
| WR-10 | browse past reviews | I can see my long-term journey |
| WR-11 | say how each habit felt this week: a chore, OK or enjoyable | the suggestion notices a habit turning dull before I drop it ([§10](#10-how-it-felt-phase-7)) |

## 3. Wizard steps

| # | Step | Content | Input |
|---|------|---------|-------|
| 1 | **Scoreboard** | For each habit: due / done / minimum / skipped / missed, consistency %, recoveries, slip-ups. Total identity votes. Compared with last week (↑ ↓) | — |
| 2 | **Wins** | "What went well? Which habit felt easiest?" | `reflection.wins` |
| 3 | **Slips & patterns** | `slipPatterns` card: top categories, weekdays, weakest law, plan effectiveness. "What got in the way?" | `reflection.challenges` |
| 4 | **Habit by habit** | One card per habit: stats + **suggested decision** (Goldilocks rules, [Data Model §5.8](../03-data-model.md#58-goldilocks-suggestion-used-by-the-weekly-review)). Choose: keep · level up · scale down · redesign (pick the law to fix) · pause · archive. Optional note, and an optional **How did it feel?** (a chore · OK · enjoyable) | `decisions[]` |
| 5 | **Identity check** | Votes per identity. "Did my actions vote for who I want to become? What would that person do next week?" | `reflection.identity` |
| 6 | **Lessons & focus** | "One lesson from this week" · "My one focus for next week" · week rating 1–5 | `reflection.lessons`, `focusNextWeek`, `weekRating` |
| 7 | **Summary & apply** | Read-only summary. **"Complete review"** applies the decisions | — |

## 4. Applying decisions (on "Complete review")
| Decision | Effect on the habit |
|----------|---------------------|
| keep | none |
| level up | `level + 1`. Opens a small dialog to set the new target (suggested +5–10%) and the full version text. Adds a `levelHistory` entry |
| scale down | opens a dialog for a smaller target or fewer days. Adds a `levelHistory` entry |
| redesign | marks the habit "needs redesign". Today shows a link to the Designer at the chosen law step |
| pause / archive | sets the status |

All of this happens **server-side in one transaction** (`POST /reviews/:weekStart/complete`). Either every decision is applied or none are. After completing: save `status: 'completed'`, `completedAt`, and a **frozen snapshot** (`habitStats`, `identityVotes`), so past reviews never change when habits are edited later.

## 5. Business rules
1. One review per week (`weekStart` is unique and aligned to `settings.weekStartsOn`).
2. The review covers the **last finished week**. On the review day, if the week hasn't ended yet, the current week is included up to today and marked "in progress".
3. Drafts auto-save **to the server** at each step, so a review started on the laptop can be finished on the phone. If the same draft is edited on two devices, the later save gets a conflict prompt (`If-Match` → 409). Draft steps work offline and sync later, but **completing** a review needs a connection, because the stats must be authoritative.
4. A missed review week can still be done later. The banner offers the oldest unreviewed week (up to 4 weeks back).
5. Text prompts are optional except **focus for next week** and a decision for every active habit.
6. Target: completable in about 10 minutes. Prompts must stay short.

## 6. Domain functions (in `packages/shared`, run by the API, with unit tests)
`weekRange(date, weekStartsOn)`, `buildWeekSnapshot(habits, entries, slipUps, week)`, `compareWithPreviousWeek`, `goldilocksSuggestion(habitStats, prevStats, slipPatterns, enjoyment?)`, `applyDecision(habit, decision, params, today)`.

## 7. Components & API
**API** ([06 §2.7](../06-api-and-sync.md#27-weekly-reviews-module-4)): `GET /reviews`, `GET /reviews/:weekStart/preview`, `GET/PUT /reviews/:weekStart`, `POST /reviews/:weekStart/complete`. Prisma table: `weekly_reviews` (`UNIQUE(user_id, week_start)`).

**Components:** `ReviewHome` (this week CTA + history), `ReviewWizard`, `Scoreboard`, `PromptStep`, `SlipPatternsCard` (shared with Module 3), `HabitDecisionCard`, `LevelChangeDialog`, `ReviewSummary`.

## 8. Acceptance criteria
- [x] On the review day, Today shows "Weekly review ready". *(`ReviewReadyBanner`, `TodayReviewBanners.test.tsx`)*
- [x] The scoreboard numbers match the Tracker stats for the same week. *(`buildWeekSnapshot` reuses `trackingPeriods()`; `snapshot.test.ts`, `preview.test.ts`, API integration tests)*
- [x] Each habit shows a Goldilocks suggestion that follows the documented thresholds. *(`goldilocks.test.ts`, `HabitDecisionCard.test.tsx`)*
- [x] Completing the review applies the decisions (level, target, status) correctly. *(`decisions.test.ts`, API integration tests, e2e `weekly-review.spec.ts`)*
- [x] A completed review's snapshot doesn't change after the habit is edited. *(frozen at `complete()`; a completed review is immutable — API integration tests)*
- [x] A draft survives reload, and I can complete a review for a past week. *(the draft is saved server-side through the outbox; e2e `weekly-review.spec.ts` resumes it on a second device, strictly harder than a reload on one, and for a week two weeks in the past)*
- [x] A habit's "How did it feel?" answer is saved with its decision, survives resuming the draft on another device, and shows in the summary and on the finished review. *(`schemas.test.ts`, `ReviewWizardPage.test.tsx`, API integration tests, e2e `weekly-review.spec.ts`)*
- [x] A steady habit that felt like a chore in this review and in the previous week's completed review gets **Redesign → Attractive** suggested; one chore week alone, or a previous week that is still a draft, doesn't. *(`goldilocks.test.ts`, `preview.test.ts`, API integration tests)*
- [ ] The full review can be finished in ≤ 10 minutes in a test run. *(not yet timed by a person; the wizard is 7 short steps, mostly optional text)*

## 9. Later extensions
Printing or exporting a review as PDF or Markdown.

## 10. How it felt (Phase 7)
*Chapter 19: the greatest threat to success is boredom, not failure.* The Atomic Habits Workbook *(2025) adds material on the role of fun.*

- **Asked in the review, not at check-in.** Step 4's card for each habit has an optional **How did it feel?** row with three chips: A chore · OK · Enjoyable, and a **Clear answer** button (the chips are radio buttons, which can't be unticked). It can be left empty. Asking at check-in would push it past 10 seconds.
- **Stored with the decision** as `decisions[].enjoyment` (`'chore' | 'ok' | 'enjoyable'`, optional): in drafts and in the frozen review. Older reviews have none, and read as `null`. The summary and the finished review show it under the decision ("It felt: A chore").
- **One new Goldilocks rule** ([Data Model §5.8](../03-data-model.md#58-goldilocks-suggestion-used-by-the-weekly-review)): when the suggestion would be **keep** and the habit felt like a chore in this review *and* in the previous week's **completed** review, suggest **redesign → Attractive** instead: "It's felt like a chore two weeks running. Make it more attractive: a temptation bundle, a reframe or a new ritual." A **level-up** suggestion stays, and gets one more line (`note`) when the habit felt like a chore: "Too easy can feel dull: a bit more challenge keeps it interesting." **Scale down** is unchanged.
- `goldilocksSuggestion()` takes the two weeks' `enjoyment` as an optional fourth argument, and its result can be `redesign` with `lawToFix: 'attractive'`. Unit tests cover each combination.
- **The suggestion follows the answers, the decision doesn't.** Tapping "A chore" can change the suggestion while the card is open. The card then shows "Suggested: Redesign · Attractive" and a **Use suggestion** button, and never switches a decision that may already be the person's own choice. The web app recomputes the suggestions on the device (as it does for the scoreboard); `GET /reviews/:weekStart/preview` reads this week's saved draft and last week's completed review, and gives the same answer.
- **Only a completed previous review counts.** A draft you never finished says nothing about last week. The previous week is the one right before `weekStart`, so changing `weekStartsOn` can leave one week without a "last week".
