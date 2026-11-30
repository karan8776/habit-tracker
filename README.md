# Habit Tracker — built on *Atomic Habits*

A personal app for **designing habits, tracking them, planning for slip-ups and reviewing progress every week**, built on the ideas in James Clear's *Atomic Habits*. One account works on your **phone and laptop, always in sync**.

> "You do not rise to the level of your goals. You fall to the level of your systems."
> This app is meant to be that system.

## Status

★ **Phase 3 (Tracker) is complete: the MVP.** Check in on Today with one tap (or log the 2-minute version, a skip with a reason, a slip or a note), get a streak and an identity vote straight away, and see a gentle **never miss twice** nudge after a missed day. Each habit has consistency, recovery rate, streaks and a 12-week heatmap where past days can be edited. Check-ins work offline and sync between devices, and all data can be exported and imported as JSON.
Phase 2 (Habit Designer) added identities and Four Laws habit design; Phase 1 (Accounts & sync) accounts on every device, synced preferences, an offline cache and a persisted queue for offline changes; Phase 0 (Foundation) the monorepo, NestJS API, React PWA shell, database, tests and CI.
Next up: **Phase 4, Slip-up Planner**. We build **one phase at a time** (see the [Roadmap](docs/05-roadmap.md)).

## Install the app on your phone or laptop

Habit Tracker is a PWA: open its web address and install it, no app store needed. It then opens in its own window, works offline and keeps your habits in sync with every other device you are logged in on. (Settings → About also has an **Install the app** card.)

| Device | Steps |
|--------|-------|
| **Android** (Chrome) | Open the app, tap **Install the app** on the card in Settings (or ⋮ → **Install app** / **Add to Home screen**), then **Install**. |
| **iPhone / iPad** (Safari) | Open the app **in Safari** (other iPhone browsers can't install it). Tap **Share** → **Add to Home Screen** → **Add**. |
| **Desktop** (Chrome or Edge) | Click the install icon at the right of the address bar (or ⋮ → **Install Habit Tracker**), then **Install**. |
| **Desktop** (Safari on a Mac) | **File** → **Add to Dock**. |
| **Firefox** | Firefox on desktop can't install web apps: use the site in a tab, or install it with Chrome or Edge. |

The first launch shows three short cards about identity, the Four Laws and never missing twice, then you create an account and design your first habit.

## Getting started

**Requirements:** Node.js 22.22+ (24 recommended, see `.nvmrc`), pnpm 10 (`corepack enable`), Docker (for the local database).

```sh
pnpm install                         # install everything (also generates the Prisma client)
cp apps/api/.env.example apps/api/.env
pnpm db:up                           # start Postgres in Docker (dev + test databases)
pnpm db:migrate                      # apply database migrations
pnpm dev                             # API → http://localhost:3000 · web app → http://localhost:5173
```

Open http://localhost:5173, **create an account**, then go to **Settings**: *System status* should say **API: healthy**.
Log in from a second browser (or a private window) to see settings sync between devices.
The API docs (Swagger) are at http://localhost:3000/api/docs.

| Command | What it does |
|---------|--------------|
| `pnpm lint` · `pnpm typecheck` · `pnpm format` | Code quality |
| `pnpm test` | Unit tests (shared, API, web) |
| `pnpm test:integration` | API tests against the test database |
| `pnpm test:e2e` | Builds everything, then runs browser tests (desktop + mobile) |
| `pnpm build` | Production builds |

Putting it online: see [Deployment](docs/07-deployment.md).

## Architecture at a glance

```
 📱 Phone (installed PWA)   💻 Laptop (browser)
            └──────────┬──────────┘
                       ▼  HTTPS · REST /api/v1
              API (Node.js + NestJS)    ← separate backend, stateless, scales horizontally
                       ▼
                  PostgreSQL            ← single source of truth, synced to every device
```

- **Frontend:** `apps/web` (React + TypeScript PWA)
- **Backend:** `apps/api` (NestJS + Prisma + PostgreSQL)
- **End-to-end tests:** `e2e` (Playwright)
- **Shared:** `packages/shared` (types, validation and habit logic used by both)

## The four core modules

| # | Module | What it does | Spec |
|---|--------|--------------|------|
| 1 | **Habit Designer** | Turns a goal into an identity and designs each habit with the Four Laws (Obvious, Attractive, Easy, Satisfying) | [habit-designer.md](docs/modules/01-habit-designer.md) |
| 2 | **Tracker** | Daily check-ins, the 2-minute minimum, streaks, a calendar heatmap and "never miss twice". Works offline and syncs | [tracker.md](docs/modules/02-tracker.md) |
| 3 | **Slip-up Planner** | If-then plans made ahead of time, a slip-up log and guided recovery | [slip-up-planner.md](docs/modules/03-slip-up-planner.md) |
| 4 | **Weekly Review** | A guided 10-minute weekly reflection with stats, patterns and changes for next week | [weekly-review.md](docs/modules/04-weekly-review.md) |

## Documents (read in this order)

1. [Product Vision & Principles](docs/01-product-vision.md): why the app exists, how each book idea becomes a feature, and what is in and out of scope
2. [Architecture](docs/02-architecture.md): separate frontend and backend, tech stack, monorepo layout, auth, scalability, hosting, testing and CI/CD
3. [Data Model](docs/03-data-model.md): entities, TypeScript types, Postgres tables, and the rules for derived metrics (streaks, "never miss twice")
4. [API & Sync](docs/06-api-and-sync.md): REST endpoints, error format, auth flow, and how multi-device sync and offline check-ins work
5. [UX & Navigation](docs/04-ux-and-navigation.md): screens, navigation, sync status and key flows
6. Module specs: [1 Designer](docs/modules/01-habit-designer.md) · [2 Tracker](docs/modules/02-tracker.md) · [3 Slip-ups](docs/modules/03-slip-up-planner.md) · [4 Weekly Review](docs/modules/04-weekly-review.md)
7. [Roadmap](docs/05-roadmap.md): the phase-by-phase implementation plan with checklists and acceptance criteria
8. [Deployment](docs/07-deployment.md): how to put the database, API and web app online

## How to use this plan

Each phase in the roadmap is sized to fit **one working session or pull request**. To start one, say:

> "Implement **Phase 1** from `docs/05-roadmap.md`."

Before you start a phase, read its specs and tick off the checklist in the roadmap as you go.
