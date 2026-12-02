# Module 9 · Environment audit

> **Status: built (Phase 7, part 5).** The tables are in the [Data Model](../03-data-model.md#4-postgresql-tables-constraints--indexes) and the endpoints in [API §2.14](../06-api-and-sync.md#214-environment-audit-phase-7).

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
- **Works offline:** changes go through the outbox (`environment.space.*`, `environment.cue.*`), show at once and are sent in order when back online (a space created offline is sent before its cues).
- Not in the export file (like the Scorecard).
- Nothing links a cue to a habit made from it: the Designer copies the text.

## 3. Screen
`/habits/environment` is a detail screen of the Habits tab, linked from the bottom of Habits next to the Scorecard and Insights. It shows an intro (chapter 6's idea in two lines), the summary, then one card per space with its cues. Adding a space or a cue opens a `Sheet`. A cue's actions are an `ActionSheet`: Design a habit · Edit · Remove, destructive last.

## 4. Shared rules & API
- `packages/shared/src/environment/`: Zod schemas and limits (`schemas.ts`), and the pure rules (`audit.ts`): `environmentSummary()`, `sortSpaces()` / `sortCues()`, `withCueChanges()` (clearing a change also clears its done date, and a done date needs a change; the API and the web cache both use it), `SPACE_STARTERS` (the chips), `cueChangePlaceholder()` and `designLinkForCue()` (EA-5), all with tests.
- Tables `environment_spaces` and `environment_cues`: see the [Data Model](../03-data-model.md#4-postgresql-tables-constraints--indexes). All foreign keys cascade, and `CHECK`s cover `kind`, `effect`, blank texts and "a done date needs a change".
- Endpoints: see [API §2.14](../06-api-and-sync.md#214-environment-audit-phase-7). The last write wins (no `If-Match`), as for the Scorecard, and every id route has a user-isolation test.
- **Deviation from the first proposal:** spaces are reordered with one `PUT /environment/spaces/order` (like `PUT /habits/order`), not by patching each space's position, so Move up / Move down is a single atomic change.
- **Web:** `features/environment/` (`EnvironmentPage`, `EnvironmentSheets`) and the resource hooks in `api/environment.ts`. A cue's **Design a habit** is a link, so the Designer's existing prefill ([Designer §10](01-habit-designer.md#10-starting-from-an-awareness-exercise-phase-7)) does the rest. Cue counts: a cue is "to do" only when it has a change that isn't done yet.
