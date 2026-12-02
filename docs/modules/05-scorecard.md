# Module 5 · Habits Scorecard

*Atomic Habits*, chapter 4: before you change a habit, notice what you already do. The scorecard is an **awareness exercise**, not a tracker: nothing is scheduled, checked in or streaked. Chapter 5 then uses this list to find anchors for habit stacking (SC-5).

## 1. User stories
| ID | Story | Acceptance criteria |
|----|-------|---------------------|
| SC-1 | As a user, I list what I do in a normal day | I add a behaviour (up to 120 characters) with an optional time of day (`HH:MM`). The list reads like a day: timed items by time, then untimed ones in the order added. At most 60 items |
| SC-2 | I rate each behaviour + / − / = | A good habit is `+`, a bad one `−`, a neutral one `=`. I can change a rating at any time. Ratings are buttons (a text label and a symbol), never colour alone |
| SC-3 | I see the whole picture | A summary line: good · bad · neutral, and the share that is good (the general hint this once showed is now SC-6's per-item **Design a habit** links) |
| SC-4 | I can remove a behaviour | Removing is final and needs no confirmation (it is only a note) |
| SC-5 | I stack new habits on what I already do | The Designer's habit-stack field offers my `+` and `=` behaviours as anchors, in the day's order, after my habits. Choosing one copies its text into the anchor, ready to reword. Nothing links back, so editing or removing the item later doesn't change the habit. Offline, the last loaded scorecard is offered |
| SC-6 | I act on one behaviour | Each item gets **Design a habit**. A `−` item opens the Designer in break mode with the name filled in; a `+` or `=` item opens it with the item as the habit-stack anchor ([Designer §10](01-habit-designer.md#10-starting-from-an-awareness-exercise-phase-7)). This replaces SC-3's general hint. Pure rules (`scorecardAnchors`, `designLinkForBehavior`) are in `packages/shared/src/scorecard/design.ts` |

## 2. Rules
- The scorecard belongs to one user; another user's items are a `404`.
- It works **offline**: changes go through the outbox (`scorecard.create|update|delete`), show at once and are sent when back online. The 60-item limit is checked on the device too, so a change made offline isn't refused later for it.
- It is not part of the export file (yet).

## 3. Screen
`/habits/scorecard` (a detail screen of the Habits tab, linked from the bottom of Habits): an intro, the "Add a behaviour" form, the summary and the list.

## 4. API
See [API §2.10](../06-api-and-sync.md#210-habits-scorecard-phase-7). Shared schemas and the pure sorting / summary rules are in `packages/shared/src/scorecard`.
