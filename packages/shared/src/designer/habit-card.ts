import type { Weekday } from '../dates.js';
import type { HabitKind, Law } from './schemas.js';

/*
 * The Habit Card: a habit's whole design written out as sentences (docs/modules/01-habit-designer.md
 * §3). Used for the live preview in the Designer and on the habit's page. It accepts a half-filled
 * wizard draft, so the preview can update on every keystroke: missing parts are simply left out.
 */

/** A loosely typed habit: every field may be missing, null, or still being typed. */
export interface HabitCardSource {
  kind: HabitKind;
  name?: string | null;
  icon?: string | null;
  fullVersion?: string | null;
  level?: number | null;
  design?: {
    obvious?: {
      implementationIntention?: {
        behavior?: string | null;
        time?: string | null;
        location?: string | null;
      } | null;
      habitStack?: { afterHabitId?: string | null; anchor?: string | null } | null;
      environmentCue?: string | null;
    } | null;
    attractive?: {
      temptationBundle?: string | null;
      reframe?: string | null;
      motivationRitual?: string | null;
      culture?: string | null;
    } | null;
    easy?: {
      twoMinuteVersion?: string | null;
      frictionReducers?: readonly (string | null | undefined)[] | null;
      commitmentDevice?: string | null;
    } | null;
    satisfying?: { immediateReward?: string | null; accountabilityPartner?: string | null } | null;
  } | null;
  schedule?:
    | { type: 'daily' }
    | { type: 'specificDays'; days?: readonly number[] | null }
    | { type: 'timesPerWeek'; times?: number | null }
    | null;
  measure?:
    | { type: 'check' }
    | { type: 'count'; target?: number | null; unit?: string | null }
    | { type: 'duration'; targetMinutes?: number | null }
    | null;
}

export interface HabitCardContext {
  /** The linked identity's statement. */
  identityStatement?: string | null;
  /** Current name of the habit this one is stacked after (if it's linked and not archived). */
  stackedAfterName?: string | null;
  /** Order of the weekdays in "Mon · Wed · Fri". Default Monday. */
  weekStartsOn?: Weekday;
  /** The habit's if-then plans (Module 3). Given, the card gets an "If-then" section. */
  plans?: readonly IfThenSource[];
}

/** An if-then plan, as the card reads it. Disabled plans are left out. */
export interface IfThenSource {
  ifTrigger: string;
  thenResponse: string;
  active?: boolean;
}

export type HabitCardSectionId = Law | 'schedule' | 'plans';

export interface HabitCardSection {
  id: HabitCardSectionId;
  /** "OBVIOUS" for build habits, "INVISIBLE" for break habits… */
  title: string;
  /** Sentences, in order. Empty while that part isn't designed yet. */
  lines: string[];
}

export interface HabitCardText {
  /** Icon and name, e.g. "🏃 Morning run". */
  heading: string;
  identity?: string;
  sections: HabitCardSection[];
}

/** Section titles: the Four Laws, or their inversion for a habit to break (Ch. 7, 10, 14, 17). */
export const LAW_TITLES: Record<HabitKind, Record<Law, string>> = {
  build: { obvious: 'Obvious', attractive: 'Attractive', easy: 'Easy', satisfying: 'Satisfying' },
  break: {
    obvious: 'Invisible',
    attractive: 'Unattractive',
    easy: 'Difficult',
    satisfying: 'Unsatisfying',
  },
};

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const text = (value: string | null | undefined) => value?.trim() ?? '';

/** Ends a sentence with a full stop unless it already has punctuation. */
const sentence = (value: string) => (/[.!?…]$/.test(value) ? value : `${value}.`);

/** "I will" is already part of the sentence: don't repeat it if the user typed it too. */
const withoutPrefix = (value: string, prefix: RegExp) => value.replace(prefix, '').trim();

/** "07:00" → "7:00". Anything else is shown as typed. */
export function formatTimeOfDay(time: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  return match ? `${Number(match[1])}:${match[2]}` : time;
}

/** "Every day", "Mon · Wed · Fri", "3 times a week". */
export function scheduleText(
  schedule: HabitCardSource['schedule'],
  weekStartsOn: Weekday = 1,
): string {
  if (!schedule) return '';
  switch (schedule.type) {
    case 'daily':
      return 'Every day';
    case 'specificDays': {
      const days = [...new Set(schedule.days ?? [])].filter((day) => day >= 0 && day <= 6);
      if (days.length === 0) return '';
      if (days.length === 7) return 'Every day';
      return days
        .sort((a, b) => ((a - weekStartsOn + 7) % 7) - ((b - weekStartsOn + 7) % 7))
        .map((day) => WEEKDAY_SHORT[day])
        .join(' · ');
    }
    case 'timesPerWeek': {
      const times = schedule.times;
      if (!times || !Number.isFinite(times)) return '';
      return times === 1 ? 'Once a week' : times === 2 ? 'Twice a week' : `${times} times a week`;
    }
  }
}

/** "20 push-ups", "30 min", or "" for a yes / no habit. */
export function measureText(measure: HabitCardSource['measure']): string {
  if (!measure) return '';
  switch (measure.type) {
    case 'check':
      return '';
    case 'count': {
      const target = Number.isFinite(measure.target) ? measure.target : undefined;
      return [target, text(measure.unit)].filter(Boolean).join(' ');
    }
    case 'duration':
      return Number.isFinite(measure.targetMinutes) && measure.targetMinutes
        ? `${measure.targetMinutes} min`
        : '';
  }
}

function obviousLines(habit: HabitCardSource, context: HabitCardContext): string[] {
  const obvious = habit.design?.obvious;
  const intention = obvious?.implementationIntention;
  const behavior = withoutPrefix(text(intention?.behavior), /^i will\s+/i);
  const time = text(intention?.time);
  const location = withoutPrefix(text(intention?.location), /^(in|at)\s+/i);
  const anchor = text(context.stackedAfterName)
    ? `“${text(context.stackedAfterName)}”`
    : withoutPrefix(text(obvious?.habitStack?.anchor), /^after\s+/i);
  const cue = text(obvious?.environmentCue);
  const lines: string[] = [];

  if (habit.kind === 'build') {
    if (behavior || time || location) {
      lines.push(
        sentence(
          [
            `I will ${behavior || '…'}`,
            time && `at ${formatTimeOfDay(time)}`,
            location && `in ${location}`,
          ]
            .filter(Boolean)
            .join(' '),
        ),
      );
    }
    if (anchor) lines.push(sentence(`After ${anchor}, I will ${behavior || 'do it'}`));
    if (cue) lines.push(sentence(`Cue: ${cue}`));
  } else {
    if (cue) lines.push(sentence(`Hide the cue: ${cue}`));
  }
  return lines;
}

function attractiveLines(habit: HabitCardSource): string[] {
  const attractive = habit.design?.attractive;
  const bundle = text(attractive?.temptationBundle);
  const reframe = text(attractive?.reframe);
  const ritual = text(attractive?.motivationRitual);
  const culture = text(attractive?.culture);
  const lines: string[] = [];
  if (habit.kind === 'build') {
    if (bundle) lines.push(sentence(bundle));
    if (reframe) lines.push(sentence(reframe));
  } else {
    if (bundle) lines.push(sentence(`Real cost: ${bundle}`));
    if (reframe) lines.push(sentence(`Instead: ${reframe}`));
  }
  if (ritual) lines.push(sentence(`Ritual: ${ritual}`));
  if (culture) lines.push(sentence(`Culture: ${culture}`));
  return lines;
}

function easyLines(habit: HabitCardSource): string[] {
  const easy = habit.design?.easy;
  const twoMinute = text(easy?.twoMinuteVersion);
  const friction = (easy?.frictionReducers ?? []).map(text).filter(Boolean);
  const commitment = text(easy?.commitmentDevice);
  const lines: string[] = [];
  if (habit.kind === 'build' && twoMinute) lines.push(sentence(`2-minute version: ${twoMinute}`));
  if (friction.length > 0) {
    const label = habit.kind === 'build' ? 'Friction' : 'Friction added';
    lines.push(sentence(`${label}: ${friction.join('; ')}`));
  }
  if (commitment) lines.push(sentence(`Commitment: ${commitment}`));
  return lines;
}

function satisfyingLines(habit: HabitCardSource): string[] {
  const satisfying = habit.design?.satisfying;
  const reward = text(satisfying?.immediateReward);
  const partner = text(satisfying?.accountabilityPartner);
  const lines: string[] = [];
  if (reward) {
    lines.push(sentence(`${habit.kind === 'build' ? 'Reward' : 'Immediate cost'}: ${reward}`));
  }
  if (partner) lines.push(sentence(`Accountability: ${partner}`));
  // Tracking is itself satisfying (Ch. 16): the app makes ticking it off immediate.
  if (habit.kind === 'build' && lines.length > 0) lines.push('Tick it off straight away.');
  return lines;
}

function scheduleLines(habit: HabitCardSource, context: HabitCardContext): string[] {
  const when = scheduleText(habit.schedule, context.weekStartsOn);
  const target = habit.kind === 'break' ? 'stay clean' : measureText(habit.measure);
  const level = habit.kind === 'build' ? ` (level ${habit.level ?? 1})` : '';
  const lines: string[] = [];
  if (when) lines.push(`${when}${target ? ` — ${target}` : ''}${level}`);
  const fullVersion = text(habit.fullVersion);
  if (fullVersion) lines.push(sentence(`Full version: ${fullVersion}`));
  return lines;
}

const IF_PREFIX = /^(?:…|\.{3})?\s*if\s+/i;
const THEN_PREFIX = /^(?:…|\.{3})?\s*(?:then\s+)?(?:(?:i will|i’ll|i'll)\s+)?/i;
const TRAILING_PAUSE = /(?:\s*(?:,|…|\.{3}|→))+$/;

/**
 * The two halves of an if-then plan without the words the sentence adds: "If I'm late…" and
 * "…then I will walk" both read as typed ("I'm late", "walk"). A response written in the first
 * person ("I do 1 page") keeps its "I".
 */
export function ifThenParts(plan: IfThenSource): { trigger: string; response: string } {
  const trigger = plan.ifTrigger.trim().replace(IF_PREFIX, '').replace(TRAILING_PAUSE, '').trim();
  const typed = plan.thenResponse.trim();
  const firstPerson = /^(?:…|\.{3})?\s*(?:then\s+)?i\s+(?!will\b)/i.exec(typed);
  const response = firstPerson
    ? typed.replace(/^(?:…|\.{3})?\s*(?:then\s+)?/i, '')
    : typed.replace(THEN_PREFIX, '');
  return { trigger, response: response.replace(/[.!]+$/, '').trim() };
}

/** "If it rains, then I will do a 10-minute indoor workout." */
export function ifThenSentence(plan: IfThenSource): string {
  const { trigger, response } = ifThenParts(plan);
  const then = /^i\s/i.test(response) ? `then ${response}` : `then I will ${response}`;
  return sentence(`If ${trigger}, ${then}`);
}

/** The card's short form: "If it rains → do a 10-minute indoor workout." */
export function ifThenLine(plan: IfThenSource): string {
  const { trigger, response } = ifThenParts(plan);
  return sentence(`If ${trigger} → ${response}`);
}

/** Writes a habit's design out as the Habit Card. */
export function habitCardText(
  habit: HabitCardSource,
  context: HabitCardContext = {},
): HabitCardText {
  const titles = LAW_TITLES[habit.kind];
  const identity = text(context.identityStatement);
  return {
    heading: [text(habit.icon), text(habit.name) || 'New habit'].filter(Boolean).join(' '),
    ...(identity && { identity }),
    sections: [
      { id: 'obvious', title: titles.obvious, lines: obviousLines(habit, context) },
      { id: 'attractive', title: titles.attractive, lines: attractiveLines(habit) },
      { id: 'easy', title: titles.easy, lines: easyLines(habit) },
      { id: 'satisfying', title: titles.satisfying, lines: satisfyingLines(habit) },
      { id: 'schedule', title: 'Schedule', lines: scheduleLines(habit, context) },
      ...(context.plans
        ? [
            {
              id: 'plans' as const,
              title: 'If-then',
              lines: context.plans.filter((plan) => plan.active !== false).map(ifThenLine),
            },
          ]
        : []),
    ],
  };
}

/** The whole card as plain text (e.g. to copy or share). */
export function habitCardPlainText(card: HabitCardText): string {
  const header = card.identity ? `${card.heading}  ·  Identity: ${card.identity}` : card.heading;
  const width = Math.max(...card.sections.map((section) => section.title.length)) + 2;
  const body = card.sections.flatMap((section) =>
    section.lines.map(
      (line, index) => `${(index === 0 ? section.title.toUpperCase() : '').padEnd(width)}${line}`,
    ),
  );
  return [header, ...body].join('\n');
}
