# Module 1 · Habit Designer

> "Every action you take is a vote for the type of person you wish to become." (Ch. 2)
> The Four Laws of Behavior Change: make it obvious, make it attractive, make it easy, make it satisfying. (Ch. 3)

## 1. Purpose
Turn a vague goal ("get fit") into an **identity** ("I am someone who moves every day") and one or more **well-designed habits**. Each habit is built with the Four Laws, so success depends on design rather than willpower.

## 2. User stories
| ID | As a user I want to… | So that… |
|----|----------------------|----------|
| HD-1 | write an identity statement, with optional why and goal | my habits connect to who I want to become |
| HD-2 | create a **build** habit in a guided wizard | I design it on purpose, law by law |
| HD-3 | create a **break** habit with inverted prompts | I make bad habits invisible, unattractive, difficult and unsatisfying |
| HD-4 | write an implementation intention (*I will … at … in …*) | the cue is specific |
| HD-5 | stack the habit after an existing habit | it has a reliable anchor |
| HD-6 | define a **2-minute version** | I can always show up, even on bad days |
| HD-7 | choose schedule and measure (check / count / duration) | tracking matches the habit |
| HD-8 | see a live **Habit Card** summary | I can read my whole design at a glance |
| HD-9 | edit, pause or archive a habit | my system changes as I do |
| HD-10 | see example suggestions in each field | I'm never stuck on a blank box |
| HD-11 | *(planned, Phase 7)* start a habit from a Scorecard behaviour or an environment cue, with fields filled in | noticing a habit leads straight to designing one |

## 3. Wizard steps & fields

| Step | Build habit prompt | Break habit prompt (inversion) | Fields | Required? |
|------|--------------------|--------------------------------|--------|-----------|
| **0. Identity** | "Who do you want to become?" | same | pick an existing identity or create one (`statement`, `why`, `goal`) | Recommended (can skip) |
| **1. Basics** | "Name the habit" | "Name the habit to break" | `kind`, `name`, `icon`, `color` | name, kind |
| **2. Obvious** | "I will [behavior] at [time] in [location]" · "After [current habit], I will [new habit]" · "What visible cue will you set up?" | **Invisible**: "How will you remove or hide the cue?" | `implementationIntention`, `habitStack`, `environmentCue` | Intention required for build |
| **3. Attractive** | Temptation bundle ("After [need], I will [want]") · "I *get* to…" reframe · motivation ritual · culture | **Unattractive**: "List the real costs. Reframe the benefit of avoiding it." | `temptationBundle`, `reframe`, `motivationRitual`, `culture` | Optional (≥ 1 recommended) |
| **4. Easy** | **2-minute version** · friction reducers ("Prepare the environment") · commitment device | **Difficult**: "How will you add friction or a commitment device?" | `twoMinuteVersion`, `frictionReducers[]`, `commitmentDevice` | 2-min version required for build |
| **5. Satisfying** | Immediate reward · accountability partner | **Unsatisfying**: "What immediate cost or accountability will you add?" | `immediateReward`, `accountabilityPartner` | Optional (≥ 1 recommended) |
| **6. Schedule & measure** | daily / specific days / X per week · check / count / duration + target · start date · full version text | Daily by default, `check` measure | `schedule`, `measure`, `startDate`, `fullVersion` | Yes |
| **7. Slip-up plans** | "What could get in the way?" Quick-add 1–3 if-then plans (see Module 3) | same | `ObstaclePlan[]` | Optional, encouraged |
| **8. Habit Card** | A read-only summary. Confirm to save | same | — | — |

### Habit Card (generated text)
```
🏃 Morning run                          Identity: I am a runner
───────────────────────────────────────────────────────────
OBVIOUS     I will run 2 km at 7:00 in the park.
            After I pour my morning coffee, I will put on my shoes.
            Cue: shoes and clothes by the door.
ATTRACTIVE  I only listen to my favourite podcast while running.
EASY        2-minute version: put on running shoes and step outside.
            Friction: lay out clothes the night before.
SATISFYING  Reward: smoothie after. Tick it off immediately.
SCHEDULE    Mon · Wed · Fri — 2 km (level 1)
IF-THEN     If it rains → 10-min indoor workout video.
```

## 4. Business rules
1. A build habit **cannot be saved** without `implementationIntention.behavior/time/location` and `twoMinuteVersion`.
2. A break habit needs at least one "invisible" **or** "difficult" strategy.
3. Habit stacking can reference another habit in the app (`afterHabitId`) **or** free text (`anchor`). If the referenced habit is archived, fall back to its name as free text.
4. Editing a habit's `measure` or `schedule` **does not rewrite history**. It applies from today. Schedule changes are added to `scheduleHistory`, and level changes to `levelHistory`.
5. Pausing opens a `pausePeriods` entry, which stops due days (no misses build up). Resuming closes it and continues from today.
6. Archiving hides the habit from Today but keeps all history. It can be restored.
7. The wizard saves a **draft** on the device, so an interrupted wizard can be resumed. Drafts stay on that device. The **saved habit syncs** to every device.
8. The **server re-validates** every rule above (shared Zod schema). The client can't bypass them.
9. *Soft guidance:* suggest **≤ 3 new habits at a time**, with a gentle warning when more than 3 are in their first 2 weeks.

## 5. Suggestions library (examples in each field)
A static JSON list (`features/designer/suggestions.ts`) with examples for each law and for common habits (exercise, reading, meditation, sleep, journaling, screen time, junk food). Tapping an example fills it in for editing.

## 6. Components & API
**API** ([06 §2.3–2.4](../06-api-and-sync.md#23-identities-module-1)): `GET/PUT/PATCH /identities…`, `GET/PUT/PATCH /habits…`, `POST /habits/:id/pause|resume|archive|restore`, `PUT /habits/order`. Prisma tables: `identities`, `habits`.

**Components**
- `DesignerWizard` (step state, validation per step with Zod)
- `IdentityPicker`, `IdentityForm`
- `IntentionInput` (three linked inputs that render as one sentence)
- `HabitStackPicker` (choose an existing habit or type an anchor)
- `ListInput` (friction reducers)
- `SchedulePicker`, `MeasurePicker`
- `HabitCard` (also used on the Habit detail page)

## 7. Acceptance criteria
- [x] I can create an identity and a build habit end-to-end in under 3 minutes. *(e2e `designer.spec.ts`)*
- [x] Save is blocked with a helpful message if the intention or 2-minute version is missing.
- [x] Choosing "break" switches every law's prompt to its inversion.
- [x] The Habit Card preview updates live and matches the saved habit.
- [x] Editing a schedule leaves past entries and past stats unchanged. *(The change is added to `scheduleHistory` from today; Phase 3's stats read it.)*
- [x] Pause, archive and restore work. Archived habits don't appear on Today.
- [x] The wizard draft survives a page reload.
- [x] A habit created on the phone appears on the laptop after opening the app there.
- [x] Editing the same habit on two devices at once shows the conflict prompt instead of silently overwriting.
- [x] Unit tests cover the Zod schemas and Habit Card text generation. API tests cover validation and user isolation.
- [x] Slip-up plans in step 7 *(Phase 4: a new habit's plans are drafted with it and created right after it; editing a habit changes its plans directly. `DesignerPage.test.tsx`, e2e `slip-ups.spec.ts`)*

### As implemented (Phase 2)
- **Implementation intention time** is a clock time (`HH:MM`, 24-hour), so Today can sort by it and reminders (Phase 6) can use it. Situational cues ("after lunch") go in the habit stack.
- **Break habits** are tracked as clean days: their measure is always `check`. They don't use the implementation intention, habit stack, 2-minute version or motivation ritual (the wizard hides them and doesn't save leftovers). Their inverted slots are: obvious → *hide the cue* (`environmentCue`); attractive → *the real costs* (`temptationBundle`), *the benefit of avoiding it* (`reframe`), `culture`; easy → *friction added* (`frictionReducers`), `commitmentDevice`; satisfying → *immediate cost* (`immediateReward`), `accountabilityPartner`.
- **The kind can't change** after creation (past check-ins would change meaning).
- **The start date** can move only while the habit hasn't started (start date ≥ today), and not into the past.
- **Archiving** also opens a pause period, so restoring an archived habit doesn't turn the archived weeks into misses. Resuming an archived habit is refused: restore it instead.
- **Drafts** are kept per account and per habit in `localStorage` (`src/lib/drafts.ts`), and removed on save and on log out. × asks before leaving a draft (UX-8): leave and keep it, or discard it.
- **After saving** (UX-8): a new habit due today opens Today with it highlighted and a "Habit saved" toast (Open goes to its page); one that isn't due today opens its page. An edit goes back to the habit's page.

## 8. Out of scope here (later)
The Habits Scorecard is [its own module](05-scorecard.md), and so are the [Habit Contract](06-contract.md) and the planned [Environment audit](09-environment-audit.md). The [Insights dashboard](07-insights.md) reads across all habits.

## 9. Template library (Phase 7)
Besides the suggestion chips (which only offer examples for one field), **Basics → "Browse the template library"** opens a sheet of ready-made, complete designs grouped by theme (Health · Mind · Work & learning · Home & life · Digital wellbeing), build and break. Choosing one fills in the whole wizard (name, icon, colour, intention, stack, cue, 2-minute version, friction, reward, schedule, measure); the identity, start date and any drafted plans stay as they were, and nothing is saved until the wizard is. The templates are data in `@habit/shared` (`LIBRARY_TEMPLATES`), and a unit test checks that each one passes `HabitInputSchema`, so a template can never produce a habit the API would refuse. Adding one is adding an entry.

## 10. Starting from an awareness exercise (planned)
*Planned for Phase 7, from comparing the app with* The Atomic Habits Workbook *(see the [Roadmap](../05-roadmap.md)).*

- **Prefill.** `/habits/new` accepts `kind`, `name`, `anchor` and `cue` as query parameters. Each is trimmed and cut to its field's limit, and anything else is ignored. The wizard opens on Basics with those fields filled in (`anchor` → `habitStack.anchor`, `cue` → `environmentCue`). Nothing is saved until the wizard is.
- **A draft wins unless you choose otherwise.** If a new-habit draft exists, the Designer asks first, with the same confirmation as **Start over**. Replacing the draft applies the prefill; keeping it drops the prefill.
- **Where it's used:** [Scorecard SC-6](05-scorecard.md) (a `−` behaviour → `kind=break&name=…`; a `+` or `=` one → `anchor=…`) and [Environment audit EA-5](09-environment-audit.md) (`kind` and `cue`).
- **Stack anchors from the Scorecard.** `HabitStackPicker` also lists the Scorecard's `+` and `=` behaviours ([SC-5](05-scorecard.md)) after the user's habits. Choosing one copies its text into `anchor`; no `afterHabitId` is set.
