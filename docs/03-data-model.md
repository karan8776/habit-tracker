# 03 · Data Model

| What | Where |
|------|-------|
| TypeScript types + Zod schemas (shared by web and API) | `packages/shared/src/types.ts`, `schemas.ts` |
| Database tables & migrations (source of truth) | `apps/api/prisma/schema.prisma` |
| Derived-metric functions (§5) | `packages/shared/src/tracker/` (`schedule.ts`, `periods.ts`, `streaks.ts`, `stats.ts`, `today.ts`); slip patterns in `packages/shared/src/slip-ups/patterns.ts`; `review.ts` comes in Phase 5 |

## 1. Entity overview

```
User 1 ──< Session                (one per logged-in device)
  │  └──1 Settings
  │  └──< PushSubscription        (later)
  │
  └──< Identity 1 ──< Habit 1 ──< HabitEntry        (one entry per habit per day)
                         │  └──< ObstaclePlan      (if-then plans)
                         │  └──< SlipUp            (log of slips, may reference a plan)
                         └─ (snapshot) ── WeeklyReview.habitStats[]

Every record below User is owned by exactly one user (userId).
ScorecardItem, HabitContract, EnvironmentSpace 1 ──< EnvironmentCue (Phase 7)
```

## 2. Shared types

```ts
type ID = string;          // crypto.randomUUID()
type ISODateTime = string; // "2026-11-28T07:15:00.000Z" (timestamps only)
type LocalDate = string;   // "2026-11-28" in the user's LOCAL calendar (all day-level data)

type Law = 'obvious' | 'attractive' | 'easy' | 'satisfying';

type SlipCategory =
  | 'time' | 'energy' | 'environment' | 'social'
  | 'emotional' | 'travel' | 'health' | 'forgot' | 'other';

/** Server-managed fields on every user-owned record (clients never set them). */
interface RecordMeta {
  userId: ID;               // owner: every query is scoped by it
  version: number;          // starts at 1, +1 on every update; used with If-Match → 409 on conflict
  createdAt: ISODateTime;
  updatedAt: ISODateTime;   // set by the server
  deletedAt?: ISODateTime;  // soft delete where applicable
}
```

> **Why `LocalDate` strings?** A check-in belongs to a *calendar day*, not a moment in time. Storing `"2026-11-28"` keeps it on the right day after time-zone changes and DST shifts.
> - The **client** decides "today" from the device's local date and sends it explicitly (`PUT /habits/:id/entries/2026-11-28`).
> - The **server** never guesses the day from a timestamp. It uses `settings.timezone` only for scheduled work (reminders, review prompts).
>
> **Why client-generated IDs?** Records can be created offline and retried safely. See [06 · API & Sync §1](06-api-and-sync.md#1-conventions).

## 3. Entities

### 3.1 Identity
```ts
interface Identity extends RecordMeta {
  id: ID;
  statement: string;          // "I am a healthy person who moves every day"
  why?: string;               // the deeper reason / outcome it serves
  goal?: string;              // optional outcome goal for context ("Run a 10K in March")
  status: 'active' | 'archived';
}
```

### 3.2 Habit
```ts
type HabitKind = 'build' | 'break';

type Schedule =
  | { type: 'daily' }
  | { type: 'specificDays'; days: number[] }      // 0 = Sun … 6 = Sat
  | { type: 'timesPerWeek'; times: number };     // 1–7, any days

type Measure =
  | { type: 'check' }                             // yes / no
  | { type: 'count'; target: number; unit: string }     // 20 push-ups
  | { type: 'duration'; targetMinutes: number };        // 30 min reading

/** For 'build' habits the four laws read as written.
 *  For 'break' habits the same slots hold the INVERSION:
 *  obvious→invisible, attractive→unattractive, easy→difficult, satisfying→unsatisfying. */
interface FourLawsDesign {
  obvious: {
    implementationIntention: { behavior: string; time: string; location: string }; // required for build
    habitStack?: { afterHabitId?: ID; anchor: string };   // "After I pour my morning coffee"
    environmentCue?: string;                               // "Put the book on my pillow"
  };
  attractive: {
    temptationBundle?: string;   // "Only listen to my podcast while walking"
    reframe?: string;            // "I GET to build my strength"
    motivationRitual?: string;   // "3 deep breaths + favourite song before starting"
    culture?: string;            // group / people for whom this is normal
  };
  easy: {
    twoMinuteVersion: string;    // REQUIRED: "Put on running shoes"
    frictionReducers: string[];  // "Lay out clothes the night before"
    commitmentDevice?: string;   // "Book the class in advance"
  };
  satisfying: {
    immediateReward?: string;    // "Coffee on the balcony afterwards"
    accountabilityPartner?: string;
  };
}

interface HabitLevelChange { date: LocalDate; level: number; measure: Measure; note?: string; }

interface Habit extends RecordMeta {
  id: ID;
  identityId?: ID;
  kind: HabitKind;
  name: string;                 // short label: "Morning run"
  fullVersion?: string;         // what "done" looks like at the current level
  design: FourLawsDesign;
  schedule: Schedule;           // current schedule; break habits default to { type: 'daily' }
  scheduleHistory: { from: LocalDate; schedule: Schedule }[]; // so edits never rewrite past due days
  measure: Measure;
  level: number;                // starts at 1; Goldilocks level-ups increment it
  levelHistory: HabitLevelChange[];
  startDate: LocalDate;         // no due days before this
  status: 'active' | 'paused' | 'archived';
  pausePeriods: { from: LocalDate; to?: LocalDate }[]; // paused days are not due (no misses accrue)
  color: string;                // token name, e.g. "teal"
  icon?: string;                // emoji or icon name
  sortOrder: number;
}
```

**As implemented in Phase 2** (`packages/shared/src/designer/`: `schemas.ts`, `habit-changes.ts`, `habit-card.ts`)
- The API sends optional columns as `null` (`why`, `goal`, `identityId`, `icon`, `fullVersion`); optional design fields are left out. Clients don't receive `userId`.
- `implementationIntention.time` is `HH:MM` (24-hour), so Today can sort by it and reminders can use it.
- **Histories start at creation:** `scheduleHistory = [{ from: startDate, schedule }]` and `levelHistory = [{ date: startDate, level: 1, measure }]`. A schedule or measure edit adds an entry from `today` (replacing one made the same day, and never dated before the previous change), so past due days and past targets keep the values they had. Before the habit starts, an edit replaces the first entry, and moving the start date restarts both histories.
- **Pause periods** are inclusive on both ends; `to` is missing while open. Resuming sets `to` to the day before (a pause resumed the same day is removed). Archiving also opens a period, so archived days aren't due either: Phase 3's `isDue()` can rely on `pausePeriods` alone, and restoring a habit doesn't create misses for the archived weeks.
- **Break habits** always have a `check` measure (a clean day is a `done`) and don't use the intention, habit stack, 2-minute version or motivation ritual.
- **Versions:** every content or status change bumps `version`; reordering (`sortOrder`) doesn't, so it never causes a conflict.

### 3.3 HabitEntry (one per habit per day)
```ts
type EntryStatus =
  | 'done'      // build: full version done   | break: stayed clean today
  | 'minimum'   // build: 2-minute version     | break: n/a
  | 'skipped'   // planned rest / excused (sick, travel): NEUTRAL
  | 'missed';   // build: explicitly missed    | break: slipped

interface HabitEntry extends RecordMeta {
  id: ID;
  habitId: ID;
  date: LocalDate;
  status: EntryStatus;
  value?: number;      // count or minutes, for count/duration measures
  note?: string;
  skipReason?: string;
}
```
**Constraint:** unique `[habitId+date]`. Logging again on the same day updates the existing entry.

**As implemented in Phase 3** (`packages/shared/src/tracker/schemas.ts`)
- The id is generated by the server: the entry is identified by `(habitId, date)`. Optional fields are `null` in responses.
- A `PUT` replaces the whole check-in (fields left out are cleared). `value` only goes with `done` / `minimum`, `skipReason` only with `skipped`, and a break habit has no `minimum`.
- With a value, the status follows from the target that applied that day (`levelHistory`): ≥ target is `done`, more than 0 is `minimum` (`normalizedCheckIn`). Raising the target later never rewrites past days.
- Check-ins can't be before the habit's start date or after today.

### 3.4 ObstaclePlan (if-then plan)
```ts
interface ObstaclePlan extends RecordMeta {
  id: ID;
  habitId: ID;
  category: SlipCategory;
  ifTrigger: string;    // "If I get home after 9pm…"
  thenResponse: string; // "…then I do the 2-minute version: 1 page before bed"
  timesUsed: number;    // incremented when a SlipUp says this plan was used
  active: boolean;
}
```

### 3.5 SlipUp
```ts
interface SlipUp extends RecordMeta {
  id: ID;
  habitId: ID;
  date: LocalDate;
  category: SlipCategory;
  whatHappened: string;        // short, factual, no blame
  obstaclePlanId?: ID;         // which plan applied (if any)
  planOutcome?: 'used-worked' | 'used-failed' | 'not-used' | 'no-plan';
  lawToStrengthen?: Law;       // diagnosis: which law was weakest?
  recoveryAction: string;      // "Tomorrow 7am: shoes on + 5-minute walk"
  newPlanCreated?: ID;         // ObstaclePlan created from this slip
}
```

**As implemented in Phase 4** (`packages/shared/src/slip-ups/`: `schemas.ts`, `rules.ts`, `patterns.ts`, `text.ts`)
- **Plans are soft-deleted** (`deletedAt`, never sent in API responses, kept in exports), so a slip-up's `obstaclePlanId` keeps pointing at the plan it used. `timesUsed` is a server-kept counter: it doesn't bump `version`.
- **`planOutcome`** defaults to `no-plan`. `used-worked`, `used-failed` and `not-used` name a plan of the same habit (`not-used`: a plan covered it, but it wasn't used); only the two "used" outcomes count in `timesUsed` and in plan effectiveness. Optional fields are `null` in responses.
- **Logging a slip** sets the day's entry to `missed` unless it already is, keeping its note (`slipUpCheckIn`). Slip-ups are written once (v1 has no edit), on a day from the habit's start to today.
- Text is trimmed: `ifTrigger`, `thenResponse`, `whatHappened` and `recoveryAction` up to 200 characters each.

### 3.6 WeeklyReview
```ts
type HabitDecision = 'keep' | 'level-up' | 'scale-down' | 'redesign' | 'pause' | 'archive';

interface HabitWeekStats {          // frozen snapshot at review time
  habitId: ID; habitName: string;
  due: number; done: number; minimum: number; skipped: number; missed: number;
  consistency: number;              // 0–1
  recoveries: number;               // misses followed by a completion on the next due day
  slipUps: number;
}

interface WeeklyReview extends RecordMeta {
  id: ID;
  weekStart: LocalDate;             // unique; aligned to settings.weekStartsOn
  status: 'draft' | 'completed';
  habitStats: HabitWeekStats[];
  identityVotes: { identityId: ID; votes: number }[];
  reflection: {
    wins: string;
    challenges: string;
    lessons: string;
    identity: string;               // "Did my actions this week vote for who I want to be?"
  };
  decisions: { habitId: ID; decision: HabitDecision; lawToFix?: Law; note?: string;
               enjoyment?: 'chore' | 'ok' | 'enjoyable' }[];   // how the habit felt (Phase 7)
  focusNextWeek: string;            // one sentence
  weekRating?: 1 | 2 | 3 | 4 | 5;
  completedAt?: ISODateTime;
}
```

### 3.7 Settings (one per user, synced to every device)
```ts
interface Settings {
  userId: ID;                       // primary key
  weekStartsOn: 0 | 1;              // 0 = Sunday, 1 = Monday (default)
  reviewDay: number;                // 0–6, default Sunday
  timezone: string;                 // IANA, e.g. "Asia/Kolkata"; set at sign-up from the device
  theme: 'system' | 'light' | 'dark';
  onboardingDone: boolean;
  updatedAt: ISODateTime;
}
```

### 3.8 Account entities (backend only, never sent to the client in full)
```ts
interface User {
  id: ID;                   // generated by the server (UUIDv7), unlike user-owned records
  email: string;            // unique, case-insensitive
  passwordHash: string;     // argon2id, NEVER returned by the API
  name?: string;
  emailVerifiedAt?: ISODateTime;
  createdAt: ISODateTime; updatedAt: ISODateTime;
}

interface Session {         // one per logged-in device
  id: ID;                   // the refresh token is `<id>.<secret>`, so an old token names its session
  userId: ID;
  refreshTokenHash: string; // SHA-256 of the secret; only the hash is stored; rotated on every refresh
  previousTokenHash?: string; // the hash before the last rotation, accepted for 30 s (two tabs refreshing)
  rotatedAt?: ISODateTime;
  deviceName?: string;      // "Pixel 8 · Chrome"
  userAgent?: string;
  createdAt: ISODateTime; lastUsedAt: ISODateTime; expiresAt: ISODateTime;
  revokedAt?: ISODateTime;
}

interface PushSubscription {
  id: ID; userId: ID; sessionId?: ID;
  endpoint: string; p256dh: string; auth: string;
  createdAt: ISODateTime;
}
```

### 3.9 Later-phase entities
```ts
interface ScorecardItem extends RecordMeta {   // Habits Scorecard (awareness)
  id: ID; order: number; timeOfDay?: string;
  behavior: string; rating: 'positive' | 'negative' | 'neutral';
}

interface EnvironmentSpace {                   // Environment audit (Phase 7): a place, screen or people
  id: ID; name: string; kind: 'place' | 'screen' | 'people';
  sortOrder: number; cues: EnvironmentCue[];
}
interface EnvironmentCue {                     // what is in the space, and the one change planned for it
  id: ID; spaceId: ID; text: string; effect: 'helps' | 'hurts';
  change: string | null; changeDoneOn: LocalDate | null;   // a done date needs a change
}

interface HabitContract {                      // Habit Contract (Phase 7): one per habit, keyed by habitId
  habitId: ID;
  commitment: string; consequence: string;
  partnerName: string | null; signedAt: ISODateTime | null;
  createdAt: ISODateTime; updatedAt: ISODateTime;
}
```

### 3.10 Sync tombstones (Phase 8, backend only)
`sync_tombstones (user_id, collection, key, deleted_at)`, primary key `(user_id, collection, key)`, index `(user_id, deleted_at)`. One row per record deleted from a synced table, so `GET /sync/pull` can tell devices to remove it ([06 §2.15](06-api-and-sync.md#215-sync-phase-8)). Written only by triggers (`AFTER DELETE` records it, `AFTER INSERT` of the same key removes it), so cascades and imports are covered. `key` is the record's sync key (`syncKeys`). Not written while the account itself is being deleted. Kept for 180 days. Check-ins also get an index on `(user_id, updated_at)` for the pull.

## 4. PostgreSQL tables, constraints & indexes

Defined in Prisma (`apps/api/prisma/schema.prisma`). Columns are `snake_case`. Nested design objects use **JSONB**: they are always read and written as a whole habit, and Zod validates them at the API edge.

| Table | Key columns | Constraints & indexes |
|-------|-------------|-----------------------|
| `users` | `id uuid pk`, `email citext`, `password_hash` | `UNIQUE(email)` |
| `sessions` | `id`, `user_id → users`, `refresh_token_hash`, `previous_token_hash`, `rotated_at`, `device_name`, `user_agent`, `last_used_at`, `expires_at`, `revoked_at` | `INDEX(user_id)`, `UNIQUE(refresh_token_hash)` |
| `settings` | `user_id pk → users`, `week_starts_on`, `review_day`, `timezone`, `theme`, `onboarding_done` | `CHECK` on `week_starts_on` (0, 1), `review_day` (0–6) and `theme` |
| `identities` | `id`, `user_id`, `statement`, `why`, `goal`, `status`, `version` | `INDEX(user_id, status)`, `CHECK` on `status` and `version ≥ 1` |
| `habits` | `id`, `user_id`, `identity_id → identities` (`ON DELETE SET NULL`), `kind`, `name`, `icon`, `color`, `full_version`, `status`, `level`, `sort_order`, `start_date date`, `version`; **JSONB**: `design`, `schedule`, `schedule_history`, `measure`, `level_history`, `pause_periods` | `INDEX(user_id, status, sort_order)`, `INDEX(identity_id)`, `CHECK` on `kind`, `status`, `level`, `version` and the JSON value types |
| `habit_entries` | `id`, `user_id`, `habit_id → habits` (`ON DELETE CASCADE`), `date date`, `status`, `value double`, `note`, `skip_reason`, `version` | **`UNIQUE(habit_id, date)`**, `INDEX(user_id, date)`, `CHECK` on `status`, `value ≥ 0` and `version` |
| `obstacle_plans` | `id`, `user_id`, `habit_id → habits` (`ON DELETE CASCADE`), `category`, `if_trigger`, `then_response`, `times_used`, `active`, `version`, `deleted_at` | `INDEX(user_id, habit_id)`, `CHECK` on `category`, `times_used ≥ 0` and `version` |
| `slip_ups` | `id`, `user_id`, `habit_id → habits` (`ON DELETE CASCADE`), `date date`, `category`, `what_happened`, `obstacle_plan_id → obstacle_plans`, `plan_outcome`, `law_to_strengthen`, `recovery_action`, `new_plan_created → obstacle_plans` (both `ON DELETE SET NULL`), `version` | `INDEX(user_id, date)`, `INDEX(habit_id, date)`, `CHECK` on `category`, `plan_outcome`, `law_to_strengthen`, `version`, and "no plan names no plan" |
| `weekly_reviews` | `id`, `user_id`, `week_start date`, `status`, `version`; **JSONB**: `habit_stats`, `identity_votes`, `reflection`, `decisions` | **`UNIQUE(user_id, week_start)`** |
| `push_subscriptions` | `id`, `user_id → users`, `session_id → sessions` (nullable), `endpoint`, `p256dh`, `auth` | `UNIQUE(endpoint)`, `INDEX(user_id)`, `INDEX(session_id)`; all `ON DELETE CASCADE` |
| `reminders_sent` | `user_id → users`, `key`, `sent_at` | `PRIMARY KEY(user_id, key)`, `INDEX(sent_at)`. Rows older than 3 days are deleted |
| `scorecard_items` | `id`, `user_id → users` (`ON DELETE CASCADE`), `behavior`, `time_of_day`, `rating` | `INDEX(user_id, created_at)`, `CHECK` on `rating` and on `time_of_day` (`HH:MM` or null) |
| `environment_spaces` | `id`, `user_id → users` (`ON DELETE CASCADE`), `name`, `kind`, `sort_order` | `INDEX(user_id, sort_order)`, `CHECK` on `kind` and that the name isn't blank |
| `environment_cues` | `id`, `user_id → users`, `space_id → environment_spaces` (both `ON DELETE CASCADE`), `text`, `effect`, `change`, `change_done_on date` | `INDEX(user_id)`, `INDEX(space_id)`, `CHECK` on `effect`, blank `text` / `change`, and `change_done_on IS NULL OR change IS NOT NULL` |
| `habit_contracts` | `habit_id pk → habits` (`ON DELETE CASCADE`), `user_id → users` (`ON DELETE CASCADE`), `commitment`, `consequence`, `partner_name`, `signed_at` | `INDEX(user_id)`, `CHECK` that the commitment and consequence aren't blank |
| `periodic_reviews` | `id`, `user_id → users` (`ON DELETE CASCADE`), `kind`, `period`, `status`; **JSONB**: `reflection`, `stats` (frozen by `complete`), `completed_at` | **`UNIQUE(user_id, kind, period)`**, `CHECK` on `kind`, `status` and the `period` format |
| `password_reset_tokens` | `id`, `user_id → users`, `token_hash`, `expires_at`, `used_at` | `UNIQUE(token_hash)` (SHA-256: the token itself is never stored), `INDEX(user_id)` |

**Rules**
- Every child table has `user_id` (denormalised on purpose), so every query and index can filter by owner directly.
- Foreign keys use `ON DELETE CASCADE` from `users`, so account deletion removes everything.
- `version` is incremented in the same `UPDATE` (`… SET version = version + 1 WHERE id = $1 AND version = $2`). If no row matches, the API returns **409**.
- Migrations are created with `prisma migrate dev` and are **never edited after merge**. Fixes go in a new migration.

## 5. Derived metrics (pure functions in `packages/shared`)

These rules are the heart of the app. Each one needs thorough unit tests. The **web app** runs them for instant on-screen stats (offline too). The **API** runs the same code for authoritative results (weekly review snapshot, reminders).

### 5.1 Is a habit due on a date? `isDue(habit, date)`
- `false` if `date < startDate`, the habit is archived, or `date` falls inside a `pausePeriods` entry.
- Use the schedule that applied on `date` (the latest `scheduleHistory` entry with `from ≤ date`).
- `daily` → `true`. `specificDays` → weekday ∈ `days`.
- `timesPerWeek` → every day is *eligible*. Success is measured **per week** (see 5.3).

### 5.2 Effective status of a past due day
| Habit kind | Entry exists | No entry and day is over | Today, no entry yet |
|------------|--------------|--------------------------|---------------------|
| build | entry.status | **missed** | pending (never a miss) |
| break | entry.status | **unlogged** (neutral, prompt to back-fill) | pending |

*Completion* = `done` or `minimum`. `skipped` and `unlogged` are **neutral**: they neither break nor extend a streak.

### 5.3 Streaks: `currentStreak`, `bestStreak`
- **daily / specificDays:** count consecutive **due** days with a completion, walking back from the latest finished day. Neutral days are passed over. Today counts only once it is completed.
- **timesPerWeek:** count consecutive **weeks** where completions ≥ `times`. The current week only counts once it reaches the target.
- Streaks are shown, but they are **not** the headline metric (Goodhart's Law).

### 5.4 Never-miss-twice state: `neverMissTwiceState(habit, entries, today)`
Look at the most recent finished due periods (days, or weeks for `timesPerWeek`), ignoring neutral ones:

| State | Rule | UI message |
|-------|------|-----------|
| `on-track` | Last period was a completion (or there is no history) | — |
| `missed-once` | Last period missed, the one before it was not | "Missed yesterday. **Never miss twice**: do the 2-minute version today." |
| `missed-twice` | The last 2 or more periods were missed in a row | "Missing twice is the start of a new habit. Restart small today: *{twoMinuteVersion}*." |

Completing today resets the state to `on-track` straight away.

### 5.5 Consistency %
`consistency = completions / (dueDays − neutralDays)` over a window (7d / 30d / all-time). Show the split between **full** and **minimum** completions.

### 5.6 Recovery rate
Of all misses in the window, the share where the **next due period** was a completion. This is the "never miss twice" score.

### 5.7 Identity votes
The number of completions across all habits linked to an identity. For break habits, each clean day (`done`) is a vote.

### 5.8 Goldilocks suggestion (used by the Weekly Review)
| Condition (review week) | Suggestion |
|-------------------------|------------|
| Full-completion rate ≥ 90% **and** the previous week ≥ 90% | **Level up**: raise the target a small step (about 5–10%) |
| Consistency 60–89%, or mostly `minimum` completions | **Keep**: same level, strengthen one law |
| Consistency < 60% | **Scale down**: smaller target or fewer days, plus a Four-Laws diagnostic |
| 3 or more slip-ups with the same category | **Add or improve an if-then plan** for that category |

Thresholds are constants in `domain/review.ts` so they're easy to tune. The slip-up counts come from `slipPatterns()` (Phase 4).

*How it felt (Phase 7, [Weekly Review §10](modules/04-weekly-review.md#10-how-it-felt-phase-7)):* when the rules above give **Keep** and the habit felt like "a chore" in this review and in the previous week's **completed** review, the suggestion is **Redesign → Attractive** instead. A **Level up** suggestion stays, with a note that a bit more challenge can make the habit interesting again. Scale down is unchanged, and so is the obstacle-category rule (a redesign suggestion still names a slip category that came up 3 times).

### 5.9 As implemented in Phase 3 (`packages/shared/src/tracker/`)
- **One primitive.** `trackingPeriods(habit, entries, { today, weekStartsOn })` lists the periods the user is asked to show up for: each due day for `daily` / `specificDays`, each calendar week (aligned to `weekStartsOn`) for `timesPerWeek`. Streaks, never miss twice, consistency and recovery are all computed from it, so they never disagree. Each day uses the schedule that applied then, and paused (or archived) days are left out.
- **Partial weeks.** A `timesPerWeek` week with fewer eligible days (started mid-week, paused, or days skipped) has a pro-rated target: `min(eligible, ceil(times × eligible / 7))`. A 3×/week habit started on Saturday needs 1 that week; a week where every day was skipped is neutral. A week completed with some `minimum`s is `minimum`; a running week is `pending` until it reaches its target.
- **Break habits per week:** a week short of its target is `missed` only if a slip was logged, otherwise `unlogged` (neutral).
- **Consistency** (§5.5) sums `min(completions, target)` over `Σ target` of settled periods, so a 3×/week habit done 3 times is 100% and 2 of 3 is partial credit; doing more than the target doesn't count twice. A window (7d / 30d) includes the periods whose last day falls in it.
- **Recovery rate** (§5.6) looks at the next *settled* period after each miss (neutral ones passed over); the latest miss isn't judged until that period is settled.
- **Never miss twice** (§5.4): a completion logged *today* resets it, even for a week that isn't complete yet. An explicit slip today counts as a miss.
- **Identity votes** (§5.7) count every completion (`done` or `minimum`) on or after the habit's start date, archived habits' history included. Milestones (7, 21, 30, 66, 100) count one habit's completions.
- **Heatmap cells** use `dayStatus()`: `not-due` and `future` are blank, a `timesPerWeek` day without an entry is `open` (the week, not the day, is the unit), otherwise the effective status.
