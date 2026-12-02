# 04 · UX & Navigation

## 1. Navigation

Mobile-first. Bottom tab bar on phones, a left sidebar on wide screens.

| Tab | Route | Purpose |
|-----|-------|---------|
| **Today** | `/` | Check in on today's due habits, recovery banners |
| **Habits** | `/habits` | List of identities and habits, plus "New habit" |
| **Review** | `/review` | Start or continue this week's review, see past reviews |
| **Settings** | `/settings` | Account, devices, preferences, data export, log out |

Other routes:

| Route | Screen |
|-------|--------|
| `/signup` · `/login` | Create an account / log in (the only screens available when logged out) |
| `/settings/devices` | Logged-in devices, with sign-out for each |
| `/habits/new` | Habit Designer wizard |
| `/habits/:id` | Habit detail (stats, heatmap, design card, if-then plans, slip-ups) |
| `/habits/:id/edit` | Designer in edit mode |
| `/identities/:id` | Identity detail (linked habits, vote count) |
| `/slip/:habitId?date=` | Slip-up flow (also opens as a bottom sheet from Today) |
| `/review/:weekStart` | Weekly review wizard or read-only summary |
| `/habits/scorecard` | [Habits Scorecard](modules/05-scorecard.md) |
| `/habits/insights` | [Insights dashboard](modules/07-insights.md) |
| `/habits/:id/contract` | [Habit Contract](modules/06-contract.md) |
| `/habits/environment` | [Environment audit](modules/09-environment-audit.md) |
| `/review/periodic` | [Monthly & annual review](modules/08-periodic-review.md), with the integrity report |

## 2. Screens

### 2.0 Sign up / Log in
- **Sign up:** email, password (min 10 chars, strength hint), optional name. The time zone is detected from the device and editable later.
- **Log in:** email, password. The device name is filled in automatically ("Chrome on Android") so it appears in the Devices list.
- A friendly error never reveals whether an email exists ("Email or password is incorrect").
- After logging in on a **second device**, all habits and history appear straight away.

### 2.1 Today
```
┌──────────────────────────────────────┐
│ Saturday, 28 Nov   ✓ Synced  ● 3/5   │
│ "Every action is a vote for who      │
│  you want to become."                │
├──────────────────────────────────────┤
│ ⚠ Never miss twice                   │
│ You missed Reading yesterday.        │
│ 2-min version: read 1 page   [Do it] │
├──────────────────────────────────────┤
│ ☐ 🏃 Morning run       7:00 · Park    │
│      after: coffee      🔥 12  ⋯      │
│ ✔ 📖 Read              21:30 · Bed    │
│ ◐ 🧘 Meditate  (minimum logged)       │
│ ☐ 🚭 No phone in bed   (break)        │
├──────────────────────────────────────┤
│  Today  ·  Habits  ·  Review  ·  ⚙   │
└──────────────────────────────────────┘
```
- **Tap** the checkbox to mark **done**. Count and duration habits open a quick number pad.
- **⋯ / long-press** opens a sheet: *Did the 2-minute version* · *Skip (reason)* · *I slipped* · *Add note*.
- Each row shows the implementation intention (time · location) and the habit stack anchor, so the cue is always visible (Law 1).
- **Immediate feedback** on completion (Law 4): a short animation, the streak count goes up, and a message like "+1 vote for *I am a reader*".
- On the review day, a banner says "Your weekly review is ready (10 min)".

### 2.2 Habits list
- Grouped by **Identity**, with each identity statement as the group header and its vote count.
- Each habit card shows its name, a 7-day mini-heatmap, consistency %, and its never-miss-twice state.
- Filter: Active / Paused / Archived. Hold a card and drag it to reorder (or ⋯ → Move up / Move down).

### 2.3 Habit Designer (wizard)
A step-by-step flow with one law per screen, a progress bar, and a live **Habit Card** preview. Full detail is in the [Habit Designer spec](modules/01-habit-designer.md).

```
Identity → Basics → 1 Obvious → 2 Attractive → 3 Easy → 4 Satisfying → Schedule → Slip-up plans → Review card
```

### 2.4 Habit detail
- Header: a hero in the habit's colour with its emoji, name, identity, kind and level. **⋯** holds the status actions (edit design / pause or resume / archive or restore); a paused or archived habit also says so under the hero, with Resume / Restore.
- Four sections (a segmented control; a link can open one with `#design`, `#plans` or `#slip-ups`):
  - **Progress.** Stats: consistency (7d / 30d / all) and recovery rate first, then current and best streak, and votes. **Calendar heatmap** (about 12 weeks): full = solid, minimum = half, skipped = hatched, missed = outline, future = empty. Tap a week to open its days, then a day to edit it.
  - **Design.** The **Habit Card**: the Four Laws design written out as sentences.
  - **Plans.** **If-then plans** list (add / edit / disable).
  - **Slip-ups.** Patterns and the **slip-up log**, newest first.

### 2.5 Slip-up flow (bottom sheet)
`What happened? (category + note)` → `Did an if-then plan apply?` → `Which law failed?` → `Recovery action for next time` → optionally `Save as a new if-then plan`. Detail is in the [Slip-up Planner spec](modules/03-slip-up-planner.md).

### 2.6 Weekly Review (wizard)
`Scoreboard` → `Wins` → `Slips & patterns` → `Habit by habit (decision)` → `Identity check` → `Next week's focus` → `Summary`. Detail is in the [Weekly Review spec](modules/04-weekly-review.md).

### 2.7 Settings
| Section | Items |
|---------|-------|
| Account | Name, email, change password, **Log out**, **Delete account** (with confirmation) |
| Devices | Each logged-in device with its last-used time · "Sign out" for each · "Sign out all other devices" |
| Preferences | Week starts on · Review day · Time zone · Theme (synced to all devices) |
| Data | **Export data** (JSON) · **Import data** |
| About | The core ideas of the book in brief |

### 2.8 Sync status & offline
| State | Indicator (Today header + Settings) | Behaviour |
|-------|-------------------------------------|-----------|
| Synced | ✓ Synced | — |
| Syncing | ⟳ Syncing… | Requests in flight |
| Offline | ☁︎✕ Offline · 3 changes waiting | Check-ins and other changes still work and are queued. Online-only actions (logging in, completing a review, import / export, account settings) are disabled with the hint "Available when online" |
| Conflict | Dialog: "This habit was updated on another device." | Buttons: **Use the latest version** / **Keep my changes** |
| Logged out (session expired or revoked) | Redirect to Log in | Queued changes are kept and sent after logging in again |

Every screen works offline once the device has synced once (Phase 8 full sync): one pull fills them all, and the data on the device never expires, so the app can stay offline for weeks or months and catch up in one request when it's back.

## 3. Key flows

### Flow A: first launch (onboarding)
1. Welcome screen: "Build a system, not just goals" (3 short cards: Identity, Four Laws, Never miss twice).
2. **Sign up** (email + password). The time zone is detected automatically.
3. Write your first **identity** statement (with examples).
4. Design your first habit in the Designer. The flow requires the 2-minute version.
5. Land on **Today** with the new habit.

### Flow A2: adding a second device (laptop)
1. Open the app URL in the laptop browser → **Log in**.
2. Every identity, habit and check-in from the phone is already there.
3. From now on, a check-in on either device appears on the other when you open it (or within about 60 s if both are open).

### Flow A3: offline check-in
1. At the gym with no signal: tap ✔ on "Workout". It is marked done instantly, and the header shows "Offline · 1 change waiting".
2. Signal returns (even after closing the app): the change is sent automatically, and the header shows "✓ Synced".

### Flow B: daily check-in (< 10 seconds)
Open the app → Today → tap ✔. Done.

### Flow C: miss → recovery
1. Day ends without a check-in on a build habit, so it counts as a miss.
2. Next day, Today shows the **Never miss twice** banner with the 2-minute version and a "Do it" button.
3. Optional "What got in the way?" link opens the slip-up flow.

### Flow D: weekly review
On the review day, the banner opens the review. Stats are pre-filled. The user writes short reflections and picks a decision for each habit. Accepted decisions are **applied** to the habits (for example, level up changes the target).

## 4. Tone & copy guidelines
- Use **encouraging and specific** language. Never use "failed", "lost your streak" or red error states for misses.
- Use the book's language where it helps: *"vote"*, *"2-minute version"*, *"never miss twice"*, *"1% better"*.
- Keep empty states educational. For example, an empty heatmap says: *"Habits often look like they're doing nothing, then compound. Keep going: Plateau of Latent Potential."*

## 5. Visual & accessibility basics
- Light and dark themes. The palette uses design tokens (Tailwind theme).
- Never rely on colour alone. Heatmap cells also differ in fill pattern, and every state has a text label for screen readers.
- Tap targets ≥ 44 px. Everything is reachable by keyboard. Focus is visible.
- How it looks, moves and feels on a phone (motion, gestures, sheets, transitions) is specified in [08 · Mobile App Experience](08-mobile-app-experience.md).
