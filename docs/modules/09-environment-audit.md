# Module 9 · Environment audit

> **Status: planned (Phase 7).** Not built yet. The tables and endpoints below are a proposal: when it's built, write the final ones into the [Data Model](../03-data-model.md) and [API](../06-api-and-sync.md) docs.

*Atomic Habits*, chapters 6, 7 and 9: environment often matters more than motivation. Make the cues of good habits obvious, hide the cues of bad ones, and spend time with people for whom your habit is normal. The Designer asks about one cue per habit. This module starts from the **places, screens and people** instead, the way the [Scorecard](05-scorecard.md) starts from the day. *The Atomic Habits Workbook* (2025) has prompts on the physical and social environment and an Environment Tracker. We haven't seen its pages, so this design is our own.

Like the Scorecard, it's an **awareness exercise**, not a tracker: nothing is scheduled, checked in or streaked.

## 1. User stories
| ID | Story | Acceptance criteria |
|----|-------|---------------------|
| EA-1 | As a user, I list my spaces | A space has a name (up to 60 characters) and a kind: **Place** (bedroom, desk), **Screen** (phone home screen, browser) or **People** (a group or a person). Starter chips suggest common ones. At most 20 spaces, in the order added; ⋯ → Move up / Move down reorders them |
| EA-2 | I note the cues in each space | A cue says what is there and what it prompts (up to 120 characters: "Charger next to the bed → scrolling"). Mark it **Helps** (+) or **Hurts** (−) with buttons that have a text label and a symbol, never colour alone. At most 12 cues per space |
| EA-3 | I choose one change per cue | An optional next step (up to 120 characters). The placeholder depends on the effect: helps → "Make it more visible or easier", hurts → "Hide it, move it or add friction". Ticking the change as done stamps the date |
| EA-4 | I see the whole picture | A summary line: spaces, cues that help · hurt, changes done · still to do |
| EA-5 | I turn a cue into a habit | A cue's **Design a habit** opens the Designer with fields filled in ([Designer §10](01-habit-designer.md#10-starting-from-an-awareness-exercise-phase-7)). A cue that hurts starts a break habit, with its change (or the cue itself, to reword) as "how will you hide the cue?". A cue that helps starts a build habit, with it as the environment cue |
| EA-6 | I remove a cue or a space | Removing a cue is final and doesn't ask first (it's only a note). Removing a space that has cues asks first, in an action sheet, and removes its cues too |

## 2. Rules
- The audit belongs to one user. Another user's space or cue is a `404`.
- **Online only:** changes use `useMutation` and are disabled offline ("Available when online"). The last loaded audit stays readable.
- Not in the export file (like the Scorecard).
- Nothing links a cue to a habit made from it: the Designer copies the text.

## 3. Screen
`/habits/environment` is a detail screen of the Habits tab, linked from the bottom of Habits next to the Scorecard and Insights. It shows an intro (chapter 6's idea in two lines), the summary, then one card per space with its cues. Adding a space or a cue opens a `Sheet`. A cue's actions are an `ActionSheet`: Design a habit · Edit · Remove, destructive last.

## 4. Shared rules & API (proposed)
- `packages/shared/src/environment/`: Zod schemas, `environmentSummary()` and the limits, with tests.
- Tables: `environment_spaces` (`id`, `user_id`, `name`, `kind`, `sort_order`) and `environment_cues` (`id`, `user_id`, `space_id → environment_spaces`, `text`, `effect`, `change`, `change_done_on date`). All `ON DELETE CASCADE`, with `INDEX(user_id)` and a `CHECK` on `kind` and on `effect`.
- Endpoints: `GET /environment` (every space with its cues), `PUT/PATCH/DELETE /environment/spaces/:id` and `PUT/PATCH/DELETE /environment/cues/:id`. A `PUT` is idempotent with the client's UUID (`201`, or `200` for a retry). The last write wins (no `If-Match`), as for the Scorecard. Going over a limit answers `400`. Each id route gets a user-isolation test.
