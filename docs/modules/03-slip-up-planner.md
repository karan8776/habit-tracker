# Module 3 · Slip-up Planner

> "The first mistake is never the one that ruins you. It is the spiral of repeated mistakes that follows." (Ch. 16)
> Implementation intentions ("When situation X arises, I will perform response Y") make follow-through much more likely. (Ch. 5)

## 1. Purpose
Plan for failure **before** it happens with **if-then plans**. Log slips **without blame**. Turn each slip into a **better system**: a recovery action, a stronger law, or a new if-then plan.

## 2. User stories
| ID | As a user I want to… | So that… |
|----|----------------------|----------|
| SP-1 | create if-then plans for a habit ("If X, then I will Y") | I already know what to do when life gets in the way |
| SP-2 | pick from common obstacle categories with example plans | planning is quick |
| SP-3 | log a slip-up in under 30 seconds (what happened, category) | I capture it while it's fresh |
| SP-4 | say whether an if-then plan applied and whether it worked | I learn which plans are useful |
| SP-5 | diagnose which of the Four Laws failed | I fix the design, not my willpower |
| SP-6 | write a concrete recovery action for the next due day | I never miss twice |
| SP-7 | turn a slip into a new if-then plan in one tap | each slip makes the system stronger |
| SP-8 | see slip patterns (top categories, days of week) | I can spot triggers in the weekly review |

## 3. Functional requirements

### 3.1 If-then plans
- Created in the Designer (step 7), on Habit detail, or from a slip-up.
- Form: `category` (chips) → `If…` → `then I will…`. The "then" field suggests the habit's **2-minute version** by default.
- A plan can be edited, disabled or deleted. `timesUsed` and the "worked" ratio are shown on each plan.

**Category → starter examples**

| Category | If… | Then I will… |
|----------|-----|--------------|
| time | "If I'm running late in the morning" | "do the 2-minute version at lunch" |
| energy | "If I'm exhausted after work" | "do only the 2-minute version" |
| travel | "If I'm travelling" | "do a 10-minute hotel-room version" |
| social | "If friends invite me out at habit time" | "do it before I leave" |
| emotional | "If I feel stressed and want to skip" | "do 3 deep breaths, then just start for 2 minutes" |
| environment | "If my usual place isn't available" | "use my backup location: ___" |
| health | "If I'm sick" | "log a skip and rest. Restart with the 2-minute version" |
| forgot | "If I reach 9pm and haven't done it" | "do the 2-minute version before bed" |
| *break habit* | "If I feel the urge to scroll in bed" | "put the phone in the other room" |

### 3.2 Slip-up flow (bottom sheet, 4 short steps)
1. **What happened?** Category chips + a one-line note (`whatHappened`). Copy: *"Facts, not blame."*
2. **Did a plan apply?** Show the active plans for this habit, with matching-category plans first → `used-worked` / `used-failed` / `not-used` / `no-plan`.
3. **Which law was weakest?** (optional) A 4-question diagnostic:
   - *Obvious?* "Did I notice the cue at the right time?"
   - *Attractive?* "Did I want to do it?"
   - *Easy?* "Was it too big or too much hassle?"
   - *Satisfying?* "Did it feel rewarding?"
   The answer becomes `lawToStrengthen`, and the app links to that law's step in the Designer.
4. **Recovery action** (required): pre-filled with *"Next {due day}: {twoMinuteVersion} at {time} in {location}"*. Checkbox: **"Save as a new if-then plan"**.

On save (`PUT /slip-ups/:id`, **one server transaction**): create `SlipUp`, set the day's entry to `missed` if it isn't already, increase `timesUsed` on the plan if one was used, and optionally create an `ObstaclePlan`. A slip logged offline is queued like a check-in.

### 3.3 Recovery prompts (works with the Tracker)
- When `neverMissTwiceState = missed-once`, the Today banner shows the **saved recovery action** (if there is one) rather than the generic 2-minute text.
- "What got in the way?" on the banner opens the slip-up flow for the missed day.

### 3.4 Slip patterns (input to the Weekly Review)
`slipPatterns(slipUps, range)` → counts by category, by weekday, by weakest law, and plan effectiveness (`used-worked / used`).

## 4. Business rules
1. Slip-ups can be logged for **today or past days**, never future ones.
2. More than one slip-up per habit per day is allowed (rare), but only one entry.
3. Deleting a plan keeps the slip-ups that reference it (show "deleted plan").
4. The recovery action is required. Every slip ends with a next step.
5. Copy never uses the words "fail", "failure" or "broken streak" for the user.

## 5. Components & API
**API** ([06 §2.6](../06-api-and-sync.md#26-obstacle-plans--slip-ups-module-3)): `GET /habits/:habitId/plans`, `PUT/PATCH/DELETE /plans/:id`, `GET/PUT /slip-ups…`, `GET /slip-ups/patterns`. Prisma tables: `obstacle_plans`, `slip_ups`.

**Components:** `ObstaclePlanList`, `ObstaclePlanForm`, `CategoryChips`, `SlipUpSheet` (4 steps), `LawDiagnostic`, `SlipUpLog`, `SlipPatternsCard`.

## 6. Acceptance criteria
- [x] I can add, edit and disable if-then plans from the Designer and from Habit detail. *(`SlipUps.test.tsx`, `DesignerPage.test.tsx`, e2e `slip-ups.spec.ts`)*
- [x] Logging a slip takes ≤ 4 short steps and always ends with a recovery action. *(`SlipUps.test.tsx`; the API refuses a slip without one)*
- [x] Saving a slip with "Save as plan" creates a working if-then plan. *(`slip-ups.e2e-spec.ts`, `SlipUps.test.tsx`, e2e: it is offered for the next slip)*
- [x] The never-miss-twice banner shows my saved recovery action. *(`SlipUps.test.tsx`, offline too; e2e after a reload)*
- [x] `slipPatterns` returns correct counts for test fixtures. *(`patterns.test.ts`, a hand-counted fixture; `GET /slip-ups/patterns` in `slip-ups.e2e-spec.ts`)*
- [x] The law diagnostic links to the right Designer step. *(the confirmation and the log link to `/habits/:id/edit?step=<law>`; e2e follows it)*

## 7. As implemented (Phase 4)
- **Shared:** `packages/shared/src/slip-ups/`: schemas, `slipUpIssues` / `slipUpCheckIn` (the rules the server's transaction and the web app's optimistic update both run), `slipPatterns`, and the suggested texts: `recoveryActionSuggestion` ("Next Monday: put on running shoes at 7:00 in the park"; "Today" / "Tomorrow" when that's the next chance; a break habit gets its hidden cue or friction instead) and `suggestedThenResponse` ("do the 2-minute version: …"). Plans read as "If X, then I will Y." (`ifThenSentence`) and on the Habit Card as "If X → Y." (`ifThenLine`).
- **Where the sheet opens:** "I slipped" in Today's ⋯ menu and in the heatmap's day editor (the day is marked missed first, so closing the sheet keeps it), "Slipped" on a break habit's "Log yesterday?", the banner's **What got in the way?** (for the missed day; it disappears once a slip is logged for it), **Log a slip-up** on the habit's page, and the page `/slip/:habitId?date=`.
- **The 4 steps:** 1) category chips + what happened ("Facts, not blame."); 2) the habit's active plans, same category first, then *how it went* (used and it helped / used but it didn't help this time / applied but not used) or "No plan covered this"; 3) the weakest law (optional): one question per law, inverted for a habit to break; 4) the recovery action, pre-filled, and **Save as a new if-then plan** (the "If…" starts as what happened, the "then" as the 2-minute version; both editable). A short confirmation then links to the weakest law's Designer step.
- **Plans** can be edited, disabled (kept, not offered for a slip) or deleted (soft: the log then says "a deleted plan"). Each shows its use from the slip-ups: "Used 3 times · helped 2".
- **The banner** (missed once or twice) shows the latest slip's recovery action for the missed period ("Your next step: …"); the restart-small card also links to **Add an if-then plan** (`/habits/:id#plans`).
- **Habit detail** has an *If-then plans* card (its **Plans** section, `#plans`), and a *Slip-ups* card with the patterns (what gets in the way, the most common weekday, the weakest law, how often plans helped) and the log, newest first (its **Slip-ups** section, `#slip-ups`, where the page `/slip/:habitId` returns).
- Categories are shown as Time, Energy, Environment, Social, Emotional, Travel, Health, Forgot, Other.
