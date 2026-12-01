# 01 · Product Vision & Principles

## 1. Problem

Most habit trackers are checklists: you add a habit and tick a box. *Atomic Habits* argues that habits stick because of **design** (identity, cues, environment, friction, reward), not willpower, and because of how you **respond to failure**. A checklist leaves out both.

## 2. Vision

> A personal "habit system" that helps me **design** habits on purpose, **show up** every day (even in a small way), **recover fast** when I slip, and **improve the system** every week.

### Primary user
Me first, using **one account on both my phone and my laptop, always in sync**. The system is built for **many users**, each with private data, so it can be shared with others or scaled later without a rewrite. There are no social or team features in v1.

### Success criteria (how we know it works)
| Signal | Target |
|--------|--------|
| Habits designed with all Four Laws filled in | 100% of active habits |
| Daily check-in takes | < 10 seconds |
| Recovery rate (a miss followed by a completion on the next due day) | > 80% |
| Weekly reviews completed | ≥ 3 of every 4 weeks |
| Time to complete a weekly review | ≤ 10 minutes |
| A check-in on one device shows on the other | within seconds of opening it (≤ 60 s while both are open) |

## 3. Core principles from the book → app features

| Book idea | Chapter | What the app does |
|-----------|---------|-------------------|
| **1% better every day** / Plateau of Latent Potential | 1 | Show long-term consistency trends rather than daily perfection. Explain the plateau in the empty states and on low-motivation days |
| **Systems over goals** | 1 | A goal is optional context. The *habit* (the system) is the main object |
| **Identity-based habits**: "every action is a vote for the person you want to become" | 2 | Every habit links to an **Identity statement**. Each completion counts as an **identity vote** |
| **Habit loop**: Cue → Craving → Response → Reward | 3 | The Designer is organised around the loop, with one Law per step |
| **Habits Scorecard** | 4 | Optional awareness exercise: list current daily habits and rate them + / − / = *(later phase)*. Its good behaviours become anchors for habit stacking (ch. 5), and a bad one can start a break habit *(planned)* |
| **Law 1, Make it obvious**: implementation intentions, habit stacking, environment design | 5–7 | Designer fields: *"I will [behavior] at [time] in [location]"*, *"After [current habit], I will [new habit]"*, and an environment cue |
| **Environment design** and **culture**: environment often matters more than motivation; join a group where your habit is normal | 6, 7, 9 | Besides each habit's cue, an **Environment audit** lists your places, screens and people, the cues in each, whether they help or hurt, and one change for each *(planned)* |
| **Law 2, Make it attractive**: temptation bundling, culture, reframing, motivation ritual | 8–10 | Designer fields: temptation bundle, the "I *get* to…" reframe, a motivation ritual |
| **Law 3, Make it easy**: reduce friction, the **Two-Minute Rule**, repetitions over time, commitment devices | 11–14 | Every habit has a required **2-minute version**, logged as a **"minimum"** check-in that keeps the chain alive. Designer also has friction reducers and a commitment device |
| **Law 4, Make it satisfying**: immediate reward, habit tracking, **never miss twice**, accountability and the habit contract | 15–17 | One-tap tracking with immediate visual feedback, a "never miss twice" alert and recovery flow, and an optional habit contract and accountability partner *(contract in a later phase)* |
| **Inversion for bad habits**: make it invisible, unattractive, difficult, unsatisfying | 7, 10, 14, 17 | Designer supports **"break" habits** with inverted prompts |
| **Goldilocks Rule**: work just beyond your current ability. Boredom, not failure, is the greatest threat | 19 | The weekly review suggests **level up / keep / scale down** from the week's completion rate. *(Planned:)* it also asks how each habit felt, and suggests making a steady habit more attractive when it keeps feeling like a chore |
| **Reflection & review**: annual review, integrity report | 20 | **Weekly Review** module (shorter loop), plus a **monthly and annual review** with an integrity report. *(Planned:)* the monthly review also adapts several habits when life changes |
| **Goodhart's Law**: don't let the measure replace the goal | 16 | Streaks are shown, but the headline metrics are **consistency %** and **recovery rate**, so one bad day doesn't feel like "starting over" |

> Note: The book recommends an annual review. A **weekly** cadence is this app's adaptation, because faster feedback suits habits that are still forming.

### 3.1 Compared with *The Atomic Habits Workbook*
James Clear's official workbook (Penguin, December 2025) turns the book into exercises. Compared with this app in December 2026:

- **Already covered:** the Habits Scorecard, habit tracking, habit stacking, the Habit Contract, and the monthly and annual reviews with the integrity report.
- **Led to planned items** (Phase 7 in the [Roadmap](05-roadmap.md)): prompts on the physical and social environment and its Environment Tracker → the [Environment audit](modules/09-environment-audit.md). Its Time and Energy Audit → time of day in [Insights](modules/07-insights.md) (IN-7). Plans for adapting habits as life changes → a "What changed?" step in the [monthly review](modules/08-periodic-review.md#5-planned-adapting-habits-to-life-changes-phase-7). The role of fun → "how it felt" in the [weekly review](modules/04-weekly-review.md#10-planned-how-it-felt-phase-7).

The comparison used the publisher's description and the workbook's table of contents, not its pages, so these designs are this app's own.

## 4. Scope

### In scope (v1)
0. **Accounts & sync**: sign up and log in, the same data on every device, offline check-ins that sync when back online, a devices list with remote sign-out

**The four core modules**
1. **Habit Designer**: identities, and build or break habits designed with the Four Laws
2. **Tracker**: Today view, check-ins (done / minimum / skip), streaks, calendar heatmap, never-miss-twice
3. **Slip-up Planner**: if-then obstacle plans, slip-up log, recovery prompts
4. **Weekly Review**: guided reflection with auto-generated stats and decisions for each habit

### Later (v1.x)
- Reminders and push notifications (sent by the backend)
- Password reset by email, Google sign-in
- Real-time updates (instant refresh on other open devices)
- Habits Scorecard (awareness exercise)
- Habit Contract and accountability partner export
- Monthly and annual review
- Insights dashboard (trends and correlations)
- Environment audit, and "how it felt" in the weekly review
- Data export and import (JSON) for portability *(a basic version ships early, see the Roadmap)*

### Out of scope (for now)
- Social feeds, leaderboards, shared or group habits
- Native app-store apps *(the same API can serve them later)*
- AI coaching *(possible future phase)*

## 5. Non-functional requirements

| Area | Requirement |
|------|-------------|
| **Architecture** | **Separate frontend and backend**: a React PWA talks to a REST API backed by PostgreSQL ([Architecture](02-architecture.md)) |
| **Platform** | Installable on the phone (PWA) and works in any laptop browser |
| **Sync** | One account and the same data on every device. The server is the source of truth ([API & Sync](06-api-and-sync.md#5-sync--offline-behaviour)) |
| **Offline** | Viewing and check-ins work offline. Queued changes sync automatically when back online |
| **Scalability** | Stateless API that scales horizontally. Every table is indexed by user. API versioned (`/api/v1`) |
| **Security & privacy** | HTTPS only, hashed passwords, per-device sessions that can be revoked, strict per-user data isolation. No analytics or ad trackers |
| **Speed** | Today view renders in < 1s from cache. A check-in is 1 tap and updates the screen instantly |
| **Data safety** | Managed database backups (point-in-time recovery), plus JSON export and import and account deletion |
| **Accessibility** | Keyboard navigable, readable contrast, colour is never the only signal |
| **Dates** | All day-level data uses the user's **local calendar date**, so travel and time zones never "move" a check-in to the wrong day |
| **Quality** | Domain logic (streaks, schedules, stats) has unit tests. Every API endpoint has integration tests. Key flows, including a two-device sync test, have end-to-end tests |

## 6. Guiding product rules

1. **Never shame, always redirect.** A miss shows a recovery step, never a red failure screen.
2. **The 2-minute version always counts.** Showing up beats intensity.
3. **Design before tracking.** A habit can't be saved without at least an implementation intention and a 2-minute version.
4. **Reflection drives change.** Every weekly review ends with a concrete decision for each habit.
5. **Small and fast.** If a screen needs more than a few seconds a day, simplify it.
