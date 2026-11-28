# 02 · Architecture

## 1. Decision summary (ADR-001: Platform & stack)

**Status:** Proposed. Confirm before Phase 0.

**Decision:** Build a **local-first Progressive Web App (PWA)** with **React + TypeScript + Vite**, storing data in **IndexedDB through Dexie.js**. There is no backend in v1.

**Why**
- One codebase runs on phone and laptop and can be installed from the browser. No app store is needed.
- Local-first means it works offline, stays private and has no server to pay for or maintain.
- A repository layer keeps storage behind interfaces, so cloud sync can be added later without rewriting features.

**Alternatives considered**
| Option | Pros | Cons | Verdict |
|--------|------|------|---------|
| **React PWA + IndexedDB** *(chosen)* | Cross-platform, offline, free hosting, fast to iterate | Background reminders are limited on the web (see §7) | ✅ Best fit for v1 |
| React Native / Expo | Native notifications, app-store presence | Heavier setup and build pipeline, slower iteration | Revisit if reminders become critical |
| Next.js + database + auth | Sync across devices from day 1 | Server, auth and hosting costs, more moving parts | Overkill for one user in v1 |
| Notion or spreadsheet template | No code | No custom logic (never-miss-twice, guided review) | Doesn't meet the goals |

**Consequences**
- We must offer **JSON export and import** early so data isn't trapped in one browser.
- If reliable push reminders are needed later, add **Capacitor** (wraps the same web app as a native app) or a small push server (see §7).

## 2. Tech stack

| Concern | Choice | Notes |
|---------|--------|-------|
| Language | TypeScript (strict) | |
| UI framework | React 18 | Function components and hooks |
| Build tool | Vite | Fast dev server, simple config |
| Styling | Tailwind CSS | Utility classes and a small set of shared components |
| Routing | React Router | |
| Storage | Dexie.js (IndexedDB) | `useLiveQuery` makes the UI update automatically when data changes |
| Forms & validation | React Hook Form + Zod | Zod schemas are the single source of truth for validation and JSON import |
| Dates | date-fns | All day-level logic uses `LocalDate` strings (`YYYY-MM-DD`) |
| Charts | Small custom SVG components (heatmap, bars) | Avoid heavy chart libraries until needed |
| PWA | vite-plugin-pwa (Workbox) | Offline caching and install prompt |
| IDs | `crypto.randomUUID()` | |
| Unit & component tests | Vitest + React Testing Library + fake-indexeddb | |
| End-to-end tests | Playwright | |
| Lint & format | ESLint + Prettier | |
| CI | GitHub Actions | lint → typecheck → test → build |
| Hosting | GitHub Pages, Netlify or Vercel (static) | |

## 3. Layered design

```
┌───────────────────────────────────────────────┐
│  UI layer  (src/features/*, src/components)   │  React pages and components
├───────────────────────────────────────────────┤
│  Hooks     (src/features/*/hooks)             │  useTodayHabits(), useHabitStats() …
├───────────────────────────────────────────────┤
│  Domain    (src/domain)  ← pure TypeScript    │  types, Zod schemas, schedule rules,
│                                               │  streaks, stats, review suggestions
├───────────────────────────────────────────────┤
│  Data      (src/db)                           │  Dexie schema, migrations, repositories
└───────────────────────────────────────────────┘
```

**Rules**
- `domain/` has **no React and no Dexie imports**. It is pure functions that are easy to unit-test (for example `isDue(habit, date)` and `computeStreak(habit, entries, today)`).
- UI never talks to Dexie directly. It always goes through **repositories** (`habitRepo`, `entryRepo`, …) or hooks.
- Derived values (streaks, rates, never-miss-twice state) are **computed, never stored**, except in weekly-review snapshots, which are frozen on purpose.

## 4. Folder structure

```
habit-tracker/
├─ docs/                      # this plan
├─ public/                    # icons, manifest assets
├─ src/
│  ├─ app/                    # App shell, router, layout, providers, nav
│  ├─ components/             # shared UI: Button, Card, Sheet, Field, EmptyState, Heatmap…
│  ├─ domain/
│  │  ├─ types.ts             # entity types (see 03-data-model.md)
│  │  ├─ schemas.ts           # Zod schemas
│  │  ├─ dates.ts             # LocalDate helpers, week boundaries
│  │  ├─ schedule.ts          # isDue, dueDatesInRange
│  │  ├─ streaks.ts           # current/best streak, never-miss-twice state
│  │  ├─ stats.ts             # consistency %, recovery rate, identity votes
│  │  └─ review.ts            # weekly snapshot, Goldilocks suggestions
│  ├─ db/
│  │  ├─ database.ts          # Dexie class, versions & migrations
│  │  ├─ repositories/        # habitRepo, entryRepo, identityRepo, slipRepo, reviewRepo, settingsRepo
│  │  └─ backup.ts            # JSON export / import (validated by Zod)
│  ├─ features/
│  │  ├─ identity/            # identity CRUD
│  │  ├─ designer/            # Module 1: habit design wizard + habit card
│  │  ├─ tracker/             # Module 2: Today view, habit detail, heatmap
│  │  ├─ slipups/             # Module 3: if-then plans, slip log, recovery
│  │  ├─ review/              # Module 4: weekly review wizard + history
│  │  └─ settings/            # week start day, theme, backup
│  ├─ styles/
│  └─ main.tsx
├─ tests/e2e/                 # Playwright specs
├─ .github/workflows/ci.yml
└─ package.json
```

## 5. Data storage & migrations

- Dexie database name: `habit-tracker`. Each schema change bumps the **Dexie version** and adds an upgrade function in `db/database.ts`.
- Indexes are listed in [03-data-model.md §4](03-data-model.md#4-dexie-schema--indexes).
- Every record has `createdAt` and `updatedAt` (ISO timestamps). This is ready for future sync and conflict resolution.
- Archiving is a soft delete (`status: 'archived'`), so history is never lost by accident.

## 6. Backup (export / import)

- **Export:** one JSON file `{ app: "habit-tracker", schemaVersion, exportedAt, data: { identities, habits, entries, obstaclePlans, slipUps, reviews, settings } }`.
- **Import:** validate with Zod, show a preview (counts), then **replace** or **merge** (merge = upsert by `id`, newest `updatedAt` wins).

## 7. Reminders (known limitation)

Browsers can't reliably schedule local notifications while the app is closed.

| Approach | Reliability | Effort |
|----------|-------------|--------|
| In-app nudges (banner when the app is opened) | Works only when the app is open | Low, part of v1 |
| Web Push via a small server (for example a scheduled serverless function) | Good on Android and desktop, works on iOS for installed PWAs | Medium |
| Capacitor native wrapper + local notifications | Best | Medium, needs a store or sideload build |

Decide in **Phase 5**. Until then, reminders are in-app only, and the habit's implementation intention (time and location) acts as the cue.

## 8. Testing strategy

| Layer | Tool | What to test |
|-------|------|--------------|
| Domain | Vitest | `isDue`, streaks, never-miss-twice, stats, Goldilocks suggestions, week boundaries, DST and month edges. **Aim for ≥ 90% coverage here** |
| Repositories | Vitest + fake-indexeddb | CRUD, unique `[habitId+date]` constraint, migrations, import/export round-trip |
| Components | React Testing Library | Wizard step validation, check-in interactions |
| End-to-end | Playwright | Design a habit → check in → miss → recovery → weekly review |

## 9. Conventions

- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- **Branches:** one branch and one PR per roadmap phase.
- **Definition of done (every phase):** lint, typecheck and tests pass in CI. Acceptance criteria are met. Docs are updated if behaviour changed.
- **Naming:** files `kebab-case.ts`, components `PascalCase.tsx`, hooks `useThing.ts`.
