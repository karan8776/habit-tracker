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
| Concurrency | Mutable records carry `version` (an integer, +1 on every change). Send `If-Match: <version>` (`3` or `"3"`) on edits of habits, identities and reviews. If the version doesn't match, the server returns `409 VERSION_CONFLICT` with the current record in `error.current`; without the header, `428`. The update itself is a compare-and-swap (`… WHERE id AND user_id AND version`), so two concurrent edits can't both win |
| Deletes | Soft delete (`deletedAt`) or archive. Entries are hard-deleted on "undo" |
| Lists | Wrapped as `{ "items": [...] }`, so pagination fields can be added later. `?limit=&cursor=` (cursor pagination). Date ranges use `?from=&to=` (inclusive) |
| Caching | `ETag` on GET. The client sends `If-None-Match` and gets `304` when nothing changed. Responses are `Cache-Control: private, no-cache`; `/auth/*` responses are `no-store` |
| Rate limits | Endpoints that check a password (register, login, password change, email change, delete account) are strict: 10/min per IP and per route. Everything else: 300/min per IP. Health checks are never limited. Responses use `429 RATE_LIMITED` + `Retry-After` (seconds). Both limits are env settings |

### Error format
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "twoMinuteVersion is required", "details": [{ "path": "design.easy.twoMinuteVersion", "issue": "required" }] } }
```
| HTTP | `code` examples |
|------|-----------------|
| 400 | `VALIDATION_FAILED` |
| 401 | `UNAUTHENTICATED` (log in again), `TOKEN_EXPIRED` (refresh, then retry once), `INVALID_CREDENTIALS` (login only, same message for an unknown email and a wrong password) |
| 403 | `FORBIDDEN`, `INVALID_CREDENTIALS` (the password typed to confirm a sensitive action is wrong; 403 so clients don't refresh and retry) |
| 404 | `NOT_FOUND` (also returned for records that belong to another user, so it never reveals they exist) |
| 409 | `VERSION_CONFLICT` (the record changed since the client's `If-Match`), `ARCHIVED` (restore it first), `ALREADY_EXISTS`. Conflicts carry `error.current`: the record as it is now |
| 428 | `PRECONDITION_REQUIRED` (an edit was sent without `If-Match`) |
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
| POST | `/auth/register` | `{ email, password, name?, deviceName?, timezone? }` → `201 { accessToken, expiresIn, user }` + sets the refresh cookie. Creates the user, their settings (time zone from the device; an unknown zone falls back to UTC) and this device's session. `409 ALREADY_EXISTS` if the email is taken |
| POST | `/auth/login` | `{ email, password, deviceName? }` → `{ accessToken, expiresIn, user }` + sets the refresh cookie. `deviceName` defaults to one derived from the user agent ("Chrome on Android") |
| POST | `/auth/refresh` | Uses and rotates the refresh cookie → `{ accessToken, expiresIn, user }`. `401` (and the cookie is cleared) when the session is over |
| POST | `/auth/logout` | Revokes the session named in the refresh cookie and clears it. `204`, even without a cookie |
| POST | `/auth/password/change` | `{ currentPassword, newPassword }` → `204`. Signs out every **other** device |
| GET | `/auth/sessions` | `{ items: [{ id, deviceName, createdAt, lastUsedAt, expiresAt, current }] }`: the user's active devices, most recently used first |
| DELETE | `/auth/sessions` | Sign out all **other** devices (keeps this one) |
| DELETE | `/auth/sessions/:id` | Sign out one device. `404` for an unknown id or another user's session |
| POST | `/auth/password/forgot` | `{ email }` → **always `204`**, whether or not the address has an account (nothing to enumerate; the email is sent in the background, so the timing doesn't say either). If it has one, a single-use link is emailed (`<APP_URL>/reset-password?token=…`, valid 60 minutes). Asking again replaces the earlier link, and an account gets at most one email a minute. Public, strict rate limit |
| POST | `/auth/password/reset` | `{ token, newPassword }` → `204`. Sets the password, spends the link and **signs out every device**. `400 INVALID_RESET_TOKEN` for a wrong, expired, used or replaced link (a weak password is `400 VALIDATION_FAILED` and does not spend the link). Public, strict rate limit |
| GET · PATCH | `/me` | Profile `{ id, email, name, createdAt }`. `PATCH { name?, email?, currentPassword? }`: changing the email needs `currentPassword`. `name: null` clears it |
| DELETE | `/me` | `{ password }` → `204`. Deletes the account and **all** of its data (every table cascades from `users`) |
| GET · PATCH | `/me/settings` | `{ weekStartsOn, reviewDay, timezone, theme, onboardingDone, updatedAt }`. `PATCH` takes only the changed fields, and each field is last-write-wins |

### 2.3 Identities (Module 1)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/identities?status=active` | `{ items: Identity[] }`, oldest first. Without `status`: all of them |
| GET | `/identities/:id` | One identity |
| PUT | `/identities/:id` | Create `{ statement, why?, goal? }` with the client's UUID → `201`. **Idempotent:** repeating it returns the existing identity unchanged with `200` (an offline retry). Edits use `PATCH` |
| PATCH | `/identities/:id` | Update with `If-Match: <version>` (only the changed fields; `null` clears `why` / `goal`). `409 VERSION_CONFLICT` with `current`, `409 ARCHIVED` when archived, `428` without `If-Match` |
| POST | `/identities/:id/archive` · `/restore` | Archive / restore. Idempotent, no `If-Match`. Linked habits keep their link |

### 2.4 Habits (Module 1)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/habits?status=active` | `{ items: Habit[] }` in display order (`sortOrder`, then oldest). Includes design, schedule, histories, level, pause periods. Without `status`: all of them |
| GET | `/habits/:id` | One habit |
| PUT | `/habits/:id` | Create with the client's UUID → `201` (`200` with the existing habit for a retry). The server re-checks every Four-Laws rule, and that `identityId` and `habitStack.afterHabitId` are the user's own. Starts at level 1, `active`, with `scheduleHistory` and `levelHistory` beginning at `startDate` |
| PATCH | `/habits/:id` | Update with `If-Match: <version>`: only the changed fields, plus `today` (the device's date). `design` is replaced as a whole; `kind` can't change. The merged habit must pass the create rules. Schedule changes append to `scheduleHistory` and measure changes to `levelHistory`, **from `today`** (never before the previous change, so history isn't rewritten). The start date moves only before the habit starts. `409 VERSION_CONFLICT` / `ARCHIVED` with `current` |
| POST | `/habits/:id/pause` · `/resume` · `/archive` · `/restore` | `{ today }`. Idempotent, no `If-Match`. Pause opens a pause period from `today`; resume closes it on the day before (same day: removed). Archive also opens one, so archived days aren't due; restore closes it. Resuming an archived habit is `409 ARCHIVED` |
| PUT | `/habits/order` | `{ ids: [...] }` → `{ items }`. The listed habits swap the positions they already hold (so a filtered list can be reordered). Presentation only: it doesn't bump `version`. `404` if any id isn't the user's |

**`today`:** the server never guesses the user's day (Data Model §2), so changes that apply "from today" carry the device's date. It may be in the past (a change queued offline), but not later than today anywhere on Earth (UTC+14): `400` otherwise.

### 2.5 Entries / check-ins (Module 2)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/entries?from=&to=&habitId=` | `{ items }`: entries in a date range, oldest first (both ends inclusive; without `from`: the last 90 days; without `to`: up to today). `habitId` must be the user's (`404` otherwise) |
| PUT | `/habits/:habitId/entries/:date` | **Upsert** the day's check-in `{ status, value?, note?, skipReason? }` → `200` with the entry. Idempotent, and the last write wins. It replaces the whole entry: fields left out are cleared. With a value, the server sets `done` or `minimum` from that day's target. `400` for a future day (later than today anywhere on Earth), a day before the habit started, a value on a yes / no habit, or `minimum` on a break habit. `409 ARCHIVED` (with the habit as `current`) for an archived habit |
| DELETE | `/habits/:habitId/entries/:date` | Undo → `204`, also when there was no entry (idempotent). `409 ARCHIVED` for an archived habit |

### 2.6 Obstacle plans & slip-ups (Module 3)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/plans?habitId=` | `{ items }`: every live (not deleted) if-then plan of the user, oldest first, or one habit's (`404` if `habitId` isn't the user's). Disabled plans are included (`active: false`) |
| GET | `/habits/:habitId/plans` | The same for one habit |
| PUT | `/plans/:id` | Create `{ habitId, category, ifTrigger, thenResponse, active? }` with the client's UUID → `201` (`200` with the existing plan for a retry). `404` if the habit isn't the user's, `409 ARCHIVED` if it is archived, `404` for a plan that was deleted since |
| PATCH | `/plans/:id` | Update with `If-Match: <version>` (only the changed fields: `category`, `ifTrigger`, `thenResponse`, `active`). `409 VERSION_CONFLICT` with `current`, `428` without `If-Match`, `409 ARCHIVED` for an archived habit's plan, `404` for a deleted plan |
| DELETE | `/plans/:id` | Soft delete → `204` (also when already deleted). Slip-ups that used the plan keep pointing at it. `409 ARCHIVED` for an archived habit's plan |
| GET | `/slip-ups?from=&to=&habitId=` | The slip-up log `{ items }`, oldest first (both ends inclusive; without `from`: the last 90 days). `habitId` must be the user's |
| PUT | `/slip-ups/:id` | Log a slip `{ habitId, date, category, whatHappened, obstaclePlanId?, planOutcome?, lawToStrengthen?, recoveryAction, newPlan? }` with the client's UUID → `201` with the slip-up. In **one transaction** it creates `newPlan` (`{ id, category, ifTrigger, thenResponse }`, for the same habit), stores the slip, sets the day's entry to `missed` unless it already is (its note is kept) and, when the plan was used (`used-worked` / `used-failed`), increments its `timesUsed`. **Idempotent:** a retry returns the slip with `200` and changes nothing. `planOutcome` defaults to `no-plan`; every other outcome names its plan, which must be one of the habit's (a plan deleted since still counts). `400` for a future day or a day before the habit started, `404` if the habit isn't the user's, `409 ARCHIVED` for an archived habit |
| GET | `/slip-ups/patterns?from=&to=&habitId=` | `slipPatterns()` over the same range as the list: `{ total, byCategory, byWeekday (0 = Sunday), byLaw, undiagnosed, plans: { used, worked, rate }, byPlan }` |

**As implemented in Phase 4**
- Slip-ups are a log: written once and never edited (v1), so their `version` stays 1. More than one per habit and day is fine; there is still one entry.
- `timesUsed` is a server-kept counter: it doesn't bump the plan's `version` (like a habit's `sortOrder`), so logging a slip never makes an edit of the plan conflict.
- The transaction retries itself when a racing request gets in first (a retry from another tab, or a check-in for the same day from another device). An id that belongs to another account is answered with `404`, never revealed.

### 2.7 Weekly reviews (Module 4)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/reviews?limit=&cursor=` | History (newest first) |
| GET | `/reviews/:weekStart/preview` | Live scoreboard + Goldilocks suggestions, computed server-side with the shared domain logic. A suggestion can be `redesign` with `lawToFix: 'attractive'` and may carry a `note`: the "how it felt" answers come from this week's saved draft and last week's *completed* review |
| GET | `/reviews/:weekStart` | Saved review (draft or completed) |
| PUT | `/reviews/:weekStart` | Save the draft (`If-Match`, so the same draft open on two devices can't silently overwrite) |
| POST | `/reviews/:weekStart/complete` | **One transaction**: freezes the snapshot, applies decisions to habits (level, target, status), marks the review completed |

### 2.8 Data portability
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/export` | All of the user's data as one JSON file: `{ format: "habit-tracker-export", version: 1, exportedAt, account: { email, name }, settings, identities, habits, entries, obstaclePlans, slipUps }`, with every id, version and timestamp (`Content-Disposition: attachment`). Deleted plans are included (with `deletedAt`), because slip-ups point at them. Files from before Phase 4 have no `obstaclePlans` / `slipUps` and import as before |
| POST | `/import?mode=merge\|replace` | Restore from an export (validated, transactional) → `{ mode, imported: { identities, habits, entries, obstaclePlans, slipUps }, skipped: {…} }`. The whole file is checked first (`400` lists every issue): references inside the file (a slip-up's plans are its habit's), one entry per habit and day, the Designer's rules for every habit, no future or pre-start days. Then one transaction: **merge** (the default) adds what's missing and keeps what the account has (same id, or an entry for that habit and day); **replace** deletes the account's identities, habits, check-ins, plans and slip-ups and restores the file exactly, preferences included. Ids taken by *another* account get new ones, and references follow (so a file can be imported into a second account). This route alone accepts up to **10 MB** (`413 PAYLOAD_TOO_LARGE` above); every other route keeps 100 kB |

### 2.9 Push notifications
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/push/config` | `{ enabled, publicKey }`. `enabled` is false when the server has no VAPID keys (the app then hides the reminders switch). `publicKey` is what `pushManager.subscribe({ applicationServerKey })` needs |
| POST | `/push/subscriptions` | `{ endpoint, keys: { p256dh, auth } }` (what `PushSubscription.toJSON()` gives) → `{ id }`. `201` for a new browser, `200` when the endpoint is known (keys are refreshed; the subscription moves to whoever registers it now, because the endpoint belongs to the browser, not the account). The subscription is tied to this device's session: once that device is signed out, it gets no reminders. `400` for a non-HTTPS endpoint, `503 SERVICE_UNAVAILABLE` without VAPID keys |
| DELETE | `/push/subscriptions/:id` | Stop reminders on this browser. `204`; `404` for an unknown id or another user's |

### 2.10 Habits Scorecard (Phase 7)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/scorecard` | `{ items: ScorecardItem[] }`, oldest first (the app sorts a day by `timeOfDay`) |
| PUT | `/scorecard/:id` | Add `{ behavior, timeOfDay?, rating }` (`rating`: `positive` · `negative` · `neutral`; `timeOfDay`: `HH:MM`) with the client's UUID → `201`. **Idempotent:** repeating it returns the existing item with `200`. `400` past 60 items. An id that belongs to another user is a `404` |
| PATCH | `/scorecard/:id` | Change any of the three fields (`null` clears `timeOfDay`). No `If-Match`: the last write wins, because it is a personal awareness list |
| DELETE | `/scorecard/:id` | Remove it → `204` (`404` if missing or someone else's) |

On the web app, scorecard changes go through the outbox, so they work offline (§5). The scorecard isn't part of the export file yet.

### 2.11 Habit contracts (Phase 7)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/contracts` | `{ items: HabitContract[] }`: every contract of the user, oldest first |
| GET | `/habits/:habitId/contract` | One habit's contract (`404` if it has none, or the habit is someone else's) |
| PUT | `/habits/:habitId/contract` | Write or replace it with `{ commitment, consequence, partnerName?, signed? }` → `201` the first time, `200` after. **Idempotent.** `signed: true` stamps `signedAt` (kept if already signed); `signed: false` (the default) clears it. `404` for a habit that isn't the caller's |
| DELETE | `/habits/:habitId/contract` | Tear it up → `204` (`404` if missing or someone else's) |

One contract per habit; it goes with the habit. Like the scorecard, changes go through the outbox on the web (they work offline), and it isn't in the export file.

### 2.14 Environment audit (Phase 7)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/environment` | `{ spaces: EnvironmentSpace[] }` in display order (`sortOrder`, then oldest), each with its `cues` in the order added |
| PUT | `/environment/spaces/:id` | Add `{ name, kind }` (`kind`: `place` · `screen` · `people`) with the client's UUID, at the end → `201`. **Idempotent:** repeating it returns the existing space with `200`. `400` past 20 spaces. An id that belongs to another user is a `404` |
| PATCH | `/environment/spaces/:id` | Change the name and/or kind. No `If-Match`: the last write wins |
| DELETE | `/environment/spaces/:id` | Remove it and its cues → `204` (`404` if missing or someone else's) |
| PUT | `/environment/spaces/order` | `{ ids: [...] }` → `{ spaces }`. The listed spaces swap the positions they already hold. `404` if any id isn't the caller's |
| PUT | `/environment/cues/:id` | Add `{ spaceId, text, effect, change? }` (`effect`: `helps` · `hurts`; text and change up to 120 characters) → `201`, or `200` for a retry. `404` if the space isn't the caller's, `400` past 12 cues in a space |
| PATCH | `/environment/cues/:id` | Change `text`, `effect`, `change` (`null` clears it, and with it the done date) or `changeDoneOn` (`YYYY-MM-DD`, not later than today anywhere on Earth; `null` unticks). A done date on a cue with no change is ignored |
| DELETE | `/environment/cues/:id` | Remove it → `204` |

Like the scorecard, changes go through the outbox on the web app (they work offline), and it isn't part of the export file.

### 2.12 Insights (Phase 7)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/insights?days=` | The dashboard for the last `days` days, today included (`30`, `90` (default), `180` or `365`; anything else is `400 VALIDATION_FAILED`) |

Read-only and always the caller's own data. The response (`InsightsSchema`) has `overall` (consistency, full vs minimum, `fullShare`, slips, the never-miss-twice `recoveryRate`), `weeks` (consistency per calendar week), `weekdays` (seven entries, Sunday = 0) with `bestWeekday` / `worstWeekday` (null until each weekday has at least 4 settled days and they differ), `dayParts` (morning, afternoon and evening, each with `rate`, `periods`, `due`, `completed`, by the build habit's planned time) with `bestDayPart` / `worstDayPart` (null until at least two parts have 4 settled periods and differ), `habits` (one row each) and `plans` (used / worked, and each plan the slips named). The three time-of-day fields have defaults, so a monthly or annual review frozen before they existed still reads. Computed from the same `trackingPeriods()` as the Tracker, so only settled days count: today never does. The rows read are those from the window's first day on (`insightsWindowStart()`, `buildWindowInsights()`). **The web app doesn't call it:** it runs `buildWindowInsights()` on the check-ins, slip-ups and plans it already caches, so Insights work offline. The endpoint stays for other clients and for the integration tests.

### 2.13 Monthly & annual reviews (Phase 7)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/periodic-reviews` | Saved reviews, whole, newest first (`SavedPeriodicReviewSchema`: `kind`, `period`, `status`, `reflection`, the frozen `stats` of a completed review or `null` for a draft, `rate`, `completedAt`, `updatedAt`) |
| GET | `/periodic-reviews/:kind/:period` | A month (`monthly/2026-11`) or year (`annual/2026`): the saved review, or an empty draft with live stats. A period that hasn't started is `400 VALIDATION_FAILED` |
| PUT | `/periodic-reviews/:kind/:period` | Save the reflection as a draft (idempotent). `409 CONFLICT` once completed |
| POST | `/periodic-reviews/:kind/:period/complete` | Freeze the stats and the reflection. Needs a `focus` (else `400`); `409` if already completed |

The response (`PeriodicReviewSchema`) has `stats` (`insights` for the whole period, `previousRate`, and `identities`: the integrity report), `reflection` (wins, challenges, lessons, focus, rating, and for an annual review `values` and an `integrity` answer per identity, which must be the caller's own) and `inProgress`. Always the caller's own data, and there is no `If-Match` (a later save wins). Both `GET`s build the review with `periodicReviewOf()` and `periodStatsToShow()` (frozen once completed, else live). **On the web** the list is the one query: a review is shown from it, with a draft's stats computed on the device by `buildPeriodStats()`, so any review opens offline; a draft is saved through the outbox; **completing** stays online only (it freezes the stats on the server).

### 2.15 Sync (Phase 8)
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/sync/pull?cursor=` | Everything that changed since `cursor`, and the keys of everything deleted since. Without a cursor, everything (`full: true`) |

The response (`SyncPullResponseSchema`) has the next `cursor`, `full`, `settings` (null when unchanged) and, for each collection (`identities`, `habits`, `entries`, `plans`, `slipUps`, `reviews`, `periodicReviews`, `scorecard`, `contracts`, `spaces`, `cues`), `{ changed, deleted }`. Records have the same shapes as the list endpoints (each module's mapper builds them); a space comes without its cues, which have their own collection. `deleted` holds **sync keys** (`syncKeys` in `@habit/shared`): the record's natural key, so it means the same on every device (`habitId:date` for a check-in, `weekStart` for a weekly review, `kind:period` for a monthly or annual one, `habitId` for a contract, else the id). Everything is read in one `REPEATABLE READ` transaction, scoped by the caller's `userId`.

- **Changes** are the rows with `updated_at >= cursor`. The next cursor is 60 s before the pull started (`SYNC_CURSOR_OVERLAP_MS`), so a change committed during the pull, or stamped by a server whose clock is slightly behind, comes again next time. Records are merged by key, so a repeat is harmless.
- **Deletions** are recorded by database triggers into `sync_tombstones`, never by app code, so cascades (a habit's check-ins, a space's cues) and imports are recorded too. Creating a record with the same key again removes its tombstone. A soft-deleted plan is sent as a deletion.
- **A cursor older than `SYNC_TOMBSTONE_RETENTION_DAYS` (180)**, or from the future, gets everything again. Each pull forgets the caller's deletions older than that.
- An invalid cursor is `400 VALIDATION_FAILED`.

**What is sent.** The worker (not an endpoint) sends `{ title, body, url, tag }` (`PushPayloadSchema`). A habit reminder goes out at the habit's intention time in the user's time zone, for habits that are active, due today and not yet checked in (a done, minimum, skipped or missed day is "handled"). The review reminder goes out at 18:00 on the user's review day unless a review was completed in the last 6 days. Each reminder is sent once (`reminders_sent`), and at most 30 minutes (3 hours for the review) after its time, so a restarted worker catches up but never sends yesterday's. The rules are `dueReminders()` in `@habit/shared`.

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

**Details (as implemented in Phase 1)**
- **Access token:** HS256 JWT with `sub` (user id) and `sid` (session id), signed with `JWT_SECRET`. The client keeps it in memory only and refreshes it when it is missing, about to expire (30 s margin), or refused. Concurrent requests share one refresh, and tabs take turns with the Web Locks API.
- **Revocation is immediate:** besides the JWT, `JwtAuthGuard` checks that the token's session is still active (one primary-key lookup), so a device signed out from Settings → Devices, a password change or a deleted account stops working on the very next request, not 15 minutes later.
- **Refresh cookie:** `refresh_token=<session id>.<secret>`, `HttpOnly; SameSite=Lax; Path=/api/v1/auth`, `Secure` in production. The database stores only a SHA-256 hash of the 256-bit secret. It slides: each rotation extends it to 30 days (`REFRESH_TOKEN_TTL_DAYS`).
- **Rotation and reuse detection:** every refresh replaces the token. Presenting the *previous* token within 30 seconds of a rotation only returns an access token (two tabs of one browser refreshing at the same moment). Any other old token means a copy was stolen: the whole session is revoked, for the thief and the owner alike.
- **At app start** a device that was signed in opens at once with the remembered account (id, email and name in `localStorage`) and the cached data, and calls `/auth/refresh` in the background: it never waits for the network, which can take a minute while the API wakes up (Render's free plan) or never answer on a bad connection. If the session is over it then goes to Log in; offline, the session is checked once the device is online again. Only a device with no remembered account waits for `/auth/refresh` before showing anything.

## 5. Sync & offline behaviour

**Model: the server is the single source of truth. Devices are smart caches.**

| # | Mechanism | Effect |
|---|-----------|--------|
| 1 | **Same account, same API** on every device | Phone and laptop always read and write the same data |
| 2 | **Pull on start, on focus, on reconnect, and every 60 s while visible** (`GET /sync/pull?cursor=`) | Opening the laptop shows the phone's latest check-ins within seconds, and a device back after months catches up in one request |
| 3 | **Optimistic updates** | Ticking a habit updates the screen instantly, and the request runs in the background |
| 4 | **Persisted cache** (IndexedDB), never expiring | The app opens instantly, and offline, with the last synced data, however long ago that was |
| 5 | **Persisted mutation queue** | Check-ins (and other edits) made offline are saved on the device and **sent in order when back online**, even after the app is closed and reopened |
| 6 | **Client UUIDs + idempotent `PUT`** | Replaying a queued request twice is harmless, so there are no duplicates |
| 7 | **Entries keyed by `(habitId, date)`** | A check-in for the same habit and day from two devices merges into one entry. The latest write wins |
| 8 | **`version` + `If-Match`** on habits, identities and review drafts | Edits from two devices at once don't silently overwrite each other. The client shows "Updated on another device. Reload or keep mine?" |
| 9 | **Sync status indicator** | Shows ✓ Synced, ⟳ Syncing, or ☁︎✕ "Offline: 3 changes waiting" |

**The outbox (persisted mutation queue, `apps/web/src/api/sync/`).** Offline-capable changes are registered operations (Phase 1: `settings.update`; Phase 2: `identity.create|update|status`, `habit.create|update|action|reorder`; Phase 3: `entry.put|delete`; Phase 4: `plan.create|update|delete`, `slip-up.log`; Phase 5: `review.save-draft`; Phase 7: `scorecard.create|update|delete`, `contract.save|delete`, `environment.space.create|update|delete|reorder`, `environment.cue.create|update|delete`, `periodic-review.save-draft`). The records with no soft delete (scorecard items, contracts, spaces, cues) answer a repeated `DELETE` with `404`; their operations count that as done, so the send stays idempotent. An operation can edit more than one cached query (`alsoUpdates`): a slip-up updates the slip-up log, the day's check-in and, with "Save as a new if-then plan", the plans, just like the server's transaction. Enqueuing a change applies it to the cache at once, saves it in IndexedDB, and sends it in order, one at a time. A transient failure (offline, network error, 5xx, 429) keeps it and retries with back-off or when the device is back online; an ended session keeps it until the same account logs in again; any other 4xx drops it, reports "… couldn't be saved" and refetches the server's version. A `409 VERSION_CONFLICT` on an edit that can be rebased (habits, identities, plans) becomes a **conflict** instead: the dialog asks "Use the latest version" (keep the other device's) or "Keep my changes" (the same changes are queued again on top of the latest version). The optimistic updates use the same shared functions as the API, and an edit's optimistic version is `max(current, base + 1)`, so edits queued offline chain correctly and a refetch never counts one twice. Queued changes are re-applied on top of every refetch, so a background refresh never hides an unsent change. Queued changes are also re-applied when the cache is restored at start-up (it is saved a moment after each change), so a change made just before closing the app still shows on reopening offline. Only one tab sends at a time (Web Locks). Logging out deletes unsent changes after a warning; logging in as a different account drops the previous account's changes and cache.

**Conflict rules**

| Record | Rule |
|--------|------|
| HabitEntry | Last write wins (by server receive time). Low risk: it's one person's single tap |
| Habit, Identity, ObstaclePlan | Optimistic concurrency (`version`). On `409`, show the server copy and let the user choose |
| WeeklyReview draft | Same as above. A **completed** review is immutable |
| Delete vs edit | Archive or soft delete wins. Editing an archived record returns `409` with the archived copy |

**Plans and slip-ups on the device.** Both lists are short, so the web app caches all of them (`GET /plans`, and `GET /slip-ups?from=<the earliest habit start>`) and filters per habit on the device: the slip-up log, the patterns, the plans offered when a slip is logged and the banner's recovery action all work offline. A plan's use ("Used 3 times · helped 2") is counted from the slip-ups, because an optimistic `+1` to `timesUsed` couldn't be told apart from the server's.

**Full offline-first sync (Phase 8, `api/sync/pull.ts`).** The device keeps a copy of everything the user has on the server (`SyncSnapshot`, query key `['sync']`, persisted with the rest of the cache) and the cursor of its last pull. One query drives it while someone is signed in: it calls `GET /sync/pull?cursor=` on start, on focus, on reconnect and every 60 s while visible, and merges the answer with the shared `applySyncPull()` (a full answer replaces the copy; otherwise deleted keys are removed and changed records replace theirs). Every collection query (settings, identities, habits, check-ins, plans, slip-ups, weekly and periodic reviews, scorecard, contracts, the audit) is then filled from the copy, in its endpoint's shape and order, with the outbox's unsent changes on top. So:
- **every screen has its data after one pull**, even one never opened on this device, and works offline from then on;
- **a long time offline is fine**: the cache on the device never expires (`CACHE_MAX_AGE_MS = Infinity`), and coming back is one pull of what changed (everything again only after 180 days);
- the collection queries never fetch on their own (`staleTime: Infinity`, no refetch on focus or interval). When one is invalidated (a change was sent or refused, an import finished, "pull to refresh") it asks for a pull. Pulls never overlap; one asked for while another runs gets a fresh pull after it, so a change sent meanwhile is never missed;
- the copy holds only what the server confirmed: a change the server refused disappears at the next pull, and unsent changes are re-applied on top every time.

The list endpoints stay (other clients, the tests, `GET /me/settings` as a fallback) but the web app no longer polls them. The write side is unchanged: the outbox (one request per change, in order, with its conflict handling).

**Check-ins on the device.** The copy has every check-in of the user (about 2,000 a year for 5 habits), so streaks, stats and the heatmap are computed on the device with the shared rules, offline too. In-memory cached data is never garbage-collected while the app is open (`gcTime: Infinity`; timers can't hold 30 days).

**Sessions after a long time offline.** A device stays logged in 30 days after its last use (`REFRESH_TOKEN_TTL_DAYS`). Offline longer than that, the app still opens with all its data and keeps queuing changes; once online it asks to log in again, and the queued changes are sent after logging in as the same account.

**What does *not* work offline:** signing up, logging in and resetting a password; completing a weekly, monthly or annual review (it freezes authoritative stats on the server); import and export; and the account settings (email and password, devices, reminders, deleting the account). The UI disables these with an "Available when online" hint. Everything else works offline: the Tracker, the Designer, slip-ups and plans, review drafts, the Scorecard, contracts, the Environment audit and Insights. The device needs to have pulled once while online (right after logging in); after that every screen has its data.

**Keeping the data on the device.** Once someone is signed in, the web app asks the browser to keep its storage (`navigator.storage.persist()`, `keepDataOnDevice()` in `lib/persistent-storage.ts`). Otherwise the browser may clear the cache and the queued changes when space runs low, and Safari clears a site's data after about seven days without a visit unless it's installed on the Home Screen. Chrome, Edge and Safari decide without asking; Firefox may ask the person.

**Future upgrades (only if needed)**
- **Real-time push** with Server-Sent Events (`GET /events`) so open devices update instantly, without waiting for focus or polling.
- **Batched push** (`POST /sync/push`): send many queued changes in one request. Not needed so far: the outbox sends changes one by one, in order, each with its own conflict handling, which also works after a long time offline.

## 6. Security checklist
- [x] HTTPS only (the hosts terminate TLS). HSTS (helmet). CORS allows only the web app origin.
- [x] Every repository query is scoped by `userId`, with a user-isolation test for each resource (Phase 1: sessions, profile, settings. Phase 2: identities, habits, including creates with another user's id and reorder. Phase 3: entries, export, and importing a file whose ids belong to another account. Phase 4: plans and slip-ups, including creates with another user's habit or id, and slips naming another user's plan). *Keep doing this in every phase.*
- [x] Passwords hashed with argon2id. Refresh tokens stored hashed, rotated, with reuse detection.
- [x] Rate limiting on auth. Generic login errors ("Email or password is incorrect").
- [x] Input validated with Zod at the edge. Payload size limits (Express's 100 kB JSON default; 10 MB for `POST /import` only).
- [x] No secrets or personal data in logs (authorization, cookies and set-cookie are redacted; bodies aren't logged). Request IDs for tracing.
- [x] Account deletion removes all data *(Phase 1)*. Export gives the user all of their data *(Phase 3)*.
- [ ] Dependencies scanned in CI (for example `pnpm audit` / Dependabot).
