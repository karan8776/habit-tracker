# 02 · Architecture

## 1. Decision summary (ADR-002: Client–server with multi-device sync)

**Status:** Proposed. Confirm before Phase 0. *(Replaces ADR-001 "local-only PWA", which couldn't sync between devices.)*

**Requirements behind this decision**
- The same data on **mobile and laptop**, kept in sync.
- **Scalable**, with a **separate frontend and backend**.
- Still fast and usable with a weak connection (gym, commute).

**Decision**
- **Backend:** a stateless REST API, **Node.js + TypeScript + Fastify**, with **PostgreSQL** (through **Prisma**) as the single source of truth.
- **Frontend:** a **React + TypeScript PWA** (Vite) that installs on the phone and runs in the laptop browser. It talks to the API only.
- **Sync:** every device uses the same user account against the same API. The client caches data for instant loads and offline viewing, and **queues check-ins made offline** until it reconnects. Full detail is in [06 · API & Sync](06-api-and-sync.md).
- **Monorepo:** `apps/web`, `apps/api` and `packages/shared`. The shared package holds the TypeScript types, Zod schemas and domain logic used by both sides, so the frontend and backend never disagree on rules like streaks.

**Alternatives considered**
| Option | Pros | Cons | Verdict |
|--------|------|------|---------|
| **Fastify API + Postgres + React PWA** *(chosen)* | Full control, one language end-to-end, shared validation and domain code, any future client (native app) can use the same API | We build and run auth and the backend ourselves | ✅ Best fit: separate, scalable, portable |
| Supabase / Firebase (Backend-as-a-Service) | Fastest start, built-in auth and real-time | Business logic ends up spread across database policies and functions, vendor lock-in, less of a "separate backend" | Good for prototypes, not chosen |
| NestJS instead of Fastify | Strong structure, dependency injection | More boilerplate and a slower start | Fastify with a strict module layout gives enough structure |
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
        │  API instances (stateless, N ≥ 1)   │  Fastify + TypeScript
        │  auth · validation · business rules │  uses packages/shared
        └───────┬─────────────────┬───────────┘
                ▼                 ▼
        ┌──────────────┐   ┌───────────────────┐
        │ PostgreSQL   │   │ Job worker (later)│  pg-boss queue in Postgres:
        │ source of    │◄──┤ reminders, weekly │  web push, review prompts
        │ truth        │   │ review prompts    │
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
│  └─ api/                         # Fastify REST API (backend)
│     ├─ prisma/                   # schema.prisma + migrations
│     └─ src/
│        ├─ app.ts                 # builds the Fastify app (used by tests too)
│        ├─ server.ts              # starts the HTTP server
│        ├─ config/                # env parsing with Zod (fails fast if invalid)
│        ├─ plugins/               # auth, prisma, errors, cors, rate-limit, openapi
│        ├─ modules/
│        │  ├─ auth/               # routes.ts · service.ts · repo.ts · *.test.ts
│        │  ├─ users/              # me, settings, account deletion
│        │  ├─ identities/
│        │  ├─ habits/
│        │  ├─ entries/
│        │  ├─ slipups/            # obstacle plans + slip-ups
│        │  ├─ reviews/
│        │  └─ export/
│        └─ jobs/                  # (later) reminders, weekly prompts
├─ packages/
│  └─ shared/                      # used by BOTH web and api
│     └─ src/
│        ├─ types.ts               # entity + DTO types
│        ├─ schemas.ts             # Zod schemas (request/response validation)
│        ├─ dates.ts               # LocalDate helpers, week ranges, time zones
│        ├─ schedule.ts            # isDue, dueDatesInRange
│        ├─ streaks.ts             # streaks, never-miss-twice
│        ├─ stats.ts               # consistency, recovery rate, identity votes
│        └─ review.ts              # week snapshot, Goldilocks suggestions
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
| HTTP framework | Fastify (fast, schema-first, good plugin system) |
| Validation | Zod schemas from `packages/shared` (`fastify-type-provider-zod`) |
| Database | PostgreSQL 16 |
| ORM & migrations | Prisma (`prisma migrate`) |
| Auth | Email + password (argon2id). Short-lived JWT access token + rotating refresh token (see 4.3) |
| API docs | OpenAPI generated from the Zod schemas, Swagger UI at `/docs` (non-production) |
| Logging | pino (structured JSON) with a request ID on every log line |
| Errors | Sentry (or similar) |
| Background jobs *(later)* | pg-boss (a queue stored in Postgres, so there is no extra infrastructure) |
| Security plugins | `@fastify/helmet`, `@fastify/cors` (app origin only), `@fastify/rate-limit` |

### 4.2 Module pattern (each `modules/<name>/`)
```
routes.ts   → HTTP only: parse/validate (Zod), call service, shape response
service.ts  → business rules, transactions, uses packages/shared domain logic
repo.ts     → Prisma queries, ALWAYS scoped by userId
*.test.ts   → integration tests via fastify.inject() against a real test database
```
**Rule:** every query includes `userId` from the authenticated token. No endpoint can read or write another user's data. Tests check this for every resource.

### 4.3 Authentication & sessions (each device has its own session)
- **Register / login:** email + password (argon2id hash). Google sign-in is a later option.
- **Access token:** a JWT valid for 15 minutes, kept **in memory** on the client and sent as `Authorization: Bearer …`.
- **Refresh token:** random, **rotated on every use**, stored as an `httpOnly; Secure; SameSite=Lax` cookie scoped to `/api/v1/auth`. The database stores only its **hash** in `sessions`, one row per device.
- **Reuse detection:** if an old refresh token is presented, that session is revoked (it was probably stolen).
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
| Framework | React 18 + TypeScript (strict) + Vite | |
| Styling | Tailwind CSS | design tokens for light and dark |
| Routing | React Router | auth-guarded routes |
| Server state | **TanStack Query** | caching, refetch on focus and reconnect, optimistic updates |
| Offline | TanStack Query cache persisted to IndexedDB + **persisted mutation queue** | details in [06 §5](06-api-and-sync.md#5-sync--offline-behaviour) |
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

## 7. Reminders (now possible thanks to the backend)
| Approach | Notes | Phase |
|----------|-------|-------|
| In-app banners | Shown when the app is open | v1 |
| **Web Push** (VAPID) sent from the job worker at the habit's intention time, in the user's time zone | Works on Android and desktop browsers. On iOS (16.4+), only when the PWA is **installed to the Home Screen** | Phase 6 |
| Native app (Capacitor) using the same API | Most reliable notifications | Optional, later |

## 8. Environments & hosting

| Environment | Web | API | Database |
|-------------|-----|-----|----------|
| Local | `pnpm dev` (Vite) | `pnpm dev` (tsx watch) | Postgres in `docker-compose` |
| Preview (per PR) | Vercel / Netlify preview | optional | separate preview database (for example a Neon branch) |
| Production | Vercel, Netlify or Cloudflare Pages | Render, Railway or Fly.io (Docker image) | Managed Postgres (Neon, Supabase Postgres, or the host's Postgres) |

- Migrations run automatically on deploy (`prisma migrate deploy`), before the new API version starts.
- Secrets (database URL, JWT secret, VAPID keys) live in the host's environment settings, never in git.
- **Cost:** most of these hosts have free or cheap tiers that suit personal use. Free API tiers may "sleep" when idle, which causes slow first requests. Check current pricing when deploying.

## 9. Testing strategy

| Layer | Tool | What to test |
|-------|------|--------------|
| Shared domain | Vitest | `isDue`, streaks, never-miss-twice, stats, Goldilocks, week ranges, DST and month edges, time zones |
| API | Vitest + `fastify.inject` + real Postgres (CI service container) | each endpoint: happy path, validation errors, **user isolation**, idempotency, conflicts (409) |
| Web components | Vitest + React Testing Library + MSW (mocked API) | wizard validation, check-in interactions, offline queue behaviour |
| End-to-end | Playwright against the full stack (docker-compose) | journeys, plus a **two-device test**: two browser contexts logged in as the same user, where a check-in on one appears on the other |

## 10. CI / CD (GitHub Actions)
1. **On every PR:** install (pnpm, cached) → lint → typecheck → shared unit tests → API integration tests (Postgres service) → web tests → build web + API Docker image.
2. **On merge to `main`:** run e2e → deploy the API (migrate, then release) → deploy the web app.

## 11. Conventions
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- **Branches:** one branch and one PR per roadmap phase (large phases may split into an API PR and a UI PR).
- **Definition of done:** CI green, acceptance criteria met, OpenAPI updated, docs updated if behaviour changed.
- **Naming:** files `kebab-case.ts`, components `PascalCase.tsx`, hooks `useThing.ts`. Database tables use `snake_case` and API JSON uses `camelCase`.
