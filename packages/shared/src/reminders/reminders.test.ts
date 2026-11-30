import { describe, expect, it } from 'vitest';
import { morningRun } from '../designer/fixtures.test-utils.js';
import { entry, HABIT_ID, trackedHabit } from '../tracker/fixtures.test-utils.js';
import {
  dueReminders,
  HABIT_REMINDER_GRACE_MINUTES,
  type ReminderInput,
  REVIEW_REMINDER_GRACE_MINUTES,
} from './reminders.js';

// morningRun's intention is at 07:00? Read it from the fixture so the tests follow it.
const intentionTime = morningRun.design.obvious.implementationIntention.time;
const [hours, minutes] = intentionTime.split(':').map(Number) as [number, number];

/** A Tuesday (3 Nov 2026) at this local time in the given zone, written as that zone's UTC offset. */
const at = (h: number, m: number, offset = '+00:00') =>
  new Date(`2026-11-03T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00${offset}`);

const atMinute = (total: number) => at(Math.floor(total / 60), total % 60);
const INTENTION = hours * 60 + minutes;

const base = (overrides: Partial<ReminderInput> = {}): ReminderInput => ({
  now: atMinute(INTENTION),
  timezone: 'UTC',
  weekStartsOn: 1,
  reviewDay: 0,
  habits: [trackedHabit()],
  entries: [],
  reviewedRecently: false,
  ...overrides,
});

describe('dueReminders: habits', () => {
  it('reminds at the intention time, with the intention as the text', () => {
    const [reminder, ...rest] = dueReminders(base());
    expect(rest).toHaveLength(0);
    expect(reminder).toMatchObject({
      kind: 'habit',
      key: `habit:${HABIT_ID}:2026-11-03`,
      habitId: HABIT_ID,
      url: '/',
    });
    expect(reminder?.title).toBe(trackedHabit().name);
    expect(reminder?.body).toContain(morningRun.design.obvious.implementationIntention.location);
  });

  it('waits for the time, and stops once the grace period has passed', () => {
    const remindersAt = (total: number) => dueReminders(base({ now: atMinute(total) }));
    expect(remindersAt(INTENTION - 1)).toHaveLength(0);
    expect(remindersAt(INTENTION)).toHaveLength(1);
    expect(remindersAt(INTENTION + HABIT_REMINDER_GRACE_MINUTES - 1)).toHaveLength(1);
    expect(remindersAt(INTENTION + HABIT_REMINDER_GRACE_MINUTES)).toHaveLength(0);
  });

  it('uses the user’s time zone, not the server’s', () => {
    // 07:00 in Kolkata (+05:30) is 01:30 UTC.
    const kolkata = at(1, 30);
    expect(intentionTime).toBe('07:00');
    expect(dueReminders(base({ now: kolkata, timezone: 'Asia/Kolkata' }))).toHaveLength(1);
    expect(dueReminders(base({ now: kolkata, timezone: 'UTC' }))).toHaveLength(0);
  });

  it('uses the local date across midnight', () => {
    // 23:30 UTC on 2 Nov is already 3 Nov in Kolkata, but its minute count is 05:00 there.
    const [reminder] = dueReminders(
      base({
        now: new Date('2026-11-02T23:30:00Z'),
        timezone: 'Asia/Kolkata',
        habits: [
          trackedHabit({
            design: {
              ...trackedHabit().design,
              obvious: {
                ...trackedHabit().design.obvious,
                implementationIntention: { behavior: 'Run', time: '05:00', location: 'Park' },
              },
            },
          }),
        ],
      }),
    );
    expect(reminder?.key).toBe(`habit:${HABIT_ID}:2026-11-03`);
  });

  it.each(['done', 'minimum', 'skipped', 'missed'] as const)(
    'does not remind about a day already marked %s',
    (status) => {
      const entries = [entry('2026-11-03', status)];
      expect(dueReminders(base({ entries }))).toHaveLength(0);
    },
  );

  it('ignores paused and archived habits', () => {
    expect(dueReminders(base({ habits: [trackedHabit({ status: 'paused' })] }))).toHaveLength(0);
    expect(dueReminders(base({ habits: [trackedHabit({ status: 'archived' })] }))).toHaveLength(0);
  });

  it('ignores a habit not due today', () => {
    const habit = trackedHabit({ schedule: { type: 'specificDays', days: [1] } }); // Mondays only
    expect(dueReminders(base({ habits: [habit] }))).toHaveLength(0);
  });

  it('ignores a habit that has not started yet', () => {
    expect(
      dueReminders(base({ habits: [trackedHabit({ startDate: '2026-11-10' })] })),
    ).toHaveLength(0);
  });

  it('ignores a habit without an intention time', () => {
    const habit = trackedHabit();
    const { implementationIntention: _removed, ...obvious } = habit.design.obvious;
    const noTime = { ...habit, design: { ...habit.design, obvious } };
    expect(dueReminders(base({ habits: [noTime] }))).toHaveLength(0);
  });
});

describe('dueReminders: weekly review', () => {
  // 6 Nov 2026 is a Friday; reviewDay 5 = Friday.
  const friday = (h: number, m: number) =>
    new Date(`2026-11-06T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
  const onReviewDay = (overrides: Partial<ReminderInput> = {}) =>
    base({ now: friday(18, 0), reviewDay: 5, habits: [trackedHabit()], ...overrides });

  it('reminds on the review day at 18:00', () => {
    const reminders = dueReminders(onReviewDay());
    const review = reminders.find((r) => r.kind === 'review');
    expect(review).toMatchObject({ key: 'review:2026-11-06', url: '/review' });
  });

  it('is not sent on other days, before 18:00 or after the grace period', () => {
    expect(dueReminders(onReviewDay({ reviewDay: 4 })).some((r) => r.kind === 'review')).toBe(
      false,
    );
    expect(
      dueReminders(onReviewDay({ now: friday(17, 59) })).some((r) => r.kind === 'review'),
    ).toBe(false);
    const late = friday(18 + REVIEW_REMINDER_GRACE_MINUTES / 60, 0);
    expect(dueReminders(onReviewDay({ now: late })).some((r) => r.kind === 'review')).toBe(false);
  });

  it('is skipped when a review was just completed, or there is nothing to review', () => {
    expect(
      dueReminders(onReviewDay({ reviewedRecently: true })).some((r) => r.kind === 'review'),
    ).toBe(false);
    expect(dueReminders(onReviewDay({ habits: [] })).some((r) => r.kind === 'review')).toBe(false);
  });
});
