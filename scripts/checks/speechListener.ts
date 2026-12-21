import { MICROPHONE_SETTLE_MS } from '../../src/lib/speech/audioContext.ts';
import assert from 'node:assert/strict';

import {
  readFallbacks,
  resetFallbacks,
} from '../../src/lib/fallbacks/fallbacks.ts';
import { createMicClaim } from '../../src/lib/speech/micClaim.ts';
import type {
  CloudHandover,
  SttAdapter,
} from '../../src/lib/speech/voice/types.ts';
import { readSpeechEvents } from '../../src/lib/speech/speechDiagnostics.ts';
import {
  createSpeechListener,
  type SpeakHandlers,
  type SpeechCommandsError,
  type SpeechCommandsStatus,
} from '../../src/hooks/useSpeechCommands.ts';

interface Task {
  id: number;
  at: number;
  run: () => void;
}

const clock = { now: 0, nextId: 1, tasks: [] as Task[] };
const setTimeoutFake = (run: () => void, ms = 0) => {
  const id = clock.nextId;
  clock.nextId += 1;
  clock.tasks = [...clock.tasks, { id, at: clock.now + ms, run }];
  return id;
};
const clearTimeoutFake = (id: number) => {
  clock.tasks = clock.tasks.filter((task) => task.id !== id);
};
const advance = (ms: number) => {
  const end = clock.now + ms;
  const runNext = (): void => {
    const due = clock.tasks
      .filter((task) => task.at <= end)
      .sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!due) {
      clock.now = end;
      return;
    }
    clock.tasks = clock.tasks.filter((task) => task !== due);
    clock.now = due.at;
    due.run();
    runNext();
  };
  runNext();
};

const env = {
  log: [] as string[],
  startError: null as string | null,
  speech: 'normal' as 'normal' | 'silent' | 'never-ends',
  current: null as FakeRecognition | null,
  refusesPhrases: 'never' as 'never' | 'when-set' | 'always',
  phrasesAtStart: [] as number[],
};
const record = (entry: string) => {
  env.log = [...env.log, `${clock.now}:${entry}`];
};

class FakeRecognition {
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onresult: ((event: unknown) => void) | null = null;
  isRunning = false;
  results: unknown[] = [];
  phrases: unknown[] = [];

  constructor() {
    record('new');
  }

  start() {
    if (this.isRunning) {
      record('start-throws');
      throw new Error('InvalidStateError');
    }
    this.isRunning = true;
    this.results = [];
    env.current = this;
    record('start');
    env.phrasesAtStart = [...env.phrasesAtStart, this.phrases.length];
    const isRefused =
      env.refusesPhrases === 'always' ||
      (env.refusesPhrases === 'when-set' && this.phrases.length > 0);
    const error = isRefused ? 'phrases-not-supported' : env.startError;
    setTimeoutFake(() => {
      if (!this.isRunning) return;
      if (error !== null) {
        this.onerror?.({ error });
        this.end();
        return;
      }
      record('onstart');
      this.onstart?.();
    }, 20);
  }

  abort() {
    record('abort');
    setTimeoutFake(() => {
      if (!this.isRunning) return;
      this.onerror?.({ error: 'aborted' });
      this.end();
    }, 10);
  }

  end() {
    if (!this.isRunning) return;
    this.isRunning = false;
    record('end');
    this.onend?.();
  }
}

const hear = (...alternatives: string[]) => {
  const recognition = env.current;
  if (recognition === null || !recognition.isRunning) return false;
  const result = Object.assign(
    alternatives.map((transcript) => ({ transcript, confidence: 0.9 })),
    { isFinal: true },
  );
  recognition.results = [...recognition.results, result];
  recognition.onresult?.({
    resultIndex: recognition.results.length - 1,
    results: recognition.results,
  });
  return true;
};

const hearSoFar = (transcript: string) => {
  const recognition = env.current;
  if (recognition === null || !recognition.isRunning) return false;
  const result = Object.assign([{ transcript, confidence: 0.5 }], {
    isFinal: false,
  });
  recognition.results = [...recognition.results, result];
  recognition.onresult?.({
    resultIndex: recognition.results.length - 1,
    results: recognition.results,
  });
  recognition.results = recognition.results.slice(0, -1);
  return true;
};

interface FakeUtterance {
  text: string;
  volume: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

const synth = {
  current: null as FakeUtterance | null,
  getVoices: () => [],
  speak(utterance: FakeUtterance) {
    record(
      `speak:${utterance.text.trim() === '' ? '(silent)' : utterance.text}`,
    );
    this.current = utterance;
    if (env.speech === 'silent') return;
    setTimeoutFake(() => utterance.onstart?.(), 10);
    if (env.speech === 'never-ends') return;
    setTimeoutFake(() => {
      if (this.current !== utterance) return;
      this.current = null;
      record('spoken');
      utterance.onend?.();
    }, 300);
  },
  speaking: false,
  pending: false,
  resume() {},
  cancel() {
    const utterance = this.current;
    this.current = null;
    if (utterance !== null) record('speech-cancel');
    utterance?.onerror?.();
  },
};

Object.assign(globalThis, {
  window: {
    isSecureContext: true,
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    webkitSpeechRecognition: FakeRecognition,
    SpeechRecognitionPhrase: class {
      constructor(
        public phrase: string,
        public boost: number,
      ) {}
    },
    speechSynthesis: synth,
  },
  document: { visibilityState: 'visible' },
  SpeechSynthesisUtterance: class {
    text: string;
    lang = '';
    voice = null;
    volume = 1;
    onstart = null;
    onend = null;
    onerror = null;
    constructor(text: string) {
      this.text = text;
    }
  },
});
Date.now = () => clock.now;

const IDLE_MS = 900_000;

const setUp = (
  used: (alternatives: string[]) => boolean = () => true,
  deps: Parameters<typeof createSpeechListener>[2] = {},
) => {
  clock.now = 0;
  clock.tasks = [];
  env.log = [];
  env.startError = null;
  env.speech = 'normal';
  env.current = null;
  env.refusesPhrases = 'never';
  env.phrasesAtStart = [];
  const seen = {
    status: 'off' as SpeechCommandsStatus,
    error: null as SpeechCommandsError | null,
    heard: [] as string[][],
    halts: [] as SpeechCommandsError[],
  };
  const listener = createSpeechListener(
    (status) => {
      seen.status = status;
    },
    (error) => {
      seen.error = error;
    },
    deps,
  );
  listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    onHalt: (error) => {
      seen.halts = [...seen.halts, error];
    },
    onFinalTranscript: (alternatives) => {
      seen.heard = [...seen.heard, alternatives];
      return used(alternatives);
    },
  });
  return { listener, seen };
};
const entries = (name: string) =>
  env.log
    .filter((entry) => entry.endsWith(`:${name}`))
    .map((entry) => Number(entry.split(':')[0]));

{
  const { listener, seen } = setUp();
  listener.start();
  assert.equal(
    seen.status,
    'starting',
    'a start from a tap says it is starting',
  );
  advance(20);
  assert.deepEqual(
    [seen.status, env.log],
    ['listening', ['0:speak:(silent)', '0:new', '0:start', '20:onstart']],
    'the tap readies the voice with a silent reading, makes one recognizer and listens once it starts',
  );
  advance(5000);
  env.current?.end();
  advance(249);
  assert.deepEqual(
    entries('start'),
    [0],
    'a session that ran its course is not restarted at once',
  );
  advance(1);
  assert.deepEqual(
    entries('start'),
    [0, 5270],
    'a session that ran its course restarts 250 ms after it ends',
  );
}

{
  const { listener, seen } = setUp();
  env.startError = 'network';
  listener.start();
  advance(20_000);
  const starts = entries('start');
  assert.deepEqual(
    starts.slice(1).map((at, index) => at - starts[index] - 20),
    [500, 1000, 2000, 4000],
    'quick failures back off 500 ms, 1, 2 and 4 s between tries',
  );
  assert.deepEqual(
    [starts.length, seen.status, seen.error],
    [5, 'off', 'unavailable'],
    'the fifth quick failure stops it with a reason, and it never tries again on its own',
  );
}

{
  const { listener, seen } = setUp();
  listener.start();
  advance(30);
  listener.stop();
  listener.start();
  assert.deepEqual(
    entries('start-throws'),
    [],
    'a start right after a stop waits for the old session to end instead of throwing',
  );
  advance(30);
  assert.deepEqual(
    [entries('start'), seen.status],
    [[0, 40], 'listening'],
    'and starts again as soon as the old session has ended',
  );
}

(
  [
    ['not-allowed', 'denied'],
    ['service-not-allowed', 'service'],
    ['audio-capture', 'no-microphone'],
    ['language-not-supported', 'language'],
  ] as const
).forEach(([browserError, reason]) => {
  const { listener, seen } = setUp();
  env.startError = browserError;
  listener.start();
  advance(20_000);
  assert.deepEqual(
    [entries('start').length, seen.status, seen.error, seen.halts],
    [1, 'off', reason, [reason]],
    `"${browserError}" stops at once as "${reason}", tells the caller why once, and is never retried`,
  );
});

{
  const { listener, seen } = setUp();
  listener.start();
  advance(30);
  listener.say('Garlic, 6.');
  advance(10);
  assert.equal(seen.status, 'speaking', 'listening stops while it reads aloud');
  assert.equal(hear('next'), false, 'nothing is heard while it reads aloud');
  advance(MICROPHONE_SETTLE_MS);
  advance(290);
  advance(40);
  assert.deepEqual(
    [seen.status, entries('start').length],
    ['listening', 2],
    'listening starts again once the reading has ended',
  );
}

{
  const { listener, seen } = setUp();
  const said: string[] = [];
  const line = { stops: 0, handlers: null as SpeakHandlers | null };
  listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    onFinalTranscript: () => true,
    speak: (text, handlers) => {
      said.push(text);
      line.handlers = handlers;
      return () => {
        line.stops += 1;
      };
    },
  });
  listener.start();
  advance(30);
  listener.say('Garlic, 6.');
  advance(5000);
  assert.deepEqual(
    [said, env.log.filter((entry) => entry.includes('speak:')).length],
    [['Garlic, 6.'], 1],
    'a custom speaker says the line in place of the browser voice (only start()’s silent priming reaches it)',
  );
  assert.equal(
    seen.status,
    'speaking',
    'the status says so while a custom speaker is still getting its sound, since the recognizer is already closed',
  );
  line.handlers?.onStart();
  assert.equal(seen.status, 'speaking', 'the speaker starting ends listening');
  assert.equal(hear('next'), false, 'nothing is heard while it speaks');
  line.handlers?.onEnd();
  advance(40);
  assert.deepEqual(
    [seen.status, entries('start').length],
    ['listening', 2],
    'listening starts again when the speaker ends the line',
  );
  listener.say('Peppers.');
  line.handlers?.onStart();
  listener.quiet();
  line.handlers?.onEnd();
  advance(40);
  assert.deepEqual(
    [line.stops, seen.status],
    [1, 'listening'],
    'quieting a line stops the speaker, and its late end changes nothing',
  );
  listener.say('Basil.');
  listener.stop();
  assert.deepEqual(
    [line.stops, seen.status],
    [2, 'off'],
    'stopping the mic stops the speaker too',
  );
  listener.say('One.');
  line.handlers?.onNoStart();
  listener.say('Two.');
  line.handlers?.onNoStart();
  listener.say('Three.');
  assert.equal(
    said.filter((text) => text === 'Three.').length,
    0,
    'a custom speaker that never starts twice in a row is given up on like the browser voice',
  );
  listener.teardown();
}

{
  const { listener, seen } = setUp();
  listener.start();
  advance(30);
  env.speech = 'never-ends';
  listener.say('Short.');
  advance(MICROPHONE_SETTLE_MS + 4000 + 'Short.'.length * 90 - 1);
  assert.equal(
    seen.status,
    'speaking',
    'a reading that started is given time for its length',
  );
  advance(1);
  advance(40);
  assert.equal(
    seen.status,
    'listening',
    'a reading whose end never comes is ended by the guard for its length',
  );
}

{
  const { listener, seen } = setUp();
  listener.start();
  advance(30);
  env.speech = 'silent';
  listener.say('Garlic, 6.');
  advance(MICROPHONE_SETTLE_MS + 1500);
  advance(40);
  assert.deepEqual(
    [
      env.log.filter((entry) => entry.includes('speak:')).length,
      entries('start').length,
    ],
    [2, 1],
    'a reading that never starts is tried once more, with the mic still off',
  );
  advance(1620);
  advance(40);
  assert.deepEqual(
    [seen.status, entries('start').length],
    ['listening', 2],
    'when the second try is silent too it is given up and listening comes back',
  );
  env.log = [];
  listener.say('Soy sauce, a quarter cup.');
  advance(MICROPHONE_SETTLE_MS);
  assert.equal(
    env.log.filter((entry) => entry.includes('speak:')).length,
    1,
    'one silent reading does not turn the voice off for the session',
  );
  advance(3200);
  advance(40);
  env.log = [];
  listener.say('Peppers.');
  advance(MICROPHONE_SETTLE_MS);
  assert.deepEqual(
    env.log.filter((entry) => entry.includes('speak:')),
    [],
    'after two silent readings in a row nothing more is read for the session',
  );
}

{
  const { listener, seen } = setUp(
    (alternatives) => alternatives[0] === 'next',
  );
  listener.start();
  advance(30);
  advance(IDLE_MS - 31);
  hear('next');
  advance(IDLE_MS - 1);
  assert.equal(
    seen.status,
    'listening',
    'a used phrase starts the fifteen minutes again',
  );
  hear('the next batch');
  advance(1);
  assert.deepEqual(
    [seen.status, seen.error],
    ['off', 'idle'],
    'a phrase that was not used does not, so listening stops fifteen minutes after the last command',
  );
  advance(20_000);
  assert.equal(
    entries('start').length,
    1,
    'an idle stop never starts again on its own',
  );
  assert.deepEqual(
    seen.halts,
    ['idle'],
    'the caller is told about the idle stop',
  );
}

{
  const { listener, seen } = setUp();
  listener.start();
  advance(30);
  listener.stop();
  advance(100);
  listener.start();
  advance(30);
  listener.teardown();
  assert.deepEqual(
    seen.halts,
    [],
    'a stop the caller asked for, and a teardown, are not reported as the listener stopping by itself',
  );
}

{
  const { listener, seen } = setUp();
  listener.start();
  advance(30);
  listener.suspend();
  advance(20);
  assert.equal(seen.status, 'starting', 'a hidden page stops listening');
  advance(60_000);
  assert.equal(
    entries('start').length,
    1,
    'and nothing restarts while it is hidden',
  );
  listener.resume();
  advance(20);
  assert.deepEqual(
    [seen.status, entries('start').length],
    ['listening', 2],
    'coming back starts it again',
  );
  listener.teardown();
  advance(20_000);
  assert.deepEqual(
    [entries('start').length, clock.tasks.length],
    [2, 0],
    'tearing down leaves no restart or idle timer behind',
  );
}

{
  const { listener, seen } = setUp();
  listener.start();
  advance(30);
  listener.mute(500);
  hear('next');
  assert.deepEqual(
    seen.heard,
    [],
    'what the recognizer returns while a cue sounds is dropped',
  );
  advance(500);
  hear('next');
  assert.deepEqual(
    seen.heard,
    [['next']],
    'and it is heard again once the cue and its tail are over',
  );
  listener.mute(1000);
  listener.mute(200);
  advance(300);
  hear('back');
  assert.equal(
    seen.heard.length,
    1,
    'a shorter mute never cuts a longer one short',
  );
  listener.teardown();
}

{
  const { listener } = setUp();
  listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    phrases: ['Anya', 'Bram'],
    onFinalTranscript: () => true,
  });
  listener.start();
  advance(30);
  env.current?.end();
  advance(3000);
  assert.deepEqual(
    env.phrasesAtStart,
    [2, 2],
    'a restarted session keeps the hints the person asked for',
  );
  listener.stop();
  listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    phrases: null,
    onFinalTranscript: () => true,
  });
  listener.start();
  advance(30);
  assert.deepEqual(
    env.phrasesAtStart,
    [2, 2, 0],
    'the cached recognizer drops its hints when the next listen has none',
  );
  listener.teardown();
}

{
  const { listener, seen } = setUp();
  env.refusesPhrases = 'when-set';
  const refusals: number[] = [];
  listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    phrases: ['Anya'],
    onPhrasesRefused: () => refusals.push(clock.now),
    onFinalTranscript: () => true,
  });
  listener.start();
  advance(60_000);
  assert.deepEqual(
    [env.phrasesAtStart, refusals.length, seen.status],
    [[1, 0], 1, 'listening'],
    'a browser that refuses hints is retried once without them and then listens',
  );
  listener.teardown();
}

{
  const { listener, seen } = setUp();
  env.refusesPhrases = 'always';
  listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    phrases: ['Anya'],
    onHalt: (error) => {
      seen.halts = [...seen.halts, error];
    },
    onFinalTranscript: () => true,
  });
  listener.start();
  advance(120_000);
  assert.deepEqual(
    [env.phrasesAtStart.length <= 8, seen.halts, env.phrasesAtStart[1]],
    [true, ['unavailable'], 0],
    'a refusal that keeps coming counts as a failed start and stops instead of looping',
  );
  listener.teardown();
}

const fakeBargeGate = () => {
  const gate = {
    opened: 0,
    closed: 0,
    stops: 0,
    ducks: [] as boolean[],
    onSpeech: null as ((source: never) => void) | null,
  };
  const openGate = ((options: { onSpeech: (source: never) => void }) => {
    gate.opened += 1;
    gate.onSpeech = options.onSpeech;
    return {
      close: () => {
        gate.closed += 1;
        gate.onSpeech = null;
      },
    };
  }) as unknown as NonNullable<
    NonNullable<Parameters<typeof createSpeechListener>[2]>['openGate']
  >;
  const trigger = () => {
    const onSpeech = gate.onSpeech;
    gate.onSpeech = null;
    onSpeech?.({
      preRoll: [],
      subscribe: () => {},
      stop: () => {
        gate.stops += 1;
      },
    } as never);
  };
  return {
    gate,
    trigger,
    deps: {
      openGate,
      setDucked: (isDucked: boolean) => {
        gate.ducks = [...gate.ducks, isDucked];
      },
    },
  };
};

const setUpBarge = () => {
  const fake = fakeBargeGate();
  const { listener, seen } = setUp(() => true, fake.deps);
  const line = {
    stops: 0,
    handlers: null as SpeakHandlers | null,
    events: [] as string[],
    bargeIns: 0,
    interim: [] as string[],
  };
  listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    onFinalTranscript: (alternatives) => {
      seen.heard = [...seen.heard, alternatives];
      return true;
    },
    onInterimTranscript: (text) => {
      line.interim = [...line.interim, text];
    },
    speak: (_text, handlers) => {
      line.handlers = handlers;
      return () => {
        line.stops += 1;
      };
    },
    bargeIn: {
      onBargeIn: () => {
        line.bargeIns += 1;
      },
      onEvent: (event) => {
        line.events = [...line.events, event];
      },
    },
  });
  listener.start();
  advance(30);
  listener.say('Add two cloves of garlic.');
  advance(20);
  line.handlers?.onStart();
  return { ...fake, listener, seen, line };
};

{
  const { listener, gate, trigger, seen, line } = setUpBarge();
  assert.deepEqual(
    [gate.opened, env.current?.isRunning, seen.status],
    [1, false, 'speaking'],
    'a gate listens over a sounding line while the recognizer is closed',
  );
  trigger();
  advance(20);
  assert.deepEqual(
    [gate.stops, gate.ducks, env.current?.isRunning, line.events],
    [1, [true], true, ['gate']],
    'the person talking over the line turns it down and starts a listen',
  );
  hear('add two cloves of garlic');
  assert.deepEqual(
    [seen.heard, line.interim, line.stops],
    [[], [], 0],
    'an echo of the line’s own words is passed on to no one and does not cut it',
  );
  advance(2479);
  assert.equal(
    env.current?.isRunning,
    true,
    'the wait is 2.5 seconds from the recognizer starting',
  );
  advance(21);
  advance(20);
  assert.deepEqual(
    [env.current?.isRunning, gate.ducks, line.events, line.stops],
    [false, [true, false], ['gate', 'unconfirmed'], 0],
    'with nothing the person said, the listen is dropped, the line turned back up and left sounding',
  );
  advance(5979);
  assert.equal(gate.opened, 1, 'the gate stays shut for six seconds');
  advance(30);
  assert.equal(gate.opened, 2, 'and opens again for the same line');
  listener.teardown();
}

{
  const { listener, trigger, seen, line, gate } = setUpBarge();
  trigger();
  advance(20);
  hear('wait stop that');
  assert.deepEqual(
    [line.stops, line.bargeIns, gate.ducks, line.events, seen.heard],
    [1, 1, [true, false], ['gate', 'confirmed'], [['wait stop that']]],
    'two words not in the line cut it, are announced, and reach the caller as an ordinary result',
  );
  assert.equal(seen.status, 'listening', 'and listening carries on');
  line.handlers?.onEnd();
  advance(300);
  assert.equal(
    entries('start').length,
    2,
    'the cut line’s late end starts nothing more',
  );
  listener.teardown();
}

{
  const { listener, trigger, seen, line, gate } = setUpBarge();
  trigger();
  advance(20);
  const starts = entries('start').length;
  line.handlers?.onEnd();
  advance(3000);
  assert.deepEqual(
    [entries('start').length, entries('abort').length, gate.ducks],
    [starts, 1, [true, false]],
    'a line that ends while the listen is pending leaves that listen running, not restarted',
  );
  hear('next step');
  assert.deepEqual(
    [seen.heard, line.events],
    [[['next step']], ['gate']],
    'and what it hears is ordinary',
  );
  listener.teardown();
}

{
  const { listener, line, gate } = setUpBarge();
  listener.quiet();
  assert.equal(
    [gate.closed, line.stops].join(),
    '1,1',
    'cutting a line closes its gate',
  );
  listener.say('Next line.');
  advance(5);
  assert.equal(gate.opened, 1, 'a gate opens only once the line sounds');
  listener.teardown();
}

{
  resetFallbacks();
  const { listener, seen } = setUp();
  listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    keepTrying: true,
    onHalt: (error) => {
      seen.halts = [...seen.halts, error];
    },
    onFinalTranscript: () => true,
  });
  env.startError = 'network';
  listener.start();
  advance(20_000);
  const starts = entries('start');
  assert.deepEqual(
    [starts.length, seen.halts, seen.status],
    [5, [], 'starting'],
    'with keepTrying the fifth quick failure does not stop it',
  );
  assert.ok(
    readSpeechEvents().some((line) =>
      line.includes('Listening failed 5 times'),
    ),
    'and each retry is recorded',
  );
  assert.equal(
    readFallbacks().filter((entry) => entry.recoveredAt === null).length,
    1,
    'and reported once as a fallback',
  );
  advance(15_020);
  assert.equal(
    entries('start').length,
    6,
    'it tries again fifteen seconds later',
  );
  advance(10);
  listener.resume();
  advance(10);
  assert.equal(
    entries('start').length,
    7,
    'coming back to the tab tries at once',
  );
  env.startError = null;
  advance(15_100);
  assert.deepEqual(
    [seen.status, seen.halts],
    ['listening', []],
    'and a start that works listens again',
  );
  assert.equal(
    readFallbacks().filter((entry) => entry.recoveredAt === null).length,
    0,
    'which clears the report',
  );
  listener.teardown();
}

{
  const bus: { channels: FakeChannel[] } = { channels: [] };
  class FakeChannel {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    posted: unknown[] = [];
    constructor() {
      bus.channels = [...bus.channels, this];
    }
    postMessage(message: unknown) {
      this.posted = [...this.posted, message];
      bus.channels
        .filter((other) => other !== this)
        .forEach((other) => other.onmessage?.({ data: message }));
    }
    close() {
      bus.channels = bus.channels.filter((other) => other !== this);
    }
  }
  const make = () => {
    const events = [] as string[];
    const claim = createMicClaim(
      {
        onYield: () => events.push('yield'),
        onReclaim: () => events.push('reclaim'),
      },
      () => new FakeChannel(),
    );
    return { claim, events };
  };
  clock.now = 1000;
  const a = make();
  const b = make();
  a.claim.claim();
  clock.now = 2000;
  b.claim.claim();
  assert.deepEqual(
    [a.events, b.events],
    [['yield'], []],
    'a newer claim makes the older holder yield',
  );
  clock.now = 1500;
  a.claim.claim();
  assert.deepEqual(
    [a.events, b.events],
    [['yield'], []],
    'a claim older than the holder’s own is ignored',
  );
  clock.now = 3000;
  a.claim.claim();
  assert.deepEqual(
    [a.events, b.events],
    [['yield'], ['yield']],
    'the tab that claimed last holds it and the other yields in turn',
  );
  a.claim.release();
  assert.deepEqual(
    [a.events, b.events],
    [['yield'], ['yield', 'reclaim']],
    'a release lets the yielding tab take it back',
  );
  b.claim.close();
  a.claim.close();

  const none = createMicClaim(
    { onYield: () => {}, onReclaim: () => {} },
    () => null,
  );
  none.claim();
  none.release();
  none.close();

  const elsewhere = { first: false, second: false };
  const first = setUp(() => true, {
    channel: () => new FakeChannel(),
    setElsewhere: (isElsewhere) => {
      elsewhere.first = isElsewhere;
    },
  });
  clock.now = 10_000;
  first.listener.start();
  advance(30);
  const running = env.current;
  const secondSeen = { status: 'off' as SpeechCommandsStatus };
  const secondListener = createSpeechListener(
    (status) => {
      secondSeen.status = status;
    },
    () => {},
    {
      channel: () => new FakeChannel(),
      setElsewhere: (isElsewhere) => {
        elsewhere.second = isElsewhere;
      },
    },
  );
  secondListener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    onFinalTranscript: () => true,
  });
  clock.now = 10_100;
  secondListener.start();
  advance(30);
  assert.deepEqual(
    [running?.isRunning, elsewhere, first.seen.status, secondSeen.status],
    [false, { first: true, second: false }, 'starting', 'listening'],
    'a second tab starting listening makes the first one stand aside',
  );
  advance(60_000);
  assert.equal(entries('start').length, 2, 'and the first does not fight back');
  advance(IDLE_MS);
  assert.deepEqual(
    [first.seen.halts, first.seen.status],
    [[], 'starting'],
    'a tab standing aside does not idle out',
  );
  secondListener.stop();
  advance(30);
  assert.deepEqual(
    [elsewhere.first, first.seen.status],
    [false, 'listening'],
    'when the other tab stops, the first listens again',
  );
  first.listener.teardown();
  secondListener.teardown();
}

{
  const { listener, seen } = setUp();
  listener.start();
  advance(20);
  hearSoFar('how much butter do');
  hearSoFar('how much butter do I need for');
  env.current?.end();
  assert.deepEqual(
    seen.heard,
    [['how much butter do I need for']],
    'words still being heard when the recognizer ends on its own are passed on, not dropped',
  );
  advance(300);
  hearSoFar('next');
  hear('next step');
  env.current?.end();
  assert.deepEqual(
    seen.heard.slice(1),
    [['next step']],
    'words that were finished are not passed on a second time when it ends',
  );
  hearSoFar('turn it');
  listener.stop();
  advance(30);
  assert.equal(
    seen.heard.length,
    2,
    'a stop the app asked for drops the unfinished words',
  );
  listener.teardown();
}

const makeCloud = (
  options: {
    isOpen?: boolean;
    hasCancel?: boolean;
    isStopSilent?: boolean;
  } = {},
) => {
  const cloud = {
    opened: 0,
    heard: 0,
    stops: 0,
    cancels: 0,
    starts: null as Parameters<SttAdapter['start']>[0] | null,
    fellBack: null as ((handover: CloudHandover) => void) | null,
    source: {
      open: (fellBack: (handover: CloudHandover) => void) => {
        cloud.opened += 1;
        if (options.isOpen === false) return null;
        cloud.fellBack = fellBack;
        const adapter: SttAdapter = {
          id: 'fake-cloud',
          route: 'cloud',
          canStream: true,
          start: async (start) => {
            cloud.starts = start;
          },
          stop: () => {
            cloud.stops += 1;
            if (options.isStopSilent !== true)
              cloud.starts?.onFinal(cloud.said);
          },
          ...(options.hasCancel === false
            ? {}
            : {
                cancel: () => {
                  cloud.cancels += 1;
                  cloud.starts?.onFinal('');
                },
              }),
        };
        return adapter;
      },
      onHeard: () => {
        cloud.heard += 1;
      },
    },
    said: '',
  };
  return cloud;
};

const setUpCloud = (cloud: ReturnType<typeof makeCloud>) => {
  const turns = { live: [] as boolean[] };
  const made = setUp(() => true, {
    setCloudTurn: (isLive) => {
      turns.live = [...turns.live, isLive];
    },
  });
  const interim: string[] = [];
  made.listener.setOptions({
    lang: 'en-US',
    speechLang: 'en-US',
    idleStopMs: IDLE_MS,
    onHalt: (error) => {
      made.seen.halts = [...made.seen.halts, error];
    },
    onFinalTranscript: (alternatives) => {
      made.seen.heard = [...made.seen.heard, alternatives];
      return true;
    },
    onInterimTranscript: (text) => {
      interim.push(text);
    },
    cloud: cloud.source,
  });
  made.listener.start();
  advance(20);
  return { ...made, turns, interim };
};

{
  const { listener } = setUp();
  listener.start();
  advance(20);
  assert.equal(
    listener.listenForTurn(),
    false,
    'with no cloud source a turn stays with the browser',
  );
}

{
  const cloud = makeCloud({ isOpen: false });
  const { listener } = setUpCloud(cloud);
  const startsBefore = entries('abort').length;
  assert.equal(
    listener.listenForTurn(),
    false,
    'a cloud that declines the turn leaves it with the browser',
  );
  assert.equal(
    entries('abort').length,
    startsBefore,
    'a declined turn never stops the browser listening',
  );
}

{
  const cloud = makeCloud();
  const { listener, seen, turns, interim } = setUpCloud(cloud);
  assert.equal(listener.listenForTurn(), true, 'the cloud takes the turn');
  assert.deepEqual(turns.live, [true], 'the turn is reported live');
  assert.ok(
    entries('abort').length > 0,
    'the browser lets go of the microphone',
  );
  assert.equal(
    listener.listenForTurn(),
    false,
    'a second turn is refused while one is live',
  );
  advance(500);
  assert.deepEqual(
    entries('start').filter((at) => at > 20),
    [],
    'the browser does not start again during the cloud turn',
  );
  cloud.starts?.onPartial('how much');
  assert.deepEqual(interim, ['how much'], 'words as they are heard are shown');
  cloud.said = 'how much salt';
  cloud.starts?.onEndOfTurn?.();
  assert.equal(cloud.stops, 1, 'the end of the turn stops the stream');
  assert.deepEqual(
    seen.heard,
    [['how much salt']],
    'what the cloud heard is handed over once',
  );
  assert.equal(cloud.heard, 1, 'a heard turn is reported');
  assert.deepEqual(turns.live, [true, false], 'the turn ends');
  advance(300);
  assert.ok(
    entries('start').some((at) => at > 20),
    'the browser listens again after the turn',
  );
}

{
  const cloud = makeCloud();
  const { listener, seen } = setUpCloud(cloud);
  listener.listenForTurn();
  cloud.said = '';
  listener.endTurn();
  assert.deepEqual(
    seen.heard,
    [],
    'a turn that heard nothing hands over nothing',
  );
  assert.equal(cloud.heard, 0, 'a quiet turn is not reported as heard');
}

{
  const cloud = makeCloud();
  const { listener, seen } = setUpCloud(cloud);
  listener.listenForTurn();
  cloud.fellBack?.({
    source: null,
    isClosing: false,
    heardText: 'how much',
    fullText: 'how much',
  });
  advance(300);
  assert.ok(hear('salt'), 'the browser takes over the turn');
  assert.deepEqual(
    seen.heard,
    [['how much salt']],
    'the words the cloud heard lead what the browser hears next',
  );
}

{
  const cloud = makeCloud();
  const { listener, seen } = setUpCloud(cloud);
  listener.listenForTurn();
  cloud.fellBack?.({
    source: null,
    isClosing: false,
    heardText: 'next step',
    fullText: 'next step',
  });
  const fellAt = clock.now;
  assert.ok(listener.isCarrying(), 'the listener says words are waiting');
  advance(2499);
  assert.deepEqual(seen.heard, [], 'carried words wait for more');
  const startedAt = entries('onstart')
    .filter((at) => at > fellAt)
    .at(0);
  assert.ok(
    startedAt !== undefined,
    'the browser starts again after a fallback',
  );
  advance(startedAt + 2500 - clock.now - 1);
  assert.deepEqual(
    seen.heard,
    [],
    'the carry waits 2.5 s from when the browser is listening again',
  );
  advance(1);
  assert.deepEqual(
    seen.heard,
    [['next step']],
    'carried words are handed over alone when nothing follows',
  );
  assert.ok(
    !listener.isCarrying(),
    'and nothing waits once they are handed over',
  );
}

{
  const cloud = makeCloud();
  const { listener, seen } = setUpCloud(cloud);
  listener.listenForTurn();
  cloud.fellBack?.({
    source: null,
    isClosing: true,
    heardText: 'next step',
    fullText: 'next step',
  });
  assert.deepEqual(
    seen.heard,
    [['next step']],
    'a turn that was ending when the cloud gave up is handed over at once',
  );
  advance(3000);
  assert.equal(seen.heard.length, 1, 'and never twice');
}

for (const [name, act] of [
  ['stop', (listener: ReturnType<typeof setUp>['listener']) => listener.stop()],
  [
    'say',
    (listener: ReturnType<typeof setUp>['listener']) =>
      listener.say('Next step'),
  ],
  [
    'suspend',
    (listener: ReturnType<typeof setUp>['listener']) => listener.suspend(),
  ],
] as const) {
  for (const hasCancel of [true, false]) {
    const cloud = makeCloud({ hasCancel });
    const { listener, seen, turns } = setUpCloud(cloud);
    listener.listenForTurn();
    cloud.said = 'how much salt';
    act(listener);
    assert.deepEqual(
      seen.heard,
      [],
      `${name} drops the cloud turn's words (${hasCancel ? 'cancel' : 'stop'})`,
    );
    assert.equal(turns.live.at(-1), false, `${name} ends the cloud turn`);
  }
}

{
  const cloud = makeCloud();
  const { listener, seen } = setUpCloud(cloud);
  listener.listenForTurn();
  cloud.starts?.onError('denied');
  assert.deepEqual(
    seen.halts,
    ['denied'],
    'a refused microphone stops listening',
  );
}

{
  const cloud = makeCloud({ isStopSilent: true });
  const { listener, seen, turns } = setUpCloud(cloud);
  listener.listenForTurn();
  cloud.starts?.onPartial('how much salt');
  listener.endTurn();
  advance(3999);
  assert.deepEqual(seen.heard, [], 'a stream asked to end gets time to answer');
  advance(1);
  assert.deepEqual(
    seen.heard,
    [['how much salt']],
    'a stream that never answers hands over what it showed',
  );
  assert.equal(turns.live.at(-1), false, 'and the turn ends');
  assert.equal(cloud.cancels, 1, 'the silent stream is cancelled');
  advance(300);
  assert.ok(
    entries('start').some((at) => at > 4000),
    'the browser listens again after a stalled turn',
  );
}

{
  const cloud = makeCloud();
  const { listener, seen } = setUpCloud(cloud);
  listener.listenForTurn();
  listener.mute(1000);
  cloud.said = 'next step';
  cloud.starts?.onEndOfTurn?.();
  assert.deepEqual(
    seen.heard,
    [],
    'a cloud final inside the echo window is dropped, as the browser drops it',
  );
}

{
  const cloud = makeCloud();
  const { listener, seen } = setUpCloud(cloud);
  listener.listenForTurn();
  listener.mute(1000);
  cloud.fellBack?.({
    source: null,
    isClosing: true,
    heardText: 'next step',
    fullText: 'next step',
  });
  assert.deepEqual(
    seen.heard,
    [],
    'a hand-over inside the echo window is dropped',
  );
}

console.log('speechListener: all checks passed');
