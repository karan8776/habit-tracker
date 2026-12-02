# 02 · Architecture

## 1. Decision summary (ADR-002: Client–server with multi-device sync)

**Status:** Proposed. Confirm before Phase 0. *(Replaces ADR-001 "local-only PWA", which couldn't sync between devices.)*
**Revision 1:** the backend framework is **NestJS** (it was Fastify), chosen for its module structure, dependency injection and official ecosystem as the API grows.
**Revision 2 (Phase 0):** pinned to the current majors: NestJS 12 (ESM-only), Prisma 7, React 19, React Router 8, Vite 8 and TypeScript 6. TypeScript 7 isn't supported yet by typescript-eslint or @nestjs/swagger. Because NestJS 12 is ESM, the **whole repo is ESM**. `nestjs-zod` doesn't support NestJS 12 yet, so we use a small built-in `ZodValidationPipe` plus `z.toJSONSchema()` for OpenAPI.

**Requirements behind this decision**
- The same data on **mobile and laptop**, kept in sync.
- **Scalable**, with a **separate frontend and backend**.
- Still fast and usable with a weak connection (gym, commute).

**Decision**
- **Backend:** a stateless REST API, **Node.js + TypeScript + NestJS**, with **PostgreSQL** (through **Prisma**) as the single source of truth.
- **Frontend:** a **React 19 + TypeScript PWA** (Vite 8) that installs on the phone and runs in the laptop browser. It talks to the API only.
- **Sync:** every device uses the same user account against the same API. The client caches data for instant loads and offline viewing, and **queues changes made offline** until it reconnects. Full detail is in [06 · API & Sync](06-api-and-sync.md).
- **Monorepo:** `apps/web`, `apps/api` and `packages/shared`. The shared package holds the TypeScript types, Zod schemas and domain logic used by both sides, so the frontend and backend never disagree on rules like streaks.

**Alternatives considered**
| Option | Pros | Cons | Verdict |
|--------|------|------|---------|
| **NestJS API + Postgres + React PWA** *(chosen)* | Full control, one language end-to-end, shared validation and domain code, any future client (native app) can use the same API. NestJS adds a clear module structure, dependency injection, guards, and official packages for config, JWT, Swagger, rate limiting, health checks and scheduling | More boilerplate than a minimal framework. Decorators need SWC for fast builds and tests. We build and run auth ourselves | ✅ Best fit: separate, scalable, structured as it grows |
| Supabase / Firebase (Backend-as-a-Service) | Fastest start, built-in auth and real-time | Business logic ends up spread across database policies and functions, vendor lock-in, less of a "separate backend" | Good for prototypes, not chosen |
| Fastify (plain, no NestJS) | Lighter and very fast, less boilerplate | We would have to design our own structure and conventions | Not chosen: NestJS's structure wins as the API grows |
| Python (FastAPI) or Go backend | Great performance and ecosystems | Loses the shared TypeScript types and domain logic with the frontend | Not chosen |
| Local-only PWA (ADR-001) | Simplest, no server | **No sync between devices** | ❌ Rejected |

## 2. System overview

```
   📱 Phone (installed PWA)          💻 Laptop (browser)
            │                                │
            │   HTTPS · JSON · /api/v1       │
            └──────────────┬─────────────────┘
                           ▼
                ┌─────────────────────┐
                │   Load balancer /   │   (provided by the hosting platform)
                │   HTTPS termination │
                └─────────┬───────────┘
                          ▼
        ┌─────────────────────────────────────┐
        │  API instances (stateless, N ≥ 1)   │  NestJS + TypeScript
        │  auth · validation · business rules │  uses packages/shared
        └───────┬─────────────────┬───────────┘
                ▼                 ▼
        ┌──────────────┐   ┌───────────────────┐
        │ PostgreSQL   │   │ Job worker (later)│  same NestJS codebase, separate
        │ source of    │◄──┤ reminders, weekly │  entrypoint (worker.ts); pg-boss
        │ truth        │   │ review prompts    │  queue in Postgres
        └──────────────┘   └───────────────────┘
```

## 3. Monorepo layout

Tooling: **pnpm workspaces + Turborepo** (task caching, `turbo run lint test build`).

```
habit-tracker/
├─ apps/
│  ├─ web/                         # React PWA (frontend)
│  │  └─ src/
│  │     ├─ app/                   # router, layout, providers, nav, auth guard
│  │     ├─ api/                   # typed API client, query keys, resource hooks,
│  │     │                         # offline persistence + mutation queue
│  │     ├─ features/
│  │     │  ├─ auth/               # sign up, log in, session handling
│  │     │  ├─ identity/
│  │     │  ├─ designer/           # Module 1
│  │     │  ├─ tracker/            # Module 2
│  │     │  ├─ slipups/            # Module 3
│  │     │  ├─ review/             # Module 4
│  │     │  └─ settings/           # account, devices, preferences, export
│  │     ├─ components/            # shared UI: Button, Card, Sheet, Heatmap…
│  │     └─ main.tsx
│  └─ api/                         # NestJS REST API (backend)
│     ├─ prisma/                   # schema.prisma + migrations
│     ├─ test/                     # e2e-style API tests (supertest) + test helpers
│     └─ src/
│        ├─ main.ts                # bootstraps the HTTP app (helmet, CORS, cookies, Swagger)
│        ├─ worker.ts              # (later) bootstraps the job worker, no HTTP
│        ├─ app.module.ts          # root module: imports every feature module
│        ├─ config/                # ConfigModule + Zod env validation (fails fast)
│        ├─ prisma/                # PrismaModule + PrismaService (global)
│        ├─ common/
│        │  ├─ guards/             # JwtAuthGuard (global), ThrottlerGuard
│        │  ├─ decorators/         # @Public(), @CurrentUser()
│        │  ├─ filters/            # AllExceptionsFilter → standard error format
│        │  ├─ pipes/              # ZodValidationPipe (validates with shared Zod schemas)
│        │  ├─ openapi/            # zodToOpenApi(): Swagger schemas from Zod
│        │  └─ interceptors/       # ETag, request-ID / logging
│        ├─ modules/
│        │  ├─ auth/               # auth.module · auth.controller · auth.service · sessions.repository · dto/ · *.spec.ts
│        │  ├─ users/              # me, settings, account deletion
│        │  ├─ identities/
│        │  ├─ habits/
│        │  ├─ entries/
│        │  ├─ slipups/            # obstacle plans + slip-ups
│        │  ├─ reviews/
│        │  ├─ export/
│        │  └─ health/             # @nestjs/terminus: /health, /ready
│        └─ jobs/                  # (later) reminders, weekly prompts
├─ packages/
│  └─ shared/                      # used by BOTH web and api
│     └─ src/
│        ├─ types.ts               # entity + DTO types
│        ├─ schemas.ts             # Zod schemas (request/response validation)
│        ├─ dates.ts               # LocalDate helpers, week ranges, time zones
│        ├─ designer/              # identity + habit schemas, habit changes, Habit Card text
│        ├─ tracker/               # check-in schemas, isDue, periods, streaks, never-miss-twice,
│        │                         # consistency, recovery, votes, Today list, export format
│        └─ review/                # (Phase 5) week snapshot, Goldilocks suggestions
├─ e2e/                            # Playwright tests against the full stack
├─ docker-compose.yml              # local Postgres (+ api/web for e2e)
├─ docs/                           # this plan
└─ .github/workflows/              # CI / CD
```

## 4. Backend

### 4.1 Stack
| Concern | Choice |
|---------|--------|
| Runtime & language | Node.js LTS + TypeScript (strict) |
| HTTP framework | **NestJS** on the default Express platform (largest ecosystem). The `@nestjs/platform-fastify` adapter is a later option if raw speed is ever needed |
| Build & dev | Nest CLI with the **SWC** builder (`nest start --watch -b swc`) for fast reloads |
| Validation | **Zod schemas from `packages/shared`** applied with our own small **`ZodValidationPipe`** (`@Body(new ZodValidationPipe(Schema))`), so web and API share exactly the same rules. We don't use class-validator, so the rules aren't written twice. (`nestjs-zod` can replace the pipe once it supports NestJS 12) |
| Database | PostgreSQL 16 |
| ORM & migrations | Prisma (`prisma migrate`) through a global `PrismaService` |
| Config | `@nestjs/config` with the environment validated by a Zod schema |
| Auth | `@nestjs/jwt` + a global `JwtAuthGuard`. Email + password (argon2id). Short-lived access token + rotating refresh token (see 4.3) |
| API docs | `@nestjs/swagger`, with schemas generated from the shared Zod schemas by `zodToOpenApi()` (`z.toJSONSchema`). Swagger UI at `/api/docs`, JSON at `/api/docs-json` (off in production unless `ENABLE_SWAGGER=true`) |
| Rate limiting | `@nestjs/throttler` (in-memory, with a Redis store when running several instances) |
| Health checks | `@nestjs/terminus` (`/health`, `/ready` with a Prisma check) |
| Logging | `nestjs-pino` (structured JSON) with a request ID on every log line |
| Errors | Global exception filter + Sentry (or similar) |
| Background jobs *(later)* | pg-boss (a queue stored in Postgres, no extra infrastructure) + `@nestjs/schedule` for periodic ticks, run in a separate **worker** process |
| Security | `helmet`, CORS (app origin only), `cookie-parser` for the refresh cookie |

### 4.2 Module pattern (each `modules/<name>/`)
```
<name>.module.ts      → wires controller, service, repository (dependency injection)
<name>.controller.ts  → HTTP only: routes, DTOs (Zod), @CurrentUser(), shape response
<name>.service.ts     → business rules, transactions, uses packages/shared domain logic
<name>.repository.ts  → Prisma queries, ALWAYS scoped by userId
(schemas)             → request/response Zod schemas live in packages/shared, not in the module
<name>.service.spec.ts      → unit tests (repository mocked)
test/<name>.e2e-spec.ts     → API tests: supertest against a real test database
```

**Request pipeline**
```
Request → Middleware (helmet, cookies, request ID)
        → Guards (ThrottlerGuard → JwtAuthGuard: verifies token, sets user; @Public() skips it)
        → Pipes (ZodValidationPipe: body / params / query)
        → Controller → Service → Repository → Prisma → PostgreSQL
        → Interceptors (ETag, logging)  ·  Exception filter (any error → standard error format)
```

**Rules**
- Every query includes `userId` from `@CurrentUser()`. No endpoint can read or write another user's data. Tests check this for every resource.
- Controllers stay thin. Business rules live in services, and domain calculations live in `packages/shared`.
- The exception filter maps Prisma errors: unique violation (`P2002`) → **409**, record not found (`P2025`) → **404**.

### 4.3 Authentication & sessions (each device has its own session)
- **NestJS wiring:** `JwtAuthGuard` is registered globally (`APP_GUARD`), so every route is protected by default. Routes like `/auth/login` opt out with `@Public()`. Controllers get the user with `@CurrentUser()`.
- **Register / login:** email + password (argon2id hash). Google sign-in is a later option (Passport strategy).
- **Access token:** a JWT valid for 15 minutes, kept **in memory** on the client and sent as `Authorization: Bearer …`.
- **Refresh token:** random, **rotated on every use**, stored as an `httpOnly; Secure; SameSite=Lax` cookie scoped to `/api/v1/auth`. The database stores only its **hash** in `sessions`, one row per device.
- **Reuse detection:** if an old refresh token is presented, that session is revoked (it was probably stolen). The token is `<session id>.<secret>`, so any old token names the session to revoke. The previous token stays valid for 30 seconds after a rotation, only to mint an access token, so two tabs refreshing at the same moment aren't mistaken for theft (the web app also serialises refreshes across tabs with the Web Locks API).
- **Immediate revocation:** `JwtAuthGuard` checks that the token's session is still active on every request (a primary-key lookup), so signing a device out, changing the password or deleting the account takes effect at once. The API stays stateless: that state lives in Postgres.
- **Devices screen:** list and revoke sessions ("Pixel phone, last used 2 hours ago").
- **Logout** revokes the current session. **Delete account** removes all of the user's data.

> **Deployment note:** the refresh cookie must be **same-site** with the web app. Serve them as `app.yourdomain.com` + `api.yourdomain.com`, or proxy `/api` through the web host (for example Vercel rewrites). Using two unrelated default domains (`*.vercel.app` + `*.onrender.com`) would make the cookie third-party, and Safari blocks those.

### 4.4 Scalability
| Concern | Approach |
|---------|----------|
| Horizontal scaling | The API is **stateless**: no sessions in memory, and auth state lives in the JWT and Postgres. Add instances behind the platform load balancer |
| Database | Indexes lead with `user_id`. Use connection pooling (the provider's pooler or PgBouncer). Read replicas later. Partition `habit_entries` by date only at very large scale |
| Data size estimate | ~5 habits × 365 days ≈ 1,800 entries per user per year, so even 100k users stays well within a single Postgres instance with good indexes |
| Payload size | Date-range queries (`from`/`to`), cursor pagination for lists, gzip/brotli compression |
| Caching | `ETag` / `If-None-Match` on GET endpoints. Redis only when needed (for example a shared rate-limit store across instances) |
| Background work | Kept off the request path in a job worker (reminders, weekly prompts). Scales separately from the API |
| API evolution | Versioned under `/api/v1`. Changes are additive. Breaking changes go to `/api/v2` |
| Observability | `/health` (liveness) + `/ready` (database check), structured logs, error tracking. Metrics later |

## 5. Frontend

| Concern | Choice | Notes |
|---------|--------|-------|
| Framework | React 19 + TypeScript (strict) + Vite 8 | |
| Styling | Tailwind CSS | design tokens for light and dark |
| Routing | React Router | auth-guarded routes |
| Server state | **TanStack Query** | caching, refetch on focus and reconnect, optimistic updates |
| Offline | TanStack Query cache persisted to IndexedDB (never expires) + **full sync** reads (`GET /sync/pull?cursor=`: what changed and what was deleted since the last pull, merged into a copy of the server's data that fills every screen) + **persisted mutation queue** (our own small "outbox", `src/api/sync/`) | details in [06 §5](06-api-and-sync.md#5-sync--offline-behaviour). We don't use TanStack's paused-mutation persistence: it only persists mutations that are *paused*, can't wait for a re-login, and would replay another account's changes. The outbox keeps changes per account, sends them strictly in order, and re-applies unsent ones on top of every refetch |
| API client | Small `fetch` wrapper typed with `packages/shared` schemas. Handles token refresh | |
| Forms | React Hook Form + Zod (same schemas as the API) | |
| Dates | date-fns + shared `dates.ts` | |
| PWA | vite-plugin-pwa (Workbox) | installable, app shell cached offline |
| Charts | Small custom SVG components (heatmap, bars) | |

**Rule:** UI components never call `fetch` directly. They use resource hooks from `src/api/` (`useHabits()`, `useCheckIn()`, …).

## 6. Shared package (`packages/shared`)
- **Types and Zod schemas** for every entity and request/response, so the API validates and the web forms validate with the same rules.
- **Domain logic** (pure functions with no I/O): schedules, streaks, never-miss-twice, stats and review suggestions.
  - The **web app** uses them for instant stats on screen, offline too.
  - The **API** uses them for authoritative results (weekly review snapshot, future reminders).
- Most of the unit tests live here, with ≥ 90% coverage required.
- Built with plain **`tsc`** to ESM in `dist/` (both apps are ESM). Turborepo builds it before anything that depends on it, and `pnpm dev` keeps it rebuilding in watch mode.

## 7. Reminders (now possible thanks to the backend)
| Approach | Notes | Phase |
|----------|-------|-------|
| In-app banners | Shown when the app is open | v1 |
| **Web Push** (VAPID) sent from the job worker at the habit's intention time, in the user's time zone | Works on Android and desktop browsers. On iOS (16.4+), only when the PWA is **installed to the Home Screen** | Phase 6 |
| Native app (Capacitor) using the same API | Most reliable notifications | Optional, later |

## 8. Environments & hosting

Step-by-step instructions: [07 · Deployment](07-deployment.md).

| Environment | Web | API | Database |
|-------------|-----|-----|----------|
| Local | `pnpm dev` (Vite) | `pnpm dev` (`nest start --watch -b swc`) | Postgres in `docker-compose` |
| Preview (per PR) | Vercel / Netlify preview | optional | separate preview database (for example a Neon branch) |
| Production | Vercel, Netlify or Cloudflare Pages | Render, Railway or Fly.io (Docker image) | Managed Postgres (Neon, Supabase Postgres, or the host's Postgres) |

- Migrations run automatically on deploy (`prisma migrate deploy`), before the new API version starts.
- Secrets (database URL, JWT secret, VAPID keys) live in the host's environment settings, never in git.
- **Cost:** most of these hosts have free or cheap tiers that suit personal use. Free API tiers may "sleep" when idle, which causes slow first requests. Check current pricing when deploying.

## 9. Testing strategy

| Layer | Tool | What to test |
|-------|------|--------------|
| Shared domain | Vitest | `isDue`, streaks, never-miss-twice, stats, Goldilocks, week ranges, DST and month edges, time zones |
| API: unit | Vitest (+ `unplugin-swc` for decorator support) + `Test.createTestingModule` with mocked repositories | service business rules, guards, exception filter mapping |
| API: endpoints | Vitest + **supertest** against the full Nest app + real Postgres (CI service container) | each endpoint: happy path, validation errors, **user isolation**, idempotency, conflicts (409) |
| Web components | Vitest + React Testing Library, with a small fake API (`src/test/mock-api.ts`, routes keyed `"METHOD /path"`) and `renderApp()` for whole-app tests. IndexedDB via `fake-indexeddb` | wizard validation, check-in interactions, offline queue behaviour |
| End-to-end | Playwright against the full stack (docker-compose) | journeys, plus a **two-device test**: two browser contexts logged in as the same user, where a check-in on one appears on the other |

## 10. CI / CD (GitHub Actions)
1. **On every PR:** install (pnpm, cached) → lint → typecheck → shared unit tests → API integration tests (Postgres service) → web tests → build web + API Docker image.
2. **On merge to `main`:** run e2e → deploy the API (migrate, then release) → deploy the web app.

## 11. Conventions
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- **Branches:** one branch and one PR per roadmap phase (large phases may split into an API PR and a UI PR).
- **Definition of done:** CI green, acceptance criteria met, OpenAPI updated, docs updated if behaviour changed.
- **Naming:** files `kebab-case.ts`, components `PascalCase.tsx`, hooks `useThing.ts`. Database tables use `snake_case` and API JSON uses `camelCase`.
