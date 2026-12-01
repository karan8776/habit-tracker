import type { FourLawsDesign, HabitColor, HabitKind, Measure, Schedule } from './schemas.js';

/*
 * The habit template library (docs/modules/01-habit-designer.md §9): ready-made, complete Four Laws
 * designs a person can start from and then change. Unlike the suggestion chips (which only offer
 * examples for one field), a library template fills in the whole habit. A test checks that every
 * template passes `HabitInputSchema`, so a template can never produce a habit the API refuses.
 */

export const TEMPLATE_CATEGORIES = [
  { id: 'health', label: 'Health' },
  { id: 'mind', label: 'Mind' },
  { id: 'work', label: 'Work & learning' },
  { id: 'home', label: 'Home & life' },
  { id: 'digital', label: 'Digital wellbeing' },
] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]['id'];

export interface LibraryTemplate {
  id: string;
  category: TemplateCategory;
  kind: HabitKind;
  /** The card title: "Drink more water". */
  title: string;
  /** One line on what it is and why it works. */
  summary: string;
  /** What the habit is called once chosen (the person can rename it). */
  name: string;
  icon: string;
  color: HabitColor;
  fullVersion?: string;
  design: Partial<FourLawsDesign>;
  schedule: Schedule;
  measure: Measure;
}

const daily: Schedule = { type: 'daily' };
const check: Measure = { type: 'check' };

export const LIBRARY_TEMPLATES: readonly LibraryTemplate[] = [
  {
    id: 'drink-water',
    category: 'health',
    kind: 'build',
    title: 'Drink more water',
    summary: 'A glass after waking, with a full bottle in sight all day.',
    name: 'Drink water',
    icon: '💧',
    color: 'blue',
    fullVersion: 'Drink 6 glasses of water',
    design: {
      obvious: {
        implementationIntention: {
          behavior: 'drink a glass of water',
          time: '07:30',
          location: 'the kitchen',
        },
        habitStack: { anchor: 'I switch off my alarm' },
        environmentCue: 'A full glass by the bed every evening',
      },
      attractive: { reframe: 'I get to start the day with clear energy' },
      easy: {
        twoMinuteVersion: 'Take one sip of water',
        frictionReducers: ['Keep a filled bottle on my desk'],
      },
      satisfying: { immediateReward: 'Tick it off and notice how fresh I feel' },
    },
    schedule: daily,
    measure: { type: 'count', target: 6, unit: 'glasses' },
  },
  {
    id: 'walk',
    category: 'health',
    kind: 'build',
    title: 'Daily walk',
    summary: 'A short walk after lunch: easy to start, hard to regret.',
    name: 'Walk after lunch',
    icon: '🚶',
    color: 'green',
    fullVersion: 'Walk for 20 minutes',
    design: {
      obvious: {
        implementationIntention: {
          behavior: 'walk around the block',
          time: '13:00',
          location: 'outside my building',
        },
        habitStack: { anchor: 'I finish my lunch' },
        environmentCue: 'Walking shoes next to the front door',
      },
      attractive: { temptationBundle: 'I only listen to my favourite podcast on this walk' },
      easy: {
        twoMinuteVersion: 'Put on my shoes and step outside',
        frictionReducers: ['Keep a jacket by the door'],
      },
      satisfying: { immediateReward: 'Log the steps and enjoy the fresh air' },
    },
    schedule: daily,
    measure: { type: 'duration', targetMinutes: 20 },
  },
  {
    id: 'stretch',
    category: 'health',
    kind: 'build',
    title: 'Morning stretch',
    summary: 'Five minutes of stretching tied to something you already do.',
    name: 'Stretch',
    icon: '🧘',
    color: 'teal',
    fullVersion: 'Stretch for 10 minutes',
    design: {
      obvious: {
        implementationIntention: {
          behavior: 'stretch my back and legs',
          time: '07:00',
          location: 'my living room',
        },
        habitStack: { anchor: 'I brush my teeth' },
        environmentCue: 'Yoga mat left unrolled in the living room',
      },
      attractive: { reframe: 'I get to feel loose and ready for the day' },
      easy: {
        twoMinuteVersion: 'Touch my toes once',
        frictionReducers: ['Sleep in comfortable clothes'],
      },
      satisfying: { immediateReward: 'A slow deep breath at the end' },
    },
    schedule: daily,
    measure: { type: 'duration', targetMinutes: 5 },
  },
  {
    id: 'meditate',
    category: 'mind',
    kind: 'build',
    title: 'Meditate',
    summary: 'A few quiet minutes before the day gets going.',
    name: 'Meditate',
    icon: '🧠',
    color: 'violet',
    fullVersion: 'Meditate for 10 minutes',
    design: {
      obvious: {
        implementationIntention: {
          behavior: 'meditate',
          time: '07:15',
          location: 'a chair in my bedroom',
        },
        habitStack: { anchor: 'I pour my morning coffee' },
        environmentCue: 'A cushion on the chair, ready to sit on',
      },
      attractive: { reframe: 'I get to start the day calm' },
      easy: {
        twoMinuteVersion: 'Sit down and take three deep breaths',
        frictionReducers: ['Phone on silent in another room'],
      },
      satisfying: { immediateReward: 'Mark it done and smile' },
    },
    schedule: daily,
    measure: { type: 'duration', targetMinutes: 10 },
  },
  {
    id: 'gratitude',
    category: 'mind',
    kind: 'build',
    title: 'Gratitude note',
    summary: 'Write down one good thing every evening.',
    name: 'Gratitude note',
    icon: '🙏',
    color: 'amber',
    fullVersion: 'Write three good things from today',
    design: {
      obvious: {
        implementationIntention: {
          behavior: 'write one thing I’m grateful for',
          time: '21:00',
          location: 'my bed',
        },
        habitStack: { anchor: 'I get into bed' },
        environmentCue: 'Notebook and pen on the pillow',
      },
      attractive: { reframe: 'I get to end the day on a good note' },
      easy: {
        twoMinuteVersion: 'Write one short sentence',
        frictionReducers: ['Keep the pen inside the notebook'],
      },
      satisfying: { immediateReward: 'Re-read yesterday’s note' },
    },
    schedule: daily,
    measure: check,
  },
  {
    id: 'read',
    category: 'work',
    kind: 'build',
    title: 'Read every day',
    summary: 'Ten pages before bed, with the book already waiting.',
    name: 'Read',
    icon: '📖',
    color: 'blue',
    fullVersion: 'Read 10 pages',
    design: {
      obvious: {
        implementationIntention: { behavior: 'read 10 pages', time: '21:30', location: 'my bed' },
        habitStack: { anchor: 'I get into bed' },
        environmentCue: 'The book on my pillow every morning',
      },
      attractive: { temptationBundle: 'I only have my favourite tea while reading' },
      easy: {
        twoMinuteVersion: 'Read one page',
        frictionReducers: ['Charge the phone in another room'],
      },
      satisfying: { immediateReward: 'Note one idea I liked' },
    },
    schedule: daily,
    measure: { type: 'count', target: 10, unit: 'pages' },
  },
  {
    id: 'deep-work',
    category: 'work',
    kind: 'build',
    title: 'Deep work block',
    summary: 'One focused session on the work that matters, on weekdays.',
    name: 'Deep work',
    icon: '🎯',
    color: 'red',
    fullVersion: 'Focus for 90 minutes',
    design: {
      obvious: {
        implementationIntention: {
          behavior: 'work on my most important task',
          time: '09:00',
          location: 'my desk',
        },
        habitStack: { anchor: 'I sit down at my desk with coffee' },
        environmentCue: 'Today’s one task written on a sticky note on the screen',
      },
      attractive: { reframe: 'I get to make real progress before the day fills up' },
      easy: {
        twoMinuteVersion: 'Open the file and write one line',
        frictionReducers: ['Close email and chat before I start'],
      },
      satisfying: { immediateReward: 'Cross the task off the sticky note' },
    },
    schedule: { type: 'specificDays', days: [1, 2, 3, 4, 5] },
    measure: { type: 'duration', targetMinutes: 90 },
  },
  {
    id: 'tidy',
    category: 'home',
    kind: 'build',
    title: 'Evening reset',
    summary: 'A ten-minute tidy so tomorrow starts clear.',
    name: 'Evening reset',
    icon: '🧹',
    color: 'green',
    fullVersion: 'Tidy the kitchen and living room',
    design: {
      obvious: {
        implementationIntention: {
          behavior: 'tidy the kitchen and surfaces',
          time: '20:30',
          location: 'the kitchen',
        },
        habitStack: { anchor: 'I finish dinner' },
        environmentCue: 'A cleaning cloth on the counter',
      },
      attractive: { temptationBundle: 'I only play my favourite playlist while tidying' },
      easy: {
        twoMinuteVersion: 'Put one thing back where it belongs',
        frictionReducers: ['Keep cleaning supplies where I use them'],
      },
      satisfying: { immediateReward: 'Look at the clear counter before switching off the light' },
    },
    schedule: daily,
    measure: check,
  },
  {
    id: 'no-phone-in-bed',
    category: 'digital',
    kind: 'break',
    title: 'No phone in bed',
    summary: 'Charge the phone away from the bed to sleep and wake better.',
    name: 'No phone in bed',
    icon: '📵',
    color: 'violet',
    design: {
      obvious: { environmentCue: 'Charge the phone in the kitchen' },
      attractive: {
        temptationBundle: 'Worse sleep and a foggy morning',
        reframe: 'I get to read or rest instead',
      },
      easy: {
        frictionReducers: ['Buy an alarm clock so the phone isn’t needed'],
        commitmentDevice: 'An app timer that locks social apps at 21:30',
      },
      satisfying: { immediateReward: 'Wake up rested and note it' },
    },
    schedule: daily,
    measure: check,
  },
  {
    id: 'no-social-scrolling',
    category: 'digital',
    kind: 'break',
    title: 'Less social scrolling',
    summary: 'Make the apps hard to open and the cost easy to see.',
    name: 'No mindless scrolling',
    icon: '📱',
    color: 'red',
    design: {
      obvious: { environmentCue: 'Move social apps off the home screen' },
      attractive: {
        temptationBundle: 'An hour lost without noticing',
        reframe: 'I get that time back for things I care about',
      },
      easy: {
        frictionReducers: ['Log out of social apps after each use'],
        commitmentDevice: 'A 20-minute daily limit in app settings',
      },
      satisfying: { immediateReward: 'Check the screen-time report and enjoy the drop' },
    },
    schedule: daily,
    measure: check,
  },
  {
    id: 'no-late-caffeine',
    category: 'health',
    kind: 'break',
    title: 'No caffeine after 2 pm',
    summary: 'Protect your sleep by changing the afternoon default.',
    name: 'No caffeine after 2 pm',
    icon: '☕',
    color: 'amber',
    design: {
      obvious: { environmentCue: 'Put the coffee beans away after lunch' },
      attractive: {
        temptationBundle: 'Lying awake at night',
        reframe: 'I get deeper sleep and calmer mornings',
      },
      easy: {
        frictionReducers: ['Keep herbal tea in the same cupboard'],
        commitmentDevice: 'Tell colleagues I’m switching to tea after lunch',
      },
      satisfying: { immediateReward: 'A warm herbal tea instead' },
    },
    schedule: daily,
    measure: check,
  },
];

export const templatesInCategory = (category: TemplateCategory): LibraryTemplate[] =>
  LIBRARY_TEMPLATES.filter((template) => template.category === category);

export const findLibraryTemplate = (id: string): LibraryTemplate | undefined =>
  LIBRARY_TEMPLATES.find((template) => template.id === id);
