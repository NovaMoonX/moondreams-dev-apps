import {
  type HeardCountSoundAlikes,
  readHeardCount,
} from '@/lib/speech/heardCount';
import { toPlainText } from '@/lib/speech/speechText';
import { findDurations, formatDuration } from '@/utils/durationUtils';
import {
  MEASURE_KIND,
  type MeasureUnit,
  readMeasureUnitWord,
} from '@/utils/measureUtils';
import { createOptionMatcher } from '@/utils/optionMatchUtils';
import {
  MAX_COOK_DICTATION_CHARS,
  MAX_KITCHEN_TIMER_SECONDS,
} from '@apps/pinch/constants';

/** A spoken phrase longer than this is talk, not a command. */
const MAX_COMMAND_CHARS = 80;
const MAX_QUERY_WORDS = 4;
/** "Cups of rice" names a quantity before the ingredient: the words that can stand there. */
const QUANTITY_WORDS = new Set([
  'cup',
  'tablespoon',
  'tbsp',
  'teaspoon',
  'tsp',
  'spoon',
  'spoonful',
  'ounce',
  'oz',
  'fluid ounce',
  'pound',
  'lb',
  'gram',
  'g',
  'kilogram',
  'kg',
  'milliliter',
  'ml',
  'liter',
  'litre',
  'quart',
  'pint',
  'clove',
  'can',
  'tin',
  'jar',
  'pinch',
  'dash',
  'handful',
  'bunch',
  'sprig',
  'stick',
  'slice',
  'piece',
  'head',
  'leaf',
  'package',
  'packet',
  'bag',
  'inch',
]);
const MAX_AMOUNT_MATCHES = 3;

export type CookTimerScope = 'RINGING' | 'ANY';

/** Which timer a spoken command means: one of that length ("the ten minute timer"), one called that ("the pasta timer"), or every one. With none of the three it means "the timer", which the screen settles (the one in front, else it asks). */
export interface CookTimerTarget {
  seconds: number | null;
  name: string | null;
  isAll: boolean;
}

export const NO_TIMER_TARGET: CookTimerTarget = {
  seconds: null,
  name: null,
  isAll: false,
};

/** What the person said to a question about timers, which only a pending question can hear. */
export type CookTimerAnswer =
  | { kind: 'PICK'; ids: string[]; isAll: boolean }
  | { kind: 'LENGTH'; seconds: number }
  | { kind: 'NEVER_MIND' };

/** What a spoken "add a …" writes. */
export type CookEntryKind = 'TIP' | 'NOTE' | 'CHANGE';

/** What a step's bubbles can show while it is read aloud: the note from last time or one kind of entry. */
export type CookSpokenView = 'LAST' | CookEntryKind;

export interface CookReadingSegment {
  view: CookSpokenView;
  text: string;
}

/** What is left of the reading that follows a step: its segments, how many were started and the view the reading itself put on screen. */
export interface CookReadingQueue {
  key: string;
  next: number;
  opened: CookSpokenView | null;
  segments: CookReadingSegment[];
}

export type CookReadingStep =
  | { kind: 'STOP' }
  | {
      kind: 'SAY';
      queue: CookReadingQueue;
      segment: CookReadingSegment;
      isFirst: boolean;
    }
  | { kind: 'FINISH'; close: CookSpokenView | null };

/** The next move of the reading after a step. It stops when the step changed, the setting went off or the person opened, changed or closed a view of their own, and takes down only the view it opened. */
export const stepCookReading = (
  queue: CookReadingQueue,
  context: {
    stepKey: string | null;
    isOn: boolean;
    openView: CookSpokenView | null;
  },
): CookReadingStep => {
  if (!context.isOn || context.stepKey !== queue.key) return { kind: 'STOP' };
  if (queue.opened !== null && context.openView !== queue.opened) {
    return { kind: 'STOP' };
  }
  const segment = queue.segments[queue.next];
  if (segment === undefined) return { kind: 'FINISH', close: queue.opened };

  return {
    kind: 'SAY',
    queue: { ...queue, next: queue.next + 1, opened: segment.view },
    segment,
    isFirst: queue.next === 0,
  };
};

export type CookScrollTo = 'DOWN' | 'UP' | 'TOP' | 'BOTTOM';

export type CookCommand =
  | { kind: 'NEXT' }
  | { kind: 'BACK' }
  | { kind: 'REPEAT' }
  | { kind: 'SHOW_INGREDIENTS' }
  | { kind: 'SHOW_STEP_AMOUNTS' }
  | { kind: 'SHOW_LAST_NOTE' }
  | { kind: 'SHOW_STEPS' }
  | { kind: 'FINISH' }
  | { kind: 'SHOW_TIMERS' }
  | { kind: 'START_TIMER'; seconds: number | null; name: string | null }
  | { kind: 'PAUSE_TIMER'; target: CookTimerTarget }
  | { kind: 'RESUME_TIMER'; target: CookTimerTarget }
  | { kind: 'STOP_TIMER'; target: CookTimerTarget; scope: CookTimerScope }
  | { kind: 'EXTEND_TIMER'; seconds: number; target: CookTimerTarget }
  | { kind: 'RENAME_TIMER'; target: CookTimerTarget; name: string }
  | { kind: 'TIME_LEFT'; target: CookTimerTarget }
  | { kind: 'TIMER_ANSWER'; answer: CookTimerAnswer }
  | { kind: 'AMOUNT'; query: string; lineIds: string[] }
  /** "How much butter in grams": the lines the words found (none when the recipe has no such ingredient) in the unit asked for. */
  | { kind: 'CONVERT'; query: string; lineIds: string[]; unit: MeasureUnit }
  /** "What's 200 ml in cups": a plain conversion with no ingredient. */
  | {
      kind: 'CONVERT_AMOUNT';
      amount: number;
      from: MeasureUnit;
      to: MeasureUnit;
    }
  | { kind: 'SWITCH_RECIPE'; recipeId: string | null; candidates: string[] }
  | { kind: 'CYCLE_RECIPE'; direction: 1 | -1 }
  /** "Also make the risotto": the name as said (any whole words of a title), or null for "add a dish", which opens the picker. `isAsked` when the phrase could be talk about the cook in front, so even one match is asked first. */
  | { kind: 'ADD_DISH'; query: string | null; isAsked: boolean }
  | { kind: 'SWITCH_DISH'; query: string }
  | { kind: 'LIST_DISHES' }
  | { kind: 'DISH_TIME_LEFT'; recipeId: string }
  | { kind: 'SET_SERVINGS'; change: CookServingsChange; recipeId?: string }
  | { kind: 'DISH_ANSWER'; recipeId: string }
  | { kind: 'TELL_SERVINGS' }
  | { kind: 'READ_TIPS' }
  | { kind: 'READ_NOTES' }
  | { kind: 'READ_CHANGES' }
  | { kind: 'SHOW_ENTRIES'; entryKind: CookEntryKind }
  | { kind: 'CLOSE_ENTRIES' }
  | { kind: 'ADD_ENTRY'; entryKind: CookEntryKind }
  /** The words said after "add a tip": heard only while that question waits. */
  | { kind: 'DICTATION'; text: string }
  | { kind: 'UNDO_ENTRY' }
  | { kind: 'START_COOKING' }
  | { kind: 'GOT_INGREDIENT'; queries: string[]; isOut: boolean }
  /** "I've got everything for the cornbread": every line of one part or dish on the gather screen. */
  | { kind: 'GOT_GROUP'; group: string; isOut: boolean }
  /** "I added the flour": ticks what the shown step uses as put in, apart from the gather screen's got-out ticks. */
  | { kind: 'MARK_ADDED'; queries: string[]; isAdded: boolean }
  | { kind: 'MARK_ALL_ADDED' }
  | { kind: 'SCROLL'; to: CookScrollTo }
  | { kind: 'TICK_ALL' }
  | { kind: 'UNTICK_ALL' }
  | { kind: 'READ_LEFT' }
  | { kind: 'READ_TOOLS' }
  | { kind: 'SET_GATHER_LAYOUT'; layout: 'ALL' | 'PARTS' }
  | { kind: 'STOP_LISTENING' };

/** A timer as a spoken name can reach it: every name it goes by (its step's first words, a kitchen timer's name, its recipe) and its length as the card shows it ("10 min"). */
/** A spoken change to the servings being made: a number, servings added (negative takes away) or a multiple. */
export type CookServingsChange =
  | { kind: 'TO'; servings: number }
  | { kind: 'BY'; delta: number }
  | { kind: 'TIMES'; factor: number };

export interface CookVoiceTimer {
  id: string;
  names: string[];
  label: string;
}

/** A question the app asked and is waiting on: which timer, or how long a new one runs. */
export type CookVoiceChoice =
  /** `isConfirm`: one timer the app guessed at, waiting for a yes or a no. */
  | { kind: 'TIMER'; timers: CookVoiceTimer[]; isConfirm?: boolean }
  | { kind: 'LENGTH' }
  | { kind: 'DISH'; dishes: { id: string; title: string }[] }
  /** Waiting for the words of a tip, note or change; the next thing said is written down. */
  | { kind: 'DICTATE'; entryKind: CookEntryKind };

export interface CookVoiceContext {
  /** The recipes on screen, in plate order; one for a single recipe. */
  recipes: { id: string; title: string }[];
  /** The person's recipes that have steps, which "also make the risotto" is matched against. */
  library?: { id: string; title: string }[];
  shownRecipeId: string;
  /** The shown recipe's lines with every name each goes by; `isInStep` marks the lines the shown step names. */
  lines: { id: string; names: string[]; isInStep: boolean }[];
  /** The session's timers, so a name said without the word "timer" ("pause the pasta") still counts. */
  timers: CookVoiceTimer[];
  /** The question waiting for an answer, if any; only then does a bare name, "the second one" or "ten minutes" mean something. */
  choice: CookVoiceChoice | null;
  isGathering?: boolean;
  /** The steps are on screen with the step's amounts a tap away: only then does "I added the flour" mean anything. */
  isStepView?: boolean;
}

type PlainKind =
  | 'NEXT'
  | 'BACK'
  | 'REPEAT'
  | 'SHOW_INGREDIENTS'
  | 'SHOW_STEP_AMOUNTS'
  | 'SHOW_LAST_NOTE'
  | 'SHOW_STEPS'
  | 'SHOW_TIMERS'
  | 'READ_TIPS'
  | 'READ_NOTES'
  | 'READ_CHANGES'
  | 'CLOSE_ENTRIES'
  | 'UNDO_ENTRY'
  | 'START_COOKING'
  | 'TICK_ALL'
  | 'UNTICK_ALL'
  | 'READ_LEFT'
  | 'READ_TOOLS'
  | 'FINISH'
  | 'STOP_LISTENING';

const ENTRY_NOUNS: { kind: CookEntryKind; text: string }[] = [
  ...['tip', 'tips'].map((text) => ({ kind: 'TIP' as const, text })),
  ...['note', 'notes'].map((text) => ({ kind: 'NOTE' as const, text })),
  ...[
    'change',
    'changes',
    'planned change',
    'planned changes',
    'changes to make',
  ].map((text) => ({ kind: 'CHANGE' as const, text })),
];
const ENTRY_DETERMINERS = ['', 'the ', 'my '];
const SHOW_VERBS = ['show', 'show me', 'open', 'see'];
const CLOSE_VERBS = ['close', 'hide'];

// Only what "What to say" shows and plain synonyms of it: an everyday phrase ("go on", "again") is said to people too.
const GATHER_START_PHRASES = [
  'im ready',
  'i am ready',
  'ready to cook',
  'im ready to cook',
  'i am ready to cook',
  'ready to start cooking',
  'im ready to start cooking',
];

const PHRASES: Record<PlainKind, string[]> = {
  NEXT: [
    'next',
    'next step',
    'next one',
    'go to the next step',
    'go to next step',
  ],
  BACK: [
    'back',
    'go back',
    'previous',
    'previous step',
    'previous one',
    'back one',
    'back a step',
    'go back a step',
    'go back one',
  ],
  REPEAT: [
    'repeat',
    'repeat that',
    'repeat it',
    'repeat the step',
    'repeat step',
    'read it',
    'read it again',
    'read the step',
    'read step',
    'read this step',
    'repeat the instructions',
    'repeat the instruction',
    'repeat instructions',
    'read the instructions',
    'read the instruction',
    'read instructions',
    'say the instructions again',
    'repeat the directions',
    'read the directions',
  ],
  SHOW_INGREDIENTS: [
    'ingredients',
    'the ingredients',
    'show ingredients',
    'show the ingredients',
    'show me the ingredients',
    'ingredient list',
    'the ingredient list',
    'show the ingredient list',
    'go to ingredients',
    'go to the ingredients',
    'open ingredients',
    'open the ingredients',
  ],
  SHOW_STEP_AMOUNTS: [
    'ingredients for this step',
    'the ingredients for this step',
    'show the ingredients for this step',
    'show me the ingredients for this step',
    'show ingredients for this step',
    'show the step ingredients',
    'step ingredients',
    'what do i need for this step',
    'what does this step use',
    'what does this step need',
    'show what this step uses',
  ],
  SHOW_LAST_NOTE: [
    'note from last time',
    'the note from last time',
    'show the note from last time',
    'show me the note from last time',
    'show my note from last time',
    'show last time',
    'show me last time',
    'show the last note',
    'show my last note',
    'what did i note last time',
    'what was my note from last time',
    'read the note from last time',
  ],
  SHOW_STEPS: [
    'steps',
    'the steps',
    'show steps',
    'show the steps',
    'show me the steps',
    'back to the steps',
    'back to steps',
    'go to steps',
    'go to the steps',
  ],
  SHOW_TIMERS: [
    'timers',
    'the timers',
    'show timers',
    'show the timers',
    'show me the timers',
    'show my timers',
    'open timers',
    'open the timers',
    'go to timers',
    'go to the timers',
    'my timers',
    'show timer',
    'show the timer',
    'open the timer',
    'showtime',
    'showtimes',
    'show time',
    'show times',
    'show me timers',
    'show me the timer',
    'show me my timers',
    'timer list',
    'the timer list',
  ],
  READ_TIPS: [
    'tips',
    'the tips',
    'read tips',
    'read the tips',
    'read tip',
    'read the tip',
    'read me the tips',
    'read me the tip',
    'repeat tips',
    'repeat the tips',
    'repeat tip',
    'repeat the tip',
    'say the tip again',
    'say the tips again',
    'any tips',
    'what are the tips',
    'whats the tip',
    'what is the tip',
  ],
  READ_NOTES: [
    'read notes',
    'read the notes',
    'read my notes',
    'read note',
    'read the note',
    'read my note',
    'read me the notes',
    'read me my notes',
    'repeat notes',
    'repeat the notes',
    'repeat my notes',
    'repeat the note',
    'repeat my note',
    'say the notes again',
    'any notes',
    'what are my notes',
    'what did i note',
  ],
  READ_CHANGES: [
    'read changes',
    'read the changes',
    'read my changes',
    'read the change',
    'read me the changes',
    'read the planned changes',
    'read my planned changes',
    'repeat changes',
    'repeat the changes',
    'repeat my changes',
    'repeat the change',
    'repeat the planned changes',
    'say the changes again',
    'any changes',
    'what are the changes',
    'what did i plan to change',
  ],
  CLOSE_ENTRIES: [
    'close that',
    'close it',
    'close this',
    'close the panel',
    'hide that',
    'hide it',
    'hide this',
    ...ENTRY_NOUNS.flatMap((noun) =>
      CLOSE_VERBS.flatMap((verb) =>
        ENTRY_DETERMINERS.map((det) => `${verb} ${det}${noun.text}`),
      ),
    ),
  ],
  UNDO_ENTRY: [
    'undo that',
    'undo it',
    'delete that',
    'scratch that',
    'undo the tip',
    'undo the note',
    'undo the change',
    'delete that tip',
    'delete that note',
    'delete that change',
    'undo that tip',
    'undo that note',
    'undo that change',
  ],
  START_COOKING: [
    'start cooking',
    'start cooking now',
    'begin cooking',
    'start the cooking',
    ...GATHER_START_PHRASES,
  ],
  TICK_ALL: [
    'got everything',
    'got it all',
    'got them all',
    'got all of it',
    'i have everything',
    'i have it all',
    'i have them all',
    'ive got everything',
    'ive got it all',
    'ive got them all',
    'we have everything',
    'weve got everything',
    'tick all',
    'tick everything',
    'tick them all',
    'tick off all',
    'tick off everything',
    'tick off them all',
    'check all',
    'check everything',
    'check off all',
    'check off everything',
    'check them all',
  ],
  UNTICK_ALL: [
    'untick everything',
    'untick all',
    'untick them all',
    'uncheck everything',
    'uncheck all',
    'uncheck them all',
    'start over',
    'clear the ticks',
    'clear all the ticks',
    'reset the list',
    'reset',
  ],
  READ_LEFT: [
    'whats left',
    'what is left',
    'what do i still need',
    'what else do i need',
    'what do i still have to get',
    'what else do i have to get',
    'what am i missing',
    'read the ingredients',
    'read ingredients',
    'read me the ingredients',
    'read whats left',
    'read what is left',
    'read me whats left',
    'read what i still need',
  ],
  READ_TOOLS: [
    'what do i measure with',
    'what should i measure with',
    'what do i need to measure with',
    'what tools do i need',
    'what measuring tools do i need',
    'which tools do i need',
    'which measuring tools do i need',
    'which measuring cups',
    'which measuring cup',
    'which measuring spoons',
    'which measuring spoon',
    'which measuring cups do i need',
    'which measuring spoons do i need',
    'which spoons do i need',
    'which spoons',
    'which cups do i need',
    'read the tools',
    'read tools',
    'read the measuring tools',
    'read me the tools',
    'measuring tools',
    'the measuring tools',
    'show the measuring tools',
    'what equipment do i need',
    'what equipment',
    'which equipment do i need',
    'what equipment does this need',
    'what tools does this need',
  ],
  FINISH: [
    'finish',
    'done',
    'im done',
    'i am done',
    'mark as cooked',
    'mark it as cooked',
  ],
  STOP_LISTENING: [
    'turn off voice',
    'turn voice off',
    'turn off voice control',
    'turn voice control off',
    'voice off',
    'voice control off',
    'stop voice',
    'stop voice control',
    'mic off',
    'microphone off',
    'turn off the mic',
    'turn the mic off',
    'turn off the microphone',
    'turn the microphone off',
    'stop the mic',
  ],
};

const TIME_LEFT_PHRASES = new Set([
  'how much time is left',
  'how much time left',
  'how much time is remaining',
  'how much time remaining',
  'time left',
  'time remaining',
  'how long left',
  'how long is left',
  'whats the time left',
  'whats the timer at',
  'timer check',
  'check the timer',
  'check timer',
  'hows the timer',
  'hows the timer doing',
  'is the timer done',
]);
const LISTED_TIMERS_PHRASES = new Set([
  'what timers are running',
  'what timers are going',
  'what timers are set',
  'what timers do i have',
  'which timers are running',
  'list timers',
  'list the timers',
  'list my timers',
  'read the timers',
  'read my timers',
]);

const CYCLE_PHRASES: Record<string, 1 | -1> = {
  'next recipe': 1,
  'next dish': 1,
  'switch recipe': 1,
  'switch recipes': 1,
  'switch dish': 1,
  'switch dishes': 1,
  'change recipe': 1,
  'change dish': 1,
  'previous recipe': -1,
  'previous dish': -1,
};

const SCROLL_PHRASES: Record<string, CookScrollTo> = Object.fromEntries(
  (
    [
      [
        'DOWN',
        [
          'scroll down',
          'scroll down a bit',
          'scroll down a little',
          'scroll down a little bit',
          'scroll down some',
          'scroll down more',
          'scroll down a bit more',
          'scroll down the list',
          'scroll down the page',
          'scroll further down',
          'scroll the list down',
          'page down',
        ],
      ],
      [
        'UP',
        [
          'scroll up',
          'scroll up a bit',
          'scroll up a little',
          'scroll up a little bit',
          'scroll up some',
          'scroll up more',
          'scroll up a bit more',
          'scroll up the list',
          'scroll up the page',
          'scroll further up',
          'scroll the list up',
          'page up',
        ],
      ],
      [
        'TOP',
        [
          'scroll to the top',
          'scroll to top',
          'scroll all the way up',
          'scroll up to the top',
          'go to the top',
          'go to top',
          'jump to the top',
          'back to the top',
          'top of the list',
          'the top of the list',
          'top of the page',
        ],
      ],
      [
        'BOTTOM',
        [
          'scroll to the bottom',
          'scroll to bottom',
          'scroll all the way down',
          'scroll down to the bottom',
          'go to the bottom',
          'go to bottom',
          'jump to the bottom',
          'bottom of the list',
          'the bottom of the list',
          'bottom of the page',
        ],
      ],
    ] as const
  ).flatMap(([to, phrases]) => phrases.map((phrase) => [phrase, to] as const)),
);

const ADD_PHRASES: Record<string, CookEntryKind> = {
  'add a tip': 'TIP',
  'add tip': 'TIP',
  'new tip': 'TIP',
  'i have a tip': 'TIP',
  'save a tip': 'TIP',
  'add a note': 'NOTE',
  'add note': 'NOTE',
  'new note': 'NOTE',
  'make a note': 'NOTE',
  'take a note': 'NOTE',
  'write a note': 'NOTE',
  'note this': 'NOTE',
  'add a change': 'CHANGE',
  'add change': 'CHANGE',
  'new change': 'CHANGE',
  'suggest a change': 'CHANGE',
  'note a change': 'CHANGE',
  'note that': 'NOTE',
  'make a note of that': 'NOTE',
  'make a note of this': 'NOTE',
  'save that': 'NOTE',
  'save this': 'NOTE',
  'remember that': 'NOTE',
  'remember this': 'NOTE',
  'change that next time': 'CHANGE',
  'change this next time': 'CHANGE',
};

// Said with Pepper on, these point back at what was just talked about, so Pepper writes the entry.
const POINTER_PHRASES = new Set([
  'note this',
  'note that',
  'make a note of that',
  'make a note of this',
  'save that',
  'save this',
  'remember that',
  'remember this',
  'change that next time',
  'change this next time',
  'note a change',
]);

/** A phrase that points back at what was just said ("note that"); with Pepper on it is Pepper's to write, never the dictation. */
export const isPointerPhrase = (guess: string | null | undefined) =>
  POINTER_PHRASES.has(normalizeTranscript(guess ?? ''));

const SHOW_PHRASES: Record<string, CookEntryKind> = Object.fromEntries(
  ENTRY_NOUNS.flatMap((noun) =>
    SHOW_VERBS.flatMap((verb) =>
      ENTRY_DETERMINERS.map(
        (det) => [`${verb} ${det}${noun.text}`, noun.kind] as const,
      ),
    ),
  ),
);

const LAYOUT_PHRASES: Record<string, 'ALL' | 'PARTS'> = Object.fromEntries([
  ...[
    'all together',
    'show them all together',
    'show all together',
    'show it all together',
    'list them all together',
    'list all together',
    'combine them',
    'combine the ingredients',
    'combine ingredients',
    'put them together',
  ].map((phrase) => [phrase, 'ALL'] as const),
  ...[
    'by part',
    'by parts',
    'buy part',
    'by dish',
    'by dishes',
    'by recipe',
    'separately',
    'separate them',
    'split them up',
    'split them',
    'show them by part',
    'show them by dish',
    'show them separately',
    'show by part',
    'show by dish',
    'list them by part',
    'list them by dish',
  ].map((phrase) => [phrase, 'PARTS'] as const),
]);

const GATHER_ONLY_KINDS = new Set<PlainKind>([
  'TICK_ALL',
  'UNTICK_ALL',
  'READ_LEFT',
]);
const GATHER_ONLY_PHRASES = new Set(GATHER_START_PHRASES);
const NEEDS_NO_QUESTION_KINDS = new Set<PlainKind>([
  'START_COOKING',
  'TICK_ALL',
  'UNTICK_ALL',
  'READ_LEFT',
  'READ_TOOLS',
]);

const EXACT = new Map<string, PlainKind>(
  (Object.entries(PHRASES) as [PlainKind, string[]][]).flatMap(
    ([kind, phrases]) => phrases.map((phrase) => [phrase, kind] as const),
  ),
);

const LEAD_IN =
  /^(?:(?:ok|okay|hey|hi|pepper|pinch|alright|all right|so|um|uh|er|please|lets|can you|could you|would you)\s+)+/;
const TAIL = /\s+(?:please|thanks|thank you|now)$/;
const TIMER_SUFFIX =
  / (?:on|for|in|until|till) (?:the |my |this )?(?:[a-z0-9 ]+ )?(?:timer|timers|clock)$/;

type TimerVerb = 'START' | 'PAUSE' | 'RESUME' | 'STOP' | 'EXTEND';

const TIMER_VERBS: Record<string, TimerVerb> = {
  start: 'START',
  set: 'START',
  begin: 'START',
  run: 'START',
  pause: 'PAUSE',
  hold: 'PAUSE',
  resume: 'RESUME',
  unpause: 'RESUME',
  continue: 'RESUME',
  stop: 'STOP',
  dismiss: 'STOP',
  silence: 'STOP',
  cancel: 'STOP',
  reset: 'STOP',
  clear: 'STOP',
  end: 'STOP',
  quiet: 'STOP',
  mute: 'STOP',
  'turn off': 'STOP',
  'shut off': 'STOP',
  add: 'EXTEND',
  extend: 'EXTEND',
  give: 'EXTEND',
  increase: 'EXTEND',
};

/** Said with no "timer" after them, these still mean the timer ("pause", "stop" for a ringing one). */
const BARE_TIMER_VERBS = new Set([
  'pause',
  'resume',
  'unpause',
  'stop',
  'dismiss',
  'silence',
]);

const TIMER_VERB_PATTERN = new RegExp(
  String.raw`^(?<verb>${Object.keys(TIMER_VERBS).join('|')})(?: (?<rest>.+))?$`,
);
const MAX_NAME_WORDS = 4;
const TIMER_NOUNS = new Set([
  'timer',
  'timers',
  'alarm',
  'alarms',
  'countdown',
  'countdowns',
]);
const ALL_WORDS = new Set(['all', 'every', 'everything', 'both', 'each']);
/** Words around a timer's name that are not part of it ("the pasta timer for ten minutes" is "pasta"). */
const NAME_NOISE = new Set([
  'the',
  'a',
  'an',
  'my',
  'that',
  'this',
  'these',
  'those',
  'for',
  'on',
  'to',
  'of',
  'by',
  'in',
  'at',
  'it',
  'up',
  'again',
  'another',
  'more',
  'extra',
  'and',
  'just',
  'one',
  'now',
  'please',
  'called',
  'named',
  'labeled',
  'titled',
]);

const AMOUNT_PATTERN =
  /^(?:how (?:much|many)|whats the amount of|amount of|how much of) (?<query>.+?)(?: (?:do (?:i|we) need|do (?:i|we) use|do (?:i|we) add|goes in|go in|does it need|does it take|is needed|is it|is that|is in this|is in it|goes in this|are there|in this step|for this step|in this|in it|again))?$/;

const SWITCH_PATTERN = /^(?:switch to|go to|show me) (?:the )?(?<query>.+)$/;

const NAME_FILLER = new Set([
  'the',
  'a',
  'an',
  'and',
  'with',
  'of',
  'in',
  'n',
  'on',
  'my',
  'some',
  'for',
]);

const QUERY_STOP_WORDS = new Set([
  'i',
  'you',
  'we',
  'he',
  'she',
  'they',
  'it',
  'its',
  'that',
  'this',
  'these',
  'those',
  'do',
  'does',
  'did',
  'is',
  'are',
  'was',
  'were',
  'be',
  'to',
  'me',
  'your',
  'our',
  'their',
  'money',
  'cost',
  'costs',
  'time',
  'longer',
  'long',
  'left',
  'more',
  'should',
  'would',
  'could',
  'can',
  'will',
  'have',
  'has',
  'had',
  'there',
  'here',
  'what',
]);

const ONES: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const PLURAL_EXCEPTIONS: Record<string, string> = {
  leaves: 'leaf',
  halves: 'half',
  loaves: 'loaf',
};

export { toPlainText };

/** Lower case, accents and punctuation off, and a leading "okay", "hey", "pepper" or "pinch" and a trailing "please" dropped. */
export const normalizeTranscript = (transcript: string) => {
  const result = toPlainText(transcript)
    .replace(LEAD_IN, '')
    .replace(TAIL, '')
    .trim();
  return result;
};

/** A word's singular, roughly, so "tomatoes" finds "Tomato" and "bay leaves" finds "Bay leaf". */
export const toSingular = (word: string) => {
  if (PLURAL_EXCEPTIONS[word]) return PLURAL_EXCEPTIONS[word];
  if (word.length <= 3) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.endsWith('oes')) return word.slice(0, -2);
  if (/(?:ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
};

const toNameWords = (text: string) =>
  Array.from(
    new Set(
      toPlainText(text)
        .split(' ')
        .filter((word) => word !== '' && !NAME_FILLER.has(word))
        .map(toSingular),
    ),
  );

/** The items whose name holds every word of the query: an exact name first, then the fewest words left over (or, with `keepsAll`, every one that holds them). */
export const matchByName = <T extends { id: string; names: string[] }>(
  query: string,
  items: T[],
  keepsAll = false,
): T[] => {
  const wanted = toNameWords(query);
  if (wanted.length === 0) return [];
  const scored = items.flatMap((item) => {
    const scores = item.names
      .map(toNameWords)
      .filter((words) => wanted.every((word) => words.includes(word)))
      .map((words) => words.length - wanted.length);
    return scores.length === 0 ? [] : [{ item, score: Math.min(...scores) }];
  });
  if (scored.length === 0) return [];
  const best = Math.min(...scored.map((entry) => entry.score));
  const result = scored
    .filter((entry) => entry.score === best || (keepsAll && best > 0))
    .map((entry) => entry.item);
  return result;
};

const wordsToDigits = (text: string) =>
  text
    .replace(/\bhalf an hour\b/g, '30 minutes')
    .replace(/\bthree quarters of an hour\b/g, '45 minutes')
    .replace(/\b(?:a )?quarter of an hour\b/g, '15 minutes')
    .replace(
      /(?:^|\b(?:a|an|one) )(hour|minute|second)s? and a half\b/g,
      '1.5 $1s',
    )
    .split(' ')
    .reduce<string[]>((words, word) => {
      const previous = Number(words[words.length - 1]);
      const ones = ONES[word];
      if (
        ones !== undefined &&
        ones > 0 &&
        ones < 10 &&
        Object.values(TENS).includes(previous)
      ) {
        return [...words.slice(0, -1), String(previous + ones)];
      }
      const number = ones ?? TENS[word];
      return [...words, number === undefined ? word : String(number)];
    }, [])
    .join(' ')
    .replace(/\b(\d+) and a half (hour|minute|second)/g, '$1.5 $2')
    .replace(/\b(\d+) (hour|minute|second)s? and a half\b/g, '$1.5 $2s')
    .replace(/\b(?:a|an) (hour|minute|second)\b/g, '1 $1');

/** A spoken length of time that is nothing but a length ("ten minute", "1 hour 30 minutes"), in seconds; null for anything else. */
export const readSpokenDuration = (text: string): number | null => {
  const digits = wordsToDigits(text);
  const found = findDurations(digits);
  if (found.length !== 1) return null;
  const rest = digits.replace(found[0].text, '').trim();
  return rest === '' ? found[0].seconds : null;
};

const LENGTH_UNITS = '(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)';
const MORE_TIME = new RegExp(
  String.raw`^(?<another>another )?(?<length>\d+(?:\.\d+)? ${LENGTH_UNITS})(?: (?:on|for|to|in) (?<rest>.+))?$`,
);
const TIME_LEFT_QUERY =
  /^(?:how much time|how long|how many minutes|time left|time remaining)(?: is| are| do i have)?(?: left| remaining)?(?: (?:on|for|in|of|until|till) (?<query>.+))?$/;

/** "five more minutes" is "5 minutes", and what is left of the words once the length is taken out. */
const readTimerWords = (text: string) => {
  // "the hour and a half" is a length only once "the" is out of the way.
  const spoken = wordsToDigits(
    text.replace(/\b(?:the|my|that|this)\b ?/g, ''),
  ).replace(new RegExp(String.raw`(\d) more (${LENGTH_UNITS})`, 'g'), '$1 $2');
  const found = findDurations(spoken);
  if (found.length > 1) return null;
  const words = (found[0] ? spoken.replace(found[0].text, ' ') : spoken)
    .split(' ')
    .filter(Boolean);
  const nouns = words.filter((word) => TIMER_NOUNS.has(word));
  const nameWords = words.filter(
    (word) =>
      !NAME_NOISE.has(word) && !TIMER_NOUNS.has(word) && !ALL_WORDS.has(word),
  );
  if (nameWords.length > MAX_NAME_WORDS) return null;
  const name = nameWords.length === 0 ? null : nameWords.join(' ');
  const isPlural = nouns.some((noun) => noun.endsWith('s'));
  return {
    seconds: found[0]?.seconds ?? null,
    name,
    hasNoun: nouns.length > 0,
    isAlarm:
      nouns.length > 0 && nouns.every((noun) => noun.startsWith('alarm')),
    isAll:
      words.some((word) => ALL_WORDS.has(word)) ||
      (isPlural && name === null && found.length === 0),
  };
};

const isKnownTimerName = (name: string | null, context: CookVoiceContext) =>
  name !== null && matchByName(name, context.timers).length > 0;

const parseMoreTime = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const spoken = wordsToDigits(text);
  const hasMore = new RegExp(String.raw`\d more ${LENGTH_UNITS}`).test(spoken);
  const groups = spoken
    .replace(new RegExp(String.raw`(\d) more (${LENGTH_UNITS})`), '$1 $2')
    .match(MORE_TIME)?.groups;
  if (!groups || !(hasMore || groups.another)) return null;
  const length = readSpokenDuration(groups.length);
  const read = readTimerWords(groups.rest ?? '');
  if (length === null || read === null || read.seconds !== null) return null;
  if (!(
    read.hasNoun ||
    (read.name === null && context.timers.length > 0) ||
    isKnownTimerName(read.name, context)
  )) {
    return null;
  }
  return {
    kind: 'EXTEND_TIMER',
    seconds: length,
    target: { seconds: null, name: read.name, isAll: read.isAll },
  };
};

const parseTimer = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const groups = text.match(TIMER_VERB_PATTERN)?.groups;
  if (!groups) return parseMoreTime(text, context);
  const verb = TIMER_VERBS[groups.verb];
  const read = readTimerWords(groups.rest ?? '');
  if (read === null) return null;
  const { seconds, name, hasNoun, isAll } = read;
  const isKnown = isKnownTimerName(name, context);
  if (verb === 'START') {
    return hasNoun && !isAll ? { kind: 'START_TIMER', seconds, name } : null;
  }
  if (verb === 'EXTEND') {
    const isTalk =
      groups.verb === 'give' && !/\bmore\b/.test(groups.rest ?? '');
    if (seconds === null || isTalk) return null;
    if (!(hasNoun || (name === null && context.timers.length > 0) || isKnown)) {
      return null;
    }
    return {
      kind: 'EXTEND_TIMER',
      seconds,
      target: { seconds: null, name, isAll },
    };
  }
  const isTimerTalk =
    hasNoun ||
    (seconds === null &&
      (name === null
        ? BARE_TIMER_VERBS.has(groups.verb) &&
          (groups.rest === undefined || /^all(?: of them)?$/.test(groups.rest))
        : isKnown));
  if (!isTimerTalk) return null;
  const target: CookTimerTarget = { seconds, name, isAll };
  if (verb === 'PAUSE') return { kind: 'PAUSE_TIMER', target };
  if (verb === 'RESUME') return { kind: 'RESUME_TIMER', target };
  const isAlarm = !hasNoun || read.isAlarm;
  return {
    kind: 'STOP_TIMER',
    target,
    scope:
      isAlarm && seconds === null && name === null && !isAll
        ? 'RINGING'
        : 'ANY',
  };
};

const RENAME_WITH_NOUN =
  /^(?:rename|call|name|label) (?<target>.*?\b(?:timer|alarm|countdown)|it|this|that) (?:to |as |called )?(?<name>.+)$/;
const RENAME_BARE = /^rename (?<target>.+?) (?:to|as) (?<name>.+)$/;
const SELF_WORDS = ['it', 'this', 'that'];

const parseRename = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const groups =
    text.match(RENAME_BARE)?.groups ?? text.match(RENAME_WITH_NOUN)?.groups;
  if (!groups) return null;
  const isSelf = SELF_WORDS.includes(groups.target);
  const read = readTimerWords(isSelf ? '' : groups.target);
  if (read === null || read.isAll) return null;
  if (!(isSelf || read.hasNoun || isKnownTimerName(read.name, context))) {
    return null;
  }
  const nameWords = groups.name
    .split(' ')
    .filter((word) => !['the', 'a', 'an', 'my'].includes(word));
  if (
    nameWords.length === 0 ||
    nameWords.length > MAX_NAME_WORDS ||
    nameWords.every((word) => TIMER_NOUNS.has(word))
  ) {
    return null;
  }
  return {
    kind: 'RENAME_TIMER',
    target: { seconds: read.seconds, name: read.name, isAll: false },
    name: nameWords.join(' '),
  };
};

const parseTimeLeft = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  if (LISTED_TIMERS_PHRASES.has(text)) {
    return { kind: 'TIME_LEFT', target: { ...NO_TIMER_TARGET, isAll: true } };
  }
  const query = text.match(TIME_LEFT_QUERY)?.groups?.query;
  if (query === undefined) return null;
  const read = readTimerWords(query);
  if (read === null) return null;
  const isTimerTalk =
    read.hasNoun || read.isAll || isKnownTimerName(read.name, context);
  if (!isTimerTalk) return null;
  return {
    kind: 'TIME_LEFT',
    target: { seconds: read.seconds, name: read.name, isAll: read.isAll },
  };
};

const CANCEL_ANSWERS = new Set([
  'never mind',
  'nevermind',
  'forget it',
  'cancel',
  'cancel that',
  'no',
  'nope',
  'nothing',
  'none',
  'neither',
  'skip',
  'leave it',
  'no thanks',
]);
const ALL_ANSWERS = new Set([
  'all',
  'all of them',
  'both',
  'both of them',
  'all timers',
  'all the timers',
  'all of the timers',
  'every one',
  'every timer',
  'everything',
  'them',
  'each',
  'each one',
]);
const ORDINALS: Record<string, number> = {
  first: 1,
  '1st': 1,
  second: 2,
  '2nd': 2,
  third: 3,
  '3rd': 3,
  fourth: 4,
  '4th': 4,
  fifth: 5,
  '5th': 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
};
const ANSWER_NOISE = new Set([
  'the',
  'a',
  'an',
  'my',
  'that',
  'this',
  'one',
  'timer',
  'timers',
  'please',
  'it',
  'for',
  'number',
]);

const answer = (value: CookTimerAnswer): CookCommand => ({
  kind: 'TIMER_ANSWER',
  answer: value,
});

const parseLengthAnswer = (text: string): CookCommand | null => {
  const spoken = wordsToDigits(text);
  const seconds =
    readSpokenDuration(text) ??
    (/^\d+(?:\.\d+)?$/.test(spoken) ? Math.round(Number(spoken) * 60) : null);
  return seconds !== null && seconds > 0 && seconds <= MAX_KITCHEN_TIMER_SECONDS
    ? answer({ kind: 'LENGTH', seconds })
    : null;
};

const YES_ANSWERS = new Set([
  'yes',
  'yeah',
  'yep',
  'yup',
  'sure',
  'correct',
  'right',
  'that one',
  'that is right',
  'thats right',
  'thats the one',
  'ok',
  'okay',
]);
const NO_ANSWERS = new Set(['no', 'nope', 'wrong', 'not that one']);
/** A yes to adding a dish: never a bare "ok", which is said to anyone in a kitchen. */
const ADD_YES_ANSWERS = new Set([
  ...[...YES_ANSWERS].filter((word) => word !== 'ok' && word !== 'okay'),
  'add it',
  'yes add it',
  'yeah add it',
  'yes please',
  'do it',
  'go ahead',
]);
const ADD_NO_ANSWERS = new Set([
  ...NO_ANSWERS,
  'none',
  'none of them',
  'neither',
  'no thanks',
]);

const parseTimerAnswer = (
  text: string,
  timers: CookVoiceTimer[],
  isConfirm: boolean,
): CookCommand | null => {
  const ids = timers.map((timer) => timer.id);
  if (isConfirm) {
    if (YES_ANSWERS.has(text)) {
      return answer({ kind: 'PICK', ids, isAll: false });
    }
    if (NO_ANSWERS.has(text)) return answer({ kind: 'NEVER_MIND' });
  }
  if (ALL_ANSWERS.has(text)) {
    return answer({ kind: 'PICK', ids, isAll: true });
  }
  const trimmed = text
    .split(' ')
    .filter((word) => !ANSWER_NOISE.has(word))
    .join(' ');
  const ordinal = /^(?:the |number )?one$/.test(text)
    ? 1
    : trimmed === 'last'
      ? ids.length
      : (ORDINALS[trimmed] ?? Number(wordsToDigits(trimmed)));
  if (Number.isInteger(ordinal) && ordinal >= 1 && ordinal <= ids.length) {
    return answer({ kind: 'PICK', ids: [ids[ordinal - 1]], isAll: false });
  }
  const seconds = readSpokenDuration(trimmed);
  const byLength =
    seconds === null
      ? []
      : timers.filter((timer) => timer.label === formatDuration(seconds));
  const matched = byLength.length > 0 ? byLength : matchByName(trimmed, timers);
  return matched.length === 0
    ? null
    : answer({
        kind: 'PICK',
        ids: matched.map((timer) => timer.id),
        isAll: false,
      });
};

const parseDishAnswer = (
  text: string,
  dishes: { id: string; title: string }[],
): CookCommand | null => {
  const trimmed = text
    .split(' ')
    .filter((word) => !ANSWER_NOISE.has(word))
    .join(' ');
  if (dishes.length === 1 && ADD_YES_ANSWERS.has(text)) {
    return { kind: 'DISH_ANSWER', recipeId: dishes[0].id };
  }
  if (ADD_NO_ANSWERS.has(text) && (dishes.length === 1 || text !== 'no')) {
    return answer({ kind: 'NEVER_MIND' });
  }
  const ordinal =
    trimmed === 'last'
      ? dishes.length
      : (ORDINALS[trimmed] ?? Number(wordsToDigits(trimmed)));
  const picked =
    Number.isInteger(ordinal) && ordinal >= 1 && ordinal <= dishes.length
      ? [dishes[ordinal - 1]]
      : matchByName(
          trimmed,
          dishes.map((dish) => ({ ...dish, names: [dish.title] })),
          true,
        );
  const whole = picked.filter(
    (dish) => toNameWords(dish.title).length === toNameWords(trimmed).length,
  );
  const sure = picked.length === 1 ? picked : whole;
  return sure.length === 1
    ? { kind: 'DISH_ANSWER', recipeId: sure[0].id }
    : null;
};

/** What a bare answer means while a question waits: never mind, how long, or which timer. Null for anything else, so ordinary talk is still not a command. */
const parseChoiceAnswer = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const { choice } = context;
  if (choice === null) return null;
  if (CANCEL_ANSWERS.has(text)) return answer({ kind: 'NEVER_MIND' });
  if (choice.kind === 'DICTATE') return null;
  if (choice.kind === 'DISH') return parseDishAnswer(text, choice.dishes);
  return choice.kind === 'LENGTH'
    ? parseLengthAnswer(text)
    : parseTimerAnswer(text, choice.timers, choice.isConfirm === true);
};

const cleanQuery = (query: string) =>
  query.replace(/^(?:of )?(?:the |a |an |some )?/, '').trim();

/** The ingredient words after a leading quantity ("cups of rice" is "rice"), or null when the query doesn't start with one. */
const dropQuantity = (words: string[]) => {
  const at = words.indexOf('of');
  if (at < 1 || at > 2 || at === words.length - 1) return null;
  const unit = words.slice(0, at).map(toSingular).join(' ');
  return QUANTITY_WORDS.has(unit) ? words.slice(at + 1) : null;
};

const parseAmount = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const raw = text.match(AMOUNT_PATTERN)?.groups?.query;
  if (!raw) return null;
  const query = cleanQuery(raw);
  const words = query.split(' ').filter(Boolean);
  const ingredientWords = dropQuantity(words) ?? words;
  if (
    ingredientWords.length === 0 ||
    ingredientWords.length > MAX_QUERY_WORDS ||
    words.some((word) => QUERY_STOP_WORDS.has(word))
  ) {
    return null;
  }
  const asked = matchByName(query, context.lines);
  const matches =
    asked.length > 0 || ingredientWords === words
      ? asked
      : matchByName(ingredientWords.join(' '), context.lines);
  const inStep = matches.filter((line) => line.isInStep);
  const lineIds = (inStep.length > 0 ? inStep : matches)
    .slice(0, MAX_AMOUNT_MATCHES)
    .map((line) => line.id);
  return { kind: 'AMOUNT', query, lineIds };
};

const lineNameMatcher = createOptionMatcher<CookVoiceContext['lines'][number]>({
  names: (line) => line.names,
  foldPlurals: true,
});

const AMOUNT_WORD = String.raw`(?:\d+(?:\.\d+)?|an?)`;
const CONVERT_PURE = [
  new RegExp(
    String.raw`^(?:what is|whats|convert) (?<n>${AMOUNT_WORD}) (?<from>.+?) (?:in|to|into|in to) (?<to>.+)$`,
  ),
  new RegExp(
    String.raw`^how (?:much|many) (?<to>.+?) (?:is|are|in|are in|is in) (?<n>${AMOUNT_WORD}) (?<from>.+)$`,
  ),
];
const NEED_TAIL = String.raw`(?: do (?:i|we) (?:need|use|add))?`;
const CONVERT_INGREDIENT = [
  new RegExp(
    String.raw`^how (?:much|many) (?<unit>.+?) (?:of|is|are) (?<ing>.+?)${NEED_TAIL}$`,
  ),
  new RegExp(
    String.raw`^how (?:much|many) (?:of )?(?<ing>.+?)${NEED_TAIL} (?:in|as) (?<unit>.+?)${NEED_TAIL}$`,
  ),
  /^convert (?:the |my )?(?<ing>.+?) (?:to|into) (?<unit>.+)$/,
];
const BARE_CONVERT = /^(?<ing>.+?) in (?<unit>.+)$/;
const MIN_BARE_UNIT_LETTERS = 3;

const hasConvertLeadIn = (text: string) =>
  CONVERT_INGREDIENT.some((pattern) => pattern.test(wordsToDigits(text)));

/** Ounces said of a volume are fluid ounces. */
const toKindOfUnit = (unit: MeasureUnit, from: MeasureUnit): MeasureUnit =>
  unit === 'OZ' && MEASURE_KIND[from] === 'VOLUME' ? 'FL_OZ' : unit;

/** A fraction said in words becomes the number a conversion reads ("half a cup" is "0.5 cup"). */
const fractionWordsToDigits = (text: string) =>
  text
    .replace(/\b(\d+) and a half\b/g, '$1.5')
    .replace(/\b(\d+) and a quarter\b/g, '$1.25')
    .replace(/\b(?:a )?half(?: of)?(?: an?)? (?=[a-z])/g, '0.5 ')
    .replace(/\b(?:three|3) quarters(?: of)?(?: an?)? (?=[a-z])/g, '0.75 ')
    .replace(/\b(?:a )?quarter(?: of)?(?: an?)? (?=[a-z])/g, '0.25 ');

const parseConvertAmount = (text: string): CookCommand | null => {
  const spoken = fractionWordsToDigits(text);
  const groups = CONVERT_PURE.map(
    (pattern) => spoken.match(pattern)?.groups,
  ).find(Boolean);
  if (!groups) return null;
  const from = readMeasureUnitWord(groups.from);
  const to = readMeasureUnitWord(groups.to);
  const amount = /^an?$/.test(groups.n) ? 1 : Number(groups.n);
  if (from === null || to === null || !(amount > 0)) return null;
  return { kind: 'CONVERT_AMOUNT', amount, from, to: toKindOfUnit(to, from) };
};

const findConvertLines = (query: string, context: CookVoiceContext) => {
  const words = query.split(' ').filter(Boolean);
  if (
    words.length === 0 ||
    words.length > MAX_QUERY_WORDS ||
    words.some((word) => QUERY_STOP_WORDS.has(word) || /^\d/.test(word))
  ) {
    return null;
  }
  const byName = matchByName(query, context.lines);
  const close = lineNameMatcher.match(query, context.lines);
  const matches = byName.length > 0 ? byName : close ? [close] : [];
  const inStep = matches.filter((line) => line.isInStep);
  return (inStep.length > 0 ? inStep : matches)
    .slice(0, MAX_AMOUNT_MATCHES)
    .map((line) => line.id);
};

/** A conversion that clearly asks for one: a unit word and, unless it is a plain measure, an ingredient. "Butter in grams" alone counts only when the recipe has that ingredient, so ordinary talk never converts. */
const parseConvert = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const spoken = wordsToDigits(text);
  const pure = parseConvertAmount(spoken);
  if (pure) return pure;
  const asked = CONVERT_INGREDIENT.map(
    (pattern) => spoken.match(pattern)?.groups,
  ).find((groups) => groups && readMeasureUnitWord(groups.unit) !== null);
  const bareMatch = asked ? null : spoken.match(BARE_CONVERT)?.groups;
  const bare =
    bareMatch && bareMatch.unit.length >= MIN_BARE_UNIT_LETTERS
      ? bareMatch
      : null;
  const groups = asked ?? bare;
  const unit = groups ? readMeasureUnitWord(groups.unit) : null;
  if (!groups || unit === null) return null;
  const query = cleanQuery(groups.ing);
  const lineIds = findConvertLines(query, context);
  if (lineIds === null || (bare && lineIds.length === 0)) return null;
  return { kind: 'CONVERT', query, lineIds, unit };
};

/** Words that only ever mean servings, so a count right before one is read loosely ("for servings" is four). */
const STRICT_NOUN =
  '(?:servings?|servins?|serving size|servants?|service|portions?|helpings?)';
/** Words that mean servings only after "make it for", so "four people" or "a plate" on its own never changes a recipe. */
const LOOSE_NOUN = '(?:people|persons?|plates?)';
const ANY_NOUN = `(?:${STRICT_NOUN}|${LOOSE_NOUN})`;
const ONE_SERVING = '(?:a|an|one|1)';
const EXTRA_SERVING = '(?:another|an extra|one more|1 more)';
/** Up to five words where a count stands ("twenty four and a half"); `readHeardCount` decides whether they are one. */
const COUNT_SLOT = String.raw`(?<n>[a-z0-9.]+(?: [a-z0-9.]+){0,4}?)`;
const SERVINGS_VERB =
  '(?:make|cook|do|set|change|scale|adjust|update|bump|increase|decrease|reduce|lower|raise)';
const SERVINGS_OBJECT =
  '(?: it| this| that| the recipe| recipe| the servings| servings| the serving size| serving size| the portions| portions)?';

type CountPattern = { pattern: RegExp; soundAlikes: HeardCountSoundAlikes };

/** Reads a matched count, refusing "a"/"an" unless a verb asked for it ("make a serving", never a bare "a serving"). */
const readMatchedCount = (
  groups: Record<string, string | undefined>,
  soundAlikes: HeardCountSoundAlikes,
) => {
  const n = groups.n;
  if (n === undefined) return null;
  if (/^an?$/.test(n) && groups.verb === undefined) return null;
  const count = readHeardCount(n, soundAlikes);
  return count !== null && count > 0 ? count : null;
};

const SET_SERVINGS_PATTERNS: CountPattern[] = [
  {
    pattern: new RegExp(
      String.raw`^(?:(?<verb>${SERVINGS_VERB}|i need|we need|i want|we want|id like|i would like|give me)${SERVINGS_OBJECT}(?: up| down)?(?: to| for| at)? )?(?:enough for )?${COUNT_SLOT} ${STRICT_NOUN}(?: instead)?$`,
    ),
    soundAlikes: 'all',
  },
  {
    pattern: new RegExp(
      String.raw`^(?:${SERVINGS_VERB} )?(?:the )?(?:serving size|servings?|portions?|serves|yield)(?: up| down)? (?:to|at|for) ${COUNT_SLOT}$`,
    ),
    soundAlikes: 'all',
  },
  {
    pattern: new RegExp(
      String.raw`^(?:${SERVINGS_VERB} )?(?:the )?(?:serving size|servings?|portions?|serves|yield)(?: up| down)? ${COUNT_SLOT}$`,
    ),
    soundAlikes: 'distinct',
  },
  {
    pattern: new RegExp(
      String.raw`^(?:make|scale|do) (?:it|this|the recipe|that)(?: up| down)? (?:to|for) ${COUNT_SLOT}$`,
    ),
    soundAlikes: 'distinct',
  },
  {
    pattern: new RegExp(String.raw`^scale(?: up| down)? to ${COUNT_SLOT}$`),
    soundAlikes: 'distinct',
  },
  {
    pattern: new RegExp(
      String.raw`^(?:(?:make|scale) (?:it |this )?|(?:make )?enough )for ${COUNT_SLOT}(?: ${LOOSE_NOUN})?$`,
    ),
    soundAlikes: 'distinct',
  },
  {
    pattern: new RegExp(
      String.raw`^(?:make (?:it|this) |(?:it|this) should |so it )(?:serve|feed) ${COUNT_SLOT}(?: ${LOOSE_NOUN})?$`,
    ),
    soundAlikes: 'distinct',
  },
];

const ADD_SERVINGS_PATTERNS: (CountPattern & { sign: 1 | -1 })[] = [
  {
    pattern: new RegExp(
      String.raw`^(?:add ${ONE_SERVING}|(?:(?:add|give me|make|i need|we need) )?${EXTRA_SERVING}|${ONE_SERVING} more) ${STRICT_NOUN}(?: more)?$`,
    ),
    soundAlikes: 'all',
    sign: 1,
  },
  {
    pattern: new RegExp(
      String.raw`^(?:(?:add|plus|make) )?${COUNT_SLOT} (?:more|extra) ${STRICT_NOUN}$`,
    ),
    soundAlikes: 'all',
    sign: 1,
  },
  {
    pattern: new RegExp(
      String.raw`^(?:add|plus) ${COUNT_SLOT} ${STRICT_NOUN}(?: more)?$`,
    ),
    soundAlikes: 'distinct',
    sign: 1,
  },
  {
    pattern: new RegExp(
      String.raw`^(?:increase|raise|bump up|up|add to)(?: the)? ${STRICT_NOUN} by ${COUNT_SLOT}$`,
    ),
    soundAlikes: 'distinct',
    sign: 1,
  },
  {
    pattern: new RegExp(
      String.raw`^(?:${ONE_SERVING} )?(?:less|fewer) ${STRICT_NOUN}$`,
    ),
    soundAlikes: 'all',
    sign: -1,
  },
  {
    pattern: new RegExp(
      String.raw`^${COUNT_SLOT} (?:less|fewer) ${STRICT_NOUN}$`,
    ),
    soundAlikes: 'all',
    sign: -1,
  },
  {
    pattern: new RegExp(
      String.raw`^(?:(?:take away|take off|remove|drop|minus|subtract|cut|lose) ${ONE_SERVING} ${STRICT_NOUN}|take ${ONE_SERVING} ${STRICT_NOUN} (?:off|away))$`,
    ),
    soundAlikes: 'all',
    sign: -1,
  },
  {
    pattern: new RegExp(
      String.raw`^(?:take away|take off|remove|drop|minus|subtract|cut|lose) ${COUNT_SLOT} ${STRICT_NOUN}$`,
    ),
    soundAlikes: 'all',
    sign: -1,
  },
  {
    pattern: new RegExp(
      String.raw`^(?:decrease|reduce|lower|cut|drop)(?: the)? ${STRICT_NOUN} by ${COUNT_SLOT}$`,
    ),
    soundAlikes: 'distinct',
    sign: -1,
  },
];

const STEP_SERVINGS: Record<string, 1 | -1> = {
  'more servings': 1,
  'increase servings': 1,
  'increase the servings': 1,
  'raise the servings': 1,
  'add a serving': 1,
  'servings up': 1,
  'fewer servings': -1,
  'less servings': -1,
  'decrease servings': -1,
  'decrease the servings': -1,
  'reduce servings': -1,
  'reduce the servings': -1,
  'lower the servings': -1,
  'servings down': -1,
};

const FACTOR_WORDS: Record<string, number> = {
  double: 2,
  triple: 3,
  quadruple: 4,
  halve: 0.5,
  half: 0.5,
};
/** A multiple names the recipe or follows "make it", so "double it" or "cut it in half" said about an onion never rescales anything. */
const TIMES_PATTERNS = [
  /^(?:make )?(?<factor>double|triple|quadruple|halve|half) (?:the recipe|recipe|the servings|servings|the batch|the amounts)$/,
  /^(?:make )?(?:a )?(?<factor>double|triple|quadruple|half) (?:batch|recipe|the recipe)$/,
  /^make (?:it|this) (?<factor>double|triple|half)$/,
  /^make (?<factor>half) (?:a batch|as much)$/,
];
const TWICE_PATTERN =
  /^make (?:it |this )?(?:twice as (?:much|big)|double the amount)$/;
const HALF_PATTERN =
  /^(?:cut|make) (?:the recipe|the servings|the batch) in half$/;

const TELL_SERVINGS_PATTERN = new RegExp(
  String.raw`^(?:how many (?:${ANY_NOUN}|(?:${ANY_NOUN} )?(?:is|are) (?:this|it|that) for|does (?:it|this) (?:make|serve|feed)|people does (?:it|this) (?:serve|feed|make)|am i making|are we making)(?: (?:is (?:it|this|that)|am i making|are we making|does (?:it|this) make|is it set to|are there|right now|now))?|how much does (?:it|this|the recipe) make|whats the yield|whats the serving size|what are the servings|what is the serving size|servings)$`,
);

/** Servings set, added, taken away, multiplied or asked about. A count only counts beside a servings word or after "make it for", so a bare "six", "four people" or "cook for ten" is never one, and an everyday word heard as a number ("for", "free") only right before a servings word. */
const parseServings = (text: string): CookCommand | null => {
  if (TELL_SERVINGS_PATTERN.test(text)) return { kind: 'TELL_SERVINGS' };
  if (Object.hasOwn(STEP_SERVINGS, text)) {
    return {
      kind: 'SET_SERVINGS',
      change: { kind: 'BY', delta: STEP_SERVINGS[text] },
    };
  }
  const factor = TIMES_PATTERNS.map((pattern) => text.match(pattern)).find(
    Boolean,
  )?.groups?.factor;
  if (factor) {
    return {
      kind: 'SET_SERVINGS',
      change: { kind: 'TIMES', factor: FACTOR_WORDS[factor] },
    };
  }
  if (TWICE_PATTERN.test(text)) {
    return { kind: 'SET_SERVINGS', change: { kind: 'TIMES', factor: 2 } };
  }
  if (HALF_PATTERN.test(text)) {
    return { kind: 'SET_SERVINGS', change: { kind: 'TIMES', factor: 0.5 } };
  }
  const added = ADD_SERVINGS_PATTERNS.map(({ pattern, soundAlikes, sign }) => {
    const groups = text.match(pattern)?.groups;
    if (groups === undefined) return text.match(pattern) ? sign : null;
    const count = readMatchedCount({ ...groups, verb: '' }, soundAlikes);
    return count === null || !Number.isInteger(count) ? null : sign * count;
  }).find((delta) => delta !== null);
  if (typeof added === 'number') {
    return { kind: 'SET_SERVINGS', change: { kind: 'BY', delta: added } };
  }
  const servings = SET_SERVINGS_PATTERNS.map(({ pattern, soundAlikes }) => {
    const groups = text.match(pattern)?.groups;
    return groups === undefined ? null : readMatchedCount(groups, soundAlikes);
  }).find((count) => count !== null);
  return typeof servings === 'number'
    ? { kind: 'SET_SERVINGS', change: { kind: 'TO', servings } }
    : null;
};

export const resolveSwitch = (
  query: string,
  recipes: { id: string; title: string }[],
  shownRecipeId: string | null,
): { recipeId: string | null; candidates: string[] } | null => {
  const matches = matchByName(
    query,
    recipes.map((recipe) => ({ ...recipe, names: [recipe.title] })),
    true,
  );
  if (matches.length === 0) return null;
  const others = matches.filter((recipe) => recipe.id !== shownRecipeId);
  const getRecipeId = () => {
    if (matches.length === 1) return matches[0].id;
    if (others.length === 1) return others[0].id;
    return null;
  };
  return {
    recipeId: getRecipeId(),
    candidates: matches.map((recipe) => recipe.id),
  };
};

const dishNameMatcher = createOptionMatcher<{ id: string; title: string }>({
  names: (dish) => [dish.title],
  foldPlurals: true,
});

export const findDishMatches = <T extends { id: string; title: string }>(
  query: string,
  pool: T[],
): T[] => {
  const byName = matchByName(
    query,
    pool.map((dish) => ({ ...dish, names: [dish.title] })),
  );
  if (byName.length > 0) return byName;
  const close = dishNameMatcher.match(query, pool) as T | null;
  return close ? [close] : [];
};

/** The ids of recipes whose whole title is what was said (an article, case, punctuation and a plural aside), never a part of a title or a near spelling. */
export const matchDishByWholeName = (
  query: string,
  library: { id: string; title: string }[],
): string[] => {
  const wanted = toNameWords(query);
  if (wanted.length === 0) return [];
  return library
    .filter((recipe) => {
      const words = toNameWords(recipe.title);
      return (
        words.length === wanted.length &&
        wanted.every((word) => words.includes(word))
      );
    })
    .map((recipe) => recipe.id);
};

/** Every recipe an add-a-dish request could mean: a title holding each word said, in any order, most of its words said first, so a long title is found by a word or two. A near spelling only when nothing holds the words. */
export const findDishesToAdd = <T extends { id: string; title: string }>(
  query: string,
  pool: T[],
): T[] => {
  const held = matchByName(
    query,
    pool.map((dish) => ({ ...dish, names: [dish.title] })),
    true,
  );
  if (held.length > 0) {
    const size = (dish: T) => toNameWords(dish.title).length;
    return [...held].sort((a, b) => size(a) - size(b));
  }
  const close = dishNameMatcher.match(query, pool) as T | null;
  return close ? [close] : [];
};

const parseSwitch = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const query = text.match(SWITCH_PATTERN)?.groups?.query;
  if (!query) return null;
  const found = resolveSwitch(query, context.recipes, context.shownRecipeId);
  return found ? { kind: 'SWITCH_RECIPE', ...found } : null;
};

const ADD_DISH_OPEN_PHRASES = new Set([
  'add a dish',
  'add another dish',
  'add dish',
  'add one more dish',
  'add a recipe',
  'add another recipe',
]);
const LIST_DISHES_PHRASES = new Set([
  'whats cooking',
  'what dishes',
  'what dishes are cooking',
  'what dishes do i have',
  'what dishes are on',
  'which dishes',
  'list the dishes',
  'list dishes',
  'what are we cooking',
  'what am i cooking',
]);
const ADD_DISH_AFTER_ALSO =
  /^(?:and )?also (?:cook|make|start cooking|start making|start|put on) (?<query>.+?)(?: on)?$/;
const ADD_DISH_BEFORE_TOO =
  /^(?:cook|make|start cooking|start making|start|put) (?<query>.+?)(?: on)? (?:too|as well)$/;
const ADD_DISH_TO_COOK =
  /^add (?<query>.+?) to (?:the|my|this) (?:cook|cooking|session)$/;
const MAX_DISH_NAME_WORDS = 6;
const NOT_A_DISH_WORDS = new Set([
  'it',
  'them',
  'that',
  'this',
  'tip',
  'tips',
  'note',
  'notes',
  'change',
  'changes',
  'timer',
  'timers',
  'alarm',
  'serving',
  'servings',
  'portion',
  'portions',
  'people',
  'more',
  'another',
  'minute',
  'minutes',
  'hour',
  'hours',
]);

const readDishName = (raw: string) => {
  const words = raw
    .replace(/^(?:the|a|an|some) /, '')
    .split(' ')
    .filter(Boolean);
  const isName =
    words.length > 0 &&
    words.length <= MAX_DISH_NAME_WORDS &&
    !words.some(
      (word) =>
        QUERY_STOP_WORDS.has(word) ||
        NOT_A_DISH_WORDS.has(word) ||
        ALL_WORDS.has(word) ||
        /\d/.test(word),
    );
  return isName ? words.join(' ') : null;
};

const parseAddDish = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  if (ADD_DISH_OPEN_PHRASES.has(text)) {
    return { kind: 'ADD_DISH', query: null, isAsked: false };
  }
  const library = context.library ?? [];
  const explicit = readDishName(
    text.match(ADD_DISH_TO_COOK)?.groups?.query ?? '',
  );
  if (explicit !== null) {
    return { kind: 'ADD_DISH', query: explicit, isAsked: false };
  }
  const raw = (
    text.match(ADD_DISH_AFTER_ALSO) ?? text.match(ADD_DISH_BEFORE_TOO)
  )?.groups?.query;
  const query = raw === undefined ? null : readDishName(raw);
  const held =
    query === null
      ? []
      : matchByName(
          query,
          library.map((recipe) => ({ ...recipe, names: [recipe.title] })),
        );
  if (query === null || held.length === 0) return null;
  return { kind: 'ADD_DISH', query, isAsked: true };
};

const parseDishTimeLeft = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  if (context.recipes.length < 2) return null;
  const query = text.match(TIME_LEFT_QUERY)?.groups?.query;
  if (query === undefined) return null;
  const read = readTimerWords(query);
  if (read === null || read.hasNoun || read.isAll || read.name === null) {
    return null;
  }
  const matches = matchByName(
    read.name,
    context.recipes.map((recipe) => ({ ...recipe, names: [recipe.title] })),
  );
  return matches.length === 1
    ? { kind: 'DISH_TIME_LEFT', recipeId: matches[0].id }
    : null;
};

/** The words said while a tip, note or change is being dictated: everything is the entry, except a way out. A phrase longer than a sentence or two is clipped at a word, never dropped. */
const parseDictation = (transcript: string): CookCommand | null => {
  const spoken = transcript.replace(/\s+/g, ' ').trim();
  const text = `${spoken.charAt(0).toUpperCase()}${spoken.slice(1)}`;
  const plain = normalizeTranscript(transcript);
  if (plain === '') return null;
  if (CANCEL_ANSWERS.has(plain)) return answer({ kind: 'NEVER_MIND' });
  if (EXACT.get(plain) === 'STOP_LISTENING') return { kind: 'STOP_LISTENING' };
  if (text.length <= MAX_COOK_DICTATION_CHARS)
    return { kind: 'DICTATION', text };
  const cut = text.slice(0, MAX_COOK_DICTATION_CHARS);
  const space = cut.lastIndexOf(' ');
  return {
    kind: 'DICTATION',
    text: (space > MAX_COOK_DICTATION_CHARS / 2
      ? cut.slice(0, space)
      : cut
    ).trimEnd(),
  };
};

const LETS_START =
  /^(?:(?:ok|okay|hey|hi|pepper|pinch|alright|all right|so|um|uh|er|please)\s+)*lets (?<rest>.+?)(?:\s+(?:please|now))?$/;
const LETS_START_REST = new Set([
  'cook',
  'get cooking',
  'start cooking',
  'begin cooking',
]);
const GATHER_LETS_START_REST = new Set(['start', 'begin']);

const TICK_PATTERNS = [
  /^(?:(?:i have|we have|ive|weve|i got|we got)(?: got)?|got) (?<query>.+)$/,
  /^(?:tick(?: off)?|check off|mark off|cross off) (?<query>.+)$/,
];
const LOOSE_TICK_PATTERNS = [
  /^(?<query>.+?) (?:is|are) out$/,
  /^(?<query>(?:(?:the|my) )?[a-z]+(?: [a-z]+)?s) out$/,
];
const UNTICK_PATTERNS = [/^(?:untick|uncheck|unmark|un tick) (?<query>.+)$/];
const LOOSE_UNTICK_PATTERNS = [
  /^(?:i )?(?:dont|do not|havent|have not) (?:have|got) (?<query>.+)$/,
  /^no (?<query>.+?) yet$/,
  /^put (?<query>.+?) back$/,
];

const MAX_TICK_QUERY_WORDS = 4;

const readTickQuery = (raw: string | undefined) => {
  if (!raw) return null;
  const query = cleanQuery(raw.replace(/^(?:my|any) /, ''));
  const words = query.split(' ').filter(Boolean);
  if (
    words.length === 0 ||
    words.length > MAX_TICK_QUERY_WORDS ||
    words.some(
      (word) =>
        QUERY_STOP_WORDS.has(word) || ALL_WORDS.has(word) || /^\d/.test(word),
    )
  ) {
    return null;
  }
  return query;
};

const looseLineMatcher = createOptionMatcher<CookVoiceContext['lines'][number]>(
  { names: (line) => line.names, foldPlurals: true, typos: 'loose' },
);

const parseGather = (
  transcript: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const text = normalizeTranscript(transcript.replace(/,/g, ' and '));
  const isHeld = (query: string) =>
    matchByName(query, context.lines).length > 0 ||
    lineNameMatcher.match(query, context.lines) !== null;
  const isNear = (query: string) =>
    isHeld(query) || looseLineMatcher.match(query, context.lines) !== null;
  const readQueries = (raw: string | undefined) => {
    const whole = readTickQuery(raw);
    if (whole !== null && isHeld(whole)) return [whole];
    const parts = (raw ?? '').split(' and ').map(readTickQuery);
    return parts.every((part) => part !== null)
      ? Array.from(new Set(parts))
      : [];
  };
  const read = (
    patterns: RegExp[],
    isOut: boolean,
    isLoose: boolean,
  ): CookCommand | null => {
    const queries =
      patterns
        .map((pattern) => readQueries(text.match(pattern)?.groups?.query))
        .find((found) => found.length > 0) ?? [];
    const isHeard = isLoose ? queries.every(isHeld) : queries.some(isNear);
    return queries.length > 0 && isHeard
      ? { kind: 'GOT_INGREDIENT', queries, isOut }
      : null;
  };
  return (
    read(UNTICK_PATTERNS, false, false) ??
    read(TICK_PATTERNS, true, false) ??
    read(LOOSE_UNTICK_PATTERNS, false, true) ??
    read(LOOSE_TICK_PATTERNS, true, true)
  );
};

const ADDED_ALL = new Set([
  'added everything',
  'i added everything',
  'ive added everything',
  'weve added everything',
  'added it all',
  'i added it all',
  'added them all',
  'i added them all',
  'added all of it',
  'all in',
  'its all in',
  'everything is in',
  'everythings in',
  'mark everything',
  'mark all',
  'mark them all',
  'mark everything as added',
  'tick off everything',
  'tick everything',
  'tick off all',
  'tick off them all',
]);
const ADDED_PATTERNS = [
  /^(?:(?:i|we) (?:have |just |already )?|ive |weve )?(?:added|put in|threw in) (?<query>.+)$/,
  /^(?:i|we) (?:just |already )?put (?<query>.+?) in$/,
  /^(?<query>.+?) (?:is|are) in$/,
  /^(?<query>(?:(?:the|my) )?[a-z]+(?: [a-z]+)?)s in$/,
];
const MARKED_PATTERNS = [
  /^(?:mark(?: off)?|tick(?: off)?|check off|cross off) (?<query>.+?)(?: as added| added)?$/,
];
const UNMARKED_PATTERNS = [/^(?:unmark|untick|uncheck|un tick) (?<query>.+)$/];
const UNADDED_PATTERNS = [
  /^(?:i |we )?(?:didnt|did not|havent|have not) (?:yet )?add(?:ed)? (?<query>.+?)(?: yet)?$/,
];

/** What a step's added ticks answer to: "I added the flour", "the butter's in", "mark off the eggs", "unmark the flour", "added everything". A name has to be one of the recipe's own lines, and a bare name never acts. */
const parseAdded = (
  transcript: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const text = normalizeTranscript(transcript.replace(/,/g, ' and '));
  if (ADDED_ALL.has(text)) return { kind: 'MARK_ALL_ADDED' };
  const readQueries = (raw: string | undefined, isLoose: boolean) => {
    const isHeld = (query: string) =>
      matchByName(query, context.lines).length > 0 ||
      (isLoose && lineNameMatcher.match(query, context.lines) !== null);
    const readOne = (part: string) => {
      const query = readTickQuery(part);
      return query === null
        ? null
        : ([query, `${query}s`].find(isHeld) ?? null);
    };
    const parts = (raw ?? '').split(' and ').map(readOne);
    return parts.length > 0 && parts.every((part) => part !== null)
      ? Array.from(new Set(parts))
      : [];
  };
  const read = (
    patterns: RegExp[],
    isAdded: boolean,
    isLoose: boolean,
  ): CookCommand | null => {
    const queries =
      patterns
        .map((pattern) =>
          readQueries(text.match(pattern)?.groups?.query, isLoose),
        )
        .find((found) => found.length > 0) ?? [];
    return queries.length > 0 ? { kind: 'MARK_ADDED', queries, isAdded } : null;
  };
  return (
    read(UNMARKED_PATTERNS, false, false) ??
    read(UNADDED_PATTERNS, false, true) ??
    read(MARKED_PATTERNS, true, false) ??
    read(ADDED_PATTERNS, true, true)
  );
};

/** The step's lines a spoken name stands for, and the names that belong to the recipe but not to this step. */
export const readAddedLines = (
  queries: string[],
  lines: CookVoiceContext['lines'],
) => {
  const inStep = lines.filter((line) => line.isInStep);
  const found = queries.map((query) => {
    const exact = matchByName(query, inStep);
    const near = lineNameMatcher.match(query, inStep);
    return {
      query,
      ids:
        exact.length > 0 ? exact.map((line) => line.id) : near ? [near.id] : [],
    };
  });
  return {
    lineIds: Array.from(new Set(found.flatMap(({ ids }) => ids))),
    outside: found
      .filter(({ ids }) => ids.length === 0)
      .map(({ query }) => query),
  };
};

const LIST_AND = new Intl.ListFormat('en-US', { type: 'conjunction' });

const lowerFirst = (text: string) =>
  `${text.charAt(0).toLowerCase()}${text.slice(1)}`;

/** The answer to an added tick: the lines it changed, any name this step doesn't use, and how many of the step's lines are still to add. */
export const describeAdded = (answer: {
  names: string[];
  already: string[];
  outside: { name: string; step: number | null }[];
  isAdded: boolean;
  left: number;
}) => {
  const say = (names: string[]) =>
    `the ${LIST_AND.format(names.map(lowerFirst))}`;
  const cap = (text: string) =>
    `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  const outside = answer.outside
    .map(({ name, step }) =>
      step === null
        ? `${cap(name)} isn't in this step.`
        : `The ${lowerFirst(name)} is for step ${step}.`,
    )
    .join(' ');
  const state = answer.isAdded ? 'ticked' : 'unticked';
  const already =
    answer.already.length === 0
      ? ''
      : answer.already.length === 1
        ? cap(`${say(answer.already)}'s already ${state}.`)
        : cap(`${say(answer.already)} are already ${state}.`);
  const changed =
    answer.names.length === 0
      ? ''
      : answer.isAdded && answer.left === 0
        ? "That's everything for this step."
        : `${answer.isAdded ? 'Ticked' : 'Unticked'} ${say(answer.names)}. ${answer.left} left.`;
  return [changed, already, outside].filter(Boolean).join(' ');
};

const parseDishServings = (
  text: string,
  context: CookVoiceContext,
): CookCommand | null => {
  const named = context.recipes.flatMap((recipe) => {
    const words = toNameWords(recipe.title);
    const others = context.recipes
      .filter((other) => other.id !== recipe.id)
      .flatMap((other) => toNameWords(other.title));
    const word = text
      .split(' ')
      .find(
        (candidate) =>
          candidate.length >= 3 &&
          words.includes(toSingular(candidate)) &&
          !others.includes(toSingular(candidate)),
      );
    return word === undefined ? [] : [{ recipe, word }];
  });
  if (named.length !== 1) return null;
  const { recipe, word } = named[0];
  const rest = text
    .replace(
      new RegExp(String.raw`(?:^| )(?:(?:of|for|on) )?(?:the )?${word}(?= |$)`),
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
  const command = parseServings(rest);
  return command?.kind === 'SET_SERVINGS'
    ? { ...command, recipeId: recipe.id }
    : null;
};

const parseOne = (
  transcript: string,
  context: CookVoiceContext,
): CookCommand | null => {
  if (context.choice?.kind === 'DICTATE') return parseDictation(transcript);
  if (transcript.length > MAX_COMMAND_CHARS * 2) return null;
  const text = normalizeTranscript(transcript);
  if (text === '' || text.length > MAX_COMMAND_CHARS) return null;

  const isAsking = context.choice !== null;
  const isGathering = context.isGathering === true;
  const exact = EXACT.get(text);
  if (
    exact &&
    !(isAsking && NEEDS_NO_QUESTION_KINDS.has(exact)) &&
    !(
      (GATHER_ONLY_KINDS.has(exact) || GATHER_ONLY_PHRASES.has(text)) &&
      !isGathering
    )
  ) {
    return { kind: exact };
  }
  if (!isAsking) {
    const lets = toPlainText(transcript).match(LETS_START)?.groups?.rest;
    if (
      lets !== undefined &&
      (LETS_START_REST.has(lets) ||
        (isGathering && GATHER_LETS_START_REST.has(lets)))
    ) {
      return { kind: 'START_COOKING' };
    }
    if (isGathering && Object.hasOwn(LAYOUT_PHRASES, text)) {
      return { kind: 'SET_GATHER_LAYOUT', layout: LAYOUT_PHRASES[text] };
    }
  }
  if (Object.hasOwn(SHOW_PHRASES, text)) {
    return { kind: 'SHOW_ENTRIES', entryKind: SHOW_PHRASES[text] };
  }
  if (Object.hasOwn(SCROLL_PHRASES, text)) {
    return { kind: 'SCROLL', to: SCROLL_PHRASES[text] };
  }
  if (Object.hasOwn(ADD_PHRASES, text)) {
    return { kind: 'ADD_ENTRY', entryKind: ADD_PHRASES[text] };
  }
  const renamed = parseRename(text, context);
  if (renamed) return renamed;
  const named = parseTimeLeft(text, context);
  if (named) return named;
  if (!isAsking) {
    if (LIST_DISHES_PHRASES.has(text)) return { kind: 'LIST_DISHES' };
    const added = parseAddDish(text, context);
    if (added) return added;
    const ofDish = parseDishTimeLeft(text, context);
    if (ofDish) return ofDish;
  }
  if (
    TIME_LEFT_PHRASES.has(text) ||
    TIME_LEFT_PHRASES.has(text.replace(TIMER_SUFFIX, ''))
  ) {
    return { kind: 'TIME_LEFT', target: NO_TIMER_TARGET };
  }
  if (Object.hasOwn(CYCLE_PHRASES, text)) {
    return { kind: 'CYCLE_RECIPE', direction: CYCLE_PHRASES[text] };
  }
  const result =
    (context.choice === null ? parseServings(text) : null) ??
    (isGathering && context.recipes.length > 1 && !isAsking
      ? parseDishServings(text, context)
      : null) ??
    (isGathering && !isAsking ? parseGather(transcript, context) : null) ??
    (context.isStepView === true && !isGathering && !isAsking
      ? parseAdded(transcript, context)
      : null) ??
    parseTimer(text, context) ??
    parseConvert(text, context) ??
    parseAmount(text, context) ??
    parseSwitch(text, context) ??
    parseChoiceAnswer(text, context);
  return result;
};

const NAVIGATION_KINDS = new Set<CookCommand['kind']>([
  'NEXT',
  'BACK',
  'REPEAT',
  'SHOW_INGREDIENTS',
  'SHOW_STEPS',
  'START_COOKING',
  'FINISH',
]);

/** A lower-ranked guess counts only as a phrase of two or more words that isn't a move ("black" heard as "back" never moves the step). */
const isTrustedAlternate = (guess: string, command: CookCommand) =>
  normalizeTranscript(guess).split(' ').length > 1 &&
  !NAVIGATION_KINDS.has(command.kind);

/** The command a finished phrase is and the guess it came from, or null when no guess is a whole command: the recognizer's top guess, else a longer phrase among its other guesses. */
export const readCookCommand = (
  alternatives: string | string[],
  context: CookVoiceContext,
): { command: CookCommand; transcript: string } | null => {
  const guesses =
    typeof alternatives === 'string' ? [alternatives] : alternatives;
  const result = guesses.reduce<{
    command: CookCommand;
    transcript: string;
  } | null>((found, guess, rank) => {
    if (found !== null) return found;
    const command = parseOne(guess, context);
    if (command === null) return null;
    if (rank > 0 && !isTrustedAlternate(guess, command)) return null;
    if (
      rank > 0 &&
      command.kind === 'CONVERT' &&
      !hasConvertLeadIn(normalizeTranscript(guess))
    ) {
      return null;
    }
    return { command, transcript: normalizeTranscript(guess) };
  }, null);
  return result;
};

/** The command a finished phrase is, or null when it isn't a whole command: kitchen talk never moves the screen. */
export const parseCookCommand = (
  alternatives: string | string[],
  context: CookVoiceContext,
): CookCommand | null =>
  readCookCommand(alternatives, context)?.command ?? null;

/** One key per command, so the same command heard twice in a row can be told apart from a new one. */
export const getCookCommandKey = (command: CookCommand) =>
  JSON.stringify(command);

const SPOKEN_FRACTIONS: Record<string, string> = {
  '½': 'a half',
  '¼': 'a quarter',
  '¾': 'three quarters',
  '⅓': 'a third',
  '⅔': 'two thirds',
  '⅛': 'an eighth',
};

const SPOKEN_UNITS: Record<string, [string, string]> = {
  tbsp: ['tablespoon', 'tablespoons'],
  tsp: ['teaspoon', 'teaspoons'],
  oz: ['ounce', 'ounces'],
  'fl oz': ['fluid ounce', 'fluid ounces'],
  lb: ['pound', 'pounds'],
  g: ['gram', 'grams'],
  kg: ['kilogram', 'kilograms'],
  ml: ['milliliter', 'milliliters'],
  l: ['liter', 'liters'],
};

const AMOUNT_TEXT =
  /^(?<about>about )?(?<whole>\d+(?:\.\d+)?)?(?<fraction>[½¼¾⅓⅔⅛])?(?: (?<unit>.+))?$/;

const POUNDS_AND_OUNCES =
  /^(?<about>about )?(?<pounds>\d+) lb (?<ounces>\d+) oz$/;

/** A kitchen amount as it is said rather than written: "1½ tbsp" is "1 and a half tablespoons", "2 lb 8 oz" is "2 pounds 8 ounces". */
export const toSpokenAmount = (amountText: string): string => {
  const both = amountText.match(POUNDS_AND_OUNCES)?.groups;
  if (both) {
    return `${both.about ?? ''}${toSpokenAmount(`${both.pounds} lb`)} ${toSpokenAmount(`${both.ounces} oz`)}`;
  }
  const groups = amountText.match(AMOUNT_TEXT)?.groups;
  if (!groups || (!groups.whole && !groups.fraction)) return amountText;
  const whole = groups.whole ? Number(groups.whole) : 0;
  const fraction = groups.fraction ? SPOKEN_FRACTIONS[groups.fraction] : null;
  const getNumber = () => {
    if (fraction === null) return groups.whole;
    if (whole === 0) return fraction;
    return `${groups.whole} and ${fraction}`;
  };
  const unitWords = groups.unit ? SPOKEN_UNITS[groups.unit] : undefined;
  const isOne =
    (whole === 1 && fraction === null) || (whole === 0 && fraction !== null);
  const getUnit = () => {
    if (!groups.unit) return '';
    if (!unitWords) return ` ${groups.unit}`;
    return ` ${isOne ? unitWords[0] : unitWords[1]}`;
  };
  const result = `${groups.about ?? ''}${getNumber()}${getUnit()}`;
  return result;
};

/** A time left as said aloud, never more than is left: "12 minutes" from ten minutes up, "2 minutes 30 seconds" under that. */
export const formatSpokenTime = (milliseconds: number) => {
  const total = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const say = (count: number, unit: string) =>
    `${count} ${unit}${count === 1 ? '' : 's'}`;
  if (hours > 0) {
    return [say(hours, 'hour'), minutes > 0 && say(minutes, 'minute')]
      .filter(Boolean)
      .join(' ');
  }
  if (total >= 600) return say(minutes, 'minute');
  const result = [
    minutes > 0 && say(minutes, 'minute'),
    (seconds > 0 || minutes === 0) && say(seconds, 'second'),
  ]
    .filter(Boolean)
    .join(' ');
  return result;
};

export interface VoiceTimerState {
  /** "30 min", what the timer is called on its card. */
  label: string;
  /** What the timer is called in the strip ("Marinate the chicken"). */
  name: string;
  status: 'running' | 'paused' | 'done';
  remainingMs: number;
  /** The time left as the card shows it ("12:30"). */
  clock: string;
  /** What the person called a timer they set themselves ("Pasta water"), so it is told by that and not by its length; null for a step's timer. */
  callName?: string | null;
  /** The dish a step's timer belongs to while the session holds several; null otherwise. */
  dishTitle?: string | null;
}

const forDish = (timer: VoiceTimerState) =>
  timer.dishTitle ? ` for ${timer.dishTitle}` : '';

const SPOKEN_LABEL_UNITS: Record<string, string> = {
  h: 'hour',
  min: 'minute',
  sec: 'second',
};

/** A timer's length as said aloud: "30 min" is "30 minute", as in "the 30 minute timer", and "1 h 30 min" is "1 hour 30 minutes". */
export const toSpokenLabel = (label: string) => {
  const parts = Array.from(label.matchAll(/(\d+) (h|min|sec)\b/g));
  if (parts.length === 0) return label;
  const isCompound = parts.length > 1;
  const result = parts
    .map(([, count, unit]) => {
      const word = SPOKEN_LABEL_UNITS[unit];
      return `${count} ${word}${isCompound && count !== '1' ? 's' : ''}`;
    })
    .join(' ');
  return result;
};

const describeOneTimer = (timer: VoiceTimerState) => {
  const shownName = timer.callName ?? timer.label;
  const spokenName = timer.callName ?? toSpokenLabel(timer.label);
  if (timer.status === 'done') {
    return {
      show: `The ${shownName} timer${forDish(timer)} is done`,
      speak: `The ${spokenName} timer${forDish(timer)} is done.`,
    };
  }
  const isPaused = timer.status === 'paused';
  return {
    show: `${timer.clock} left on the ${shownName} timer${forDish(timer)}${isPaused ? ' (paused)' : ''}`,
    speak: `${formatSpokenTime(timer.remainingMs)} left on the ${spokenName} timer${forDish(timer)}.${isPaused ? " It's paused." : ''}`,
  };
};

/** The answer to "how much time is left": a line to show (the clocks only, since the pills name the timers) and a sentence to say, naming each timer only when there are several; `more` is how many were left out of the list. */
export const describeTimersLeft = (timers: VoiceTimerState[], more = 0) => {
  if (timers.length === 1) return describeOneTimer(timers[0]);
  const parts = timers.map((timer) => {
    if (timer.status === 'done') {
      return {
        show: 'Done',
        speak: `${timer.name}${forDish(timer)} is done.`,
      };
    }
    const paused = timer.status === 'paused' ? ', paused' : '';
    return {
      show: `${timer.clock} left${paused}`,
      speak: `${timer.name}${forDish(timer)}: ${formatSpokenTime(timer.remainingMs)} left${paused}.`,
    };
  });
  const isAllRunning = timers.every((timer) => timer.status === 'running');
  const result = {
    show: `${
      isAllRunning
        ? `${timers.map((timer) => timer.clock).join(' and ')} left`
        : parts.map((part) => part.show).join(' · ')
    }${more > 0 ? ` · and ${more} more` : ''}`,
    speak: `${parts.map((part) => part.speak).join(' ')}${more > 0 ? ` And ${more} more.` : ''}`,
  };
  return result;
};

/** The answer to "how much garlic": each name once with its amounts (a name on two lines has both, each with its group when the recipe groups them), shown as written and said in words. */
export const describeAmounts = (
  rows: { name: string; amountText: string; groupLabel?: string | null }[],
) => {
  const byName = rows.reduce((names, row) => {
    names.set(row.name, [...(names.get(row.name) ?? []), row]);
    return names;
  }, new Map<string, typeof rows>());
  const entries = [...byName.entries()];
  const result = {
    show: entries
      .map(
        ([name, lines]) =>
          `${name}: ${lines
            .map((line) =>
              line.groupLabel
                ? `${line.amountText} (${line.groupLabel})`
                : line.amountText,
            )
            .join(', ')}`,
      )
      .join('; '),
    speak: `${entries
      .map(
        ([name, lines]) =>
          `${name}, ${lines
            .map((line) =>
              line.groupLabel
                ? `${toSpokenAmount(line.amountText)}, ${line.groupLabel}`
                : toSpokenAmount(line.amountText),
            )
            .join(', plus ')}`,
      )
      .join('. ')}.`,
  };
  return result;
};

const isSooner = (
  timer: { remainingMs: number; endedAt?: number },
  than: { remainingMs: number; endedAt?: number },
) =>
  timer.remainingMs < than.remainingMs ||
  (timer.remainingMs === than.remainingMs &&
    (timer.endedAt ?? Infinity) < (than.endedAt ?? Infinity));

export interface VoiceTimerLike {
  id: string;
  label: string;
  status: string;
  remainingMs: number;
  endedAt?: number;
  names: string[];
}

export type VoiceTimerResolution<T> =
  | { kind: 'NONE' }
  | { kind: 'ONE'; timer: T }
  /** Every timer the person named with "all". */
  | { kind: 'ALL'; timers: T[] }
  /** More than one fits and nothing says which: the screen asks. `missed` is the name nothing had, when the question starts from that. */
  | { kind: 'ASK'; timers: T[]; missed?: string }
  /** No timer has the name said, but one is close: the screen asks whether that is the one. */
  | { kind: 'GUESS'; timer: T };

const timerNameMatcher = createOptionMatcher<VoiceTimerLike>({
  names: (timer) => timer.names,
  typos: 'loose',
});

/** The timer a spoken command means, among those in the given states. A named or timed one is found by that; with none said, the one in front on screen, a Time's up (the one that rang first), or the only one that fits; when several fit and nothing tells them apart it asks instead of guessing. */
export const resolveVoiceTimers = <T extends VoiceTimerLike>(
  timers: T[],
  {
    statuses,
    target,
    focusedId,
  }: {
    statuses: string[];
    target: CookTimerTarget;
    focusedId: string | null;
  },
): VoiceTimerResolution<T> => {
  const pool = timers.filter((timer) => statuses.includes(timer.status));
  if (target.isAll) {
    return pool.length === 0 ? { kind: 'NONE' } : { kind: 'ALL', timers: pool };
  }
  const label = target.seconds === null ? null : formatDuration(target.seconds);
  const byLength =
    label === null ? pool : pool.filter((t) => t.label === label);
  const matched =
    target.name === null ? byLength : matchByName(target.name, byLength);
  if (matched.length === 0) {
    if (target.name === null || byLength.length === 0) return { kind: 'NONE' };
    const close = timerNameMatcher.match(target.name, byLength) as T | null;
    if (close) return { kind: 'GUESS', timer: close };
    return byLength.length === 1
      ? { kind: 'GUESS', timer: byLength[0] }
      : { kind: 'ASK', timers: byLength, missed: target.name };
  }
  if (matched.length === 1) return { kind: 'ONE', timer: matched[0] };
  const isNamed = target.seconds !== null || target.name !== null;
  const inFront = isNamed
    ? undefined
    : matched.find((timer) => timer.id === focusedId);
  if (inFront) return { kind: 'ONE', timer: inFront };
  const firstRang = matched
    .filter((timer) => timer.status === 'done')
    .reduce<T | null>(
      (first, timer) =>
        first === null || isSooner(timer, first) ? timer : first,
      null,
    );
  return firstRang
    ? { kind: 'ONE', timer: firstRang }
    : { kind: 'ASK', timers: matched };
};

const ASK_LIST_NAMES = 4;
const DISJUNCTION = new Intl.ListFormat('en-US', { type: 'disjunction' });

/** What a timer is called when several are listed side by side: its name, with its length after it when two share a name. */
export const getTimerChoiceNames = (
  timers: { name: string; label: string }[],
) =>
  timers.map((timer) =>
    timers.filter((other) => other.name === timer.name).length > 1
      ? `${timer.name} (${timer.label})`
      : timer.name,
  );

/** The question that asks which timer is meant: up to four names, then "N more", in the order "the second one" counts them. */
export const describeTimerQuestion = (
  timers: { name: string; label: string }[],
  verb: string,
  missed: string | null = null,
) => {
  const names = getTimerChoiceNames(timers);
  const shown = names.slice(
    0,
    ASK_LIST_NAMES - 1 + (names.length === ASK_LIST_NAMES ? 1 : 0),
  );
  const hidden = names.length - shown.length;
  const list = DISJUNCTION.format(
    hidden > 0 ? [...shown, `${hidden} more`] : shown,
  );
  const lead = missed === null ? '' : `No ${missed} timer. `;
  return {
    show: `${lead}Which timer to ${verb}: ${list}?`,
    speak: `${lead}Which timer should I ${verb}? ${list}?`,
  };
};

/** The question that offers a close match: "Did you mean the checkers timer?". */
export const describeTimerGuess = (name: string, missed: string) => ({
  show: `No ${missed} timer. Did you mean ${name}?`,
  speak: `I don't have a ${missed} timer. Did you mean ${name}?`,
});

/** The timers "how much time is left" answers about: the one in focus (else the one that rang first, else the soonest running, else a paused one), then the soonest other running timer, if any. */
export const pickTimersToTell = <
  T extends {
    id: string;
    status: string;
    remainingMs: number;
    endedAt?: number;
  },
>(
  timers: T[],
  focusedId: string | null,
): T[] => {
  const running = timers
    .filter((timer) => timer.status === 'running')
    .sort((a, b) => a.remainingMs - b.remainingMs);
  const firstRang = timers
    .filter((timer) => timer.status === 'done')
    .reduce<T | null>(
      (first, timer) =>
        first === null || isSooner(timer, first) ? timer : first,
      null,
    );
  const first =
    timers.find((timer) => timer.id === focusedId) ??
    firstRang ??
    running[0] ??
    timers.find((timer) => timer.status === 'paused') ??
    null;
  if (first === null) return [];
  const other = running.find((timer) => timer.id !== first.id);
  const result = other ? [first, other] : [first];
  return result;
};

/** Whether a deadline is still ahead, read when a command runs (not during render). */
export const isBeforeDeadline = (deadline: number) => Date.now() < deadline;

/** Each timer with the time it has left right now, for answering a spoken command. */
export const withTimeLeft = <T>(
  timers: T[],
  getRemainingMs: (timer: T, now: number) => number,
) => {
  const now = Date.now();
  const result = timers.map((timer) => ({
    ...timer,
    remainingMs: getRemainingMs(timer, now),
  }));
  return result;
};
