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
- [ ] I can add, edit and disable if-then plans from the Designer and from Habit detail.
- [ ] Logging a slip takes ≤ 4 short steps and always ends with a recovery action.
- [ ] Saving a slip with "Save as plan" creates a working if-then plan.
- [ ] The never-miss-twice banner shows my saved recovery action.
- [ ] `slipPatterns` returns correct counts for test fixtures.
- [ ] The law diagnostic links to the right Designer step.
