# 08 · Mobile App Experience

**Goal:** on a phone, the app should look and feel like a modern native app, not a website with forms. It should be quick to use with one thumb, give tactile and animated feedback, move smoothly between screens, and make checking in *satisfying* (Law 4).
**Why now:** Phases 0–4 work, and the app is mostly used from a phone, but it still looks like a responsive website. Doing this before Phase 5 means the Weekly Review is built on the new components instead of being redesigned later.
**Roadmap:** [Phase 4.5 · Mobile app experience](05-roadmap.md#phase-45--mobile-app-experience--size-l-split-into-9-stories), split into nine stories (UX-1 … UX-9), one PR each.

Behaviour stays the same unless a story says otherwise: same routes, same rules, same data, same offline outbox. This plan changes **how it looks, moves and feels**.

---

## 1. Where we are (audit on an iPhone-sized screen)

Screenshots of the current build at 393 × 852 (iPhone 15) with ~10 weeks of real-looking data.

| # | What you see today | Why it feels like a website | Fixed in |
|---|--------------------|-----------------------------|----------|
| 1 | A "Habit Tracker" brand bar on every screen, then a page title, then an intro paragraph | Website header. About 30% of the first screen is chrome and text before any content | UX-2 |
| 2 | On **Today**, two never-miss-twice banners fill the whole first screen. The habits start below the fold | The most important action (check in) needs a scroll | UX-4 |
| 3 | Check-in is a thin outline circle inside a "Due today" card with a descriptive subtitle. Progress is a sentence ("1 of 5 done today") | Reads like a form. No visual progress, no sense of momentum | UX-4, UX-5 |
| 4 | Pages swap instantly. Sheets and dialogs appear without motion. Buttons have no pressed state | Native apps always show where you came from and where you went, and respond to touch | UX-1, UX-2, UX-3 |
| 5 | Sheets have a close (×) button only. They can't be dragged down. No drag handle | Every mobile platform dismisses sheets with a swipe | UX-3 |
| 6 | **Habits** list: reorder with ↑ / ↓ buttons, "Open" text links, a filter made of three large buttons | The UX spec (§2.2) asks for a 7-day mini-heatmap, consistency and drag to reorder: none of these are there yet | UX-6 |
| 7 | **Habit detail**: a row of buttons (Edit design · Pause · Archive), stats in bordered boxes, a long page of stacked cards | Desktop dashboard layout. Heatmap days are 20–24 px, below the 44 px tap target (Phase 3 note) | UX-7 |
| 8 | **Designer** (9 steps): the tab bar stays visible, step chips overflow sideways, "Next" sits at the end of a long form | A focused flow should be full screen with its action always in reach | UX-8 |
| 9 | **Settings**: stacked web form cards | Native settings are grouped lists with rows, chevrons and switches | UX-9 |
| 10 | Loading shows text. Empty states are plain paragraphs | Apps show skeletons and friendly, illustrated empty states | UX-9 |
| 11 | All screens ship in **one 212 kB (gzip) JavaScript file**, the Designer included | Slower first load on a phone, and no room for new libraries | UX-1 |

What already works well and must be kept: optimistic check-ins (instant), offline outbox, safe-area padding, the bottom tab bar on phones, 44 px targets on most controls, accessible names and keyboard support, the encouraging tone (never red, never "failed"), light and dark themes, and the sidebar layout on laptops.

---

## 2. Research summary

What modern mobile apps (habit trackers in particular) do, and what the web platform supports as of late 2026.

| Capability | Support | Decision |
|------------|---------|----------|
| **View Transitions API** (same-document) | Chrome, Edge, Safari 18+, Firefox 144+ | **Use** for page transitions and shared-element morphs (habit card → detail). Browsers without it navigate instantly, which is fine |
| **React `<ViewTransition>` + `addTransitionType`** | Stable since React 19.3 (Sept 2026). This repo is on 19.3.1 | Use for in-page enter / exit / reorder animations that happen inside `startTransition`. Navigation uses React Router's `viewTransition` (below) |
| **React Router 8 `viewTransition`** on `Link` / `NavLink` / `navigate()`, plus `useViewTransitionState()` | Installed | Use for route changes. `useViewTransitionState()` sets `view-transition-name` only during the transition, so names never clash |
| **Motion for React** (`motion`, v14) with `LazyMotion` + `m` | React 18 / 19. About 6 kB for the first render by Motion's docs (11 kB measured here with `MotionConfig`, UX-1); feature bundles load after (`domAnimation`: animations, exit, tap; `domMax`: + drag, pan, layout) | **The one new runtime dependency.** Springs, gestures (swipe, drag-to-dismiss, drag-to-reorder), exit animations, animated numbers. Load `domMax` asynchronously after first paint |
| Bottom-sheet libraries | Vaul's maintenance is uncertain (its Vue port is deprecated). Base UI Drawer (`@base-ui/react` 1.9) has swipe-to-dismiss and snap points, and shadcn/ui moved to it | **Keep our own accessible `Sheet`** and add drag-to-dismiss with Motion (dragging starts from the handle and header, so it never fights with scrolling inside the sheet). If nested scrolling becomes a problem, switch to Base UI Drawer |
| **Haptics** | Android Chrome: `navigator.vibrate()` works. iOS Safari: no Vibration API. The `<input type="checkbox" switch>` trick (iOS 18+) is a hack, and is reported to stop working in iOS 26.5 | `lib/haptics.ts`: vibrate where supported, otherwise do nothing. **Never depend on haptics** for feedback. Use native `switch` inputs for settings toggles (iOS gives its own haptic where it does) |
| `@starting-style`, CSS transitions on `display` | Chrome, Safari 17.5+. Firefox behind a flag | OK for simple enter animations as progressive enhancement |
| Pull to refresh | Chrome on Android has it built in for installed apps. iOS installed apps don't | Custom pull-to-refresh on Today and Habits (refetch + flush the outbox), with `overscroll-behavior-y: contain` so both platforms behave the same |
| iOS edge swipe (back) | The system gesture and in-app swipes can collide | In-app horizontal swipes **never start within 24 px of a screen edge**, and every gesture has a button alternative |
| "Native feel" basics (web.dev, Microsoft PWA guidance) | Everywhere | No website header. `user-select: none` and no tap highlight on controls. `touch-action: manipulation`. System font (already used). `display-mode: standalone` tweaks. Safe areas (already used) |
| Gamification | Research suggests too much gamification (points, badges, leaderboards) can wear down intrinsic motivation | Celebrate **identity votes** and consistency, the book's language. No points, levels-as-XP or leaderboards |

Common patterns in today's best habit apps that fit this product: a **daily progress ring**, a **week strip** of small rings, **big tappable habit cards** in the habit's colour, a satisfying check animation with a haptic tick, **swipe to complete**, quick number entry for counted habits, a celebration when the day is complete, and calm handling of misses.

Sources are listed at the end of this document.

---

## 3. Design principles (rules every UX story follows)

1. **Thumb first.** Primary actions live in the lower half of the screen: tab bar, sticky action bars, a "+" button, bottom sheets.
2. **Content first.** No brand bar on phones. A large title collapses into a compact bar as you scroll. The first screen of Today shows habits.
3. **Every touch answers at once.** A pressed state on every control (slight scale and tint) plus the optimistic update the app already does.
4. **Motion explains.** It shows where something came from and where it went. UI motion is 150–300 ms; gestures use springs; a celebration is at most ~1.2 s and never blocks the next tap.
5. **Satisfying, not gamified** (Law 4). Celebrate votes for an identity. Misses are never red, and copy follows [UX §4](04-ux-and-navigation.md#4-tone--copy-guidelines).
6. **Reduced motion is a first-class mode.** With `prefers-reduced-motion`, non-essential motion is off (fades replace slides, no confetti). State changes stay visible through colour, icon and text.
7. **Every gesture has a visible alternative** (a button or a menu item) and a keyboard path. **Accessible names stay the same**, so screen readers and the existing tests keep working.
8. **Performance budget.** Animate only `transform` and `opacity`. Keep 60 fps on a mid-range Android phone. Initial JavaScript stayed below the original 212 kB gzip through UX-1 and UX-2 (route code-splitting paid for Motion). From UX-3 the CI baseline is **1 MB** gzip (a project decision, so Motion can animate the first screen directly), and from UX-5 the CSS baseline is **100 kB** (it had reached 9.8 of its 10 kB); the size check still prints the real numbers, so keep them close to what they were.
9. **Laptops still work.** The sidebar layout stays, sheets become centred dialogs from `sm`, and hover states remain.

---

## 4. Target experience

### 4.1 App shell
```
┌──────────────────────────────────────┐   Phone, scrolled to top:
│ Sun 29 Nov                 ✓ Synced  │   · large title (34 px), date eyebrow, sync pill
│ Today                                │   · no brand bar
│                                      │
│  …content…                           │   Scrolled down:
│                                      │   · title shrinks into a 44 px blurred top bar
├──────────────────────────────────────┤
│  ◉ Today   ◇ Habits   ▦ Review  ⚙︎   │   Tab bar: filled icon + sliding pill on the active tab,
└──────────────────────────────────────┘   tap the active tab again to scroll to top
```
- **Transitions:** switching tabs crossfades. Opening a detail screen slides it in from the right ("push"), going back slides it out ("pop"). The habit's icon and name morph from the card into the detail header (shared element).
- **Focused flows** (Designer, identity form, slip-up page, and the Weekly Review in Phase 5) are full screen: no tab bar, a top bar with **×** (close) or **‹** (back), and a **sticky bottom action bar** that stays above the on-screen keyboard.
- Each tab remembers its scroll position.
- `<meta name="theme-color">` follows the in-app theme (today it follows only the device theme), so the status bar matches when the theme is forced.

### 4.2 Today
```
┌──────────────────────────────────────┐
│ Sun 29 Nov                 ✓ Synced  │
│ Today                       ╭───╮    │  Progress ring: 1 of 5, fills with a spring
│ Good morning, Demo          │1/5│    │  when a habit is checked
│                             ╰───╯    │
│  M   T   W   T   F   S  [S]          │  Week strip: a mini ring per day (read-only)
│  ●   ●   ◕   ●   ◑   ●   ◔           │
├──────────────────────────────────────┤
│ ⚠ Restart small · Morning run   Do it│  Never-miss-twice: one line each, tap to expand.
│ ⚠ Never miss twice · Strength  Do it │  3+ banners collapse into "3 habits need you"
├──────────────────────────────────────┤
│ MORNING                              │  Sections by intention time
│ ╭──────────────────────────────────╮ │  (Morning · Afternoon · Evening · Anytime),
│ │ 🏃 Morning run            ( ◯ )  │ │  still sorted by time inside
│ │ 7:00 · the park       🔥 0       │ │
│ ╰──────────────────────────────────╯ │
│ ╭──────────────────────────────────╮ │  Done: tinted in the habit's colour,
│ │ 🧘 Meditate               ( ✓ )  │ │  check filled, streak bumped
│ │ 7:30 · living room    🔥 6       │ │
│ ╰──────────────────────────────────╯ │
│ EVENING                              │
│ ╭──────────────────────────────────╮ │  Counted habit: a ring around the button
│ │ 📖 Read          4/10 pages (◔)  │ │  shows the value. Tap → quick number sheet
│ ╰──────────────────────────────────╯ │
│ ╭──────────────────────────────────╮ │  timesPerWeek: three dots for 2 of 3
│ │ 🏋️ Strength  ●●○ this week  ( ◯ )│ │
│ ╰──────────────────────────────────╯ │
├──────────────────────────────────────┤
│  ◉ Today   ◇ Habits   ▦ Review  ⚙︎   │
└──────────────────────────────────────┘
```
- The quote of the day moves under the greeting as one muted line (tap to read it in full).
- Gestures on a habit card (each also reachable without the gesture):

| Gesture | Result | Alternative |
|---------|--------|-------------|
| Tap the check button (56 px) | Done, or undo when already done (as today) | — |
| Tap the card | Habit detail (push transition) | The name link |
| Swipe right (starts ≥ 24 px from the edge) | Done; past the threshold the card's colour fills behind it | Check button |
| Swipe left | Reveals *2-minute* · *Skip* · *More* | "⋯" button |
| Long-press | Action sheet: 2-minute version · Skip · I slipped · Add note | "⋯" button |

### 4.3 Check-in feedback (Law 4)
1. **Press:** the button scales to 0.92 and back on release. On Android, a 10 ms vibration.
2. **Done:** the ring fills in the habit's colour (stroke animation), the check mark draws itself, and a small burst of particles comes out of the button. The streak number rolls up (🔥 5 → 6). The day's progress ring advances.
3. **Toast:** "🔥 6 · +1 vote for *I am a reader*" slides up above the tab bar, with Undo. Undo plays the animation backwards.
4. **All done today:** the progress ring completes with a glow and a short confetti burst. A card appears: *"All 5 done. That's a vote for who you're becoming."*
5. **Milestones** (7, 21, 30, 66, 100 votes) open a celebration sheet with a large animated number and the book quote, instead of a toast.
6. **Reduced motion:** no burst or confetti. The ring and the check switch state with a quick fade, and the toast fades in.

### 4.4 Habits
```
│ Habits                          ＋   │  "+" opens: New habit · New identity
│ ┌ Active 5 ┬ Paused 0 ┬ Archived 0 ┐ │  Segmented control, sliding indicator
│                                      │
│ I AM A READER · 84 votes             │  Identity header with its vote count
│ ╭──────────────────────────────────╮ │
│ │ 📖 Read                     86%  │ │  Mini heatmap: the last 7 days,
│ │ ■ ■ ■ □ ■ ◧ ■   Every day        │ │  consistency %, never-miss-twice dot
│ ╰──────────────────────────────────╯ │
```
- Long-press and drag to reorder (the card lifts with a shadow, the others make room). "Move up" / "Move down" stay in the card's action sheet for screen readers and keyboards.
- Pull to refresh.
- As built (UX-6): the consistency is the last 30 days (the habit page's headline), with "30 days" under it, and the never-miss-twice dot comes with its words (Never miss twice / Restart small). The mini heatmap is in the habit's colour. Holding a card and letting go without moving opens its actions, like ⋯ (Move up · Move down · Edit design).

### 4.5 Habit detail
```
│ ‹ Habits                         ⋯   │  "⋯" action sheet: Edit design · Pause · Archive
│ ╭──────────────────────────────────╮ │
│ │   🏃                             │ │  Hero in the habit's colour (gradient), morphs
│ │   Morning run                    │ │  from the card. Identity chip under the name
│ │   I am someone who moves…        │ │
│ ╰──────────────────────────────────╯ │
│ ┌ Progress ┬ Design ┬ Plans ┬ Slips ┐│  Segmented sections instead of one long page
│  🔥 0 days   Best 23   86%   100%    │  Stat tiles; numbers count up on first view
│  ■■■■□■■■■■■■  12-week heatmap       │  Cells appear with a short stagger.
│  ■■■■■■■■◧■■■                        │  Tap a week → week sheet with 44 px days
```
- As built (UX-7): the whole card (not only the name) morphs into the hero, and its emoji into the hero's icon. Consistency and recovery stay the first tiles, larger and in the habit's colour (they're the headline metrics, Goodhart's Law), then the streaks and the votes. The sections are tabs with a hash each (`#design`, `#plans`, `#slip-ups`; none for Progress). Paused and archived habits get a line under the hero with **Resume** / **Restore**, as well as ⋯. The identity page has the same hero (in the brand colour, with its votes) and lists its habits as the Habits list's cards.

### 4.6 Focused flows (Designer, identity, slip-up, Weekly Review)
```
│ ×   New habit            Step 3 of 9 │  Close asks before discarding (the draft is kept)
│ ▰▰▰▱▱▱▱▱▱                            │  Segmented progress
│                                      │
│ Make it obvious                      │  Steps slide left / right by direction
│ I will [behaviour] at [time] in …    │
│ …fields…                             │
│ ┌────────── Habit card preview ────┐ │  Preview "peeks" at the bottom; drag up to open
├──────────────────────────────────────┤
│  Back                     [ Next › ] │  Sticky action bar above the keyboard
└──────────────────────────────────────┘
```
- Emoji and colour pickers open as grid sheets. Choice fields become chips.
- Saving plays a short success animation, then lands on Today with the new habit briefly highlighted (a habit that isn't due today opens its page instead).
- The slip-up flow (4 steps) uses the same step transitions inside its sheet.
- As built (UX-8): the segmented progress sits at the top of the content, with "Step 3 of 9" beside it, so the top bar stays 44 px; its segments are the step buttons. Every multi-step flow uses `StepFlow` (`components/StepFlow.tsx`).

### 4.7 Sheets, action sheets, toasts
- **Sheet:** slides up with a spring and a fading backdrop. It has a drag handle and is dismissed by dragging down (past a quarter of its height, or with a fast flick). It slides out on close and stays above the keyboard. Focus handling and Escape work as today. It is still a centred dialog from `sm` up.
- **Action sheet:** a list of actions with icons, destructive ones in a separate group, and Cancel. It replaces scattered buttons ("⋯" on cards, the Habit detail actions, confirmations).
- **Toasts:** slide up above the tab bar, stack (newest on top, up to 3), can be swiped away, and pause their timer while touched.

### 4.8 Settings and sign-in
- **Settings** as an inset grouped list: *Account · Devices · Preferences · Data · About*, with rows, values and chevrons that push to sub-pages. Toggles are native `switch` inputs. Changing the theme cross-fades the whole screen with a view transition.
- **Sign in / Sign up:** a brand hero (the logo animates in), large inputs with the right `autocomplete`, `inputmode` and `enterkeyhint`, and a sticky primary button.
- **Install:** an "Install the app" card (Android: the browser's install prompt; iPhone: a short how-to sheet), iOS splash screens, and manifest `shortcuts` ("Check in", "New habit").

### 4.9 Motion catalogue

| Interaction | Animation | Timing | Reduced motion |
|-------------|-----------|--------|----------------|
| Press (any control) | scale 0.97 (check button 0.92) + tint | 100 ms in, spring out | tint only |
| Tab switch | crossfade | 150 ms | instant |
| Push / pop | slide 30% + fade, previous screen slides less (parallax) | 250 ms, ease-out | fade 150 ms |
| Shared element (card → detail) | morph position and size | 300 ms | none |
| Sheet in / out | spring up / slide down, backdrop fade | spring (stiffness ~400, damping ~35) | fade |
| Check in | ring stroke + check draw + particle burst | 350 ms + 600 ms burst | fade state |
| Number change (streak, progress) | roll / count up | 400 ms | instant |
| List enter / reorder | fade + slide 8 px, items shift into place | 200 ms, stagger 30 ms | instant |
| All done / milestone | confetti burst, ring glow | ≤ 1.2 s | static card |
| Toast | slide up + fade, swipe out | 200 ms | fade |
| Large title collapse | scroll-linked shrink | follows scroll | instant switch |

Durations, easings and springs live as tokens (CSS custom properties plus `motion/transitions.ts`), so every screen moves the same way.

---

## 5. Technical approach

**Dependencies.** Add `motion` (one runtime dependency). No UI kit. Everything else uses the platform (View Transitions, CSS) and React 19.3 / React Router 8 features already installed.

**Where things go** (in `apps/web/src/`):
| Path | Contents |
|------|----------|
| `styles/index.css` | New tokens: radii, elevation (shadows), type scale, motion durations and easings, soft habit colours (`--habit-teal-soft`…), view-transition CSS |
| `components/motion/` | `MotionProvider` (`LazyMotion` with features loaded async, `MotionConfig reducedMotion="user"`), `transitions.ts` (springs and durations), `AnimatedNumber`, `ProgressRing`, `Confetti` |
| `components/` | `ScreenHeader` (large title), `Link` / `NavLink` (animated), `FlowLayout` + `ActionBar`, `Sheet` v2, `ActionSheet`, `SegmentedControl`, `Skeleton`, `ListRow` / `ListGroup`, `Switch`, `Fab` |
| `app/` | `MainNav.tsx` (`TabBar`, `SidebarNav`), `navigation.ts` (tabs, screen kinds, `navDirection()`), `page-transitions.ts` |
| `lib/` | `haptics.ts`, `useSwipeAction` (with a pure `swipeOutcome(offset, velocity)` that is unit tested), `usePullToRefresh`, `useKeyboardInset` (VisualViewport, with a pure `keyboardInset()`), `useAppNavigate` (`navigate()` with a page transition) |

**Page transitions** (built in UX-2). Every route says what kind of screen it is in its `handle` (`app/routes.tsx`): a tab's first screen (`tab`), a screen opened from one (`detail`), or a focused task (`flow`), and which tab it belongs to. The pure `navDirection(from, to, move)` (`app/navigation.ts`, unit tested) turns two screens into a direction: between tabs `tab`, deeper `push`, back up or out of a flow `pop`, and for browser back / forward the sign of the history move (React Router numbers its entries). `usePageTransitions()` (in `AppLayout` and `GuestOnly`) puts it on `<html data-nav="…">` while React Router renders the new screen inside `document.startViewTransition()`, and the `::view-transition-*` styles in `index.css` read it. So call sites never pass a direction: `Link` / `NavLink` from `components/Link` and `useAppNavigate()` only ask React Router for a view transition (ESLint forbids the plain ones), and React Router replays it for back and forward between the same screens. A back swipe the browser already animated (`PopStateEvent.hasUAVisualTransition`, Safari and Chrome on Android) sets `none`, so it doesn't animate twice. The tab bar, sidebar and toasts have their own `view-transition-name`, so only the screen moves.

**Bundle.** Lazy-load routes with React Router's `lazy` (Designer, Habit detail, Settings, auth screens). This should take the initial bundle well below 212 kB gzip and leave room for Motion. CI gets a **bundle budget** check (a small script that fails the build if the initial JS or CSS goes over the budget: JS 190 kB until UX-2, a 1 MB baseline from UX-3; CSS 10 kB until UX-4, a 100 kB baseline from UX-5).

**Tests.**
- Vitest (jsdom): set `MotionGlobalConfig.skipAnimations = true` in `vitest.setup.ts`. Test gestures through their button alternatives, and test the threshold logic (`swipeOutcome`, pull distance) as pure functions. `renderApp()` and the fake APIs stay as they are.
- Playwright: default to `reducedMotion: 'reduce'` so runs are deterministic. Add one mobile spec per gesture (swipe to complete, drag a sheet down, drag to reorder) using touch input with motion on.
- The e2e job saves **mobile screenshots** of the key screens (Today, Habits, Habit detail, Designer step, Settings; light and dark) as a CI artifact, so every UX PR can be reviewed visually. No pixel-diff gating, because font rendering differs between machines.
- Accessible names don't change, so the existing role- and label-based tests keep passing. A test that has to change is a sign that behaviour changed by accident.

**Checked on real devices** for every story: an iPhone (Safari and installed app) and an Android phone (Chrome and installed app), light and dark, reduced motion on and off.

---

## 6. Stories

Each story is one branch and one PR, and leaves the app working and deployable. Tick its boxes below as work lands, and the story's box in the [roadmap](05-roadmap.md#phase-45--mobile-app-experience--size-l-split-into-9-stories) when its PR merges.

```
UX-1 Foundation ─► UX-2 App shell ─► UX-3 Sheets & toasts ─► UX-4 Today layout ─► UX-5 Check-in delight
                         │                    │                                         (★ feels like an app)
                         └────────────────────┴─► UX-8 Focused flows ─► Phase 5 Weekly Review
                                              └─► UX-6 Habits list ─► UX-7 Habit detail
                                              └─► UX-9 Settings, sign-in, install, skeletons
```
**Recommended order:** UX-1 → UX-2 → UX-3 → UX-4 → UX-5 (daily use feels like an app) → UX-8 (so the review wizard reuses the flow) → Phase 5 → UX-6 → UX-7 → UX-9.

**Definition of done for every story:** the principles in §3 hold. It works on iPhone and Android, light and dark, with reduced motion on and off, and on a laptop. Existing unit and e2e tests pass, plus new ones for new behaviour. Bundle budget green. Before / after screenshots in the PR.

### UX-1 · Foundation: tokens, motion, native feel  `size: M`
- [x] Tokens in `index.css`: radii (`rounded-control` / `card` / `sheet`), elevation (`shadow-raised` / `overlay`), type scale (`text-large-title` 34 px … `text-headline`), motion durations (`--duration-*`) and easings (`ease-standard` / `enter` / `exit`), soft habit colours (`bg-habit-teal-soft`…)
- [x] Add `motion`. `MotionProvider` with `LazyMotion` (`strict`, features loaded after first paint) and `MotionConfig reducedMotion="user"`. `transitions.ts` presets
- [x] Native-feel base CSS: no tap highlight (Tailwind's preflight already did this), `touch-action: manipulation`, `user-select: none` on controls, `overscroll-behavior: contain` on sheets, no long-press callout on controls. The page itself keeps the browser's pull to refresh until UX-5 adds ours
- [x] Pressed states on `Button`, `ButtonLink`, tab items, list rows and the check button: the `press` / `press-strong` utilities, on every tappable control
- [x] `lib/haptics.ts` (vibrate where supported, no-op elsewhere, off with reduced motion). The check-in button ticks
- [x] Route code-splitting with React Router `lazy`. Bundle budget check in CI (`pnpm --filter @habit/web size`)
- [x] Test setup: `skipAnimations` in Vitest, `reducedMotion: 'reduce'` in Playwright, mobile screenshots as a CI artifact (`mobile-screenshots`)

**Done when:** every control responds to touch, reduced motion is respected everywhere, the initial JS is smaller than before, and no screen changes behaviour.

### UX-2 · App shell & navigation  `size: M`
- [x] Remove the brand bar on phones. `ScreenHeader`: large title + eyebrow + sync pill, collapsing into a compact blurred bar on scroll (IntersectionObserver; scroll-driven CSS where supported)
- [x] `TabBar`: filled icon and sliding pill on the active tab, tap the active tab to scroll to top, scroll position kept per tab
- [x] Page transitions with view transitions: tab crossfade, push / pop slides, a shared-element morph from Today card / Habits card to the Habit detail header. The direction comes from the routes' screen kinds (`navDirection()`), not from each call site
- [x] `FlowLayout`: full screen without the tab bar, top bar with × / ‹, and an `ActionBar` pinned above the keyboard (`useKeyboardInset`). Used by the Designer, identity form and slip-up page
- [x] `theme-color` follows the in-app theme. `apple-mobile-web-app-status-bar-style`. `display-mode: standalone` tweaks

**Done when:** moving between every screen animates in the right direction (or fades with reduced motion), the back button and browser history behave as before, focused flows hide the tab bar, and the action bar is never hidden by the keyboard on iPhone or Android.

### UX-3 · Sheets, action sheets & toasts  `size: M`
- [x] `Sheet` v2: spring in / out, drag handle, drag down to dismiss (distance or velocity), backdrop fade, exit animation, stays above the keyboard. Focus trap, Escape and focus return stay as they are
- [x] `ActionSheet` (icons, destructive group, Cancel). Use it for "⋯" on Today and for confirmations (archive, delete account, discard draft). Delete account needs the password, so it confirms in a `Sheet` with the field; log out with unsynced changes uses an action sheet too
- [x] `ConflictDialog` and `CheckInSheet` on Sheet v2
- [x] Toasts v2: slide and spring, stacked, swipe to dismiss, timer paused while touched, always above the tab bar and the safe area

**Done when:** every sheet can be dragged closed on a phone and closed with Escape or the × on a laptop, screen readers announce sheets and toasts as before, and the check-in / slip-up flows behave as before.

### UX-4 · Today layout  `size: M`
- [x] Header: greeting, daily `ProgressRing` (due vs completed, from `dayProgress`), and a read-only week strip of mini rings (completion per day from the cached entries, using the shared rules)
- [x] Compact never-miss-twice cards (one line, tap to expand, "Do it" always visible). Three or more collapse into one group card
- [x] `TodayHabitCard`: tinted in the habit's colour when done, 56 px check button, cue line, streak chip, dots for `timesPerWeek`, a value ring for count and duration habits
- [x] Sections by intention time (Morning before 12:00, Afternoon before 17:00, Evening, Anytime), still sorted by time inside each
- [x] Quote of the day as one muted line. "All done today" card. Nothing-due and no-habits empty states restyled

**Done when:** on a 393 × 852 screen with two banners, the first habit is visible without scrolling. All [Module 2 acceptance criteria](modules/02-tracker.md#7-acceptance-criteria) still pass.

### UX-5 · Check-in delight & gestures  `size: L`
- [x] Check animation: ring stroke fill, check mark draw, particle burst in the habit's colour. Undo plays it backwards. Haptic tick
- [x] `AnimatedNumber` for streaks and the progress ring
- [x] Swipe right to complete, swipe left for 2-minute / Skip / More (`useSwipeAction`; never from the screen edge). Long-press opens the action sheet. Buttons stay
- [x] Quick number sheet for count and duration habits: large numerals, − / + steppers, one-tap chips for the target and the 2-minute version
- [x] "All done" celebration (confetti, ≤ 1.2 s) and a milestone sheet (7 / 21 / 30 / 66 / 100 votes) instead of the milestone toast
- [x] Pull to refresh on Today (refetch, flush the outbox, show "Synced")
- [x] A one-time hint that cards can be swiped (the first card "peeks" once; remembered on the device)

**Done when:** a check-in takes one tap or one swipe, feels immediate on a mid-range Android phone (no dropped frames in a performance trace), every gesture has a button alternative that the e2e tests use, and with reduced motion there is no burst, confetti or slide.

### UX-6 · Habits list  `size: M`
- [x] Cards per [UX §2.2](04-ux-and-navigation.md#22-habits-list): 7-day mini heatmap, consistency %, never-miss-twice dot (from the shared rules)
- [x] `SegmentedControl` filter with a sliding indicator (URL `?show=` kept)
- [x] Identity group headers with their vote count
- [x] Long-press drag to reorder (Motion `Reorder`), saved with the existing reorder action. "Move up" / "Move down" in the card's action sheet
- [x] "+" in the header (New habit · New identity). Pull to refresh

**Done when:** reorder works by drag on a phone and by the action sheet with a keyboard or screen reader, and the existing Habits tests pass.

### UX-7 · Habit & identity detail  `size: M`
- [x] Hero header in the habit's colour, the shared-element target from UX-2. Identity chip
- [x] Actions (Edit design · Pause · Archive · Restore) in a "⋯" action sheet
- [x] Sections as a segmented control: Progress · Design · Plans · Slip-ups (the `#plans` deep link opens Plans)
- [x] Stat tiles with `AnimatedNumber`. Heatmap cells appear with a short stagger
- [x] Tap a week in the heatmap → a week sheet with 44 px day targets to edit or back-fill (closes the Phase 3 tap-target note)
- [x] Identity page with the same header and list styles

**Done when:** every action from before is still reachable, day editing works from the week sheet, and links into Habit detail (from the slip-up diagnostic and the banner) still land on the right section.

### UX-8 · Focused flows: Designer, identity, slip-up  `size: L`
- [x] Designer in `FlowLayout`: segmented progress, step slides by direction (Motion), sticky Back / Next, × asks before leaving (the draft is kept as today)
- [x] Habit Card preview as a bottom "peek" that can be dragged up
- [x] Emoji and colour pickers as grid sheets. Choice fields as chips
- [x] Save → success animation → Today with the new habit highlighted
- [x] Slip-up flow steps with the same transitions. Identity form in `FlowLayout`
- [x] A reusable `StepFlow` component for Phase 5's review wizard

**Done when:** all [Module 1](modules/01-habit-designer.md#7-acceptance-criteria) and [Module 3](modules/03-slip-up-planner.md#6-acceptance-criteria) acceptance criteria still pass, drafts survive a reload, and Next is always visible above the keyboard.

### UX-9 · Settings, sign-in, install & loading states  `size: M`
- [x] Settings as `ListGroup` / `ListRow` with sub-pages (Account, Devices, Preferences, Data, About) and push transitions. Native `switch` toggles. Theme change with a view-transition crossfade
- [x] Sign in / Sign up: brand hero, input attributes (`autocomplete`, `inputmode`, `enterkeyhint`), sticky primary button
- [x] Install: "Install the app" card (Android install prompt, iPhone how-to sheet), iOS splash screens, manifest `id`, `shortcuts` and `screenshots`
- [x] `Skeleton` loaders instead of the loading text in `LoadState`. Empty states with small inline SVG illustrations (Phase 6 writes the educational copy)

- As built (UX-9): Settings (`/settings`) lists Account, Devices, Preferences and Data, then About; each opens a sub-page (`/settings/account|devices|preferences|data|about`, `detailScreen('settings')`). The only native switch today is **Haptic feedback** (this device, Preferences); synced preferences stay chips and selects. The install card (`InstallCard`, `lib/install.ts`) sits on Settings and About. iOS splash screens (`public/splash/`, 14 sizes × light/dark) and the manifest screenshots are made by `apps/web/scripts/generate-pwa-assets.mjs` and committed; `LoadState` shows `SkeletonCards`; `EmptyState` + `components/illustrations.tsx` hold the illustrations.

**Done when:** every setting is reachable in two taps from the Settings tab, the app installs with a splash screen on iPhone and the richer install sheet on Android, and no screen shows a bare "Loading…" text.

---

## 7. Risks and open questions

| Risk | Mitigation |
|------|------------|
| iOS quirks in the installed app (edge swipes, keyboard covering sticky bars, view transitions doubling with Safari's back swipe) | Test on a real iPhone in every story. Gestures avoid screen edges. `useKeyboardInset` with VisualViewport. Skip our transition when the browser already animated |
| Gestures nobody discovers | Buttons stay. A one-time hint (UX-5) |
| Animations that feel slow after the tenth time | Short durations (§4.9), nothing blocks input, celebrations only for real moments (all done, milestones) |
| Bundle growth | Route splitting first (UX-1), Motion features loaded async, budget check in CI |
| Tests becoming flaky because of animation | Reduced motion by default in e2e, `skipAnimations` in unit tests, gestures tested separately |

**Open questions (defaults in brackets):**
1. Do this before Phase 5? [Yes: UX-1 to UX-5 and UX-8 first, so the review is built on the new flow.]
2. Should tapping a past day in Today's week strip let you view and back-fill that day from Today? This changes behaviour (Today is always today in the spec). [Not now: the week strip is read-only, and back-filling stays in Habit detail.]
3. Check-in sound? [No: haptics where available, and the visual feedback is enough.]
4. Keep the system font and the teal brand, or introduce a custom font? [Keep: native, instant, works offline.]

---

## Sources
- [View Transitions API, same-document (caniuse)](https://caniuse.com/view-transitions) · [cross-document (caniuse)](https://caniuse.com/cross-document-view-transitions) · [What's new in view transitions (Chrome)](https://developer.chrome.com/blog/view-transitions-in-2025) · [Smooth transitions with the View Transition API](https://developer.chrome.com/docs/web-platform/view-transitions) · [Interop 2026 (WebKit)](https://webkit.org/?p=17818)
- [React 19.3 release](https://react.dev/blog/2026/09/09/react-19-3) · [`<ViewTransition>` reference](https://react.dev/reference/react/ViewTransition) · [`addTransitionType`](https://react.dev/reference/react/addTransitionType)
- [Motion: reduce bundle size](https://motion.dev/docs/react-reduce-bundle-size) · [Motion: LazyMotion](https://motion.dev/docs/react-lazy-motion) · [Motion upgrade guide](https://motion.dev/docs/react-upgrade-guide)
- [Base UI Drawer](https://base-ui.com/react/components/drawer) · [shadcn/ui Drawer on Base UI](https://ui.shadcn.com/docs/components/aria/drawer) · [scrollsheet comparison table (vaul maintenance)](https://socket.dev/npm/package/scrollsheet)
- [Haptic feedback on the web (Software Mansion)](https://swmansion.com/blog/haptic-feedback-on-the-web-why-the-web-deliberately-refuses-to-be-as-tactile-as-native-apps) · [WebKit bug 285120 (switch haptics)](https://bugs.webkit.org/show_bug.cgi?id=285120) · [ios-haptics README](https://unpkg.com/ios-haptics@3.1.1/README.md) · [Vibration API in PWAs](https://progressier.com/pwa-capabilities/vibration-api)
- [`@starting-style` (caniuse)](https://caniuse.com/mdn-css_at-rules_starting-style) · [`interpolate-size` (caniuse)](https://caniuse.com/mdn-css_properties_interpolate-size)
- [PWA app design (web.dev)](https://web.dev/learn/pwa/app-design) · [PWA best practices (Microsoft Edge)](https://learn.microsoft.com/microsoft-edge/progressive-web-apps/how-to/best-practices)
- [iOS PWA swipe-back gesture discussion (W3C manifest)](https://lists.w3.org/Archives/Public/public-webapps-github/2025May/0270.html) · [Ionic forum: swipe-back in iOS PWAs](https://forum.ionicframework.com/t/swipe-back-nav-flicker-ios-pwa/214388)
- [Habit tracker UI patterns (Mindcrate)](https://mindcrate.vercel.app/best-habit-tracker-ui-376ac6) · [Gamification and intrinsic motivation (Mercu Buana)](https://publikasi.mercubuana.ac.id/index.php/collabits/article/download/35091/10366)
