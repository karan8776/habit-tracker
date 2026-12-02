# CLAUDE.md

Guidance for working in this repository (humans welcome too).

## What this is

A habit tracker built on *Atomic Habits*: design habits, track them, plan for slip-ups and review them weekly.
It has a separate frontend and backend and syncs across devices. **Read `docs/` before changing behaviour.**
The plan is built phase by phase from `docs/05-roadmap.md`. Tick its checkboxes as work lands.

| Doc | Use it for |
|-----|------------|
| `docs/01-product-vision.md` | Why features exist (book idea → feature) |
| `docs/02-architecture.md` | Stack, layering, module pattern, auth, scaling |
| `docs/03-data-model.md` | Entities, tables, and the derived-metric rules (streaks, never miss twice) |
| `docs/06-api-and-sync.md` | Endpoints, error format, sync and offline rules |
| `docs/04-ux-and-navigation.md` + `docs/modules/*` | Screens and per-module specs with acceptance criteria |
| `docs/08-mobile-app-experience.md` | Mobile look and feel: design principles, motion, gestures, and the UX-1 … UX-9 stories |
| `docs/07-deployment.md` | Hosting and environment variables |

## Layout

```
apps/api         NestJS 12 REST API (ESM, SWC builds), Prisma 7 + PostgreSQL
apps/web         React 19 PWA (Vite 8, Tailwind 4, React Router 8)
packages/shared  Types, Zod schemas and pure domain logic used by BOTH apps (built with tsc → dist)
e2e              Playwright tests against the built web app + API + database
```

## Commands (run from the repo root)

```sh
pnpm install                 # also runs `prisma generate` for the API
pnpm db:up                   # local Postgres via docker compose (dev + test databases)
pnpm db:migrate              # create/apply a migration after editing apps/api/prisma/schema.prisma
pnpm dev                     # API on :3000, web on :5173 (web proxies /api → API)

pnpm lint                    # ESLint (type-aware) for the whole repo
pnpm typecheck               # tsc in every package
pnpm test                    # unit tests (shared, api, web)
pnpm test:integration        # API tests against the test database (TEST_DATABASE_URL)
pnpm test:e2e                # builds everything, then Playwright (desktop + mobile)
pnpm format                  # Prettier
```

CI (`.github/workflows/ci.yml`) runs: format check → typecheck → lint → unit → integration → build → e2e, plus a Docker image build.

## Conventions

- **Order of work in a phase:** shared types/domain + unit tests → Prisma migration → API module + integration tests → UI → e2e.
- **Shared first.** Request/response schemas and domain rules live in `packages/shared` as Zod schemas and pure functions. The API validates with them (`ZodValidationPipe`), and the web uses the same ones. Never duplicate a rule.
- **API module pattern:** `<name>.module.ts`, `.controller.ts` (HTTP only), `.service.ts` (rules), `.repository.ts` (Prisma, **always scoped by userId**), plus `*.spec.ts` unit tests and `test/*.e2e-spec.ts` API tests. Every endpoint gets a **user-isolation test**.
- **Auth:** every route needs an access token (global `JwtAuthGuard`) unless marked `@Public()`. Get the caller with `@CurrentUser() user: AuthUser` (`{ id, sessionId }`) and pass `user.id` to the repository. Put `@StrictRateLimit()` on routes that check a password.
- **User isolation:** every endpoint that takes a record id gets an `expectUserIsolation()` test (`apps/api/test/helpers/user-isolation.ts`); create users with `registerUser()` / `loginDevice()` from `test/helpers/auth.ts`.
- **Web data access:** components use resource hooks in `apps/web/src/api/` (never `fetch`). Changes that must work offline go through the outbox: register an operation in `api/sync/operations.ts` (idempotent `send`, idempotent `optimistic` cache update, plus `alsoUpdates` when one change edits several cached queries). Synced data is read with `useQuery(sync.query(queryKeys.x))` (`useSync()`): it comes from `GET /sync/pull` (`api/sync/pull.ts`), with the outbox's unsent changes on top. A new synced record type needs a collection in `packages/shared/src/sync`, the API's `SyncService`, a trigger line in a migration, and a projection in `pull.ts`. A query outside the sync calls `outbox.withPendingChanges()` in its `queryFn`. Online-only actions use `useMutation` and are disabled offline ("Available when online").
- **Web tests:** `renderApp(path)` + `signedInApi()` / `signedOutApi()` from `apps/web/src/test/` render the whole app against a fake API. `trackerRoutes(state)` fakes identities, habits, check-ins, if-then plans and slip-ups together (with the shared rules; `testPlan()` / `testSlipUp()` in `test/mock-planner-api.ts`); fix the date with `vi.useFakeTimers({ toFake: ['Date'] })` so timers still run. API tests create check-ins with `checkIn()` / `listEntries()` from `test/helpers/tracker.ts`, and plans and slips with `createPlan()` / `logSlip()` from `test/helpers/slip-ups.ts`.
- **Errors:** throw Nest HTTP exceptions, passing `{ code, message }` when a specific code exists. `AllExceptionsFilter` produces the standard error body. Never return raw errors.
- **Dates:** day-level data is a `LocalDate` string (`YYYY-MM-DD`). Use helpers from `@habit/shared` (`toLocalDate`, `addDays`, `weekRange`). Never use `new Date('YYYY-MM-DD')` for calendar maths.
- **Imports:** the API and shared packages are Node ESM, so relative imports need a `.js` extension (`./foo.js`). The web app is bundled, so its imports have no extension.
- **NestJS DI:** import injected classes as values (not `import type`). Decorator metadata needs them at runtime.
- **Migrations** are never edited after merge. Fix forward with a new one.
- **Generated code** (`apps/api/src/generated/`) is gitignored and recreated by `prisma generate`.
- **UI:** use the design tokens in `apps/web/src/styles/index.css` (`bg-surface`, `text-ink`, `border-line`, `bg-brand`…), never raw colours. Mobile first: bottom tab bar on phones, sidebar from `md`.
- **Touch & motion** (`docs/08-mobile-app-experience.md` §3): put `press` on every tappable control (`press-strong` for the check button). Animate with `m.*` from `motion/react` inside the app's `MotionProvider` (never `motion.*`: `LazyMotion` is strict), using the presets in `components/motion/transitions.ts` or the CSS tokens (`--duration-*`, `ease-standard`…). Respect reduced motion (Motion does via `MotionConfig`; in CSS use `motion-safe:`). Every gesture gets a button alternative. A hold is `useLongPress` (`lib/useLongPress.ts`); a list you drag into order is `Reorder` from `motion/react-m` (it works with the strict `LazyMotion`). Haptics (`lib/haptics.ts`) are an extra, never the only feedback.
- **Sheets & toasts** (`docs/08-mobile-app-experience.md` §4.7): a panel is a `Sheet` (title, ×, a form) or an `ActionSheet` (a list of actions, or a confirmation, destructive ones last; an action that opens a screen is a link, `to`). Render it inside `<AnimatePresence>` from `motion/react` with a key that is new for each opening, so it slides away when closed. A question that must be answered is a `Sheet` with `role="alertdialog"` and no `onClose`. Show feedback with `useToast()`.
- **Navigation & screens** (`docs/08-mobile-app-experience.md` §5): link with `Link` / `NavLink` from `components/Link` and navigate with `useAppNavigate()` (ESLint enforces it): they animate the page transition. Give every route a `handle` (`tabScreen` / `detailScreen` / `flowScreen` from `app/navigation.ts`): it sets the transition's direction, the active tab, scroll memory and whether the tab bar shows. Start a screen with `ScreenHeader` (first, directly in the screen, not in a wrapper), or wrap a focused task in `FlowLayout` with its buttons in an `ActionBar`. A task in steps is a `StepFlow` (`components/StepFlow.tsx`: segmented progress, steps that slide by direction, Back · Next), in a `FlowLayout` or a sheet.
- **Screens load lazily:** add a screen to `app/routes.tsx` with `lazy: screen(() => import(…), 'Name')`, and keep it out of Today's imports. CI fails if the initial bundle passes the budget in `apps/web/scripts/bundle-budget.mjs` (a 1 MB JavaScript baseline since UX-3 and a 100 kB CSS baseline since UX-5; it prints the real sizes). In web tests, wait for a screen you navigate to with `findBy…`.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`). One branch and one PR per roadmap phase.
