import {
  createListeningState,
  getListeningCue,
  getListeningEffect,
  getWaitEnd,
  recordBusy,
  reduceListening,
  type BusySpan,
  type ListeningEvent,
  type ListeningMode,
  type ListeningPhase,
  type ListeningState,
  type ListeningStop,
} from '@/lib/speech/listeningMode';
import { readWakePhrase } from '@/lib/speech/speechText';
import { isBargeConfirmed } from '@/lib/speech/turnEnd';
import {
  COOK_LOCK_MS,
  COOK_CLOUD_PAUSE_MS,
  COOK_TALKING_HOLD_MAX_MS,
  COOK_TALKING_HOLD_MS,
  COOK_WAKE_IDLE_MS,
  COOK_WAKE_SPELLINGS,
  COOK_WAKE_TIMER_GRACE_MS,
} from '@apps/pinch/constants';
import {
  isPointerPhrase,
  readCookCommand,
  type CookVoiceContext,
} from '@apps/pinch/utils/cookVoice';

export type VoiceMode = ListeningMode;
export type VoicePhase = ListeningPhase;
export type VoiceStop = ListeningStop;
export type VoiceState = ListeningState;
export type VoiceEvent = ListeningEvent;
export type WakeBusySpan = BusySpan;

export const createVoiceState = createListeningState;
export const getVoiceEffect = getListeningEffect;
export const getVoiceCue = getListeningCue;

/** One pure step; a step that changes nothing returns the same object. */
export const reduceVoice = (state: VoiceState, event: VoiceEvent) =>
  reduceListening(state, event, { lockMs: COOK_LOCK_MS });

/** When a wait for the phrase ends: after `COOK_WAKE_IDLE_MS` of quiet counted from `enteredAt` (restarted by any activity) but not through busy stretches, with no cap on the whole wait. */
export const getWakeWaitEnd = (enteredAt: number, busy: WakeBusySpan[]) =>
  getWaitEnd(enteredAt, busy, {
    idleMs: COOK_WAKE_IDLE_MS,
    maxMs: Infinity,
  });

/** The busy stretches of a wait after a look at its timers: a stretch opens when the first one runs and closes when none does, and each ring adds its grace once. */
export const recordWakeBusy = (
  spans: WakeBusySpan[],
  seen: {
    enteredAt: number;
    now: number;
    runningTimers: number;
    lastRingAt: number | null;
  },
) =>
  recordBusy(
    spans,
    {
      enteredAt: seen.enteredAt,
      now: seen.now,
      activeCount: seen.runningTimers,
      lastFinishedAt: seen.lastRingAt,
    },
    { graceMs: COOK_WAKE_TIMER_GRACE_MS },
  );

/** Per guess, what follows the wake phrase, or null; null overall when no guess has it. Any guess can wake it, but what follows keeps its rank, so a lower-ranked "next" never runs. */
export const readWakeWord = (alternatives: string | string[]) =>
  readWakePhrase(alternatives, COOK_WAKE_SPELLINGS);

/** The phase a finished sentence is planned in: a sentence that began while the window was open is handled as the window even if the window closed before the words ended. */
export const getHeardPhase = (
  current: VoicePhase,
  beganIn: VoicePhase | null,
) => (current === 'WAITING' && beganIn !== null ? beganIn : current);

/** How much longer a window stays open for words still coming in; 0 once the last of them is old enough, or once the hold has run its cap past the window's own end (music never keeps it open). */
export const getTalkingHoldMs = (
  lastWordsAt: number,
  now: number,
  windowEndsAt: number,
) => {
  const left = Math.max(0, COOK_TALKING_HOLD_MAX_MS - (now - windowEndsAt));
  return lastWordsAt > 0
    ? Math.min(left, Math.max(0, COOK_TALKING_HOLD_MS - (now - lastWordsAt)))
    : 0;
};

/** Whether a cloud turn stays open at the window's end: words heard in this turn, recently, and inside the ceiling. */
export const isCloudTurnHeld = ({
  lastWordsAt,
  turnStartedAt,
  now,
  windowEndsAt,
}: {
  lastWordsAt: number;
  turnStartedAt: number;
  now: number;
  windowEndsAt: number;
}) =>
  lastWordsAt >= turnStartedAt &&
  lastWordsAt > 0 &&
  now - lastWordsAt < COOK_CLOUD_PAUSE_MS &&
  now - windowEndsAt < COOK_TALKING_HOLD_MAX_MS;

export type HeardPlan =
  | { kind: 'IGNORE' }
  | { kind: 'CLEAR' }
  | { kind: 'COMMAND'; heard: HeardCommand }
  | { kind: 'WAKE'; heard: HeardCommand | null }
  /** Words that are no command, for Pepper: the guesses best first, none of them empty. */
  | { kind: 'ASK'; guesses: string[] }
  | { kind: 'MISSED' }
  /** "Never mind", "stop talking", "shut up": stop talking and listening, with nothing said back. */
  | { kind: 'DISMISS' }
  /** Right after the person talked over a line, a halt word ("wait", "stop"): nothing said back, listening goes on. */
  | { kind: 'HUSH' };

type HeardCommand = NonNullable<ReturnType<typeof readCookCommand>>;

/** The guesses with words in them, best first; none when the best one that had the phrase said nothing after it, so the phrase alone never asks. */
const toGuesses = (words: (string | null)[]) => {
  const lead = words.find((guess) => guess !== null);
  return (lead ?? '').trim() === ''
    ? []
    : words
        .map((guess) => (guess ?? '').trim())
        .filter((guess) => guess !== '');
};

/** The guesses meant for the app, best first: what follows the wake phrase, or everything said in a window; nothing while waiting without the phrase. */
export const readAddressedGuesses = (
  phase: VoicePhase,
  alternatives: string[],
) => {
  const woke = readWakeWord(alternatives);
  if (woke !== null) return toGuesses(woke.rests);
  return phase === 'WAITING' || phase === 'OFF' ? [] : toGuesses(alternatives);
};

// Cooking's own stop words: no timer verb ("cancel", "quiet", "stop" silence a ringing timer), and nothing an answer could be ("nothing", "enough").
const COOK_DISMISSALS = new Set([
  'never mind',
  'nevermind',
  'forget it',
  'forget about it',
  'shut up',
  'stop talking',
  'be quiet',
  'hush',
  'thats enough',
  'stop it',
  'leave it',
  'stop listening',
  'ignore that',
  'ignore me',
  'ignore it',
  'ignore this',
  'not you',
  'not talking to you',
  'im not talking to you',
  'i am not talking to you',
  'i wasnt talking to you',
  'wasnt talking to you',
  'i was talking to someone else',
  'go to sleep',
  'go away',
]);
// Only said just after the person talked over a line, and never while an alarm rings ("stop" then means the timer).
const HALT_WORDS = new Set([
  'stop',
  'wait',
  'hold on',
  'hang on',
  'one sec',
  'one second',
  'just a sec',
  'pepper',
  'hey pepper',
]);
const LEAD_FILLERS =
  /^(?:(?:okay|ok|oh|um|uh|well|just|alright|no|please)\s+)+/;

/** A whole phrase that tells the voice to stop, best guess only. */
const toPlainPhrase = (text: string | null | undefined) =>
  (text ?? '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[.!?,;:…]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const isDismissal = (text: string | null | undefined) =>
  COOK_DISMISSALS.has(
    toPlainPhrase(text)
      .replace(LEAD_FILLERS, '')
      .replace(/(?:\s+(?:please|pepper|thanks|thank you))+$/, ''),
  );

const PLAIN_STOPS = new Set([
  'stop listening',
  'go to sleep',
  'go away',
  'ignore it',
  'ignore that',
]);
const isPlainStop = (text: string | null | undefined) =>
  PLAIN_STOPS.has(
    toPlainPhrase(text)
      .replace(LEAD_FILLERS, '')
      .replace(/(?:\s+(?:please|pepper|thanks|thank you))+$/, ''),
  );

const isHaltWord = (text: string | null | undefined) =>
  HALT_WORDS.has(toPlainPhrase(text));

/** Whether words heard over a playing line are the person talking to the app rather than the line's echo or the room: in a window, two new words or a halt word; while waiting, only the wake phrase, a halt word or a dismissal the line doesn't itself say. */
export const isCookBargeConfirmed = (
  phase: VoicePhase,
  heard: string,
  playing: string,
) => {
  const plainLine = ` ${toPlainPhrase(playing)} `;
  const isOwnWords = plainLine.includes(` ${toPlainPhrase(heard)} `);
  const isCalled =
    !isOwnWords &&
    (readWakeWord([heard]) !== null || isHaltWord(heard) || isDismissal(heard));
  if (phase === 'WAITING') return isCalled;
  return isCalled || isBargeConfirmed(heard, playing);
};

/** What a finished phrase means in each phase: waiting hears only the wake phrase (and a command after it), a window runs commands and quotes back anything else, kept open runs commands and ignores the rest. With Pepper on, words that are no command go to it: after the wake phrase in any phase, and anything said in a window. */
export const planHeard = (
  phase: VoicePhase,
  alternatives: string[],
  context: CookVoiceContext,
  isPepperOn = false,
  options: { isJustInterrupted?: boolean; isAlarmRinging?: boolean } = {},
): HeardPlan => {
  if (phase === 'OFF') return { kind: 'IGNORE' };
  const woke = readWakeWord(alternatives);
  const readCommand = (guesses: string[]) =>
    isPepperOn && context.choice === null && isPointerPhrase(guesses[0])
      ? null
      : readCookCommand(guesses, context);
  if (isDismissal(woke === null ? alternatives[0] : woke.rests[0])) {
    // Waiting and kept open both ignore room talk, so there it takes the wake phrase; kept open also takes a plain "stop listening".
    if (woke !== null || phase === 'WINDOW') return { kind: 'DISMISS' };
    if (phase === 'LOCKED' && isPlainStop(alternatives[0])) {
      return { kind: 'DISMISS' };
    }
    return phase === 'WAITING' ? { kind: 'IGNORE' } : { kind: 'CLEAR' };
  }
  if (
    options.isJustInterrupted === true &&
    options.isAlarmRinging !== true &&
    phase !== 'WAITING' &&
    isHaltWord(alternatives[0])
  ) {
    return { kind: 'HUSH' };
  }
  if (phase === 'WAITING') {
    if (woke === null) return { kind: 'IGNORE' };
    const rests = woke.rests.map((guess) => guess ?? '');
    const heard = readCommand(rests);
    const guesses = toGuesses(woke.rests);
    if (heard === null && isPepperOn && guesses.length > 0) {
      return { kind: 'ASK', guesses };
    }
    return { kind: 'WAKE', heard };
  }
  const heard = readCommand(alternatives);
  if (heard !== null) return { kind: 'COMMAND', heard };
  if (isPepperOn && woke !== null) {
    const guesses = toGuesses(woke.rests);
    if (guesses.length > 0) return { kind: 'ASK', guesses };
  }
  if (isPepperOn && woke === null && phase === 'WINDOW') {
    const guesses = toGuesses(alternatives);
    if (guesses.length > 0) return { kind: 'ASK', guesses };
  }
  if (phase === 'LOCKED') return { kind: 'CLEAR' };
  return woke === null ? { kind: 'MISSED' } : { kind: 'WAKE', heard: null };
};
