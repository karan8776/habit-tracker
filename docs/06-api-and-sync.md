# 06 · API & Sync

The contract between the frontend (`apps/web`) and the backend (`apps/api`). Request and response shapes are Zod schemas in `packages/shared`. The OpenAPI spec is generated from them and served at `/api/docs` outside production (JSON: `/api/docs-json`).

## 1. Conventions

| Topic | Rule |
|-------|------|
| Base URL | `/api/v1` |
| Format | JSON, `camelCase` fields |
| Auth | `Authorization: Bearer <accessToken>` on every endpoint except `/auth/*` and `/health` |
| IDs | **UUIDs generated on the client** (`crypto.randomUUID()`). Creates use `PUT /resource/:id`, which makes them **idempotent**, so an offline retry can never create duplicates |
| Dates | Day-level fields are `LocalDate` strings (`"2026-11-28"`). Timestamps are ISO-8601 UTC |
| Partial update | `PATCH` with only the changed fields |
| Concurrency | Mutable records carry `version` (an integer). Send `If-Match: <version>` on edits of habits, identities and reviews. If the version doesn't match, the server returns `409 Conflict` with the current record |
| Deletes | Soft delete (`deletedAt`) or archive. Entries are hard-deleted on "undo" |
| Lists | `?limit=&cursor=` (cursor pagination). Date ranges use `?from=&to=` (inclusive) |
| Caching | `ETag` on GET. The client sends `If-None-Match` and gets `304` when nothing changed |
| Rate limits | Auth endpoints are strict (for example 10/min per IP). Others are generous (for example 300/min per user). Responses use `429` + `Retry-After` |

### Error format
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "twoMinuteVersion is required", "details": [{ "path": "design.easy.twoMinuteVersion", "issue": "required" }] } }
```
| HTTP | `code` examples |
|------|-----------------|
| 400 | `VALIDATION_FAILED` |
| 401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` (also returned for records that belong to another user, so it never reveals they exist) |
| 409 | `VERSION_CONFLICT`, `ALREADY_EXISTS` |
| 429 | `RATE_LIMITED` |
| 500 | `INTERNAL` (includes a `requestId` for support) |

## 2. Endpoints

### 2.1 System
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Liveness |
| GET | `/ready` | Readiness (database reachable) |

### 2.2 Auth & account
| Method | Path | Purpose |
|--------|------|---------|
| POST | `/auth/register` | `{ email, password, name? }` → access token + sets the refresh cookie |
| POST | `/auth/login` | `{ email, password, deviceName? }` → access token + sets the refresh cookie |
| POST | `/auth/refresh` | Rotates the refresh cookie → new access token |
| POST | `/auth/logout` | Revokes the current session |
| GET | `/auth/sessions` | List of the user's devices / sessions |
| DELETE | `/auth/sessions/:id` | Sign out a device |
| POST | `/auth/password/forgot` · `/auth/password/reset` | Password reset by email *(Phase 6)* |
| GET · PATCH | `/me` | Profile (name, email) |
| DELETE | `/me` | Delete the account and **all** of its data |
| GET · PATCH | `/me/settings` | `weekStartsOn`, `reviewDay`, `timezone`, `theme` |

### 2.3 Identities (Module 1)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/identities?status=active` | List |
| PUT | `/identities/:id` | Create (idempotent) or replace |
| PATCH | `/identities/:id` | Update (`If-Match`) |
| POST | `/identities/:id/archive` · `/restore` | Archive / restore |

### 2.4 Habits (Module 1)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/habits?status=active` | List (includes design, schedule, level) |
| GET | `/habits/:id` | One habit |
| PUT | `/habits/:id` | Create (idempotent). The server validates the Four-Laws rules |
| PATCH | `/habits/:id` | Update (`If-Match`). Schedule and measure changes append to their history server-side |
| POST | `/habits/:id/pause` · `/resume` · `/archive` · `/restore` | Status changes (maintain `pausePeriods`) |
| PUT | `/habits/order` | `{ ids: [...] }` reorder |

### 2.5 Entries / check-ins (Module 2)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/entries?from=&to=&habitId=` | Entries in a date range (default: the last 90 days) |
| PUT | `/habits/:habitId/entries/:date` | **Upsert** the day's check-in `{ status, value?, note?, skipReason? }`. Idempotent, and the last write wins |
| DELETE | `/habits/:habitId/entries/:date` | Undo |

### 2.6 Obstacle plans & slip-ups (Module 3)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/habits/:habitId/plans` | If-then plans for a habit |
| PUT · PATCH · DELETE | `/plans/:id` | Create / update / delete a plan |
| GET | `/slip-ups?from=&to=&habitId=` | Slip-up log |
| PUT | `/slip-ups/:id` | Log a slip. In **one transaction** it marks the day's entry `missed`, increments the plan's `timesUsed`, and optionally creates a new plan (`newPlan` in the body) |
| GET | `/slip-ups/patterns?from=&to=` | Counts by category, weekday and weakest law, plus plan effectiveness |

### 2.7 Weekly reviews (Module 4)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/reviews?limit=&cursor=` | History (newest first) |
| GET | `/reviews/:weekStart/preview` | Live scoreboard + Goldilocks suggestions, computed server-side with the shared domain logic |
| GET | `/reviews/:weekStart` | Saved review (draft or completed) |
| PUT | `/reviews/:weekStart` | Save the draft (`If-Match`, so the same draft open on two devices can't silently overwrite) |
| POST | `/reviews/:weekStart/complete` | **One transaction**: freezes the snapshot, applies decisions to habits (level, target, status), marks the review completed |

### 2.8 Data portability
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/export` | All of the user's data as one JSON file |
| POST | `/import?mode=merge\|replace` | Restore from an export (validated, transactional) |

### 2.9 Push notifications *(Phase 6)*
| Method | Path | Purpose |
|--------|------|---------|
| POST | `/push/subscriptions` | Register this device's Web Push subscription |
| DELETE | `/push/subscriptions/:id` | Remove it |

## 3. Example: check-in

```http
PUT /api/v1/habits/7f1c…/entries/2026-11-28
Authorization: Bearer eyJ…
Content-Type: application/json

{ "status": "minimum", "note": "Tired, did 2 minutes" }
```
```json
200 OK
{ "id": "a91e…", "habitId": "7f1c…", "date": "2026-11-28", "status": "minimum",
  "note": "Tired, did 2 minutes", "version": 1, "updatedAt": "2026-11-28T21:04:11.120Z" }
```

## 4. Authentication flow (per device)

```
Login ──► access token (memory, 15 min) + refresh cookie (httpOnly, rotating)
   │
   ├─ API call ──► 401 TOKEN_EXPIRED ──► POST /auth/refresh ──► retry the call once
   │
   └─ Refresh fails (revoked/expired) ──► go to Login (queued offline changes are kept, see §5)
```

## 5. Sync & offline behaviour

**Model: the server is the single source of truth. Devices are smart caches.**

| # | Mechanism | Effect |
|---|-----------|--------|
| 1 | **Same account, same API** on every device | Phone and laptop always read and write the same data |
| 2 | **Refetch on focus, on reconnect, and every 60 s while visible** (TanStack Query) | Opening the laptop shows the phone's latest check-ins within seconds |
| 3 | **Optimistic updates** | Ticking a habit updates the screen instantly, and the request runs in the background |
| 4 | **Persisted cache** (IndexedDB) | The app opens instantly, and offline, with the last synced data |
| 5 | **Persisted mutation queue** | Check-ins (and other edits) made offline are saved on the device and **sent in order when back online**, even after the app is closed and reopened |
| 6 | **Client UUIDs + idempotent `PUT`** | Replaying a queued request twice is harmless, so there are no duplicates |
| 7 | **Entries keyed by `(habitId, date)`** | A check-in for the same habit and day from two devices merges into one entry. The latest write wins |
| 8 | **`version` + `If-Match`** on habits, identities and review drafts | Edits from two devices at once don't silently overwrite each other. The client shows "Updated on another device. Reload or keep mine?" |
| 9 | **Sync status indicator** | Shows ✓ Synced, ⟳ Syncing, or ☁︎✕ "Offline: 3 changes waiting" |

**Conflict rules**

| Record | Rule |
|--------|------|
| HabitEntry | Last write wins (by server receive time). Low risk: it's one person's single tap |
| Habit, Identity, ObstaclePlan | Optimistic concurrency (`version`). On `409`, show the server copy and let the user choose |
| WeeklyReview draft | Same as above. A **completed** review is immutable |
| Delete vs edit | Archive or soft delete wins. Editing an archived record returns `409` with the archived copy |

**What does *not* work offline (v1):** signing up or logging in, completing a weekly review (it needs authoritative server stats), and import or export. The UI disables these with an "Available when online" hint.

**Future upgrades (only if needed)**
- **Real-time push** with Server-Sent Events (`GET /events`) so open devices update instantly, without waiting for focus or polling.
- **Full offline-first sync** (`/sync/pull?cursor=` + `/sync/push`) for long offline periods. The `version`, `updatedAt` and `deletedAt` columns already support it.

## 6. Security checklist
- [ ] HTTPS only. HSTS. CORS allows only the web app origin.
- [ ] Every repository query is scoped by `userId`, with tests for each resource.
- [ ] Passwords hashed with argon2id. Refresh tokens stored hashed, rotated, with reuse detection.
- [ ] Rate limiting on auth. Generic login errors ("Email or password is incorrect").
- [ ] Input validated with Zod at the edge. Payload size limits.
- [ ] No secrets or personal data in logs. Request IDs for tracing.
- [ ] Account deletion removes all data. Export gives the user all of their data.
- [ ] Dependencies scanned in CI (for example `pnpm audit` / Dependabot).
