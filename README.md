# Habit Tracker — built on *Atomic Habits*

A personal app for **designing habits, tracking them, planning for slip-ups and reviewing progress every week**, built on the ideas in James Clear's *Atomic Habits*. One account works on your **phone and laptop, always in sync**.

> "You do not rise to the level of your goals. You fall to the level of your systems."
> This app is meant to be that system.

## Status

📐 **Planning.** No code yet. The documents below describe what to build and the order to build it in.
We implement it **one phase at a time** (see the [Roadmap](docs/05-roadmap.md)).

## Architecture at a glance

```
 📱 Phone (installed PWA)   💻 Laptop (browser)
            └──────────┬──────────┘
                       ▼  HTTPS · REST /api/v1
              API (Node.js + Fastify)   ← separate backend, stateless, scales horizontally
                       ▼
                  PostgreSQL            ← single source of truth, synced to every device
```

- **Frontend:** `apps/web` (React + TypeScript PWA)
- **Backend:** `apps/api` (Fastify + Prisma + PostgreSQL)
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

## How to use this plan

Each phase in the roadmap is sized to fit **one working session or pull request**. To start one, say:

> "Implement **Phase 0** from `docs/05-roadmap.md`."

Before you start a phase, read its specs and tick off the checklist in the roadmap as you go.
