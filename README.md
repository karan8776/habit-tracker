# Habit Tracker — built on *Atomic Habits*

A personal app for **designing habits, tracking them, planning for slip-ups and reviewing progress every week**, built on the ideas in James Clear's *Atomic Habits*.

> "You do not rise to the level of your goals. You fall to the level of your systems."
> This app is meant to be that system.

## Status

📐 **Planning.** No code yet. The documents below describe what to build and the order to build it in.
We implement it **one phase at a time** (see the [Roadmap](docs/05-roadmap.md)).

## The four core modules

| # | Module | What it does | Spec |
|---|--------|--------------|------|
| 1 | **Habit Designer** | Turns a goal into an identity and designs each habit with the Four Laws (Obvious, Attractive, Easy, Satisfying) | [habit-designer.md](docs/modules/01-habit-designer.md) |
| 2 | **Tracker** | Daily check-ins, the 2-minute minimum, streaks, a calendar heatmap and "never miss twice" | [tracker.md](docs/modules/02-tracker.md) |
| 3 | **Slip-up Planner** | If-then plans made ahead of time, a slip-up log and guided recovery | [slip-up-planner.md](docs/modules/03-slip-up-planner.md) |
| 4 | **Weekly Review** | A guided 10-minute weekly reflection with stats, patterns and changes for next week | [weekly-review.md](docs/modules/04-weekly-review.md) |

## Documents (read in this order)

1. [Product Vision & Principles](docs/01-product-vision.md): why the app exists, how each book idea becomes a feature, and what is in and out of scope
2. [Architecture](docs/02-architecture.md): tech stack, folder structure, storage, testing and CI
3. [Data Model](docs/03-data-model.md): entities, TypeScript types and the rules for derived metrics (streaks, "never miss twice")
4. [UX & Navigation](docs/04-ux-and-navigation.md): screens, navigation and key flows
5. Module specs: [1 Designer](docs/modules/01-habit-designer.md) · [2 Tracker](docs/modules/02-tracker.md) · [3 Slip-ups](docs/modules/03-slip-up-planner.md) · [4 Weekly Review](docs/modules/04-weekly-review.md)
6. [Roadmap](docs/05-roadmap.md): the phase-by-phase implementation plan with checklists and acceptance criteria

## How to use this plan

Each phase in the roadmap is sized to fit **one working session or pull request**. To start one, say:

> "Implement **Phase 1** from `docs/05-roadmap.md`."

Before you start a phase, read its module spec and tick off the checklist in the roadmap as you go.
