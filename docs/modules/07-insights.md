# Module 7 · Insights dashboard

*Atomic Habits*, chapters 19–20: you only improve what you look at. Insights turns your check-ins into four honest answers. The tone is "notice patterns", never "you failed".

## 1. User stories
| ID | Story | Acceptance criteria |
|----|-------|---------------------|
| IN-1 | See whether I'm getting steadier | A bar per calendar week (consistency) for the chosen window, with a plain sentence when the first and last week differ by 3 points or more |
| IN-2 | Know my best and worst weekday | Seven bars (Monday first) and a sentence naming the strongest and hardest day, shown only when each weekday has at least 4 settled days and they differ |
| IN-3 | See how often I use the 2-minute version | Full vs minimum counts and a bar, with a short note that explains what the ratio means |
| IN-4 | Learn whether my if-then plans work | Used and worked counts overall, and for each plan that slips named: its words, habit, category and success rate |
| IN-5 | Compare habits | One row per habit: consistency, full, minimum and slips |
| IN-6 | Change the window | 30, 90 (default), 180 or 365 days; the previous numbers stay until the new ones arrive |
| IN-7 | *(planned, Phase 7)* See which part of the day my habits work best in | Consistency for Morning · Afternoon · Evening, grouped by each build habit's intention time with the same boundaries as Today's sections (`dayPartOf()`), and a sentence naming the strongest and hardest part, shown only when each part has at least 4 settled periods and they differ. Break habits have no intention time, so they aren't counted |

## 2. Rules
- Only **settled** days count, exactly as in the Tracker: today and a running week never do, skipped and paused days are neutral. A habit with nothing due has no rate (shown as "–").
- "Never miss twice" is the share of misses where the next settled period was a completion.
- A slip counts when its date is inside the window; a plan's rate is `used-worked / used`.
- Read-only, the caller's own data only, **online only** (the last loaded window stays readable offline).
- *(IN-7)* The part of the day comes from the habit's **planned** time, not from when a check-in was logged: check-ins have no time of day, and back-filled days would skew it. IN-7 is a first step towards the Time and Energy Audit in *The Atomic Habits Workbook* (2025). A fuller audit, where you rate your energy across the day, can follow if this one proves useful.

## 3. Screen
`/habits/insights` (a detail screen of the Habits tab, linked from the Habits list): window chips, a four-tile summary, then Weekly trend, Best and worst days, Full or 2-minute version, If-then plans and Habit by habit. With no due days yet it shows "Not enough to show yet". Bars are plain shapes with a text label each (`role="img"`), so nothing depends on colour or on seeing the chart.

## 4. API
See [API §2.12](../06-api-and-sync.md#212-insights-phase-7). Shared schemas and pure rules are in `packages/shared/src/insights`.
