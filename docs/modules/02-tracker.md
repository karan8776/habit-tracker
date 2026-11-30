# Module 2 · Tracker

> "What is immediately rewarded is repeated." (Ch. 15)
> "Never miss twice. Missing once is an accident. Missing twice is the start of a new habit." (Ch. 16)

## 1. Purpose
Make showing up **fast and satisfying**. Make progress **visible**. Catch a single miss **before it becomes two**.

## 2. User stories
| ID | As a user I want to… | So that… |
|----|----------------------|----------|
| TR-1 | see only the habits due today, with their cue (time · location · stack) | I know exactly what to do and when |
| TR-2 | mark a habit **done** with one tap | tracking takes seconds |
| TR-3 | log the **2-minute version** as "minimum" | showing up small still counts |
| TR-4 | **skip** with a reason (sick, travel, rest day) | planned breaks don't count as failure |
| TR-5 | log a value for count or duration habits | I can track progress, not just yes or no |
| TR-6 | mark a break habit as **clean** or **slipped** | bad-habit tracking works too |
| TR-7 | get immediate feedback (animation, streak, identity vote) | it feels satisfying (Law 4) |
| TR-8 | see a **"never miss twice"** banner after a miss | I recover the next day |
| TR-9 | see a calendar heatmap and stats for each habit | I can see my consistency |
| TR-10 | edit or back-fill past days | my record stays accurate if I forget to log |
| TR-11 | export and import all my data as JSON | my data is safe and portable |
| TR-12 | check in on my phone and see it on my laptop | both devices always agree |
| TR-13 | check in while offline | a bad signal never stops me logging |

## 3. Functional requirements

### 3.1 Today view
- Shows active habits where `isDue(habit, today)`. `timesPerWeek` habits show progress such as `2 / 3 this week` and stay visible until the target is met.
- Sorted by the time in the implementation intention, then by `sortOrder`.
- Header: date, completed / due count, and a rotating identity or book quote.
- **Banners** (in priority order): never-miss-twice alerts → weekly review ready.

### 3.2 Check-in interactions
| Action | Gesture | Result |
|--------|---------|--------|
| Done | tap checkbox | upsert entry `done`. Count and duration habits open a number pad first |
| Minimum | ⋯ → "Did the 2-minute version" | entry `minimum` |
| Skip | ⋯ → "Skip" + reason | entry `skipped` (neutral) |
| Slipped / missed | ⋯ → "I slipped" | entry `missed`, then the **slip-up sheet** opens (Module 3) |
| Undo | tap again or the toast "Undo" | removes or reverts the entry |
| Note | ⋯ → "Add note" | `entry.note` |

For count and duration habits, logging a value ≥ target means `done`. A value below target means `minimum` if it is > 0.

### 3.3 Feedback (Law 4)
- A check animation and a short toast: "🔥 13 · +1 vote for *I am a runner*".
- On milestones (7, 21, 30, 66, 100 completions) show a small celebration and a book-themed message. *(66 days is a commonly cited average from habit-formation research. Show it as motivation, not as a deadline.)*

### 3.4 Habit detail: stats & heatmap
- Current and best streak, consistency 7d / 30d / all-time (full vs minimum split), recovery rate, total identity votes.
- About 12-week heatmap (rows = weekdays, columns = weeks). Not-due days are blank. Tap a week to open its days (full-size rows), then a day to edit its entry.

### 3.5 Never-miss-twice engine
Uses `neverMissTwiceState()` from [Data Model §5.4](../03-data-model.md#54-never-miss-twice-state-nevermisstwicestatehabit-entries-today).
- `missed-once`: amber banner with the 2-minute version and a "Do it" button (logs `minimum`).
- `missed-twice`: a calm "restart small" card, with an optional link to redesign the habit or add an if-then plan.

### 3.6 Sync & offline check-ins
- Each check-in is `PUT /habits/:habitId/entries/:date`. It is **optimistic** (the UI updates first) and **idempotent** (safe to retry).
- Offline check-ins go into the **persisted mutation queue** and are sent in order when back online ([06 §5](../06-api-and-sync.md#5-sync--offline-behaviour)).
- The Today view and Habit detail refetch on focus, on reconnect and every 60 s, so the other device's check-ins appear.
- The sync status indicator is in the Today header.

### 3.7 Data export / import
JSON export and import in Settings, through `GET /export` and `POST /import` ([06 §2.8](../06-api-and-sync.md#28-data-portability)).

## 4. Business rules & edge cases
1. One entry per habit per day (unique index). Re-logging updates it.
2. "Today" is computed from the **device's local date** whenever the app opens or regains focus. A tab left open past midnight rolls over to the new day.
3. Future dates can't be logged.
4. A day with no entry counts as missed only after it is over. Today is always *pending*.
5. Break habits with no entry are *unlogged* (neutral) and show a "log yesterday?" prompt.
6. Paused periods and days before `startDate` are not due.
7. Skips are neutral but **counted and shown in the weekly review**, so they can't quietly replace real effort.
8. Changing the schedule applies from today. Past due days use the schedule that was active then (`habit.scheduleHistory`), so past stats never change.

## 5. Domain functions (in `packages/shared`, with unit tests)
`toLocalDate`, `isDue`, `dueDatesInRange`, `effectiveStatus`, `currentStreak`, `bestStreak`, `neverMissTwiceState`, `consistency`, `recoveryRate`, `identityVotes`, `weekProgress` (for `timesPerWeek`).

Must-test edge cases: month and year boundaries, DST changes, leap day, `specificDays` with gaps, `timesPerWeek` across week boundaries, pause and resume, a habit started mid-week, a break habit with unlogged days.

## 6. Components & API
**API** ([06 §2.5](../06-api-and-sync.md#25-entries--check-ins-module-2)): `GET /entries?from&to&habitId`, `PUT /habits/:habitId/entries/:date`, `DELETE /habits/:habitId/entries/:date`, plus `GET /export` and `POST /import`. Prisma table: `habit_entries` (`UNIQUE(habit_id, date)`).

**Components:** `TodayPage`, `TodaySummary` (greeting, progress ring, week strip), `TodayHabitCard`, `CheckInSheet`, `NumberPad`, `RecoveryBanner`, `Toast`, `SyncStatus`, `HabitDetailPage`, `StatsGrid`, `Heatmap`, `DayEditSheet`, `BackupPanel`.

## 7. Acceptance criteria
- [x] Today shows exactly the habits due today, with their cue text. *(`TodayPage.test.tsx`; the rules: `today.test.ts`)*
- [x] Done, minimum, skip, slipped and undo all work, and the UI updates instantly. *(`TodayPage.test.tsx`, e2e `tracker.spec.ts`)*
- [x] After one missed day, the never-miss-twice banner appears with the 2-minute version. After a completion it disappears. *(`TodayPage.test.tsx`, e2e)*
- [x] Streak, consistency and recovery rate match hand-calculated test fixtures. *(`streaks.test.ts`, `stats.test.ts`, and the same fixture on the habit page: `HabitProgress.test.tsx`)*
- [x] The heatmap shows the 4 states clearly without relying on colour. *(solid / half / hatched / outline, with a text label on every day and a legend)*
- [x] Past days can be edited, and stats recompute. *(`HabitProgress.test.tsx`)*
- [x] Export → wipe → import restores identical data. *(`export.e2e-spec.ts`: export, delete the account, import into a new one, export again: equal)*
- [x] A check-in on one device appears on the other on focus, or within 60 s if both are open (two-device e2e test).
- [x] Check-ins made offline are queued, survive closing the app, and sync when back online without duplicates. *(`TodayPage.test.tsx`, e2e with an offline reload)*

## 8. As implemented (Phase 3)
- **Domain:** `packages/shared/src/tracker/`. Every metric is computed from `trackingPeriods()` (a due day, or a calendar week for `timesPerWeek` with a pro-rated target), so streaks, never miss twice, consistency and recovery always agree. See [Data Model §5](../03-data-model.md#5-derived-metrics-pure-functions-in-packagesshared).
- **Tap:** check habits are done in one tap, count and duration habits open the number pad, and tapping a completed habit again undoes it. Every check-in toast has **Undo** (it restores the day as it was).
- **The ⋯ sheet** is also the heatmap's day editor: done (or the number pad), the 2-minute version, skip with a reason (Sick, Travel, Rest day or any text), I slipped, a note (once the day has an entry) and clear.
- **Break habits:** the tap logs a clean day; when yesterday is unlogged the row asks "Log yesterday? Clean / Slipped" (rule 5). Their banners have no "Do it": the day isn't over yet.
- **Banners** show for habits due today. Missed-once is amber with **Do it** (logs `minimum`); missed-twice is a calm "Restart small" card with **Redesign the habit** and (Phase 4) **Add an if-then plan**. Both offer **What got in the way?** (the slip-up flow) and, once a slip is logged, show its recovery action.
- **timesPerWeek** habits show `2 / 3 this week`; once the target is met on an earlier day they leave Today (they stay on the day it is met, so it can be undone).
- **Milestones** count the habit's completions (its votes): 7, 21, 30, 66 and 100.
- **Export / import** (Settings → Your data) is online only, and import waits until queued changes have synced. *Add what's missing* keeps everything already in the account; *Replace everything* restores the file exactly, preferences included.
