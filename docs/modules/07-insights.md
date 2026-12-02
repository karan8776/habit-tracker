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
| IN-6 | Change the window | 30, 90 (default), 180 or 365 days, recomputed on the device at once |
| IN-7 | See which part of the day my habits work best in | Consistency for Morning · Afternoon · Evening, grouped by each build habit's intention time with the same boundaries as Today's sections (`dayPartOf()`), and a sentence naming the strongest and hardest part. A part is compared only once it has at least 4 settled periods, so two parts that can be told apart are enough (someone with no afternoon habit still gets an answer); the sentence is hidden while fewer than two can, or when they tie. Break habits have no intention time, so they aren't counted |

## 2. Rules
- Only **settled** days count, exactly as in the Tracker: today and a running week never do, skipped and paused days are neutral. A habit with nothing due has no rate (shown as "–").
- "Never miss twice" is the share of misses where the next settled period was a completion.
- A slip counts when its date is inside the window; a plan's rate is `used-worked / used`.
- Read-only, the caller's own data only. **Computed on the device** (`buildWindowInsights()` over the cached check-ins, slip-ups and plans: the same rules as `GET /insights`, which the web app doesn't call), so it works offline and a new window shows at once.
- *(IN-7)* The part of the day comes from the habit's **planned** time, not from when a check-in was logged: check-ins have no time of day, and back-filled days would skew it. IN-7 is a first step towards the Time and Energy Audit in *The Atomic Habits Workbook* (2025). A fuller audit, where you rate your energy across the day, can follow if this one proves useful.
- *(IN-7)* A **period** is a settled day, or a settled week for a "times per week" habit (which, unlike the weekday figures, does count: the part of the day comes from the habit, not the date). The rate is completed ÷ due over those periods. The part of the day is the habit's **current** planned time: there is no history of planned times, so moving a habit from morning to evening re-files its whole window under evening.

## 3. Screen
`/habits/insights` (a detail screen of the Habits tab, linked from the Habits list): window chips, a four-tile summary, then Weekly trend, Best and worst days, Time of day, Full or 2-minute version, If-then plans and Habit by habit. With no due days yet it shows "Not enough to show yet". Bars are plain shapes with a text label each (`role="img"`), so nothing depends on colour or on seeing the chart.

## 4. API
See [API §2.12](../06-api-and-sync.md#212-insights-phase-7). Shared schemas and pure rules are in `packages/shared/src/insights`.
