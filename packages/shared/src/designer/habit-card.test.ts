import { describe, expect, it } from 'vitest';
import { morningRun, noPhoneInBed, savedHabit } from './fixtures.test-utils.js';
import {
  formatTimeOfDay,
  habitCardPlainText,
  habitCardText,
  ifThenLine,
  ifThenParts,
  ifThenSentence,
  measureText,
  scheduleText,
} from './habit-card.js';

const lines = (card: ReturnType<typeof habitCardText>) =>
  Object.fromEntries(card.sections.map((section) => [section.id, section.lines]));

describe('habitCardText: build habit', () => {
  const card = habitCardText(savedHabit(morningRun), { identityStatement: 'I am a runner' });

  it('writes the spec’s example card', () => {
    expect(card.heading).toBe('🏃 Morning run');
    expect(card.identity).toBe('I am a runner');
    expect(card.sections.map((section) => section.title)).toEqual([
      'Obvious',
      'Attractive',
      'Easy',
      'Satisfying',
      'Schedule',
    ]);
    expect(lines(card)).toEqual({
      obvious: [
        'I will run 2 km at 7:00 in the park.',
        'After I pour my morning coffee, I will run 2 km.',
        'Cue: Shoes and clothes by the door.',
      ],
      attractive: ['I only listen to my favourite podcast while running.'],
      easy: [
        '2-minute version: Put on running shoes and step outside.',
        'Friction: Lay out clothes the night before.',
      ],
      satisfying: ['Reward: Smoothie after.', 'Tick it off straight away.'],
      schedule: ['Mon · Wed · Fri — 2 km (level 1)'],
    });
  });

  it('renders as plain text with aligned section titles', () => {
    expect(habitCardPlainText(card).split('\n').slice(0, 3)).toEqual([
      '🏃 Morning run  ·  Identity: I am a runner',
      'OBVIOUS     I will run 2 km at 7:00 in the park.',
      '            After I pour my morning coffee, I will run 2 km.',
    ]);
  });

  it('names a linked habit in the stack and doesn’t repeat typed prefixes', () => {
    const habit = savedHabit({
      ...morningRun,
      design: {
        ...morningRun.design,
        obvious: {
          implementationIntention: {
            behavior: 'I will meditate',
            time: '06:30',
            location: 'in the bedroom',
          },
          habitStack: { anchor: 'After I brush my teeth' },
        },
      },
    });
    expect(lines(habitCardText(habit)).obvious).toEqual([
      'I will meditate at 6:30 in the bedroom.',
      'After I brush my teeth, I will meditate.',
    ]);
    expect(lines(habitCardText(habit, { stackedAfterName: 'Brush teeth' })).obvious?.[1]).toBe(
      'After “Brush teeth”, I will meditate.',
    );
  });

  it('shows the full version and the level', () => {
    const habit = { ...savedHabit(morningRun), fullVersion: 'Run 5 km', level: 3 };
    expect(lines(habitCardText(habit)).schedule).toEqual([
      'Mon · Wed · Fri — 2 km (level 3)',
      'Full version: Run 5 km.',
    ]);
  });
});

describe('habitCardText: break habit', () => {
  it('uses the inverted laws', () => {
    const habit = savedHabit({
      ...noPhoneInBed,
      design: {
        obvious: { environmentCue: 'Charge the phone in the kitchen' },
        attractive: { temptationBundle: 'Bad sleep and a foggy morning', reframe: 'Read a book' },
        easy: { frictionReducers: ['Log out of social apps'], commitmentDevice: 'App timer' },
        satisfying: { immediateReward: 'Pay a friend €2', accountabilityPartner: 'Sam' },
      },
    });
    const card = habitCardText(habit);
    expect(card.sections.map((section) => section.title)).toEqual([
      'Invisible',
      'Unattractive',
      'Difficult',
      'Unsatisfying',
      'Schedule',
    ]);
    expect(lines(card)).toEqual({
      obvious: ['Hide the cue: Charge the phone in the kitchen.'],
      attractive: ['Real cost: Bad sleep and a foggy morning.', 'Instead: Read a book.'],
      easy: ['Friction added: Log out of social apps.', 'Commitment: App timer.'],
      satisfying: ['Immediate cost: Pay a friend €2.', 'Accountability: Sam.'],
      schedule: ['Every day — stay clean'],
    });
  });
});

describe('habitCardText: a draft being typed', () => {
  it('leaves out what isn’t designed yet', () => {
    const card = habitCardText({ kind: 'build' });
    expect(card.heading).toBe('New habit');
    expect(card.identity).toBeUndefined();
    expect(card.sections.every((section) => section.lines.length === 0)).toBe(true);
  });

  it('shows a half-written intention and skips blank list items', () => {
    const card = habitCardText({
      kind: 'build',
      name: '  Read ',
      design: {
        obvious: { implementationIntention: { behavior: '', time: '21:30', location: null } },
        easy: { frictionReducers: ['', '  '] },
      },
      schedule: { type: 'specificDays', days: [] },
      measure: { type: 'count', target: Number.NaN, unit: 'pages' },
    });
    expect(card.heading).toBe('Read');
    expect(lines(card).obvious).toEqual(['I will … at 21:30.']);
    expect(lines(card).easy).toEqual([]);
    expect(lines(card).schedule).toEqual([]);
  });
});

describe('scheduleText', () => {
  it('describes every kind of schedule', () => {
    expect(scheduleText({ type: 'daily' })).toBe('Every day');
    expect(scheduleText({ type: 'specificDays', days: [0, 6] })).toBe('Sat · Sun');
    expect(scheduleText({ type: 'specificDays', days: [0, 6] }, 0)).toBe('Sun · Sat');
    expect(scheduleText({ type: 'specificDays', days: [0, 1, 2, 3, 4, 5, 6] })).toBe('Every day');
    expect(scheduleText({ type: 'timesPerWeek', times: 1 })).toBe('Once a week');
    expect(scheduleText({ type: 'timesPerWeek', times: 2 })).toBe('Twice a week');
    expect(scheduleText({ type: 'timesPerWeek', times: 5 })).toBe('5 times a week');
    expect(scheduleText(null)).toBe('');
  });
});

describe('measureText', () => {
  it('describes targets', () => {
    expect(measureText({ type: 'check' })).toBe('');
    expect(measureText({ type: 'count', target: 20, unit: 'push-ups' })).toBe('20 push-ups');
    expect(measureText({ type: 'duration', targetMinutes: 30 })).toBe('30 min');
  });
});

describe('formatTimeOfDay', () => {
  it('drops the leading zero of the hour', () => {
    expect(formatTimeOfDay('07:05')).toBe('7:05');
    expect(formatTimeOfDay('21:30')).toBe('21:30');
    expect(formatTimeOfDay('soon')).toBe('soon');
  });
});

describe('if-then plans (Module 3)', () => {
  it('reads the two halves without repeating “If” or “then I will”', () => {
    expect(
      ifThenParts({ ifTrigger: 'If it rains,', thenResponse: 'then I will do yoga.' }),
    ).toEqual({ trigger: 'it rains', response: 'do yoga' });
    expect(
      ifThenSentence({ ifTrigger: 'I get home after 9pm…', thenResponse: '…then I do 1 page' }),
    ).toBe('If I get home after 9pm, then I do 1 page.');
    expect(ifThenSentence({ ifTrigger: 'it rains', thenResponse: 'I’ll walk instead' })).toBe(
      'If it rains, then I will walk instead.',
    );
    expect(
      ifThenLine({ ifTrigger: 'it rains', thenResponse: 'a 10-min indoor workout video' }),
    ).toBe('If it rains → a 10-min indoor workout video.');
  });

  it('the card lists the active plans when given them', () => {
    const card = habitCardText(morningRun, {
      plans: [
        { ifTrigger: 'it rains', thenResponse: 'a 10-min indoor workout video', active: true },
        { ifTrigger: 'I’m sick', thenResponse: 'rest', active: false },
      ],
    });
    expect(card.sections.at(-1)).toEqual({
      id: 'plans',
      title: 'If-then',
      lines: ['If it rains → a 10-min indoor workout video.'],
    });
    expect(habitCardText(morningRun).sections.map((section) => section.id)).not.toContain('plans');
  });
});
