import type { HabitKind } from '@habit/shared';

/*
 * The suggestions library (docs/modules/01-habit-designer.md §5): examples for every field, so the
 * user is never stuck on a blank box (HD-10). Tapping one fills it in for editing.
 * Starting from a common habit (a template) shows that habit's examples first.
 */

export type SuggestionField =
  | 'identity'
  | 'behavior'
  | 'location'
  | 'anchor'
  | 'environmentCue'
  | 'temptationBundle'
  | 'reframe'
  | 'motivationRitual'
  | 'culture'
  | 'twoMinuteVersion'
  | 'frictionReducers'
  | 'commitmentDevice'
  | 'immediateReward'
  | 'accountabilityPartner'
  | 'fullVersion';

type Examples = Partial<Record<SuggestionField, string[]>>;

export interface HabitTemplate {
  id: string;
  kind: HabitKind;
  /** Shown on the chip: "Exercise". */
  label: string;
  name: string;
  icon: string;
  /** A sensible time for the implementation intention. */
  time?: string;
  examples: Examples;
}

export const HABIT_TEMPLATES: readonly HabitTemplate[] = [
  {
    id: 'exercise',
    kind: 'build',
    label: 'Exercise',
    name: 'Morning run',
    icon: '🏃',
    time: '07:00',
    examples: {
      identity: ['I am someone who moves every day', 'I am a runner'],
      behavior: ['run 2 km', 'do a 20-minute workout', 'walk for 15 minutes'],
      location: ['the park', 'my living room', 'the gym near work'],
      anchor: ['I pour my morning coffee', 'I get home from work'],
      environmentCue: ['Running shoes and clothes by the door', 'Yoga mat left out on the floor'],
      temptationBundle: ['I only listen to my favourite podcast while running'],
      reframe: ['I get to build my strength and energy'],
      twoMinuteVersion: ['Put on running shoes and step outside', 'Do one push-up'],
      frictionReducers: ['Lay out clothes the night before', 'Pick a gym on the way to work'],
      commitmentDevice: ['Book the class in advance', 'Arrange to run with a friend'],
      immediateReward: ['A smoothie afterwards', 'A hot shower with music'],
      fullVersion: ['Run 2 km', '20 minutes of exercise'],
    },
  },
  {
    id: 'reading',
    kind: 'build',
    label: 'Reading',
    name: 'Read',
    icon: '📖',
    time: '21:30',
    examples: {
      identity: ['I am a reader', 'I am someone who learns every day'],
      behavior: ['read 10 pages', 'read for 20 minutes'],
      location: ['bed', 'the armchair by the window'],
      anchor: ['I get into bed', 'I finish dinner'],
      environmentCue: ['Put the book on my pillow every morning'],
      temptationBundle: ['I only have my favourite tea while reading'],
      twoMinuteVersion: ['Read one page', 'Open the book'],
      frictionReducers: ['Keep the book on the pillow', 'Phone charges in another room'],
      immediateReward: ['Note one idea I liked'],
      fullVersion: ['Read 10 pages'],
    },
  },
  {
    id: 'meditation',
    kind: 'build',
    label: 'Meditation',
    name: 'Meditate',
    icon: '🧘',
    time: '06:30',
    examples: {
      identity: ['I am a calm person', 'I am someone who takes care of my mind'],
      behavior: ['meditate for 10 minutes', 'do a breathing exercise'],
      location: ['the bedroom', 'my desk before work'],
      anchor: ['I make my bed', 'I sit down at my desk'],
      environmentCue: ['A cushion in the corner of the bedroom'],
      motivationRitual: ['Three deep breaths and open the window'],
      twoMinuteVersion: ['Sit down and take three deep breaths'],
      frictionReducers: ['Leave the meditation app on the home screen'],
      immediateReward: ['A cup of tea afterwards'],
      fullVersion: ['10 minutes of meditation'],
    },
  },
  {
    id: 'sleep',
    kind: 'build',
    label: 'Sleep',
    name: 'Lights out on time',
    icon: '😴',
    time: '22:30',
    examples: {
      identity: ['I am someone who protects my sleep'],
      behavior: ['turn off the lights', 'start my wind-down routine'],
      location: ['my bedroom'],
      anchor: ['I brush my teeth', 'my 22:00 alarm rings'],
      environmentCue: ['A "wind down" alarm at 22:00'],
      twoMinuteVersion: ['Put my phone on the charger outside the bedroom'],
      frictionReducers: ['Dim the lights after 21:30', 'Lay out tomorrow’s clothes earlier'],
      immediateReward: ['A chapter of a light novel in bed'],
      fullVersion: ['In bed with lights out by 22:30'],
    },
  },
  {
    id: 'journaling',
    kind: 'build',
    label: 'Journaling',
    name: 'Journal',
    icon: '✍️',
    time: '21:00',
    examples: {
      identity: ['I am someone who reflects', 'I am a writer'],
      behavior: ['write three lines in my journal', 'write down three good things'],
      location: ['the kitchen table', 'my desk'],
      anchor: ['I finish dinner', 'I sit down with my evening tea'],
      environmentCue: ['Journal and pen on the kitchen table'],
      twoMinuteVersion: ['Write one sentence about today'],
      frictionReducers: ['Keep the pen inside the journal'],
      immediateReward: ['Read last week’s entry'],
      fullVersion: ['Write a page'],
    },
  },
  {
    id: 'screen-time',
    kind: 'break',
    label: 'Screen time',
    name: 'No phone in bed',
    icon: '📵',
    examples: {
      environmentCue: ['Charge the phone in the kitchen', 'Turn off all notifications after 21:00'],
      temptationBundle: ['Worse sleep and a foggy morning', 'An hour lost every night'],
      reframe: ['I get to read or rest instead', 'Mornings feel calmer'],
      culture: ['Friends who also put their phones away at night'],
      frictionReducers: ['Log out of social apps every evening', 'Grayscale mode after 21:00'],
      commitmentDevice: ['An app timer that locks social apps at 21:30'],
      immediateReward: ['Put €1 in the jar for every slip'],
      accountabilityPartner: ['Tell my partner to remind me'],
    },
  },
  {
    id: 'junk-food',
    kind: 'break',
    label: 'Junk food',
    name: 'No snacks after dinner',
    icon: '🍩',
    examples: {
      environmentCue: ['Don’t keep sweets at home', 'Snacks on the top shelf, out of sight'],
      temptationBundle: ['Feeling sluggish the next morning', 'Undoing the day’s healthy meals'],
      reframe: ['I get to wake up lighter', 'Fruit tastes sweet too'],
      culture: ['Cook with friends who eat well'],
      frictionReducers: ['Only buy snacks in single portions', 'Brush my teeth right after dinner'],
      commitmentDevice: ['Groceries delivered from a list, no shop visits'],
      immediateReward: ['Log every slip and tell a friend'],
      accountabilityPartner: ['My sister checks in on Sundays'],
    },
  },
];

/** Examples for any habit, by kind (the laws read differently for a habit to break). */
const GENERIC: Record<HabitKind, Examples> = {
  build: {
    identity: [
      'I am someone who moves every day',
      'I am a reader',
      'I am a healthy person',
      'I am someone who finishes what I start',
    ],
    behavior: ['do 10 push-ups', 'read 10 pages', 'drink a glass of water'],
    location: ['the kitchen', 'my desk', 'the park'],
    anchor: ['I pour my morning coffee', 'I sit down at my desk', 'I get home from work'],
    environmentCue: ['Leave it where I will see it', 'A sticky note on the mirror'],
    temptationBundle: [
      'Only watch my show while on the bike',
      'Only listen to my podcast while doing it',
    ],
    reframe: ['I get to do this, not I have to', 'This is how I take care of myself'],
    motivationRitual: ['Three deep breaths and my favourite song', 'Make a cup of tea first'],
    culture: ['A group where this is normal', 'Friends who already do it'],
    twoMinuteVersion: ['Do it for just two minutes', 'Get everything ready, then stop if I want'],
    frictionReducers: ['Prepare everything the night before', 'Keep the tools within reach'],
    commitmentDevice: ['Book it in advance', 'Tell a friend I will do it'],
    immediateReward: ['Tick it off straight away', 'A small treat afterwards'],
    accountabilityPartner: ['A friend I text when it’s done'],
    fullVersion: ['The full version at my current level'],
  },
  break: {
    environmentCue: ['Remove it from the house', 'Move it out of sight'],
    temptationBundle: ['It costs me time and energy', 'I feel worse afterwards'],
    reframe: ['I get to spend that time on something better'],
    culture: ['Spend time with people who don’t do it'],
    frictionReducers: ['Make it take more steps', 'Unplug it after use'],
    commitmentDevice: ['An app or a timer that blocks it', 'Tell someone my plan'],
    immediateReward: ['Pay a small fine for every slip', 'Log every slip honestly'],
    accountabilityPartner: ['A friend who checks in on me'],
  },
};

export const MAX_SUGGESTIONS = 4;

/** A template's examples first, then the generic ones for the kind. Without duplicates. */
export function suggestionsFor(
  field: SuggestionField,
  kind: HabitKind,
  templateId?: string,
): string[] {
  const template = HABIT_TEMPLATES.find((t) => t.id === templateId && t.kind === kind);
  const all = [...(template?.examples[field] ?? []), ...(GENERIC[kind][field] ?? [])];
  return [...new Set(all)].slice(0, MAX_SUGGESTIONS);
}

export const templatesFor = (kind: HabitKind) => HABIT_TEMPLATES.filter((t) => t.kind === kind);
