import { useEffect, useState } from 'react';

import { useOnTabReturn } from '@/hooks/useOnTabReturn';
import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';
import {
  getMicrophoneSettleMs,
  noteMicrophoneReleased,
  unlockAudio,
  unlockAudioOnNextTap,
} from '@/lib/speech/audioContext';
import {
  CUE_DEAF_EXTRA_MS,
  playListeningSound,
  type ListeningCue,
} from '@/lib/speech/listeningSound';
import {
  needsMicrophoneAsk,
  peekMicrophonePermission,
  rememberRecognitionRefused,
  wasMicrophoneGranted,
} from '@/lib/speech/microphonePermission';
import {
  describeThrown,
  recordSpeechEvent,
} from '@/lib/speech/speechDiagnostics';
import {
  createMicClaim,
  openMicChannel,
  type BroadcastChannelLike,
} from '@/lib/speech/micClaim';
import { readAloud } from '@/lib/speech/readAloud';
import { isBargeConfirmed } from '@/lib/speech/turnEnd';
import {
  BARGE_IN_GATE,
  BARGE_SUPPRESS_MS,
  isBargeSuppressed,
  openSpeechGate,
} from '@/lib/speech/voice/bargeIn';
import { setDucked } from '@/lib/speech/voice/duckBus';
import type { CloudHandover, SttAdapter } from '@/lib/speech/voice/types';
import { primeSpeech } from '@/utils/speechUtils';

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  start: () => void;
  abort: () => void;
  phrases?: unknown[];
}

type RecognitionConstructor = new () => SpeechRecognitionLike;

export type PhraseConstructor = new (phrase: string, boost: number) => unknown;

const MAX_PHRASES = 50;
const PHRASE_BOOST = 5;

/** Browser phrase objects for words to expect (at most 50); null where unsupported. */
export const toRecognitionPhrases = (
  phrases: readonly string[],
  Phrase: PhraseConstructor | null,
) =>
  Phrase === null
    ? null
    : phrases
        .slice(0, MAX_PHRASES)
        .map((phrase) => new Phrase(phrase, PHRASE_BOOST));

const getPhraseConstructor = () =>
  typeof window === 'undefined'
    ? null
    : ((window as Window & { SpeechRecognitionPhrase?: PhraseConstructor })
        .SpeechRecognitionPhrase ?? null);

/** A session that ends sooner than this without hearing anything counts as a failed start. */
const FAST_SESSION_MS = 1500;
const RESTART_DELAYS_MS = [250, 500, 1000, 2000, 4000];
const MAX_FAST_FAILURES = RESTART_DELAYS_MS.length;
const MAX_ALTERNATIVES = 3;
/** A reading that hasn't started by then never will (no voice installed, a dropped event): stop trying to speak. */
const SPEECH_START_TIMEOUT_MS = 1500;
// A voice that stays silent this many readings in a row is given up on; one silent reading is a hiccup.
const MAX_NO_STARTS = 2;
const REPEATED_FINAL_MS = 700;
const KEEP_TRYING_MS = 15_000;
const BARGE_CONFIRM_MS = 2500;
// A session that never starts still expires, this long after the confirm window would have.
const BARGE_START_ALLOWANCE_MS = 1500;
const LISTEN_FAILING_FALLBACK_KEY = 'speech-listening-keeps-failing';
// Words a cloud turn heard before it gave up wait this long for the device to hear the rest of the sentence.
const CARRY_FLUSH_MS = 2500;
// A stream asked to end that sends no final in this long is treated as gone, keeping what it showed.
const CLOUD_TURN_END_MS = 4000;

/** What a custom `speak` reports back about the line it says: it started sounding, it ended (also when cut or failed), or it never started. */
export interface SpeakHandlers {
  onStart: () => void;
  onEnd: () => void;
  onNoStart: () => void;
}

export type SpeechCommandsStatus =
  'off' | 'starting' | 'listening' | 'speaking';

/** Why listening stopped by itself: the microphone was refused, the browser's speech service is turned off, there is no microphone, the service kept failing, it can't listen in this language, or nothing was used for `idleStopMs`. */
export type SpeechCommandsError =
  'denied' | 'service' | 'no-microphone' | 'unavailable' | 'language' | 'idle';

interface Session {
  startedAt: number;
  hadResult: boolean;
  isFailed: boolean;
  isAborted: boolean;
  handled: Set<number>;
  lastFinal: { text: string; at: number } | null;
  pendingInterim: string;
}

interface Barge {
  text: string;
  timerId: number;
  token: number;
}

interface CloudTurn {
  isCancelled: boolean;
  session: Session;
  adapter: SttAdapter;
  heard: string;
  endTimerId: number;
}

/** Hears one turn in the cloud in place of the browser, when the caller asks with `listenForTurn`. */
export interface CloudTurnSource {
  /** The listener for this turn, or null to keep it on the device; `fellBack` is what the listener's own unavailable handler calls, so the device carries on with the words already heard. */
  open: (fellBack: (handover: CloudHandover) => void) => SttAdapter | null;
  /** A turn's words came back from the cloud. */
  onHeard?: () => void;
  /** The cloud listener threw before it started; the device listens instead. */
  onStartFailed?: (error: unknown) => void;
}

interface ListenerOptions {
  lang: string;
  speechLang: string;
  /** Gets each finished phrase's guesses, best first, with the recognizer's confidence in each (null when it gave none); returns true when it used the phrase. */
  onFinalTranscript: (
    alternatives: string[],
    confidences: (number | null)[],
  ) => boolean | void;
  /** Gets the words of the phrase being said before it is finished, so a screen can show what is being picked up. */
  onInterimTranscript?: (text: string) => void;
  /** Stops listening after this long with no phrase used; never when left out. */
  idleStopMs?: number;
  /** Runs when listening stops by itself (never for a `stop` the caller asked for), with why. */
  onHalt?: (error: SpeechCommandsError) => void;
  /** Read with the natural voice (see `useNaturalVoice`) whenever it is ready; the browser's voice otherwise. */
  isNaturalVoice?: boolean;
  /** Says each line in place of `readAloud` (a cloud voice, say), returning a function that stops it; the listening around it works as it does for any reading. Fire `onEnd` asynchronously, never before this returns. */
  speak?: (text: string, handlers: SpeakHandlers) => () => void;
  /** Says which voice reads a line (a reading that falls back to the browser's voice reports twice), for a debug log. */
  onVoice?: (voice: 'natural' | 'system', text: string) => void;
  phrases?: string[] | null;
  onPhrasesRefused?: () => void;
  /** While a line is sounding, a speech gate on the device listens; the person's voice over it turns the line down and starts a listen, and the first words that `isConfirmed(heard, lineText)` (default `isBargeConfirmed`) cut the line, call `onBargeIn`, and are handled as ordinary results. Null or left out: the line is never talked over. */
  bargeIn?: {
    isConfirmed?: (heard: string, playing: string) => boolean;
    onBargeIn?: () => void;
    /** For a debug log: 'gate' when the gate opened a listen over a line, 'confirmed', 'unconfirmed' when nothing the person said came within the wait. */
    onEvent?: (event: 'gate' | 'confirmed' | 'unconfirmed') => void;
  } | null;
  /** After repeated failed starts, keep trying every 15 s (and at once when the tab comes back) instead of stopping with 'unavailable'. */
  keepTrying?: boolean;
  /** Where `listenForTurn` hears a turn; null or left out, every turn stays with the browser. */
  cloud?: CloudTurnSource | null;
}

interface ListenerDeps {
  openGate?: typeof openSpeechGate;
  setDucked?: typeof setDucked;
  channel?: () => BroadcastChannelLike | null;
  setElsewhere?: (isElsewhere: boolean) => void;
  setCloudTurn?: (isCloudTurn: boolean) => void;
}

const newSession = (): Session => ({
  startedAt: Date.now(),
  hadResult: false,
  isFailed: false,
  isAborted: false,
  handled: new Set(),
  lastFinal: null,
  pendingInterim: '',
});

const getRecognitionConstructor = (): RecognitionConstructor | null => {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    return null;
  }
  const scope = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  const result =
    scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
  return result;
};

/** The listening machine behind `useSpeechCommands`, with its state setters passed in so it can be driven without React. */
export const createSpeechListener = (
  setStatus: (status: SpeechCommandsStatus) => void,
  setError: (error: SpeechCommandsError | null) => void,
  deps: ListenerDeps = {},
) => {
  const openGate = deps.openGate ?? openSpeechGate;
  const duck = deps.setDucked ?? setDucked;
  const state = {
    options: null as ListenerOptions | null,
    recognition: null as SpeechRecognitionLike | null,
    session: null as Session | null,
    isRunning: false,
    startAfterEnd: false,
    isWanted: false,
    isSpeaking: false,
    isHidden: false,
    isTornDown: false,
    failures: 0,
    restartId: 0,
    idleId: 0,
    canSpeak: true,
    noStarts: 0,
    speechToken: 0,
    stopReading: null as (() => void) | null,
    deafUntil: 0,
    arePhrasesOff: false,
    gate: null as { close: () => void } | null,
    gateRetryId: 0,
    suppressedUntil: 0,
    lineText: null as string | null,
    barge: null as Barge | null,
    isYielded: false,
    isReportingFailure: false,
    cloudTurn: null as CloudTurn | null,
    carried: '',
    carryId: 0,
    isCarryAwaitingStart: false,
  };

  const claim = createMicClaim(
    {
      onYield: () => yieldMicrophone(),
      onReclaim: () => reclaimMicrophone(),
    },
    deps.channel ?? (() => null),
  );

  const leaveMicrophone = () => {
    claim.release();
    state.isYielded = false;
    deps.setElsewhere?.(false);
  };

  const closeGate = () => {
    window.clearTimeout(state.gateRetryId);
    state.gateRetryId = 0;
    state.gate?.close();
    state.gate = null;
  };

  const clearBarge = () => {
    const barge = state.barge;
    if (barge === null) return;
    window.clearTimeout(barge.timerId);
    state.barge = null;
    duck(false);
  };

  const clearRestart = () => {
    window.clearTimeout(state.restartId);
    state.restartId = 0;
  };

  const clearIdle = () => {
    window.clearTimeout(state.idleId);
    state.idleId = 0;
  };

  const armIdle = () => {
    clearIdle();
    const idleMs = state.options?.idleStopMs;
    if (idleMs === undefined || !state.isWanted) return;
    state.idleId = window.setTimeout(() => halt('idle'), idleMs);
  };

  const stopReading = () => {
    const stop = state.stopReading;
    state.stopReading = null;
    state.speechToken += 1;
    state.isSpeaking = false;
    state.lineText = null;
    closeGate();
    stop?.();
    clearBarge();
  };

  const clearCarry = () => {
    window.clearTimeout(state.carryId);
    state.carryId = 0;
    state.carried = '';
    state.isCarryAwaitingStart = false;
  };

  const armCarry = () => {
    window.clearTimeout(state.carryId);
    state.carryId = window.setTimeout(() => {
      const text = state.carried;
      clearCarry();
      if (text !== '' && state.isWanted) {
        deliverFinal(newSession(), [{ text, confidence: null }]);
      }
    }, CARRY_FLUSH_MS);
  };

  const finishCloudTurn = (turn: CloudTurn) => {
    if (state.cloudTurn !== turn) return false;
    window.clearTimeout(turn.endTimerId);
    state.cloudTurn = null;
    deps.setCloudTurn?.(false);
    return true;
  };

  const cancelCloudTurn = () => {
    const turn = state.cloudTurn;
    if (turn === null) return;
    finishCloudTurn(turn);
    turn.isCancelled = true;
    (turn.adapter.cancel ?? turn.adapter.stop)();
  };

  const abortSession = () => {
    clearRestart();
    state.startAfterEnd = false;
    if (!state.isRunning || state.recognition === null) return;
    if (state.session !== null) state.session.isAborted = true;
    state.recognition.abort();
    noteMicrophoneReleased();
  };

  function halt(error: SpeechCommandsError) {
    const carried = state.carried;
    clearCarry();
    if (carried !== '' && state.isWanted) {
      deliverFinal(newSession(), [{ text: carried, confidence: null }]);
    }
    state.isWanted = false;
    cancelCloudTurn();
    clearCarry();
    clearIdle();
    abortSession();
    stopReading();
    leaveMicrophone();
    setStatus('off');
    setError(error);
    state.options?.onHalt?.(error);
  }

  const confirmBarge = () => {
    stopReading();
    state.options?.bargeIn?.onEvent?.('confirmed');
    state.options?.bargeIn?.onBargeIn?.();
    setStatus('listening');
  };

  const armBargeConfirm = (barge: Barge, ms: number) => {
    window.clearTimeout(barge.timerId);
    barge.timerId = window.setTimeout(() => expireBarge(barge.token), ms);
  };

  const expireBarge = (token: number) => {
    if (state.barge === null || token !== state.speechToken) return;
    clearBarge();
    state.options?.bargeIn?.onEvent?.('unconfirmed');
    abortSession();
    state.suppressedUntil = Date.now() + BARGE_SUPPRESS_MS;
    openGateAfterSuppression();
  };

  function openGateAfterSuppression() {
    window.clearTimeout(state.gateRetryId);
    state.gateRetryId = window.setTimeout(openBargeGate, BARGE_SUPPRESS_MS);
  }

  const handleGate = (
    source: { stop: () => void },
    token: number,
    lineText: string,
  ) => {
    source.stop();
    state.gate = null;
    if (
      token !== state.speechToken ||
      !state.isWanted ||
      state.isYielded ||
      state.options?.bargeIn == null
    ) {
      return;
    }
    duck(true);
    state.options.bargeIn.onEvent?.('gate');
    state.barge = { text: lineText, timerId: 0, token };
    armBargeConfirm(state.barge, BARGE_CONFIRM_MS + BARGE_START_ALLOWANCE_MS);
    beginSession();
  };

  function openBargeGate() {
    state.gateRetryId = 0;
    const lineText = state.lineText;
    if (
      lineText === null ||
      state.gate !== null ||
      state.barge !== null ||
      state.options?.bargeIn == null ||
      !state.isWanted ||
      state.isYielded ||
      state.isHidden
    ) {
      return;
    }
    if (isBargeSuppressed(state.suppressedUntil, Date.now())) {
      state.gateRetryId = window.setTimeout(
        openBargeGate,
        state.suppressedUntil - Date.now(),
      );
      return;
    }
    const token = state.speechToken;
    state.gate = openGate({
      gate: BARGE_IN_GATE,
      onSpeech: (source) => handleGate(source, token, lineText),
      onUnavailable: () => {
        state.gate = null;
        recordSpeechEvent(
          'Talking over a line is off for this line: the speech gate could not open',
        );
      },
    });
  }

  const handleResult = (event: SpeechRecognitionEvent) => {
    const session = state.session;
    if (
      session === null ||
      (state.isSpeaking && state.barge === null) ||
      !state.isWanted
    ) {
      return;
    }
    session.hadResult = true;
    if (Date.now() < state.deafUntil) return;
    const interim = Array.from(
      { length: event.results.length },
      (_, index) => index,
    )
      .filter(
        (index) => index >= event.resultIndex && !event.results[index].isFinal,
      )
      .map((index) => event.results[index][0].transcript.trim())
      .join(' ');
    const pending = state.barge;
    if (pending !== null) {
      const isConfirmed =
        state.options?.bargeIn?.isConfirmed ?? isBargeConfirmed;
      const fresh = Array.from(
        { length: event.results.length },
        (_, index) => index,
      ).filter(
        (index) =>
          index >= event.resultIndex &&
          event.results[index].isFinal &&
          !session.handled.has(index),
      );
      const heard = [
        interim,
        ...fresh.flatMap((index) =>
          Array.from({ length: event.results[index].length }, (_, at) =>
            event.results[index][at].transcript.trim(),
          ),
        ),
      ];
      if (
        !heard.some((text) => text !== '' && isConfirmed(text, pending.text))
      ) {
        fresh.forEach((index) => session.handled.add(index));
        session.pendingInterim = '';
        return;
      }
      confirmBarge();
    }
    if (interim !== '') {
      if (state.carried !== '') armCarry();
      state.options?.onInterimTranscript?.(
        state.carried === '' ? interim : `${state.carried} ${interim}`,
      );
    }
    session.pendingInterim = interim;
    Array.from({ length: event.results.length }, (_, index) => index)
      .filter(
        (index) =>
          index >= event.resultIndex &&
          event.results[index].isFinal &&
          !session.handled.has(index),
      )
      .forEach((index) => {
        session.handled.add(index);
        const result = event.results[index];
        const guesses = Array.from({ length: result.length }, (_, at) => ({
          text: result[at].transcript.trim(),
          confidence:
            typeof result[at].confidence === 'number'
              ? result[at].confidence
              : null,
        })).filter((guess) => guess.text !== '');
        deliverFinal(session, guesses);
      });
  };

  const deliverFinal = (
    session: Session,
    heard: { text: string; confidence: number | null }[],
  ) => {
    const carried = state.carried;
    if (carried !== '' && heard.length > 0) clearCarry();
    const guesses =
      carried === ''
        ? heard
        : heard.map((guess) => ({
            ...guess,
            text: `${carried} ${guess.text}`,
          }));
    const alternatives = guesses.map((guess) => guess.text);
    if (alternatives.length === 0) return;
    const now = Date.now();
    const last = session.lastFinal;
    // Some browsers re-send a finished phrase under a new index once interim results are on.
    if (
      last !== null &&
      now - last.at < REPEATED_FINAL_MS &&
      alternatives[0] === last.text
    ) {
      return;
    }
    session.lastFinal = { text: alternatives[0], at: now };
    if (
      state.options?.onFinalTranscript(
        alternatives,
        guesses.map((guess) => guess.confidence),
      )
    ) {
      armIdle();
    }
  };

  // A recognizer that ends on its own (a phone's session limit, a network blip) drops the words it
  // had not finished, though the person saw them on screen, so they are passed on as heard.
  const keepUnfinishedWords = (ended: Session) => {
    const text = ended.pendingInterim;
    ended.pendingInterim = '';
    if (
      text === '' ||
      ended.isAborted ||
      !state.isWanted ||
      (state.isSpeaking && state.barge === null)
    ) {
      return;
    }
    recordSpeechEvent(
      `Recognition ended before finishing ${text.split(/\s+/).length} words; kept them`,
    );
    deliverFinal(ended, [{ text, confidence: null }]);
  };

  const handleError = (event: SpeechRecognitionErrorEvent) => {
    const session = state.session;
    if (session === null) return;
    recordSpeechEvent(
      `Recognition error: ${event.error}${event.message ? ` (${event.message})` : ''}`,
    );
    if (event.error === 'not-allowed') {
      // With the microphone already allowed, the refusal is the speech service's.
      if (peekMicrophonePermission() === 'granted' || wasMicrophoneGranted())
        return halt('service');
      rememberRecognitionRefused();
      return halt('denied');
    }
    if (event.error === 'service-not-allowed') return halt('service');
    if (event.error === 'audio-capture') return halt('no-microphone');
    if (event.error === 'language-not-supported') return halt('language');
    if ((event.error as string) === 'phrases-not-supported') {
      const isFirst = !state.arePhrasesOff;
      state.arePhrasesOff = true;
      clearPhrases(state.recognition);
      state.options?.onPhrasesRefused?.();
      if (isFirst) state.startAfterEnd = true;
      else session.isFailed = true;
      return;
    }
    if (event.error !== 'no-speech' && event.error !== 'aborted') {
      session.isFailed = true;
    }
  };

  const countFailure = () => {
    state.failures += 1;
    if (state.failures >= MAX_FAST_FAILURES) {
      if (state.options?.keepTrying !== true) {
        halt('unavailable');
        return;
      }
      setStatus('starting');
      recordSpeechEvent(
        `Listening failed ${state.failures} times; trying again in ${KEEP_TRYING_MS / 1000} s`,
      );
      if (!state.isReportingFailure) {
        state.isReportingFailure = true;
        reportFallback({
          key: LISTEN_FAILING_FALLBACK_KEY,
          feature: 'Listening',
          wanted: 'speech recognition',
          used: 'nothing, retrying',
          reason: 'speech recognition keeps failing',
          cause: {
            stage: 'speech recognition start',
            detail: `${state.failures} quick failures in a row`,
          },
        });
      }
      state.restartId = window.setTimeout(beginSession, KEEP_TRYING_MS);
      return;
    }
    state.restartId = window.setTimeout(
      beginSession,
      RESTART_DELAYS_MS[state.failures],
    );
  };

  const handleEnd = () => {
    const ended = state.session;
    state.isRunning = false;
    state.session = null;
    if (ended !== null) keepUnfinishedWords(ended);
    if (state.startAfterEnd) {
      state.startAfterEnd = false;
      beginSession();
      return;
    }
    if (
      !state.isWanted ||
      state.isSpeaking ||
      state.isHidden ||
      ended === null ||
      ended.isAborted
    ) {
      return;
    }
    const isFast =
      !ended.hadResult &&
      (ended.isFailed || Date.now() - ended.startedAt < FAST_SESSION_MS);
    if (isFast) {
      countFailure();
      return;
    }
    state.failures = 0;
    state.restartId = window.setTimeout(beginSession, RESTART_DELAYS_MS[0]);
  };

  const getRecognition = () => {
    if (state.recognition !== null) return state.recognition;
    const Recognition = getRecognitionConstructor();
    if (Recognition === null) return null;
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = MAX_ALTERNATIVES;
    recognition.onstart = () => {
      if (!state.isWanted) {
        abortSession();
        return;
      }
      if (state.isReportingFailure) {
        state.isReportingFailure = false;
        clearFallback(LISTEN_FAILING_FALLBACK_KEY);
      }
      // The carry's wait starts over once, when the browser is listening again, so a slow start never cuts the sentence.
      if (state.isCarryAwaitingStart) {
        state.isCarryAwaitingStart = false;
        armCarry();
      }
      const barge = state.barge;
      if (barge !== null) armBargeConfirm(barge, BARGE_CONFIRM_MS);
      if (state.barge === null) setStatus('listening');
    };
    recognition.onresult = handleResult;
    recognition.onerror = handleError;
    recognition.onend = handleEnd;
    state.recognition = recognition;
    return recognition;
  };

  const clearPhrases = (recognition: SpeechRecognitionLike | null) => {
    try {
      if (recognition !== null && recognition.phrases !== undefined) {
        recognition.phrases = [];
      }
    } catch {
      // Nothing to clear on a recognizer that refuses even an empty list.
    }
  };

  // The recognizer is reused across sessions, so a list set earlier stays until replaced: always set it.
  const applyPhrases = (recognition: SpeechRecognitionLike) => {
    if (state.arePhrasesOff) return clearPhrases(recognition);
    try {
      const phrases = toRecognitionPhrases(
        state.options?.phrases ?? [],
        getPhraseConstructor(),
      );
      if (phrases !== null) recognition.phrases = phrases;
    } catch {
      state.arePhrasesOff = true;
      clearPhrases(recognition);
    }
  };

  function beginSession() {
    state.restartId = 0;
    if (
      state.cloudTurn !== null ||
      !state.isWanted ||
      (state.isSpeaking && state.barge === null) ||
      state.isHidden ||
      state.isYielded
    ) {
      return;
    }
    if (state.isRunning) {
      if (state.session?.isAborted) state.startAfterEnd = true;
      return;
    }
    const recognition = getRecognition();
    if (recognition === null) return;
    recognition.lang = state.options?.lang ?? '';
    applyPhrases(recognition);
    state.session = newSession();
    state.isRunning = true;
    try {
      recognition.start();
    } catch (error) {
      console.error('Speech recognition could not start', error);
      recordSpeechEvent(
        `Speech recognition could not start: ${describeThrown(error)}`,
      );
      state.isRunning = false;
      state.session = null;
      countFailure();
    }
  }

  function yieldMicrophone() {
    if (!state.isWanted) return;
    state.isYielded = true;
    cancelCloudTurn();
    clearCarry();
    clearIdle();
    clearRestart();
    closeGate();
    clearBarge();
    abortSession();
    setStatus('starting');
    deps.setElsewhere?.(true);
  }

  function reclaimMicrophone() {
    if (!state.isWanted || state.isHidden) return;
    claim.claim();
    state.isYielded = false;
    armIdle();
    deps.setElsewhere?.(false);
    setStatus(state.isSpeaking ? 'speaking' : 'starting');
    beginSession();
  }

  const mute = (ms: number) => {
    state.deafUntil = Math.max(state.deafUntil, Date.now() + ms);
  };

  const endCloudTurnWith = (turn: CloudTurn, text: string) => {
    if (turn.isCancelled || !finishCloudTurn(turn)) return;
    const words = text.trim();
    if (words !== '') state.options?.cloud?.onHeard?.();
    // A page that went to the background (the screen locked) ends the stream: what it heard then is not acted on.
    if (
      words !== '' &&
      state.isWanted &&
      document.visibilityState !== 'hidden' &&
      Date.now() >= state.deafUntil
    ) {
      deliverFinal(turn.session, [{ text: words, confidence: null }]);
    }
    beginSession();
  };

  const fellBack = (turn: CloudTurn, handover: CloudHandover) => {
    handover.source?.stop();
    if (turn.isCancelled || !finishCloudTurn(turn)) return;
    const text = handover.fullText.trim();
    recordSpeechEvent(
      `Cloud listening gave up${text === '' ? '' : ` after ${text.split(/\s+/).length} words`}; the browser carries on`,
    );
    if (Date.now() < state.deafUntil) {
      // Heard while the app's own line could still be echoing: dropped, as the browser drops it.
    } else if (handover.isClosing) {
      if (text !== '' && state.isWanted) {
        state.options?.cloud?.onHeard?.();
        deliverFinal(turn.session, [{ text, confidence: null }]);
      }
    } else if (text !== '') {
      state.carried = text;
      state.isCarryAwaitingStart = true;
      armCarry();
    }
    beginSession();
  };

  const askTurnToEnd = (turn: CloudTurn) => {
    if (state.cloudTurn !== turn || turn.endTimerId !== 0) return;
    turn.endTimerId = window.setTimeout(() => {
      if (state.cloudTurn !== turn) return;
      recordSpeechEvent(
        'Cloud listening sent no final words; the browser carries on',
      );
      fellBack(turn, {
        source: null,
        isClosing: true,
        heardText: turn.heard,
        fullText: turn.heard,
      });
      turn.isCancelled = true;
      turn.adapter.cancel?.();
    }, CLOUD_TURN_END_MS);
    turn.adapter.stop();
  };

  const listenForTurn = () => {
    const cloud = state.options?.cloud;
    if (
      cloud == null ||
      state.cloudTurn !== null ||
      !state.isWanted ||
      state.isHidden ||
      state.isYielded ||
      state.isSpeaking ||
      state.barge !== null ||
      state.isTornDown
    ) {
      return false;
    }
    const holder = { turn: null as CloudTurn | null };
    const adapter = cloud.open((handover) => {
      if (holder.turn === null) handover.source?.stop();
      else fellBack(holder.turn, handover);
    });
    if (adapter === null) return false;
    const turn: CloudTurn = {
      isCancelled: false,
      session: newSession(),
      adapter,
      heard: '',
      endTimerId: 0,
    };
    holder.turn = turn;
    clearCarry();
    clearRestart();
    abortSession();
    state.cloudTurn = turn;
    deps.setCloudTurn?.(true);
    setStatus('listening');
    recordSpeechEvent(`Listening for this turn with ${adapter.id}`);
    adapter
      .start({
        preRoll: null,
        onSpeechStart: () => undefined,
        onPartial: (text) => {
          if (state.cloudTurn !== turn || Date.now() < state.deafUntil) return;
          turn.heard = text.trim();
          if (text.trim() !== '') state.options?.onInterimTranscript?.(text);
        },
        onEndOfTurn: () => askTurnToEnd(turn),
        onFinal: (text) => endCloudTurnWith(turn, text),
        onError: (code) => {
          if (finishCloudTurn(turn)) halt(code);
        },
      })
      .catch((error: unknown) => {
        console.error('Cloud listening did not start', error);
        recordSpeechEvent(
          `Cloud listening did not start: ${describeThrown(error)}`,
        );
        if (!finishCloudTurn(turn)) return;
        cloud.onStartFailed?.(error);
        beginSession();
      });
    return true;
  };

  return {
    setOptions: (options: ListenerOptions) => {
      state.options = options;
    },
    /** `isFromTap: false` for a start no tap caused (a wake listener): readying the browser's voice is only for a tap. */
    start: ({ isFromTap = true }: { isFromTap?: boolean } = {}) => {
      if (state.isWanted || getRecognitionConstructor() === null) return;
      // Starting would only flash on and off: the screen shows the way to allow the microphone instead.
      if (needsMicrophoneAsk(peekMicrophonePermission())) {
        recordSpeechEvent(
          'Not started: the microphone has to be allowed first',
        );
        halt('denied');
        return;
      }
      setError(null);
      state.isWanted = true;
      state.failures = 0;
      state.isHidden = document.visibilityState === 'hidden';
      state.isYielded = false;
      deps.setElsewhere?.(false);
      claim.claim();
      unlockAudio();
      if (isFromTap && state.canSpeak) primeSpeech();
      setStatus('starting');
      armIdle();
      beginSession();
    },
    stop: () => {
      state.isWanted = false;
      cancelCloudTurn();
      clearCarry();
      clearIdle();
      abortSession();
      stopReading();
      leaveMicrophone();
      setStatus('off');
    },
    say: (text: string) => {
      if (text.trim() === '' || !state.canSpeak || state.isTornDown) return;
      stopReading();
      cancelCloudTurn();
      clearCarry();
      const token = state.speechToken;
      state.isSpeaking = true;
      abortSession();
      const handlers: SpeakHandlers = {
        onNoStart: () => {
          state.noStarts += 1;
          if (state.noStarts >= MAX_NO_STARTS) state.canSpeak = false;
        },
        onStart: () => {
          state.noStarts = 0;
          if (token !== state.speechToken) return;
          state.lineText = text;
          if (state.isWanted) setStatus('speaking');
          openBargeGate();
        },
        onEnd: () => {
          if (token !== state.speechToken) return;
          state.stopReading = null;
          state.isSpeaking = false;
          state.lineText = null;
          closeGate();
          clearBarge();
          if (!state.isWanted) return;
          setStatus(
            state.isHidden || state.isYielded ? 'starting' : 'listening',
          );
          beginSession();
        },
      };
      const speakLine = state.options?.speak;
      // A custom voice may take seconds to give a sound, and the recognizer is already closed: the status says so.
      if (speakLine && state.isWanted) setStatus('speaking');
      if (speakLine) {
        state.stopReading = speakLine(text, handlers);
        return;
      }
      const read = () =>
        readAloud(text, {
          lang: state.options?.speechLang ?? '',
          isNatural: state.options?.isNaturalVoice === true,
          onVoice: (voice) => state.options?.onVoice?.(voice, text),
          startTimeoutMs: SPEECH_START_TIMEOUT_MS,
          ...handlers,
        });
      const settleMs = getMicrophoneSettleMs();
      if (settleMs === 0) {
        state.stopReading = read();
        return;
      }
      if (state.isWanted) setStatus('speaking');
      const settle = { stop: null as (() => void) | null };
      const timeoutId = window.setTimeout(() => {
        if (token === state.speechToken) settle.stop = read();
      }, settleMs);
      state.stopReading = () => {
        window.clearTimeout(timeoutId);
        settle.stop?.();
      };
    },
    mute,
    cue: (kind: ListeningCue) => {
      const lasts = playListeningSound(kind);
      if (lasts > 0) mute(lasts + CUE_DEAF_EXTRA_MS);
    },
    quiet: () => {
      if (state.stopReading === null && !state.isSpeaking) return;
      stopReading();
      beginSession();
    },
    suspend: () => {
      if (!state.isWanted || state.isHidden) return;
      state.isHidden = true;
      cancelCloudTurn();
      clearCarry();
      abortSession();
      stopReading();
      leaveMicrophone();
      setStatus('starting');
    },
    resume: () => {
      if (!state.isWanted) return;
      const wasHidden = state.isHidden;
      const wasYielded = state.isYielded;
      const isWaiting =
        state.options?.keepTrying === true &&
        state.failures >= MAX_FAST_FAILURES &&
        state.restartId !== 0;
      claim.claim();
      state.isHidden = false;
      state.isYielded = false;
      deps.setElsewhere?.(false);
      if (!wasHidden && !wasYielded && !isWaiting) return;
      clearRestart();
      beginSession();
    },
    /** Hears the next turn with `cloud` in place of the browser, which goes back to listening once the turn is heard; false when it stays with the browser. */
    listenForTurn,
    /** Ends a turn being heard in the cloud now, handing on what it heard. */
    endTurn: () => {
      if (state.cloudTurn !== null) askTurnToEnd(state.cloudTurn);
    },
    /** Words a cloud turn heard before it dropped are waiting for the browser's next words or their own deadline. */
    isCarrying: () => state.carried !== '',
    mount: () => {
      state.isTornDown = false;
    },
    teardown: () => {
      state.isTornDown = true;
      state.isWanted = false;
      cancelCloudTurn();
      clearCarry();
      clearRestart();
      clearIdle();
      stopReading();
      leaveMicrophone();
      claim.close();
      const recognition = state.recognition;
      state.recognition = null;
      state.session = null;
      state.isRunning = false;
      state.startAfterEnd = false;
      if (recognition === null) return;
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
    },
  };
};

/** Whether this page can listen: the browser has speech recognition and the page is secure (https or localhost). */
export function canUseSpeechCommands() {
  return getRecognitionConstructor() !== null;
}

/**
 * Voice for any app: listens for spoken phrases with the browser's speech recognition while the person has it on,
 * and only after `start`, which comes from a tap and readies the browser's voice and sound (an app may call it without
 * one only when the person's earlier choice and a granted microphone permission say so). It restarts after the browser
 * ends a session, backing off and giving up after repeated failures, pauses while `say` reads something aloud (so it
 * never hears itself; `quiet` cuts a reading short; a voice that never starts is given up for the session) and while the
 * page is hidden, and stops for good on a refused or missing microphone or after `idleStopMs` with nothing used (`onHalt`
 * says so). Phrase matching is the caller's. Secure pages only.
 *
 * Opt-in `bargeIn` lets the person talk over a line, `keepTrying` retries failed starts, `cloud` with `listenForTurn`
 * hears one turn in the cloud (the device carrying on mid-sentence if it gives up), and one tab listens at a time.
 *
 * The shared pieces around it live in `@/lib/speech`: `listeningMode` (the closed / waiting for a phrase / command
 * window / kept open machine and its clocks), `speechText` (`readWakePhrase`: a wake phrase at the start of what was
 * heard), `cue` here (a rising chime when listening starts, a lower one when it ends, ignored by the recognizer) and
 * `isNaturalVoice` with `@/hooks/useNaturalVoice` (an opt-in neural voice on the device, read through `readAloud`).
 */
export function useSpeechCommands({
  lang,
  speechLang,
  onFinalTranscript,
  onInterimTranscript,
  idleStopMs,
  onHalt,
  isNaturalVoice,
  onVoice,
  speak,
  bargeIn,
  keepTrying,
  cloud,
}: ListenerOptions) {
  const [isSupported] = useState(canUseSpeechCommands);
  const [status, setStatus] = useState<SpeechCommandsStatus>('off');
  const [error, setError] = useState<SpeechCommandsError | null>(null);
  const [isElsewhere, setElsewhere] = useState(false);
  const [isCloudTurn, setCloudTurn] = useState(false);
  const [listener] = useState(() =>
    createSpeechListener(setStatus, setError, {
      channel: openMicChannel,
      setElsewhere,
      setCloudTurn,
    }),
  );

  useEffect(() => {
    listener.setOptions({
      lang,
      speechLang,
      onFinalTranscript,
      onInterimTranscript,
      idleStopMs,
      onHalt,
      isNaturalVoice,
      onVoice,
      speak,
      bargeIn,
      keepTrying,
      cloud,
    });
  });

  useEffect(() => {
    if (isSupported) unlockAudioOnNextTap();
  }, [isSupported]);

  useEffect(() => {
    listener.mount();
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') listener.suspend();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      listener.teardown();
    };
  }, [listener]);

  useOnTabReturn(listener.resume);

  return {
    isSupported,
    status,
    isOn: status !== 'off',
    error,
    isElsewhere,
    /** A turn is being heard in the cloud right now. */
    isCloudTurn,
    listenForTurn: listener.listenForTurn,
    endTurn: listener.endTurn,
    isCarrying: listener.isCarrying,
    start: () => listener.start(),
    stop: listener.stop,
    say: listener.say,
    quiet: listener.quiet,
    cue: listener.cue,
  };
}

export default useSpeechCommands;
