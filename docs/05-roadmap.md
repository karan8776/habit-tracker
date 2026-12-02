# 05 · Implementation Roadmap

We build **one phase at a time**. Each phase is one branch and one pull request, and leaves the app working and deployable. Large phases (`L`) may be split into an **API PR** and a **UI PR**.

```
Phase 0  Foundation (monorepo, API + web skeleton, DB, CI/CD)
   │
Phase 1  Accounts & sync foundation (auth, devices, settings, offline cache)
   │
Phase 2  Habit Designer ──► Phase 3  Tracker ──► ★ MVP (usable daily on phone + laptop)
                                 │
                                 ├──► Phase 4  Slip-up Planner
                                 │          │
                                 │   Phase 4.5  Mobile app experience (UX-1 … UX-9)
                                 │          │
                                 └──────────┴──► Phase 5  Weekly Review ──► ★ v1.0
                                                          │
                                   Phase 6  Polish, onboarding, push reminders
                                   Phase 7  Extras (Scorecard, Contract, Insights, longer reviews, environment audit)
                                   Phase 8  Optional: real-time, native app, AI coach
```

**How to start a phase:** *"Implement Phase N from `docs/05-roadmap.md`."* Each phase links to the specs it implements. Tick the boxes as you go.

**Order of work inside every feature phase:**
shared types and domain logic + unit tests → Prisma migration → API endpoints + integration tests → UI → e2e test.

---

## ✅ Decisions to confirm before Phase 0

| Decision | Proposed default | Change if… |
|----------|------------------|-----------|
| Architecture | **Separate** frontend (React PWA) and backend (REST API), in one monorepo | you want separate repositories (possible, but shared types get harder) |
| Backend | Node.js + TypeScript + **NestJS** (Express platform, SWC builds) | — (confirmed) |
| Validation | Shared Zod schemas, applied with our own `ZodValidationPipe` | you prefer class-validator DTOs (the rules would then live in two places) |
| Database | PostgreSQL + Prisma | — |
| Auth | Own email + password auth, per-device sessions | you'd rather use a managed provider (Clerk, Auth0, Supabase Auth) |
| Sync model | Server is the source of truth. Offline cache + queued check-ins | you need long offline periods → plan the Phase 8 full sync earlier |
| Hosting | Web: Vercel · API: Render · DB: Neon, all in Singapore | — (confirmed) |
| Domain | Your own domain (`app.` + `api.` subdomains), or proxy `/api` through the web host | needed for secure cookies on iPhone Safari ([Architecture §4.3](02-architecture.md#43-authentication--sessions-each-device-has-its-own-session)) |
| Week start / review day | Monday / Sunday | — |
| Language | English | — |

---

## Phase 0 · Foundation  `size: M`  ✅ done
**Goal:** an empty but production-ready monorepo with a web app, an API, a database and automated CI/CD.
**Spec:** [Architecture](02-architecture.md) · [Deployment](07-deployment.md)

**Repo & tooling**
- [x] pnpm workspaces + Turborepo: `apps/web`, `apps/api`, `packages/shared` (+ `e2e`)
- [x] TypeScript 6 strict everywhere, type-aware ESLint + Prettier, shared `tsconfig.base.json`
- [x] `docker-compose.yml` with Postgres (dev + test databases), plus `.env.example` files
- [x] `CLAUDE.md` with project conventions and pointers to these docs

**Backend**
- [x] NestJS 12 app in `apps/api` (Nest CLI, SWC builder, ESM). `main.ts` + `app.module.ts` + shared `configureApp()`
- [x] `ConfigModule` with Zod env validation (the app refuses to start on bad config)
- [x] `PrismaModule` / `PrismaService` (global, Prisma 7 + `@prisma/adapter-pg`) with an initial migration (`citext`)
- [x] Global `AllExceptionsFilter` (standard error format + Prisma error mapping) and our own `ZodValidationPipe`
- [x] helmet, CORS (app origin), cookie-parser, `nestjs-pino` with request IDs (`x-request-id`)
- [x] `HealthModule` (`@nestjs/terminus`): `GET /api/v1/health` (liveness), `GET /api/v1/ready` (database, 503 when down)
- [x] `@nestjs/swagger` at `/api/docs` (off in production), schemas generated from Zod
- [x] Test setup: Vitest + `unplugin-swc`, `Test.createTestingModule`, supertest + test database (migrated automatically)

**Shared**
- [x] `packages/shared`: `dates.ts` (`toLocalDate`, `addDays`, `weekRange`, time-zone helpers) **with tests**, plus API error and health schemas
- [x] Built with `tsc` to ESM. Imports cleanly into both Vite and NestJS

**Frontend**
- [x] Vite 8 + React 19 + TypeScript, Tailwind 4 (design tokens, light and dark), React Router 8
- [x] App shell: layout, bottom tab bar / sidebar, 4 placeholder pages, not-found page
- [x] PWA basics: manifest, icons, app-shell caching (service worker)
- [x] API client wrapper (validated with shared schemas). Settings → System status calls `/ready` and shows "API: healthy"

**CI/CD**
- [x] GitHub Actions: format → typecheck → lint → unit → API integration (Postgres service) → build → e2e, plus an API Docker image build
- [x] API Dockerfile (runs migrations on start, non-root, health check) and a [deployment guide](07-deployment.md)
- [x] Host configuration committed: `render.yaml` (API, Singapore), `apps/web/vercel.json` (build + `/api` rewrite)
- [x] **First deploy** to Neon + Render + Vercel (Singapore). `/api/v1/ready` reports the database up
- [x] Playwright set up with a smoke test (desktop + mobile)

**Done when:** CI is green, `pnpm dev` runs web + API + database locally, and the deployed web app shows "API: healthy".

---

## Phase 1 · Accounts & sync foundation  `size: L`  ✅ done
**Goal:** sign up on the phone, log in on the laptop, and see the same account and settings on both.
**Specs:** [06 · API & Sync §2.2, §4, §5](06-api-and-sync.md) · [Data Model §3.7–3.8](03-data-model.md#37-settings-one-per-user-synced-to-every-device) · [UX §2.0, §2.7, §2.8](04-ux-and-navigation.md)

**Shared**
- [x] Zod schemas for register / login / auth response, profile, password change, account deletion, settings and sessions (`packages/shared/src/api/account.ts`, `auth.ts`), with tests
- [x] `describeUserAgent()` ("Chrome on Android") for the Devices list, with tests

**Backend**
- [x] Prisma: `users`, `sessions`, `settings` (migration `20261128153638_accounts_sessions_settings`, with CHECK constraints on settings)
- [x] `POST /auth/register|login|refresh|logout`. Argon2id. Rotating refresh cookie with reuse detection (30 s grace for two tabs refreshing at once)
- [x] `AuthModule` + `UsersModule`. Global `JwtAuthGuard` (`@nestjs/jwt`), `@Public()` and `@CurrentUser()` decorators. The guard also checks the device's session, so a revoked device is refused on its next request
- [x] A test helper that asserts **user isolation** (user B gets 404 on user A's records): `apps/api/test/helpers/user-isolation.ts`
- [x] `GET/DELETE /auth/sessions` (+ `DELETE /auth/sessions/:id`), `GET/PATCH/DELETE /me`, `GET/PATCH /me/settings`, `POST /auth/password/change`
- [x] Rate limiting on auth endpoints (`@nestjs/throttler`): strict per-IP limit on password-checking routes, generous default elsewhere, `429` + `Retry-After`
- [x] Integration tests: register/login, refresh rotation, reuse detection, revoked session, delete account (plus concurrent refresh, password change, rate limits, user isolation)

**Frontend**
- [x] Sign up / Log in screens, auth guard, automatic token refresh + retry once (single-flight, serialised across tabs with the Web Locks API)
- [x] TanStack Query set up: refetch on focus, on reconnect and every 60 s; **cache persisted to IndexedDB**
- [x] **Persisted mutation queue** infrastructure (paused offline, resumed on reconnect or app start): the outbox in `apps/web/src/api/sync/`. Preferences go through it
- [x] `SyncStatus` indicator (Synced / Syncing / Offline · N waiting), in the Today header and Settings
- [x] Settings: account, devices (sign out each), preferences (synced), log out, delete account. `/settings/devices` page. Synced theme (light / dark / system)

**E2E**
- [x] Sign up on context A → log in on context B → a setting changed on A shows on B after focus (desktop + mobile)
- [x] A device signed out from another one is sent to Log in
- [x] A preference changed offline is queued and synced once back online
- [x] Log out, and delete the account

**Done when:** a user signs up on one browser, logs in on a second browser context, and a setting changed on one shows on the other after focus. A revoked device is logged out.

**Deploying Phase 1:** the API now needs `JWT_SECRET` in production (`render.yaml` has Render generate it) and `TRUST_PROXY` so rate limits see client IPs. See [Deployment](07-deployment.md#environment-variables-reference).

---

## Phase 2 · Habit Designer  `size: L`  ✅ done
**Goal:** create and manage identities and habits designed with the Four Laws, synced across devices.
**Spec:** [Module 1: Habit Designer](modules/01-habit-designer.md)

**Shared & backend**
- [x] Shared Zod schemas for Identity, Habit, FourLawsDesign, Schedule, Measure (build/break rules in `habitDesignIssues()`), in `packages/shared/src/designer/`, with tests
- [x] Shared pure functions for every change (`applyHabitChanges`, `withScheduleChange`, `withMeasureChange`, `pauseHabit`, `resumeHabit`, `archiveHabit`, `restoreHabit`, `reorderSortOrders`), used by the API **and** by the web app's optimistic updates, with tests
- [x] Prisma: `identities`, `habits` (JSONB design fields, `version`), migration `20261129023553_identities_habits` with CHECK constraints
- [x] Endpoints in [06 §2.3–2.4](06-api-and-sync.md#23-identities-module-1): idempotent `PUT` (201, or 200 for a retry), `PATCH` with `If-Match` (409 `VERSION_CONFLICT` with `current`, 428 without the header), pause/resume (`pausePeriods`), archive/restore ("archive wins": 409 `ARCHIVED`), reorder; schedule changes append to `scheduleHistory`, measure changes to `levelHistory`
- [x] Integration tests: validation, user isolation, idempotent create, version conflict (plus history, pause/archive, reorder, account deletion)

**Frontend**
- [x] Identity form and list (`/identities/new`, `/identities/:id`: edit, archive/restore, linked habits)
- [x] Designer wizard steps 0–6 and 8 (Identity → Basics → 4 Laws → Schedule & measure → Habit Card), per-step validation with the shared schemas
- [x] Build vs break mode (inverted prompts) + per-step validation
- [x] Suggestions library (examples for every field, and 7 common-habit templates). `HabitCard` component + text generator (`habitCardText()` in shared, unit tested)
- [x] Habits list grouped by identity, with an Active / Paused / Archived filter (and move up / down to reorder)
- [x] Edit (reuses the wizard, sends only the changed fields), pause, archive, restore. Conflict dialog on 409 ("Use the latest version" / "Keep my changes")
- [x] Wizard draft persistence (on the device, removed on save and on log out)
- [x] *(Step 7 "Slip-up plans" is a placeholder until Phase 4)*
- [x] Today lists the active habits with their cues (check-ins come in Phase 3)

**E2E**
- [x] Identity + build habit end to end, blocked save, break mode, draft after reload, pause/archive/restore (desktop + mobile)
- [x] **Two devices:** a habit created on the phone appears on the laptop; editing on both at once shows the conflict prompt

**Done when:** all [Module 1 acceptance criteria](modules/01-habit-designer.md#7-acceptance-criteria) pass (except slip-up plans).

**Notes from Phase 2**
- Habit and identity changes go through the outbox (so they work offline too). A `409 VERSION_CONFLICT` becomes a conflict the user resolves; other rejections are reported under the sync status.
- `withLock()` now serialises calls within a tab when the Web Locks API is missing, so two changes queued at once can't overwrite each other in storage.
- The e2e API also raises the general rate limit, because every simulated device calls from 127.0.0.1.

---

## Phase 3 · Tracker  `size: L`  → ★ MVP  ✅ done
**Goal:** daily check-ins, stats and never-miss-twice, working offline and syncing between phone and laptop.
**Spec:** [Module 2: Tracker](modules/02-tracker.md) · [Data Model §5](03-data-model.md#5-derived-metrics-pure-functions-in-packagesshared)

**Shared**
- [x] `isDue`, `dueDatesInRange`, `effectiveStatus`, `currentStreak`, `bestStreak`, `neverMissTwiceState`, `consistency`, `recoveryRate`, `identityVotes`, `weekProgress`, **all with edge-case tests** (DST, month and year boundaries, pause, `scheduleHistory`, `timesPerWeek`, break habits), in `packages/shared/src/tracker/`. They share one primitive, `trackingPeriods()`, so they can never disagree
- [x] Check-in rules shared by the API and the web app's optimistic update: `checkInIssues()`, `normalizedCheckIn()` (a value decides done or minimum against that day's target), plus the Today list (`habitsForToday`, `dayProgress`), milestones and the export file format (`exportFileIssues`)

**Backend**
- [x] Prisma: `habit_entries` with `UNIQUE(habit_id, date)`, `INDEX(user_id, date)` and CHECK constraints (migration `20261129071459_habit_entries`)
- [x] `GET /entries?from&to&habitId`, `PUT` and `DELETE /habits/:habitId/entries/:date` (`EntriesModule`)
- [x] `GET /export`, `POST /import?mode=merge|replace` (transactional) (`ExportModule`; the import route alone accepts up to 10 MB)
- [x] Integration tests: upsert idempotency, date-range queries, user isolation, export → import round-trip (plus concurrent check-ins from two devices, ETag 304, archive wins, merge vs replace, importing into another account, and a failure part-way rolling back)

**Frontend**
- [x] Today page: due habits with cue text, sorted by time, progress header + `SyncStatus`
- [x] Check-in: done, minimum, skip (reason), slipped (marks missed for now), undo, note, number pad
- [x] **Optimistic updates + offline queue** for check-ins (outbox operations `entry.put` / `entry.delete`)
- [x] Immediate feedback: animation + toast (streak, identity vote), milestone celebrations
- [x] Never-miss-twice banner (missed-once / missed-twice)
- [x] Habit detail: stats grid, 12-week heatmap, tap a day to edit or back-fill
- [x] Midnight rollover when the app regains focus (and every 30 s while open)
- [x] Export / import in Settings

**E2E**
- [x] Create habit → check in → simulate a miss → see banner → recover (Playwright's clock moves the browser's day on)
- [x] **Two devices:** check in on context A → visible on context B after focus
- [x] **Offline:** go offline → check in → reload → go online → synced once, no duplicates

**Done when:** all [Module 2 acceptance criteria](modules/02-tracker.md#7-acceptance-criteria) pass. Start using the app daily on both devices, because real data makes Phases 4 and 5 better.

**Notes from Phase 3**
- **Periods.** A due day for `daily` / `specificDays`, a calendar week for `timesPerWeek`. A partial week (started mid-week, paused, or days skipped) gets a pro-rated target, `ceil(times × eligible days / 7)`, so a 3×/week habit started on Saturday needs 1. Consistency counts a week's target as due, so 2 of 3 is partial credit. A break habit's week with unlogged days is neutral unless a slip was logged.
- **The device keeps every check-in** in one cached query (about 2,000 a year for 5 habits), fetched from the earliest habit start, so all stats work offline. The 60 s refresh is cheap: `GET /entries` answers `304` when nothing changed. If this grows too big, Phase 8's cursor-based `/sync/pull` is the upgrade.
- **The server normalises a check-in:** with a value, `done` or `minimum` follows from that day's target (`levelHistory`), whatever the client sent. An archived habit's days can't be changed (`409 ARCHIVED`); a paused one can still be back-filled.
- **Bug fixed from Phase 1:** `gcTime` was the 30-day cache age, which overflows browser timers (more than 2³¹ − 1 ms), so unobserved queries, including the whole restored cache, were dropped at once and the app opened offline with nothing. It is `Infinity` now. Queued changes are also re-applied when the cache is restored.
- The slip-up sheet comes in Phase 4: for now "I slipped" marks the day missed, and the missed-twice card links to the Designer.
- Heatmap cells are 20–24 px, below the 44 px tap-target rule, so 12 weeks fit on a phone. Every day has a text label and is reachable by keyboard; bigger targets (e.g. a zoomed week view on phones) are for Phase 6's accessibility pass. *(Closed by UX-7: a week is the tap target, and its days open in a sheet as 56 px rows.)*

---

## Phase 4 · Slip-up Planner  `size: M`  ✅ done
**Goal:** plan for obstacles with if-then plans and turn slips into system improvements.
**Spec:** [Module 3: Slip-up Planner](modules/03-slip-up-planner.md)

**Shared & backend**
- [x] `slipPatterns()` in shared, with tests (plus `topCategories`, `weakestLaw`, `planUsage`), in `packages/shared/src/slip-ups/`. The rules both sides run: `slipUpIssues()`, `slipUpCheckIn()`, `newObstaclePlan()`, `newSlipUp()`, `planFromSlip()`, `applyPlanChanges()`, `latestRecovery()`, and the suggested texts (`recoveryActionSuggestion()`, `suggestedThenResponse()`, `ifThenSentence()`)
- [x] Prisma: `obstacle_plans` (soft delete), `slip_ups`, with CHECK constraints (migration `20261129084039_slip_up_planner`)
- [x] Endpoints in [06 §2.6](06-api-and-sync.md#26-obstacle-plans--slip-ups-module-3) (`PlansModule`, `SlipUpsModule`). `PUT /slip-ups/:id` runs as **one transaction** (new plan, slip-up, entry → missed, plan `timesUsed`); plan edits use `If-Match`
- [x] Integration tests: transaction behaviour (a failure in the last step rolls everything back), patterns, user isolation (plus idempotent retries, two devices racing, deleted plans, archive wins, export → import with plans and slip-ups)

**Frontend**
- [x] If-then plan form with category chips and starter examples (the "then" starts as the 2-minute version). Plans list on Habit detail. Designer step 7
- [x] Slip-up sheet (4 steps): what happened → plan applied? → weakest law → recovery action (+ "save as plan")
- [x] Hook "I slipped" (Today, and the day editor) and "What got in the way?" (banner) into the sheet. Also `/slip/:habitId?date=`
- [x] Never-miss-twice banner shows the saved recovery action
- [x] Slip-up log (and slip patterns) on Habit detail. The law diagnostic deep-links to the right Designer step

**E2E**
- [x] Plan in the Designer → miss a day → "What got in the way?" → slip logged with a new plan → the banner shows the next step → the log, the plans and the Designer link (desktop + mobile)
- [x] **Offline:** "I slipped" + the slip-up queued, survive a reload, sync once in order

**Done when:** all [Module 3 acceptance criteria](modules/03-slip-up-planner.md#6-acceptance-criteria) pass.

**Notes from Phase 4**
- **Plans are soft-deleted** (`deleted_at`), so a slip-up keeps pointing at the plan it used (the log says "a deleted plan"), and a slip that waited offline while another device deleted its plan still lands. Deleted plans aren't listed, can't be edited (`404`), and are kept in exports.
- **`timesUsed` is a counter, not an edit:** it doesn't bump the plan's `version`, so logging a slip never makes an edit of the plan conflict. The web app shows a plan's use ("Used 3 times · helped 2") from the slip-ups it holds, because an optimistic `+1` can't be told apart from the server's count.
- **A slip is a log entry:** written once with the client's id (`201`, `200` for a retry, which changes nothing), never edited in v1. Logging one sets the day's check-in to `missed` (keeping its note), so it also counts as a miss for never miss twice. An archived habit can't get one (`409 ARCHIVED`); a paused one can.
- **The outbox can edit several cached queries with one change** (`alsoUpdates`): a slip-up updates the log, the day's check-in and the plans at once, offline too. Plans and slip-ups are cached on the device (all of them: the lists are short), like check-ins.
- **Designer step 7:** a new habit's plans are drafted with it (in the draft, too) and created right after it; editing a habit changes its saved plans directly. `?step=` now wins over a restored draft's step, so the diagnostic's link always lands on the right law.
- `GET /plans` (every live plan, optionally `?habitId=`) was added next to `GET /habits/:habitId/plans`, so the device can cache all plans in one query.
- Exports now include `obstaclePlans` and `slipUps` (still `version: 1`: files from before Phase 4 import as before).

---

## Phase 4.5 · Mobile app experience  `size: L`, split into 9 stories
**Goal:** on a phone, the app looks and feels like a modern native app: content-first screens, smooth transitions, bottom sheets you can swipe, satisfying animated check-ins, and gestures, all accessible and with reduced motion respected. Behaviour, data and sync stay the same.
**Spec:** [08 · Mobile App Experience](08-mobile-app-experience.md) (audit, research, principles, wireframes, and each story's checklist and "done when")

Each story is **one branch and one PR** (an exception to "one PR per phase": they are small enough to review, and each leaves the app working). Tick the story here when its PR merges, and its detailed boxes in [08 §6](08-mobile-app-experience.md#6-stories).

**Recommended order:** UX-1 → UX-2 → UX-3 → UX-4 → UX-5 → UX-8 → *Phase 5* → UX-6 → UX-7 → UX-9.

- [x] **UX-1 · Foundation** `M`: design tokens, Motion (`LazyMotion`), pressed states, native-feel CSS, haptics helper, route code-splitting + bundle budget, test setup for animations
- [x] **UX-2 · App shell & navigation** `M`: large collapsing titles (no brand bar), animated tab bar, page transitions with view transitions (tab / push / pop, shared element), `FlowLayout` for focused flows, theme-color follows the theme
- [x] **UX-3 · Sheets, action sheets & toasts** `M`: drag-to-dismiss sheets with springs, `ActionSheet`, stacked swipeable toasts
- [x] **UX-4 · Today layout** `M`: progress ring + week strip, compact never-miss-twice cards, colour-tinted habit cards with a 56 px check, time-of-day sections
- [x] **UX-5 · Check-in delight & gestures** `L`: check animation + haptic, animated numbers, swipe to complete / for options, quick number sheet, all-done and milestone celebrations, pull to refresh
- [x] **UX-6 · Habits list** `M`: mini heatmap + consistency + never-miss-twice per card (UX §2.2), segmented filter, drag to reorder, "+" menu
- [x] **UX-7 · Habit & identity detail** `M`: colour hero (shared element), "⋯" actions, segmented sections, animated stats, week sheet with 44 px days
- [x] **UX-8 · Focused flows** `L`: Designer, identity form and slip-up flow full screen with step transitions, sticky action bar above the keyboard, preview peek, pickers as sheets, reusable `StepFlow` for Phase 5
- [x] **UX-9 · Settings, sign-in, install & loading** `M`: grouped settings with sub-pages and switches, polished auth screens, install card + iOS splash screens + manifest shortcuts, skeletons and illustrated empty states

**Done when:** every story's "done when" in [08 §6](08-mobile-app-experience.md#6-stories) holds on an iPhone and an Android phone (browser and installed), light and dark, with reduced motion on and off, and the laptop layout still works.

**Notes from UX-1**
- **Initial JavaScript: 212 kB → 182 kB** (gzip). Every screen but Today is its own chunk now (`lazy` in `app/routes.tsx`). Motion's engine (`domMax`, 36 kB) loads after the first paint; the part that is always loaded (`LazyMotion`, `MotionConfig`, `m`) costs about 11 kB, more than the "6 kB" in Motion's docs. The budget (`apps/web/scripts/bundle-budget.mjs`) is **190 kB** JS and 10 kB CSS, checked in CI after the build.
- **Pressed states are CSS**, not Motion: the `press` utility (`press-strong` for the check button) works before Motion has loaded, and needs no JavaScript. With reduced motion, controls only dim.
- `LazyMotion` is `strict`: use `m.div`, never `motion.div` (which would bundle the whole engine and throws here).
- A test that opens another screen now waits for it (`findBy…`): screens load a moment after the tap.
- The page keeps the browser's own pull to refresh for now; sheets use `overscroll-behavior: contain` so their scrolling no longer drags the page behind. UX-5 replaces pull to refresh with ours.
- CI uploads phone screenshots of Today, the check-in sheet, Habits, Habit detail, the Designer and Settings, light and dark, as the `mobile-screenshots` artifact (`e2e/tests/screenshots.spec.ts`).

**Notes from UX-2**
- **Screens say what they are.** Each route's `handle` (`tabScreen` / `detailScreen` / `flowScreen` in `app/navigation.ts`) decides the transition's direction (`navDirection()`, unit tested), which tab is active (a habit's or identity's page is under Habits, Devices under Settings), scroll memory, and whether the tab bar shows. Call sites never pass a direction: `Link` / `NavLink` from `components/Link` and `useAppNavigate()` just ask for a view transition, and ESLint rejects the plain React Router ones. Browser back and forward follow the history (back pops, forward pushes); a back swipe the browser already animated (`hasUAVisualTransition`) isn't animated again.
- **Only the screen moves.** The tab bar, sidebar and toasts are captured on their own (`view-transition-name`), except that the tab bar slides away with the screen into a flow and back out of it. The backdrop is the app's background (no white flash in dark mode), and a tap during a transition reaches the new screen. A habit's name morphs from its card (Today, Habits, an identity) into its page's title.
- **Scroll memory:** a tab's first screen remembers its scroll position however you return (tab bar, back button, browser back); other screens remember it per history entry, so back returns where you were and a new visit starts at the top. Before, a new screen kept the previous screen's scroll offset. Tapping the tab you're on scrolls to the top (or, deeper in the tab, goes to its first screen).
- **The large title** collapses with two IntersectionObservers (content under the bar → blurred background; title gone → small title, and the sync pill shrinks to its icon). Where scroll-driven animations exist, the large title also shrinks and fades as it goes. An observer callback can carry several entries for one element (the first look at the top, then the restored scroll position): the last one wins, or a screen reopened scrolled would show an expanded header. `ScreenHeader` renders its bar next to the header, not inside it, because a sticky element only sticks within its parent: put it first, directly in the screen.
- **Flows:** × goes to the screen the flow belongs to (as the old "← Habits" link did), not history back: × on the Designer opened from a logged slip-up's "Strengthen" link lands on the habit, not on a fresh slip-up form. The `ActionBar` is `position: fixed` but stays inside its form (a submit button still submits), and `FlowLayout` leaves room for it; `scroll-padding` keeps focused fields clear of both bars. On Android, Chrome also shrinks only the visual viewport for the keyboard, so `--keyboard-inset` serves both platforms (`interactive-widget=resizes-content` would also push the tab bar up on every screen).
- **The tab bar's pill is CSS** (one transformed layer), not Motion: `m.*` in the shell would put Motion's render code (about 4 kB gzip) into the first screen's JavaScript, which UX-1 had kept out. **Initial JS: 182.0 → 185.4 kB** (budget 190).
- **Status bar:** `theme-color` is now the app's background (`#f6f8f7` light, was the teal brand colour; the manifest too), and a forced theme sets it in both schemes, from the first paint (inline script). iPhone: `apple-mobile-web-app-status-bar-style: default` (black-translucent would put white status text on the light background) and `apple-mobile-web-app-title` "Habits" (the home-screen name defaulted to the page title, e.g. "Today · Habit Tracker"). Installed, long-pressing an in-app link no longer offers a website's link preview.
- Back buttons are named "Back to Habits" etc. Every other accessible name is unchanged, and no existing test needed a change. `SyncStatus` is now `SyncPill` (top bar) + `SyncProblems` (under the title), with the same names.

**Notes from UX-3**
- **Bundle baseline: 1 MB.** Motion's `m`, `AnimatePresence` and drag code on the first screen (Today opens sheets and shows toasts) cost about 7 kB, which would have broken the 190 kB budget. The project raised the JavaScript baseline to **1 MB** (`apps/web/scripts/bundle-budget.mjs`; CSS stays at 10 kB) instead of loading the sheets in a chunk of their own. **Initial JS: 185.5 → 195.5 kB**, still under the 212 kB from before UX-1.
- **Sheets come and go with `AnimatePresence`.** Render a sheet inside `<AnimatePresence>` with a key, and it slides away when its condition turns false. While it leaves it's `inert` and `aria-hidden`, so screen readers and tests see it gone at once (no existing test needed a wait). Each opening gets its own key (`crypto.randomUUID()`): a sheet reopened while the last is still leaving is a new one, not the old one coming back with its state.
- **`SheetFrame`** (in `components/Sheet.tsx`) is shared by `Sheet` and `ActionSheet`. It has two layers: the outer one springs in and out, and the inner one follows the finger, so a drag and the exit never fight. Dragging starts only from the handle and header (not their buttons), never from the body, so scrolling inside a sheet never moves it. The thresholds are pure functions in `components/motion/gestures.ts` (a quarter of the sheet's height, or a 500 px/s flick; a flick back up keeps it). The backdrop fades with the drag. From `sm` up there's no handle and no drag: a centred dialog that fades and scales. With reduced motion, sheets fade.
- **Focus:** only the top sheet answers Escape and Tab. A sheet opened from one that closes at the same moment (⋯ → Skip, ⋯ → the number pad) gives focus back to what opened the first one (⋯), and a field with `autoFocus` keeps its focus. A sheet with `role="alertdialog"` and no `onClose` (the sync conflict) can't be dismissed (no ×, Escape, backdrop or drag) and sits above other sheets.
- **`useKeyboardInset` is ref-counted**, so a sheet over a flow no longer clears the flow's `--keyboard-inset` when it closes. Sheets sit above the keyboard with it, too.
- **⋯ on Today (and the heatmap's day editor) is an action sheet.** Actions are named by their label and described by their second line (`aria-describedby`), with `aria-current` on the current choice. Choosing Log a number, Skip or Add note swaps it for a sheet with that form: one slides away as the other comes up.
- **Confirmations (a behaviour change):** archiving a habit or an identity and Designer → Start over (which discards the draft) now ask first in an action sheet. Delete account confirms with the password in a sheet. Log out with unsynced changes uses an action sheet. Three unit tests and one e2e test now confirm before checking the result.
- **Toasts:** the newest comes in on top (the ones below don't move), up to three. Swipe one sideways (a third of its width, or a flick) or tap ×. Swipes never start within 24 px of the screen edge (the system back gesture). A finger, the mouse or keyboard focus on a toast pauses its timer (`lib/useCountdown.ts` keeps the time left). They sit above the tab bar *and* the home indicator (before, they overlapped the tab bar on iPhones), above a flow's action bar and the keyboard under it (`bottom-toasts` in `index.css`), and in line with the content column on laptops.
- E2E: `e2e/tests/sheets.spec.ts` drags a sheet (short → springs back, far → closes, flick → closes, the list doesn't move it) and swipes a toast (short, from the edge, far) with real touch input and motion on, and checks the centred dialog on a laptop. The screenshots add the archive confirmation (`4b-archive-confirmation`).

**Notes from UX-4**
- **Header:** a greeting by the time of day ("Good morning, Demo", the same boundaries as the sections; the name comes from the cached profile, so Today makes no request for it), the day's progress in words ("2 of 5 done today", kept for screen readers and the tests) and as a `ProgressRing` (`components/motion/ProgressRing.tsx`, an SVG ring that springs with Motion's `pathLength`, and changes at once with reduced motion). The quote is one muted line; tap it to read it all.
- **Week strip:** the calendar week from the user's first weekday, a mini ring per day. `weekOverview()` in shared works out each past day the way Today would have looked that day (`isOnDay()`: a habit paused since was still due before its pause; a `timesPerWeek` habit counts only that week's earlier completions), so today's ring always equals the header's. Read-only, as §7 question 2 decided. Each day has a screen-reader label ("Monday: 2 of 3 done", "Friday: to come") and today has `aria-current="date"`.
- **Never-miss-twice cards:** one row each (the habit's emoji, the state over the name, a chevron, and **Do it**), opening to the message and the other actions. **A single card starts open** (a refinement of the spec): it fits above the fold, and it shows the 2-minute version straight away as Module 2 §3.5 asks. Two start closed; three or more collapse into "3 habits need you". The regions keep their names (`Never miss twice: Read`); the toggle is named "Never miss twice · Read". One unit test now opens a card first (with two cards, "Redesign the habit" is inside it).
- **Habit cards:** the whole card opens the habit (the name link stretches over it, `data-card-link`; its buttons sit above it), with the `press-card` utility as its pressed state, so pressing the check or ⋯ doesn't press the card too. The 56 px check is a ring in the habit's colour, filled when done, half filled for the 2-minute version; a count or duration habit's ring fills with the value logged. Done cards are tinted in the habit's colour (`HABIT_COLOR_CLASSES` gained `text` and `softBorder`). `timesPerWeek` habits show dots ("●●○ this week", "2 / 3" for screen readers). `HabitRow` is now `TodayHabitCard`; its accessible names are unchanged.
- **Sections:** `todaySections()` / `dayPartOf()` in shared (Morning before 12:00, Afternoon before 17:00, Evening, Anytime). It's still **one list** ("Today's habits", N items), and each section's `h2` sits in its first item, so the list and its order read the same to screen readers and to every existing test.
- **Done when:** `e2e/tests/today.spec.ts` fills an account through the API (six habits, a week of check-ins, two cards) and checks, on 393 × 852, that the first habit's check button is above the tab bar. It adds the screenshots `1b-today-layout`, `1c-today-card-open` and `1d-today-scrolled`, light and dark.
- **Initial JS: 195.5 → 197.9 kB; CSS 9.1 → 9.8 kB**, close to its 10 kB budget: the next story will probably have to trim CSS or raise that budget.

**Notes from UX-5**
- **Bundle baselines.** The CSS baseline is now **100 kB** (`apps/web/scripts/bundle-budget.mjs`, a project decision; it was 9.8 of 10 kB after UX-4). **Initial JS: 197.9 → 203.2 kB; CSS 9.8 → 10.4 kB.** Motion's `useAnimationControls` (like `animate()` and `useSpring`) brings its whole animation engine into the first screen (**+11 kB**), so nothing on Today uses it: a swiped card springs back through its drag constraints and the `animate` prop (Motion's features, loaded after the first paint); the pull indicator moves with a CSS transition; the burst and confetti are CSS keyframes (`animate-burst`, `animate-confetti`), each piece's path in custom properties, so they run on the compositor with no JavaScript per frame.
- **Check button** (`features/tracker/CheckButton.tsx`, out of `TodayHabitCard`): done, the ring goes round in the habit's colour (`ProgressRing` gained `transition` and `appear`), the button fills, the check mark draws itself (`pathLength`), and particles burst (`components/motion/Burst.tsx`), only when it *becomes* done on screen. An undo (tap again, or the toast's Undo) plays it backwards. Reduced motion: a quick fade, no burst. The empty ring is now a faint version of the habit's colour (`track` in `HABIT_COLOR_CLASSES`), so the stroke can be seen going round; a counted habit's value ring sits on the same track (it was the neutral line). The CSS `pop` keyframes are gone.
- **`AnimatedNumber`** (`components/motion/`) rolls the streak chip and the day's ring up, or down for an undo. Both numbers share one grid cell while one leaves: AnimatePresence's `popLayout` added a style sheet to the page on each change, and the page's styles were worked out again twice per check-in. Screen readers still get the plain text ("6-day streak", "2 of 5 done today").
- **Gestures** (`lib/useSwipeAction.ts`; thresholds in `components/motion/gestures.ts`, `swipeOutcome` unit tested). Swipe right past 40% of the card (or flick from halfway): done, a counted habit at its target; a done habit says **Undo** behind it and swiping undoes it. The colour fills in, with a tick, once letting go would complete. Swipe left: **2-minute · Skip · More** (72 px each; break habits: Skip · More). They stay open until one is used, the card is tapped (any tap on it, its buttons too, only closes them), or something else is touched. Hold (500 ms) opens ⋯. Touch only (a mouse and a keyboard use the buttons); never within 24 px of the screen's side, never starting on a button. The click that ends a swipe or a hold is swallowed wherever it lands: Chrome turns a hold whose menu was cancelled into a click, which landed on the new sheet's backdrop and closed it. The tray's buttons can't be reached until it's open (`inert`, `aria-hidden`), and their names include the habit ("Skip Read"). ⋯ always can be.
- **One-time hint:** about 0.9 s after Today opens, the first card slides a little right, back, a little left and back, once per device (`habit-tracker:swipe-hint` in localStorage, also set by the first swipe). It's remembered only once the card really moved (Motion's features load after the first paint), and it doesn't play with reduced motion.
- **Quick number sheet** (`NumberPad` in `CheckInSheet.tsx`): large numerals, round − / + ("One less" is disabled at 0), a bar filling in the habit's colour, and tiles **Target · 10 pages** and **2-minute version** that log in one tap. *A behaviour change:* the target used to fill the field for "Log it" (one unit test changed). On a touch screen the keyboard stays down until the number is tapped; with a mouse and keyboard the number has focus at once, as before.
- **Celebrations:** when the day becomes complete on screen (not when it already was on load), the ring glows, confetti bursts from it (`components/motion/Confetti.tsx`, ≤ 1.2 s, the same pieces every time) with a success haptic, and the "All done" card fades in. Milestones open a **sheet** (the number in a ring that draws itself, confetti, the book's message, "Keep going") instead of the celebrate toast: `MilestoneProvider` in `AppLayout`, `useCelebrateMilestone()`, so Today and a habit's page both get it. The check-in toast, with Undo, stays (one unit test changed). Burst and confetti unmount once played (`useGoneAfter`).
- **Pull to refresh** on Today (`lib/usePullToRefresh.ts`, `components/PullIndicator.tsx`, `useSyncNow()` in `api/sync/outbox-context.ts`): at the top of the page, pull past 64 px of the indicator's travel (a rubber band, `pullDistance`) and it sends the outbox, refetches every query on screen, then says **Synced**, **Offline: showing what's on this device** or **Not synced yet: trying again soon** (also to screen readers). The page doesn't move or bounce, and the browser's own pull is off on Today (`overscroll-behavior-y: contain`, from `data-pull-to-refresh`). The alternative is the app's own refreshes (returning to it, reconnecting, every minute).
- **`<main>` clips horizontally** (`overflow-x: clip`, which isn't a scroll container, so sticky bars still stick). UX-3's toast e2e found it: confetti from the ring made the page wider than the phone, which zoomed it out.
- **Small fixes:** a counted habit's 2-minute version logged without a number no longer shows the target as if it had been logged ("2-minute version logged · 20 push-ups" → "2-minute version logged"). Today's check, swipe and tray keep the day's note when the status changes, as ⋯ already did.
- **E2E:** `e2e/tests/check-in.spec.ts` (phone, real touch input) covers swipe right (short, from the edge, far, again to undo), swipe left and each action, a tap closing them, hold for ⋯, pull to refresh with a check-in made through the API, the hint (once only), and burst and confetti with motion on (none with reduced motion, and the page never wider than the screen). It adds the screenshots `1e-today-swipe-done`, `1f-today-swipe-actions`, `2b-number-sheet` and `2c-milestone`, light and dark. The API seeding (`seedAccount`, `build`, `day`, `range`) and touch helpers (`touchDrag`, `centreOf`) moved to `e2e/tests/helpers.ts`.
- **Performance** (checked in headless Chrome on the Pixel 7 profile with the CPU slowed 4×, not on a real phone): the animations hold 60 fps (p95 16.8 ms). A check-in still has one long frame, the re-render of Today, which was already there before UX-5: about 100 ms at 4× on UX-4, and now about 117–150 ms. **Still to do on a real mid-range Android phone:** a performance trace, as the "done when" asks.

**Notes from UX-8**
- **`StepFlow`** (`components/StepFlow.tsx`, unit tested) is the one way to build a task in steps; Phase 5's review wizard should use it too. It's controlled (the screen keeps the step and validates before moving on) and draws a segmented progress with "Step 3 of 9", the step's heading and description, and Back · Next in an `ActionBar` (pinned above the keyboard in a `FlowLayout`, a row in a sheet; the first step can show Cancel). The form's submit is Next, so Enter moves on. With `onSelectStep`, the segments are 44 px buttons ("3. Obvious") that jump to any step reached, which is why the Designer's step names and tests are unchanged; without it the progress is only a picture. The next step slides in from its side (30%, with a fade) while the last one leaves the other way (−12%); with reduced motion both fade. The two share one grid cell for that moment, clipped (`overflow-x: clip`) so a page or a sheet never scrolls sideways, and the one leaving is `inert`, `aria-hidden` and can't be tapped at once. The new step's heading takes focus and the page (or the sheet) scrolls to the top. The progress sits at the top of the content, not in the sticky bar, so the bar stays 44 px tall.
- **Designer:** it renders its own `FlowLayout` (which gained `onClose`, to stay and ask first). × with a draft opens "Leave the Designer?": **Leave** (the draft stays), **Discard draft**, or **Keep designing**; without a draft it leaves at once, as before. The step is no longer in a bordered card: fields sit on the screen. `ChoiceGroup` is now chips (filled in the brand colour with a check mark), everywhere it's used; weekdays are round chips.
- **Preview peek** (`components/PeekPanel.tsx`): on phones (below `sm`) the Habit Card preview peeks above the buttons as a 52 px handle ("Preview" and the habit's name). Drag it up a quarter of the way or flick it (`peekDragOutcome`, unit tested), or tap it, to open it (up to 70% of the screen, over a dim backdrop); drag it down, tap it, tap the backdrop, press Escape or move focus back to the form to close it. Its content is always in the page for screen readers, and can't be reached by Tab while closed. While a text field has focus it fades out of the way (`away-while-typing`), so the field keeps the room above the keyboard. **Closed is a CSS position** (`translate`), and Motion only moves it up from there: the screenshots showed it painted open on a fresh load, before Motion's renderer had loaded. From `sm` up the preview stays under the form. `--action-bar-top` (the top of a flow's ActionBar, keyboard included) places the peek, and toasts sit above both.
- **Grid pickers** (`components/GridPicker.tsx`): the icon and colour fields are one row each (the current value and a chevron) that opens a sheet of tiles. A tap chooses and closes; with a keyboard the arrows choose (they're radio buttons) and Enter or Escape closes; the sheet opens focused on the current choice. The sheet is rendered at the end of the page (a portal), outside the Designer's form, so Enter there can't submit it. 60 emoji in five groups (Move, Mind, Health, Home & work, Less of), up from 16. One unit test now opens the icon sheet to check the template's icon.
- **Saving a new habit** (*a behaviour change*): with motion on, `SuccessOverlay` (`components/motion/`) shows for 0.9 s (a disc in the habit's colour springs up, its check mark draws itself, a success haptic); with reduced motion it's skipped. Then **Today opens** in place of the Designer (`replace`, so back doesn't reopen a finished flow), the new card is scrolled into view if needed and a ring in its colour settles round it and fades (2.4 s, `animate-highlight`; with reduced motion it only fades), and a toast says **Habit saved. It syncs to your other devices.** with **Open** (the habit's page, with its Habit Card). A habit that isn't due today (it starts later, or not on today's weekday) opens its page instead, as before. Edits still go back to the habit's page. The Designer hands the habit to Today in memory (`features/tracker/highlight.ts`), not in the history state, so a reload or coming back later doesn't highlight it again. Three Designer unit tests and the e2e `createBuildHabit` helper (it now opens the habit from the toast) changed; `navigation.spec` confirms × now that there's a draft.
- **Slip-up flow** on `StepFlow`, in its sheet and on `/slip/:habitId` (h3 headings in the sheet, h2 on the page). The confirmation slides in like a next step. **New identity:** × asks "Discard this identity?" once something was typed (`IdentityForm` reports it with `onDirtyChange`). Editing an identity stays inline on its page (UX-7 restyles that page).
- **Bundle:** initial JS 203.2 → 204.6 kB, CSS 10.4 → 10.9 kB (gzip). `StepFlow` and the chips are on the first screen because Today's slip-up sheet uses them. The peek animates with Motion's `animate()` (its engine), but only inside the Designer's chunk.
- **E2E:** `e2e/tests/flows.spec.ts` (phone; motion on where it matters, real touch input): steps slide in from the right on Next and from the left on Back, without widening the page; the peek opens by a drag up (a short one goes back), closes by a drag down, a tap and the backdrop; Next stays above a 300 px keyboard (`--keyboard-inset`, as `useKeyboardInset` sets it) and the peek fades while typing; icon and colour from their sheets; × keeps the draft; save → success animation → Today with the ring and the toast; the inline preview on a laptop. New screenshots: `5b-designer-preview`, `5c-designer-basics`, `5d-icon-sheet`, `5e-designer-leave`, `5f-slip-up-flow`, light and dark.
- **Still to do on real devices:** an iPhone and an Android phone (browser and installed): the peek's drag next to the system gestures, and Next above the real keyboard. Headless Chrome can't open an on-screen keyboard.

**Notes from UX-6**
- **Cards** (`features/designer/HabitListCard.tsx`): the name and cue, the last 7 days as a mini heatmap (today on the right, outlined), the schedule, the consistency over 30 days (the habit page's headline number) and, for an active habit that needs it, **Never miss twice** or **Restart small** (a dot and the words, in the colours Today's cards use). The heatmap uses the big one's fills (full, half, hatched, outline) in the **habit's colour**, and screen readers get one label ("Last 7 days: Saturday not due, …, today not logged yet"). The whole card opens the habit (a stretched link, `press-card`), as on Today. The numbers come from one shared rule, `habitOverview()` (`packages/shared/src/tracker/stats.ts`, unit tested, plus `dayStatusFrom()` to read many days at once), so the list and the habit's page never disagree. The list doesn't wait for the check-ins: the cards show without numbers until they're there.
- **Identity headers:** the statement (small caps) and its **votes** (`identityVotes()`: every completion of its habits, archived ones included), with a › link to the identity ("Open identity: …", as before).
- **`SegmentedControl`** (`components/SegmentedControl.tsx`) replaces the filter chips: equal segments with a count, and a raised indicator that slides with a CSS transform (like the tab bar's pill: no Motion, jumps with reduced motion). They're still radio buttons named "Active (3)", so the tests didn't change, and `?show=` still remembers the choice.
- **"+" in the top bar** opens an action sheet **Create**: New habit · New identity. `ActionSheet` actions can now be **links** (`to`), so these stay real links (same names). *A behaviour change:* the two buttons at the top of the list are gone (the empty state keeps them), and the intro line moved into the empty state, so the first screen shows habits. `navigation.spec` opens "+" first.
- **Reorder:** hold a card (500 ms, touch only) and drag it. It's Motion's `Reorder` from **`motion/react-m`**, which renders `m.*` and works with the strict `LazyMotion` (Motion 14). The card lifts (scale and shadow, a tick), the others make room, each swap ticks, and dropping it saves the order **once** (the outbox's reorder, optimistic as before). While a card is held its `touchmove` is cancelled (a listener on the list for its whole life: a touch's listeners count from when it starts), so the page doesn't scroll under it, and **pull to refresh now stays out of a touch someone else cancelled** (`event.defaultPrevented`). Motion scrolls the page near the screen's top and bottom. Holding a card and letting go without moving opens its actions (like ⋯ and Today's long press); the click that ends the touch is swallowed (`lib/swallow-click.ts`, now shared with Today's swipe). `lib/useLongPress.ts` is the hold. Motion's own keyboard reordering on the items is off (they aren't tab stops): the keyboard and screen-reader path is the action sheet.
- **⋯ on a card** (active habits) is an action sheet: **Move up · Move down** (only the ones that can happen; "Or hold its card and drag it." on touch screens) and **Edit design** (a link). Paused and archived cards keep their **Resume** / **Restore** buttons. *A behaviour change:* the ↑ / ↓ buttons are gone; one unit test now opens ⋯ first.
- **Pull to refresh** on Habits too: `components/SyncPullToRefresh.tsx`, now shared with Today (same results and wording).
- **Bundle:** initial JS 207.8 → 208.1 kB, CSS 11.3 → 11.3 kB (gzip). `Reorder` lives in the Habits screen's chunk (8.6 kB gzip).
- **E2E:** `e2e/tests/habits.spec.ts` checks the cards' numbers and votes, the filter (and the arrow keys), Move up / Move down with the keyboard (saved across a reload), "+", and on a phone with real touch input and motion on: a quick drag doesn't move a card, hold-and-drag does and saves once, with **no pull to refresh**; the page **doesn't scroll** under a held card (both fail without the `touchmove` cancel); hold and let go opens the actions; pull to refresh shows a habit added elsewhere. New screenshots: `3b-habits-cards`, `3c-habits-drag`, `3d-habits-create`, light and dark.
- **Seen while testing:** `check-in.spec`'s "swipe a card left…" fails about one run in five at its third swipe, on the commit before UX-6 too (CI retries once). Not changed here.
- **Still to do on real devices:** an iPhone (Safari and installed) and an Android phone: hold-and-drag next to the system gestures, and that the page stays still under a held card (headless Chrome's touch emulation passes; iOS Safari is the one to watch).

**Notes from UX-7**
- **Hero** (`ScreenHeader`'s `hero`): the title in a card tinted with the habit's colour (`hero-tint` in `index.css`, from a `--hero` token), its emoji above it, then the identity as a chip (a link named by the statement) and "Habit to build · Level 1 · Active". A habit's card on Today, Habits or an identity's page **grows into it**: during the transition the card, its emoji and its name each carry a view-transition name (`useCardTransition` / `usePageTransition` in `features/designer/habit-transition.ts`). The card's two pictures are drawn at their own size and clipped to the growing box, so the hero is uncovered as the card grows, and back. With reduced motion the screen fades and the hero is simply there.
- **⋯** in the top bar is an action sheet: **Edit design** (a link) · **Pause** or **Resume** · **Archive** (it asks, as before); an archived habit has only **Restore**. *A behaviour change:* the row of buttons is gone. A paused or archived habit also says so in a line under the hero ("Paused: no days are due…", "Archived: hidden from Today…") with **Resume** / **Restore**. The tests that paused, archived or edited an identity (four unit tests, two e2e specs) now open ⋯ first.
- **Sections** (`SegmentedTabs` + `SegmentPanel` in `components/SegmentedControl.tsx`): the segmented control's look with the WAI-ARIA tabs pattern (Tab reaches the chosen tab, ← → Home End choose another, each panel is labelled by its tab). Each section has a hash (`features/designer/habit-sections.ts`): none for Progress, `#design`, `#plans`, `#slip-ups`. Choosing one replaces the history entry (back still leaves the page) and keeps the scroll position, with no page transition; scrolled past the tabs, it brings them back under the top bar. A link to a hash, back and forward switch too. *Behaviour changes:* the restart-small card's **Add an if-then plan** lands on Plans; the slip-up page (× and Done) on Slip-ups; a saved Designer edit, the saved-habit toast's **Open** and a new habit that isn't due today on Design (the Habit Card, showing the change). Tests that read another section now choose it first.
- **Stat tiles** (`features/tracker/StatTiles.tsx`, replacing `StatsGrid`): consistency and recovery first, larger and in the habit's colour (the headline metrics, Goodhart's Law: the §4.5 wireframe had the streak first), then current and best streak, and the votes. The numbers are `AnimatedNumber`s, which gained `appear` and `delay`: on the page's first view they roll up into place one tile after another, and editing a day rolls them to the new value. Screen readers get the plain value (`sr-only`), as for Today's streak chip. The heatmap's days come in week after week (`animate-cell-in`, CSS only, about 0.4 s) on the first view of Progress only; coming back from another section they're simply there. Reduced motion: no roll, no stagger.
- **Heatmap → week sheet.** A day is now a picture (`role="img"`, the same label as before; done days in the habit's colour, like UX-6's mini heatmap) and **a week is the tap target**: a button over each column ("Edit the week of November 2"), only for weeks with a day to edit. `WeekSheet` lists its seven days as 56 px rows (the day, its fill, its state, and what was logged: the number, the skip reason, the note); days not due are listed but aren't buttons. A day opens the same editor as before (the ⋯ action sheet) **above** the week, which shows the change when it closes, so several days can be fixed in a row; ‹ › move to the week before or after, from the habit's first week to this one. `heatmapWeeks()` / `habitWeek()` (`features/tracker/heatmap.ts`, unit tested) read each day with the shared `dayStatusFrom()`, so the heatmap and the sheet agree. *A behaviour change:* back-filling takes one more tap, and the keyboard goes through up to 12 weeks instead of up to 84 days. This closes the Phase 3 tap-target note.
- **Identity page:** the same hero, in the brand colour with the identity icon, why it matters, the goal and "12 votes · 2 habits"; ⋯ for **Edit** (still inline, under the hero) · **Archive** / **Restore** (also in a line under the hero when archived); **Design a habit for it**; and its habits as the Habits list's cards (`HabitListCard`: the last 7 days, consistency, never miss twice), which grow into the habit's hero. `HabitSummary` is gone.
- **Bundle:** initial JS 208.1 → 208.6 kB, CSS 11.4 → 11.9 kB (gzip). The tiles, the tabs' panels and the week sheet are in the Habit detail chunk.
- **E2E:** `e2e/tests/habit-detail.spec.ts`: **Add an if-then plan** lands on Plans; the tabs and the URL's hash; a week's rows are at least 44 px; yesterday back-filled from its week (the consistency tile follows, and it's saved across a reload); the identity page from the hero's chip; the slip-up page lands on Slip-ups with the slip in the log; on a phone with motion on, the days come in on the first view only, and a tapped week opens. `navigation.spec` now checks that the card and the emoji morph too. New screenshots: `4c-week-sheet`, `4d-habit-actions`, `4e-habit-design`, `4f-identity`, light and dark (`4b-archive-confirmation` now comes from ⋯).
- **Flaky gesture tests fixed** (CI failed on them for this PR; the first was already flaky on main). `flows.spec`'s preview peek measured the handle while it was still moving: its closed position while it slid back in after the field lost focus (1 px off), and the drag's start while the spring was still opening it, so the finger landed on the preview and the drag down did nothing. It now waits until the handle stops (`settledTop()` in `e2e/tests/helpers.ts`). `habits.spec`'s hold-and-drag tests held for a fixed 700 ms against the 500 ms long press: on a busy runner the timer fires late, and the finger's first moves scroll the page (126 instead of 120) or cancel the hold. `touchDrag()` can now wait on a condition instead, and they wait for the card to lift (`data-lifted` on the held card). Under full CPU load the peek failed 3 runs in 5 before; all 24 runs of the four tests passed after.
- **Still to do on real devices:** an iPhone and an Android phone (browser and installed): the card → hero morph (Safari's view transitions), and the week sheet with the day editor above it.

**Overlap with Phase 6:** Phase 4.5 builds the visuals (empty-state components, install card, larger heatmap targets). Phase 6 still owns onboarding, the educational copy, the full accessibility audit and install instructions in the README, and builds them on these components.

---

## Phase 5 · Weekly Review  `size: L`  → ★ v1.0
**Goal:** a guided weekly ritual that produces and applies decisions for each habit.
**Spec:** [Module 4: Weekly Review](modules/04-weekly-review.md)

**Shared & backend**
- [x] `buildWeekSnapshot`, `compareWithPreviousWeek`, `goldilocksSuggestion`, `applyDecision` in shared, with tests
- [x] Prisma: `weekly_reviews` with `UNIQUE(user_id, week_start)`
- [x] Endpoints in [06 §2.7](06-api-and-sync.md#27-weekly-reviews-module-4): preview (server-computed), draft `PUT` with `If-Match`, `POST …/complete` (**one transaction**: snapshot + apply decisions)
- [x] Integration tests: snapshot correctness, decisions applied atomically, a completed review is immutable

**Frontend**
- [x] Review home: "this week" CTA + history list
- [x] Wizard steps 1–7 (Scoreboard → Wins → Slips & patterns → Habit decisions → Identity → Focus → Summary)
- [x] Level change dialog (level up / scale down). "Redesign" flag + Today link to the Designer
- [x] Review-day banner on Today. Offer unreviewed past weeks (up to 4)
- [x] Read-only view of completed reviews

**E2E**
- [x] A week of entries + slips → start the review on context A → finish it on context B → decisions applied

**Done when:** all [Module 4 acceptance criteria](modules/04-weekly-review.md#8-acceptance-criteria) pass. 🎉 v1.0.

**Notes from Phase 5 (shared + backend; the API PR)**
- **The scoreboard reuses the Tracker's own primitive.** `buildWeekSnapshot` reads `trackingPeriods()` (Phase 3) for the requested week, so its due/done/minimum/skipped/missed and consistency can never disagree with the habit page's numbers. A `timesPerWeek` habit's row uses its pro-rated weekly target for `due` (e.g. "due 3"), not a count of 1; a `pending` or `unlogged` day isn't counted in any of the five buckets, so `due` is exactly their sum. Recoveries look at the next *settled* period wherever it falls, even into the following week.
- **`redesign` doesn't add a field to `Habit`.** Marking a habit "needs redesign" (§4) is the one decision that doesn't change the habit record: `applyDecision` is a no-op for it, and the chosen law (`lawToFix`) is frozen on the *review's* `decisions[]` instead. Today's "needs redesign" link (frontend, built in the UI PR: `latestRedesigns()`) reads the latest completed review for an unresolved `redesign` decision, so a later Designer edit doesn't need a flag to clear.
- **A draft keeps the slim decision shape, not the dialog's working state.** `PUT` accepts the full `ReviewDecisionInput` (with `measure` / `schedule` / `fullVersion`, whatever level-up or scale-down needs to validate and preview), but only `reviewDecisionOf()`'s stripped shape (`habitId`, `decision`, `lawToFix`, `note`) is saved between steps — the same shape the *completed* review freezes. Resuming a draft on another device re-suggests a target rather than restoring the exact number last picked; simpler than carrying two decision shapes through the schema.
- **`PUT` needs no `If-Match` for the very first save** (there's nothing yet to conflict with) **but does for every save after that**, including the one past `complete()` — a completed review is immutable, so both `PUT` and `POST …/complete` on it answer 409 `CONFLICT`, not a silent no-op.
- **`complete()` re-reads habits and re-validates every decision** (`reviewDecisionIssues`: a decision can't switch a habit's measure type, and `scale-down` must actually change something) **before** writing, then applies them to the habits inside the same transaction as freezing the review. Habits are written directly (not compare-and-swap per habit): the transaction already re-read them moments before, so there's nothing stale to race against within one request.
- `GET .../preview` is always the caller's own data, computed fresh from their habits — it was never given an `expectUserIsolation()` test the way `GET /reviews/:weekStart` was, because there's no other user's record it could leak. A decision naming another user's habit id is a 400 ("Unknown habit"), the same shape as slip-ups naming another user's plan (Phase 4).

**Notes from Phase 5 (frontend; the UI PR)**
- **The web app never calls `GET .../preview`.** The habits, check-ins and slip-ups it needs are already fully cached (Phase 3 and 4), so `buildReviewPreview()` (`features/review/preview.ts`) runs the very same shared functions the API's `preview()` does, on the device — the scoreboard works offline, like every other Tracker number. The endpoint stays (other clients, and it's what the integration tests check against), just unused from here.
- **A saved review is one more short list, kept whole** (`queryKeys.reviews`), exactly like plans and slip-ups: `GET /reviews?limit=100` (about two years' worth) is the one query behind `useReviews()`, `useReview(weekStart)`, the history list and the Today banners alike. Saving a draft (`review.save-draft`) goes through the outbox — shown at once, works offline, resumes on another device — using the version already in that cache to decide whether to send `If-Match` at all (none on the very first save). **Completing a review is its own `useMutation`, not the outbox** (§5 rule 3: it needs a connection): it `outbox.flush()`es first and reads the saved version back with a plain `GET`, so it can't send a stale `If-Match` behind a draft save still queued from the same session.
- **`unreviewedWeeks()` takes an optional `since`** (the earliest habit's start date): without it, a brand-new account's lookback (4 weeks) would always include weeks before any habit existed, since 3 weeks back's review day has, by construction, always already passed. Both the Today banner and Review home pass `earliestStart(habits)`.
- **Routes mirror the Habit detail / Designer edit split:** `/review` (home), `/review/:weekStart` (read-only once completed; otherwise a live-scoreboard launcher into the wizard), `/review/:weekStart/edit` (the wizard itself, a `flow` screen like the Designer). A completed review redirects out of `/edit` — it's immutable.
- **"Needs redesign" is read, not stored**, same as the backend decided: Today's banner (`latestRedesigns()`) reads whichever habits the *most recently completed* review flagged, filtered to still-active ones. The next completed review, whatever it decides for that habit, is what Today reads next — there's nothing to clear by hand.
- **Not yet verified:** the "≤ 10 minutes" acceptance criterion needs a person timing an actual run; everything else in [§8](modules/04-weekly-review.md#8-acceptance-criteria) is covered by tests.
- `e2e/tests/helpers.ts` gained `seedAccount`'s `email` (so a second device can log in as the same seeded account) and `entryOn` / `slipUp` / `datesOfWeek` / `weekStartOf` (exact calendar dates, not "N days from today" — a review needs a specific week, whatever day the suite happens to run).

---

## Phase 6 · Polish, onboarding & reminders  `size: L`
- [x] First-launch onboarding (3 idea cards → sign up → first identity → first habit)
- [x] Educational empty states (Plateau of Latent Potential, 1% better)
- [x] **Push reminders:** job worker (`worker.ts`, a Nest application context with no HTTP; pg-boss) + Web Push (VAPID), `POST/DELETE /push/subscriptions`, reminder at the intention time in the user's time zone, review-day reminder ([Architecture §7](02-architecture.md#7-reminders-now-possible-thanks-to-the-backend))
- [x] Password reset by email (`/auth/password/forgot|reset`) using an email provider (Resend)
- [x] "Soft limit" warning for more than 3 new habits
- [x] Accessibility pass (keyboard, screen reader labels, contrast)
- [ ] Performance: Today < 1s from cache; API p95 < 200 ms for common endpoints
- [ ] Production hardening: confirm database backups (and test a restore once), error-tracking alerts, uptime check, dependency scanning
- [x] Install instructions (Android, iPhone, desktop) in the README

**Notes from Phase 6, accessibility pass**
- **Automated checks in the unit suite.** `app/accessibility.test.tsx` renders every main screen (signed out and signed in, plus a habit page) and runs axe-core on it (`test/axe.ts`): labels, roles, names, ARIA, headings, duplicate ids. All pass. jsdom has no CSS, so two rules are off there: `color-contrast`, and `landmark-unique` (the sidebar and the tab bar are both "Main" in the DOM; CSS shows only one).
- **Contrast is checked on the design tokens** (`styles/contrast.test.ts`, WCAG AA 4.5:1 for text, 3:1 for icons and rings) in both themes, for every text/background pair the app uses. It found one real issue: the swipe-reveal label on a Today card used the habit colour on its own tint (about 4.0:1 in light mode). It now uses `ink`.
- **ESLint `jsx-a11y`** (recommended rules) runs on the web app. `no-autofocus` is off on purpose: autofocus is only used to move focus into a sheet or dialog that just opened.
- **Not covered by a tool:** a manual screen reader pass (VoiceOver / TalkBack) and a keyboard walk-through on a real device. Do them before v1.0 is announced.

**Notes from Phase 6, part 2 (push reminders and password reset)**
- **Password reset.** `POST /auth/password/forgot` always answers `204` and sends the email in the background, so neither the response nor its timing says whether an address has an account. The token is 256 random bits; only its SHA-256 is stored (`password_reset_tokens`). A new request replaces the old link, an account gets at most one email a minute, a link works once and for 60 minutes, and using it **signs out every device** (one transaction: spend the token, set the password, revoke the sessions). A weak new password is refused *before* the link is spent. The web app handles `/forgot-password` and `/reset-password?token=`; the latter opens even on a device that is still logged in, and logs that device out afterwards.
- **Email goes through a `Mailer` class** (`common/mail/`): `ResendMailer` (plain `fetch`, no SDK) when `RESEND_API_KEY` is set, otherwise `LogMailer`, which prints the link in development and, in production, only says that nothing was sent. Another provider is one new class. The e2e suite points the real Resend client at a fake server (`e2e/support/fake-mail-server.mjs`, `RESEND_API_URL`), so the link in a test is the one a person would get.
- **Reminder rules are shared and pure** (`dueReminders()` in `@habit/shared`, with tests): a habit's reminder is due at its intention time in the user's time zone if the habit is active, due today and has no check-in yet (done, minimum, skipped *and* missed all count as handled), and at most 30 minutes late. The review reminder is 18:00 on the review day, up to 3 hours late, unless a review was completed in the last 6 days. The worker only loads data and sends.
- **Once-only sending.** `reminders_sent (user_id, key)` is claimed *before* sending, so a crash can lose a reminder but never send it twice, and two workers can't both send it. A push service answering 404/410 deletes that subscription; a temporary failure isn't retried (a late reminder is worse than none). A device whose session was signed out is skipped.
- **Worker = pg-boss only (deviation).** The plan said "pg-boss + `@nestjs/schedule`". pg-boss alone does both: its schedule creates one job a minute in the database, and a single worker takes it, which is also what keeps several instances from double-running. `@nestjs/schedule` would only have added an in-process timer that every instance runs. `worker.ts` runs it as its own process; **`RUN_WORKER=true`** runs it inside the API instead, for hosts with no worker service (the `render.yaml` default, because Render's free tier has none). pg-boss needs a **direct** database connection (advisory locks, `LISTEN`): with Neon, `DIRECT_DATABASE_URL`, not the `-pooler` host. A free Render web service that sleeps sends nothing while asleep.
- **Without VAPID keys, reminders are simply off:** the worker doesn't start (no pg-boss schema is created), `GET /push/config` says `enabled: false`, and Settings → Reminders says so instead of showing a switch.
- **Web.** Settings → Reminders (one switch per device). Permission is asked only when the switch is flipped. The service worker gets `public/push-sw.js` through Workbox's `importScripts`: it shows the notification and, on tap, focuses or opens the app at the reminder's path (same-origin only). If saving the subscription to the server fails, the browser's subscription is removed again so the switch never claims "on" without reminders arriving. Logging out drops the browser's subscription; an existing one is re-saved when the screen opens, so it follows the account signed in now. On iPhone it works only after "Add to Home Screen" (iOS 16.4+), and the screen says so.
- **A bug the type checker missed:** `web-push` is CommonJS, so `import webpush from 'web-push'` compiles but crashes under Node's ESM loader ("does not provide an export named 'default'"). Use named imports; `pnpm build` then running `dist/` is what caught it.
- **Not in this part** (still open in Phase 6): the accessibility pass, performance budgets, production hardening. Actually receiving a push on a real phone needs a deployed API with VAPID keys over HTTPS and can't be run in CI.

**Notes from Phase 6, part 1 (web-only items)**
- **Onboarding reuses the Designer.** Flow A's steps 3 to 5 (first identity, first habit, land on Today) are exactly the Designer's flow, so there is no separate wizard: Today sends an account whose `onboardingDone` is `false` and that has no habit at all to `/habits/new?welcome=1` (a welcome note on the first step), and sets `onboardingDone` at once through the outbox. It is therefore offered once; leaving the Designer lands on Habits, and Today shows its empty state with a "Design a habit" button. Accounts that already have habits are never redirected.
- **Welcome cards** (`/welcome`, `features/auth/WelcomePage.tsx`) are shown only on a device's first signed-out visit to `/` (flag `habit.welcomeSeen` in localStorage, also set by visiting Log in or Sign up), then Sign up. Later signed-out visits go to Log in as before.
- **Soft limit:** `newHabits()` / `exceedsNewHabitLimit()` in `@habit/shared` (`designer/soft-limit.ts`) count active habits whose start date is within the last 14 days (or later). From 3 of them, the Designer's new-habit flow shows a non-blocking warning.
- **Educational copy** lives in `lib/educational-copy.ts` (`PLATEAU_OF_LATENT_POTENTIAL`, `ONE_PERCENT_BETTER`): Today, Habits, the identity page, Review home and the habit page's empty heatmap.
- **e2e:** `signUp()` now leaves the onboarding Designer and opens Today; `onboarding.spec.ts` walks the whole first launch.

## Phase 7 · Extras  `size: M` each, pick in any order
- [x] **Habits Scorecard**: list the daily routine and rate each + / − / = (Ch. 4)
- [x] **Habit Contract**: commitment, consequence, partner, printable / shareable (Ch. 17)
- [x] **Monthly & annual review** (Ch. 20), including an integrity report on values and identity
- [x] **Insights dashboard**: trends, best and worst weekdays, minimum vs full ratio, plan effectiveness
- [x] Habit template library

**From comparing with *The Atomic Habits Workbook*** (James Clear, 2025). Suggested order: the first item's Designer prefill is reused by the second.
- [x] **Scorecard → Designer** `S` (Ch. 5): Scorecard behaviours as habit-stack anchors, and **Design a habit** from a behaviour ([Scorecard SC-5, SC-6](modules/05-scorecard.md), [Designer §10](modules/01-habit-designer.md#10-starting-from-an-awareness-exercise-phase-7))
- [x] **Environment audit** `M` (Ch. 6, 7, 9): places, screens and people, the cues in each (helps / hurts), one change per cue, and **Design a habit** from a cue ([Module 9](modules/09-environment-audit.md))
- [x] **How it felt, in the weekly review** `S` (Ch. 19; the workbook's "role of fun"): A chore · OK · Enjoyable for each habit, and a Goldilocks rule that suggests making a steady habit more attractive when it keeps feeling like a chore ([Weekly Review §10](modules/04-weekly-review.md#10-how-it-felt-phase-7), [Data Model §5.8](03-data-model.md#58-goldilocks-suggestion-used-by-the-weekly-review))
- [x] **Time of day in Insights** `S`: consistency by morning, afternoon and evening, a first step towards the workbook's Time and Energy Audit ([Insights IN-7](modules/07-insights.md))
- [ ] **Adapt habits to life changes** `M` (the workbook's plans for an ever-changing life): a monthly review gains a "What changed?" step and a decision for each active habit, applied when the review is completed ([Module 8 §5](modules/08-periodic-review.md#5-planned-adapting-habits-to-life-changes-phase-7))

**Notes from Phase 7, part 1 (template library and Habits Scorecard)**
- **Template library.** 11 complete designs in `@habit/shared` (`designer/template-library.ts`), shown in a sheet from the Designer's Basics step. Pure data plus a test that every template is a valid habit; no API change. The existing suggestion chips stay.
- **Scorecard.** `scorecard_items` table, `/scorecard` endpoints (idempotent PUT, PATCH, DELETE; 60 items at most), the screen at `/habits/scorecard` linked from Habits ([module spec](modules/05-scorecard.md)). It is deliberately **online only** (no outbox) and **not in the export file**: it's an occasional awareness exercise, not tracking data. Both are easy to add later if wanted.
- Phase 7 part 3 and part 4 are below.

**Notes from Phase 7, part 2 (Habit Contract)**
- `habit_contracts` table (one row per habit, keyed by `habit_id`), `/contracts` and `/habits/:habitId/contract` endpoints (idempotent PUT, GET, DELETE), and the screen at `/habits/:id/contract`, opened from a card on the habit's **Design** tab ([module spec](modules/06-contract.md)).
- Like the scorecard it is **online only** and **not in the export file**. Printing uses a print stylesheet that shows only the contract; sharing uses the system share sheet, or copies plain text where there is none.

**Notes from Phase 7, part 3 (Insights dashboard)**
- No new table: `GET /insights?days=30|90|180|365` computes everything from check-ins, slip-ups and plans with `buildInsights()` in `@habit/shared` (the same `trackingPeriods()` as the Tracker). The screen is `/habits/insights`, linked from Habits ([module spec](modules/07-insights.md)). Online only.
- Weekday figures use only habits scheduled on a given day; a "times per week" habit feeds the trend and totals, not the weekdays. The best and worst day appear only once each weekday has at least 4 settled days and they differ.

**Notes from Phase 7, part 4 (Monthly & annual review)**
- `periodic_reviews` table (`UNIQUE(user_id, kind, period)`, `kind` monthly or annual, `period` `2026-11` or `2026`), `/periodic-reviews` endpoints, and the screen at `/review/periodic`, linked from the Review tab ([module spec](modules/08-periodic-review.md)).
- The stats are `buildPeriodStats()` in `@habit/shared`, which runs `buildInsights()` over the whole month or year, so every number agrees with the Tracker, the weekly review and Insights. A draft shows live stats; `complete` freezes them with the reflection.
- Like the other Phase 7 extras it is **online only**, has no `version` (a later save wins; a completed review is immutable, 409) and is **not in the export file**.
- **Integrity report.** Per active identity: votes, the rate of its linked habits and an alignment (strong ≥ 80 %, mixed ≥ 50 %, weak, or untested). In an annual review you also answer "did I live as…?" per identity and write up to 7 core values.

**Notes from Phase 7, part 5 (Environment audit)**
- `environment_spaces` and `environment_cues` tables (migration `…_environment_audit`, all `ON DELETE CASCADE`, `CHECK`s on `kind`, `effect`, blank text and "a done date needs a change"), the `/environment` endpoints ([API §2.14](06-api-and-sync.md#214-environment-audit-phase-7)) and the screen at `/habits/environment`, linked from Habits ([module spec](modules/09-environment-audit.md)).
- Like the Scorecard it is **online only**, has no `version` (the last write wins) and is **not in the export file**.
- **One deviation from the spec's proposal:** a single `PUT /environment/spaces/order` reorders spaces (as `PUT /habits/order` does), so Move up / Move down is one atomic call instead of two PATCHes.
- **Design a habit from a cue** reuses the Designer prefill from the Scorecard: a cue that hurts opens break mode with its change (or the cue itself) as "Hide the cue"; a cue that helps opens build mode with the cue as the visible cue. `designLinkForCue()` is tested to round-trip through `parseDesignerPrefill()`.
- The clearing rule (no change, no done date) is one shared function, `withCueChanges()`, used by the API and by the web tests' fake API.

**Notes from Phase 7, part 6 (how it felt, time of day)**
- **How it felt (WR-11).** `decisions[].enjoyment` is one more optional field on a weekly review decision (`EnjoymentSchema` in `@habit/shared`), so no migration: it goes through the existing review draft (outbox), and `ReviewDecisionSchema` reads a decision saved without it as `null`. `goldilocksSuggestion()` takes the two weeks' answers as a fourth argument. The API preview reads this week's saved draft and last week's *completed* review; the web app computes the same thing on the device.
- **The suggestion follows the answers, the decision doesn't.** Tapping "A chore" can turn the suggestion into *Redesign → Attractive* while the card is open, and the card then offers it with a **Use suggestion** button rather than changing a decision the person may have made. Every place that rebuilds a decision goes through `defaultDecisionInput(habit, decision, { note, lawToFix, enjoyment })`, so none can drop the answer.
- **Time of day (IN-7).** `buildInsights()` gains `dayParts`, `bestDayPart` and `worstDayPart`, placing each build habit by its planned time with `dayPartOf()`. No new endpoint or migration: `GET /insights` already returns what `buildInsights()` builds. The new fields have schema defaults, because monthly and annual reviews store a frozen copy of the insights and are read back through the same schema. Best and worst compare only the parts with 4 or more settled periods (the same rule as the weekdays), so the spec's "each part" became "each part that can be compared".
- **How it felt, two things the spec didn't say:** the answer can be cleared again (radio chips can't be unticked, so a **Clear answer** button), and a previous-week *draft* is ignored.

**Notes on the workbook items (planned, December 2026)**
- **Where they came from.** The app was compared with *The Atomic Habits Workbook* (Penguin, December 2025), using its publisher's description and table of contents (not its pages). Its Scorecard, tracking and stacking templates and Habit Contract were already covered, and part 4 above covers its reviews. Its environment prompts and Environment Tracker, Time and Energy Audit, plans for adapting habits as life changes, and material on fun led to the items above. See [Product Vision §3.1](01-product-vision.md#31-compared-with-the-atomic-habits-workbook).
- **The new module follows Phase 7's pattern.** The Environment audit (now built, see part 5 above) is online only (`useMutation`, no outbox) and not in the export file, and every id route gets a user-isolation test.
- **Changes to built modules stay inside them.** "How it felt" is one more optional field on a weekly review decision, so it syncs through the existing review draft (outbox). Life changes and decisions go into a periodic review's JSONB `reflection`, and `complete` applies the decisions in the transaction that already freezes the review. The Scorecard anchors only read the cached scorecard, and the Designer prefill is query parameters on `/habits/new`. None of them needs a database migration: the new fields are optional, so only the shared Zod schemas change and older reviews stay valid.

## Phase 8 · Optional future
- [x] **Offline everywhere** (December 2026): the Phase 7 screens work offline too (Scorecard, Habit Contract and Environment audit through the outbox; Insights and a monthly or annual review's stats computed on the device; review drafts queued), and the browser is asked to keep the app's data on the device. Only signing in, completing a review, import / export and the account settings still need a connection
- [ ] **Real-time updates** with Server-Sent Events (other open devices update instantly)
- [x] **Full offline-first sync** (December 2026): `GET /sync/pull?cursor=` returns what changed and what was deleted since the last pull; the device keeps a copy of everything, every screen is filled from it, and the cache never expires. Writes stay in the outbox (a batched `/sync/push` wasn't needed)
- [ ] Google sign-in
- [ ] Native apps (Capacitor or React Native) using the same API
- [ ] AI coach: suggests designs, if-then plans and review insights from your data

**Notes from Offline everywhere**
- **The rule for each screen follows the module that already worked offline.** Changes go through the outbox (13 new operations, [API & Sync §5](06-api-and-sync.md#5-sync--offline-behaviour)), and numbers are computed on the device with the same shared functions as the API, as the weekly review's scoreboard already was. Each operation's optimistic update is idempotent (`operations.test.ts` applies each twice).
- **Deletes stay idempotent without a soft delete.** Scorecard items, contracts, spaces and cues answer a repeated `DELETE` with `404`; the operations count that as done (`deleteIfPresent()`), so the API didn't change.
- **Insights:** `buildWindowInsights()` (shared) reads only the rows from the window's first day on, exactly as the API reads them, so a week that straddles that day counts the same on both. `InsightsService` uses it too. `GET /insights` stays, unused by the web app.
- **Monthly and annual reviews:** `GET /periodic-reviews` now lists each saved review whole (reflection, and the frozen stats of a completed one), so the device keeps them all like the weekly reviews. `periodicReviewOf()` and `periodStatsToShow()` (shared) build one review the same way on the API and the device. Completing stays online only, as for the weekly review.
- **The screens that now queue changes show the sync status** (`ScreenHeader sync`), so "Offline · 3 changes waiting" and a change that couldn't be saved are visible there.
- **Persistent storage:** once signed in, `keepDataOnDevice()` calls `navigator.storage.persist()`. Chrome, Edge and Safari decide without asking; Firefox may ask the person.
- **Still online only:** signing up, logging in and resetting a password; completing a review; import and export; account settings. A screen also needs to have loaded its data once while online. A long time offline is Phase 8's full sync *(done: see below)*.

**Notes from Full offline-first sync**
- **Shared:** `SyncPullResponseSchema`, `syncKeys` (each collection's natural key: what a deletion names and what records merge by, e.g. `habitId:date` for a check-in, so two devices' check-ins for one day are one record), and `applySyncPull()`, the pure merge (idempotent, tested).
- **Deletions are recorded by triggers** (migration `sync_tombstones`): `AFTER DELETE` on the 11 synced tables writes a tombstone with the sync key, and `AFTER INSERT` of the same key removes it. No existing endpoint changed, and cascades and imports are covered. Kept 180 days; an older cursor gets everything again.
- **The cursor overlaps by 60 s** so a change committed during a pull (or stamped by a server with a slow clock) isn't missed; merging by key makes repeats harmless. Reads are one `REPEATABLE READ` transaction.
- **Web:** `SyncClient` (`api/sync/pull.ts`) keeps the server's copy under `['sync']`, separate from what the screens show, so a change the server refused can't linger, and unsent changes are re-applied on top after every pull. One driver query (mounted by `AuthProvider` while signed in) pulls on start, focus, reconnect and every 60 s; the collection queries never fetch on their own, and when invalidated they ask for a pull. Pulls never overlap, and one asked for during another gets a fresh pull afterwards.
- **The persisted cache no longer expires** (it did after 30 days). A device offline longer than the 30-day session still opens with everything and keeps queuing; it asks to log in once online.
- **Tests:** the fake API in web tests builds `GET /sync/pull` from its list routes (always `full`), so existing tests and their overrides keep working; `pull.test.ts` covers deltas, coalescing and unsent changes; the e2e test adds a behaviour on a laptop, sees it reach the phone's saved copy, opens it offline on a screen the phone never opened, then syncs a removal.

---

## Working agreement for every phase
1. Read the phase's specs first, then follow the order above (shared → database → API → UI → e2e).
2. Keep the app working and deployable at the end of every phase. Hide unfinished screens behind a flag if needed.
3. Every new endpoint ships with integration tests, including a **user-isolation test**.
4. CI green + acceptance criteria checked off = phase done.
5. Update the docs (including the OpenAPI spec) if the implementation differs from the plan.
