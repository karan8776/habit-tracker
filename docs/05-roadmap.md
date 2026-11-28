# 05 · Implementation Roadmap

We build **one phase at a time**. Each phase is one branch and one pull request, and leaves the app working and usable.

```
Phase 0  Foundation ──► Phase 1  Habit Designer ──► Phase 2  Tracker ──► ★ MVP (usable daily)
                                                        │
                                                        ├──► Phase 3  Slip-up Planner
                                                        │          │
                                                        └──────────┴──► Phase 4  Weekly Review ──► ★ v1.0
                                                                                   │
                                                              Phase 5  Polish, onboarding & reminders
                                                              Phase 6  Extras (Scorecard, Contract, Insights)
                                                              Phase 7  Optional: sync / AI coach
```

**How to start a phase:** *"Implement Phase N from `docs/05-roadmap.md`."* Each phase links to the spec it implements. Tick the boxes as you go.

---

## ✅ Decisions to confirm before Phase 0

| Decision | Proposed default | Change if… |
|----------|------------------|-----------|
| Platform | Installable web app (PWA), React + TypeScript | you need native reminders from day 1 → Expo / React Native |
| Data storage | On the device only (IndexedDB) + JSON backup | you need sync between phone and laptop from the start |
| Week starts on | Monday | — |
| Weekly review day | Sunday | — |
| Language | English | — |
| Hosting | GitHub Pages (free) | you prefer Netlify or Vercel |

---

## Phase 0 · Foundation  `size: S`
**Goal:** an empty but production-ready app shell with tooling, CI, storage and navigation.
**Spec:** [Architecture](02-architecture.md)

- [ ] Scaffold Vite + React + TypeScript (strict), Tailwind, React Router
- [ ] ESLint + Prettier, `npm run lint`, `typecheck`, `test`, `build`
- [ ] Vitest + React Testing Library + fake-indexeddb set up; Playwright set up with one smoke test
- [ ] GitHub Actions CI: lint → typecheck → unit tests → build
- [ ] App shell: layout, bottom tab bar / sidebar, 4 placeholder pages (Today, Habits, Review, Settings)
- [ ] `src/domain/types.ts` + `schemas.ts` (types from [Data Model](03-data-model.md))
- [ ] `src/domain/dates.ts` (`toLocalDate`, `addDays`, `weekRange`) **with tests**
- [ ] Dexie database v1 with all tables and indexes, plus `settingsRepo`
- [ ] Settings page: week start, review day, theme (light / dark / system)
- [ ] PWA basics: manifest, icons, offline caching (vite-plugin-pwa)
- [ ] Add a `CLAUDE.md` with project conventions and pointers to these docs

**Done when:** CI is green, the app runs offline after first load, navigation works, and settings persist across reloads.

---

## Phase 1 · Habit Designer  `size: L`
**Goal:** create and manage identities and habits designed with the Four Laws.
**Spec:** [Module 1: Habit Designer](modules/01-habit-designer.md)

- [ ] `identityRepo`, `habitRepo` (CRUD, archive, pause/resume with `pausePeriods`, `scheduleHistory`, reorder) + tests
- [ ] Identity form and list
- [ ] Designer wizard steps 0–6 and 8 (Identity → Basics → 4 Laws → Schedule & measure → Habit Card)
- [ ] Build vs break mode (inverted prompts)
- [ ] Per-step Zod validation (intention + 2-minute version required for build)
- [ ] Suggestions library (examples for each field)
- [ ] `HabitCard` component + text generator (unit tested)
- [ ] Habits list grouped by identity, with Active / Paused / Archived filter
- [ ] Edit habit (reuses the wizard), pause, archive, restore
- [ ] Wizard draft persistence
- [ ] *(Step 7 "Slip-up plans" is a placeholder until Phase 3)*

**Done when:** all [Module 1 acceptance criteria](modules/01-habit-designer.md#7-acceptance-criteria) pass (except slip-up plans).

---

## Phase 2 · Tracker  `size: L`  → ★ MVP
**Goal:** daily check-ins, stats and never-miss-twice. After this phase the app is usable every day.
**Spec:** [Module 2: Tracker](modules/02-tracker.md) · [Data Model §5](03-data-model.md#5-derived-metrics-pure-functions-in-srcdomain)

- [ ] Domain: `isDue`, `dueDatesInRange`, `effectiveStatus`, `currentStreak`, `bestStreak`, `neverMissTwiceState`, `consistency`, `recoveryRate`, `identityVotes`, `weekProgress`, **all with edge-case tests** (DST, month and year boundaries, pause, `timesPerWeek`, break habits)
- [ ] `entryRepo` with `[habitId+date]` upsert
- [ ] Today page: due habits with cue text, sorted by time, progress header
- [ ] Check-in: done, minimum, skip (reason), slipped (marks missed for now), undo, note, number pad for count and duration
- [ ] Immediate feedback: animation + toast with streak and identity vote, milestone celebrations
- [ ] Never-miss-twice banner (missed-once / missed-twice states)
- [ ] Habit detail: stats grid, 12-week heatmap, tap a day to edit or back-fill
- [ ] Midnight rollover when the app regains focus
- [ ] JSON export / import (replace + merge) in Settings, with a round-trip test
- [ ] Playwright e2e: create habit → check in → simulate a miss → see banner → recover

**Done when:** all [Module 2 acceptance criteria](modules/02-tracker.md#7-acceptance-criteria) pass. Start using the app daily, because real data makes Phases 3 and 4 better.

---

## Phase 3 · Slip-up Planner  `size: M`
**Goal:** plan for obstacles with if-then plans and turn slips into system improvements.
**Spec:** [Module 3: Slip-up Planner](modules/03-slip-up-planner.md)

- [ ] `obstaclePlanRepo`, `slipUpRepo` + tests
- [ ] If-then plan form with category chips and starter examples
- [ ] Plans list on Habit detail; enable Designer step 7
- [ ] Slip-up sheet (4 steps): what happened → plan applied? → weakest law → recovery action (+ "save as plan")
- [ ] Hook "I slipped" (Today) and "What got in the way?" (banner) into the sheet
- [ ] Never-miss-twice banner shows the saved recovery action
- [ ] Slip-up log on Habit detail
- [ ] Domain: `slipPatterns()` with tests
- [ ] Law diagnostic deep-links to the right Designer step

**Done when:** all [Module 3 acceptance criteria](modules/03-slip-up-planner.md#6-acceptance-criteria) pass.

---

## Phase 4 · Weekly Review  `size: L`  → ★ v1.0
**Goal:** a guided weekly ritual that produces and applies decisions for each habit.
**Spec:** [Module 4: Weekly Review](modules/04-weekly-review.md)

- [ ] Domain: `buildWeekSnapshot`, `compareWithPreviousWeek`, `goldilocksSuggestion`, `applyDecision` + tests
- [ ] `reviewRepo` (unique `weekStart`, draft auto-save)
- [ ] Review home: "this week" CTA + history list
- [ ] Wizard steps 1–7 (Scoreboard → Wins → Slips & patterns → Habit decisions → Identity → Focus → Summary)
- [ ] Level change dialog (level up / scale down) writing to `levelHistory`
- [ ] "Redesign" flag + Today link to the Designer at the chosen law
- [ ] Review-day banner on Today; offer unreviewed past weeks (up to 4)
- [ ] Read-only view of completed reviews (frozen snapshot)
- [ ] Playwright e2e: a week of entries + slips → complete review → decisions applied

**Done when:** all [Module 4 acceptance criteria](modules/04-weekly-review.md#8-acceptance-criteria) pass. 🎉 v1.0.

---

## Phase 5 · Polish, onboarding & reminders  `size: M`
- [ ] First-launch onboarding (3 idea cards → first identity → first habit)
- [ ] Educational empty states (Plateau of Latent Potential, 1% better)
- [ ] **Decide the reminder approach** ([Architecture §7](02-architecture.md#7-reminders-known-limitation)) and implement the chosen option
- [ ] "Soft limit" warning for more than 3 new habits
- [ ] Accessibility pass (keyboard, screen reader labels, contrast)
- [ ] Performance check (Today < 1s with 1 year of data)
- [ ] Deploy to the chosen host + install instructions in the README

## Phase 6 · Extras  `size: M` each, pick in any order
- [ ] **Habits Scorecard**: list the daily routine and rate each + / − / = (Ch. 4)
- [ ] **Habit Contract**: commitment, consequence, partner, printable / shareable (Ch. 17)
- [ ] **Monthly & annual review** (Ch. 20), including an integrity report on values and identity
- [ ] **Insights dashboard**: trends, best and worst weekdays, minimum vs full ratio, plan effectiveness
- [ ] Habit template library

## Phase 7 · Optional future
- [ ] Cloud sync and accounts (for example Supabase), using `updatedAt` for conflict resolution
- [ ] AI coach: suggests designs, if-then plans and review insights from your data
- [ ] Native wrapper (Capacitor) for app stores

---

## Working agreement for every phase
1. Read the phase's spec, then implement the **domain logic and tests first**, then repositories, then UI.
2. Keep the app working at the end of the phase: no half-built screens in navigation (hide them behind a flag if needed).
3. CI green + acceptance criteria checked off = phase done.
4. Update the docs if the implementation differs from the plan.
