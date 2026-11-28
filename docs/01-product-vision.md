# 01 · Product Vision & Principles

## 1. Problem

Most habit trackers are checklists: you add a habit and tick a box. *Atomic Habits* argues that habits stick because of **design** (identity, cues, environment, friction, reward), not willpower, and because of how you **respond to failure**. A checklist leaves out both.

## 2. Vision

> A personal "habit system" that helps me **design** habits on purpose, **show up** every day (even in a small way), **recover fast** when I slip, and **improve the system** every week.

### Primary user
One person (me), using the app on a phone and on a laptop. There is no social or team use in v1.

### Success criteria (how we know it works)
| Signal | Target |
|--------|--------|
| Habits designed with all Four Laws filled in | 100% of active habits |
| Daily check-in takes | < 10 seconds |
| Recovery rate (a miss followed by a completion on the next due day) | > 80% |
| Weekly reviews completed | ≥ 3 of every 4 weeks |
| Time to complete a weekly review | ≤ 10 minutes |

## 3. Core principles from the book → app features

| Book idea | Chapter | What the app does |
|-----------|---------|-------------------|
| **1% better every day** / Plateau of Latent Potential | 1 | Show long-term consistency trends rather than daily perfection. Explain the plateau in the empty states and on low-motivation days |
| **Systems over goals** | 1 | A goal is optional context. The *habit* (the system) is the main object |
| **Identity-based habits**: "every action is a vote for the person you want to become" | 2 | Every habit links to an **Identity statement**. Each completion counts as an **identity vote** |
| **Habit loop**: Cue → Craving → Response → Reward | 3 | The Designer is organised around the loop, with one Law per step |
| **Habits Scorecard** | 4 | Optional awareness exercise: list current daily habits and rate them + / − / = *(later phase)* |
| **Law 1, Make it obvious**: implementation intentions, habit stacking, environment design | 5–7 | Designer fields: *"I will [behavior] at [time] in [location]"*, *"After [current habit], I will [new habit]"*, and an environment cue |
| **Law 2, Make it attractive**: temptation bundling, culture, reframing, motivation ritual | 8–10 | Designer fields: temptation bundle, the "I *get* to…" reframe, a motivation ritual |
| **Law 3, Make it easy**: reduce friction, the **Two-Minute Rule**, repetitions over time, commitment devices | 11–14 | Every habit has a required **2-minute version**, logged as a **"minimum"** check-in that keeps the chain alive. Designer also has friction reducers and a commitment device |
| **Law 4, Make it satisfying**: immediate reward, habit tracking, **never miss twice**, accountability and the habit contract | 15–17 | One-tap tracking with immediate visual feedback, a "never miss twice" alert and recovery flow, and an optional habit contract and accountability partner *(contract in a later phase)* |
| **Inversion for bad habits**: make it invisible, unattractive, difficult, unsatisfying | 7, 10, 14, 17 | Designer supports **"break" habits** with inverted prompts |
| **Goldilocks Rule**: work just beyond your current ability | 19 | The weekly review suggests **level up / keep / scale down** from the week's completion rate |
| **Reflection & review**: annual review, integrity report | 20 | **Weekly Review** module (shorter loop). Monthly and annual reviews come later |
| **Goodhart's Law**: don't let the measure replace the goal | 16 | Streaks are shown, but the headline metrics are **consistency %** and **recovery rate**, so one bad day doesn't feel like "starting over" |

> Note: The book recommends an annual review. A **weekly** cadence is this app's adaptation, because faster feedback suits habits that are still forming.

## 4. Scope

### In scope (v1, the four core modules)
1. **Habit Designer**: identities, and build or break habits designed with the Four Laws
2. **Tracker**: Today view, check-ins (done / minimum / skip), streaks, calendar heatmap, never-miss-twice
3. **Slip-up Planner**: if-then obstacle plans, slip-up log, recovery prompts
4. **Weekly Review**: guided reflection with auto-generated stats and decisions for each habit

### Later (v1.x)
- Reminders and notifications
- Habits Scorecard (awareness exercise)
- Habit Contract and accountability partner export
- Monthly and annual review
- Insights dashboard (trends and correlations)
- Data export and import (JSON) for backup *(a basic version ships early, see the Roadmap)*

### Out of scope (for now)
- Multi-user, social feeds, leaderboards
- Cloud accounts and sync *(possible future phase, and the architecture leaves room for it)*
- AI coaching *(possible future phase)*

## 5. Non-functional requirements

| Area | Requirement |
|------|-------------|
| **Platform** | Works on mobile and desktop browsers, and can be installed as an app (PWA) |
| **Offline** | Fully usable offline. All data is stored on the device |
| **Privacy** | No data leaves the device in v1. No analytics or trackers |
| **Speed** | Today view loads in < 1s. A check-in is 1 tap |
| **Data safety** | JSON export and import so data can be backed up and restored |
| **Accessibility** | Keyboard navigable, readable contrast, colour is never the only signal |
| **Dates** | All day-level data uses the user's **local calendar date**, so travel and time zones never "move" a check-in to the wrong day |
| **Quality** | Domain logic (streaks, schedules, stats) has unit tests. Key flows have end-to-end tests |

## 6. Guiding product rules

1. **Never shame, always redirect.** A miss shows a recovery step, never a red failure screen.
2. **The 2-minute version always counts.** Showing up beats intensity.
3. **Design before tracking.** A habit can't be saved without at least an implementation intention and a 2-minute version.
4. **Reflection drives change.** Every weekly review ends with a concrete decision for each habit.
5. **Small and fast.** If a screen needs more than a few seconds a day, simplify it.
