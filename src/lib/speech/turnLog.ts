import { generateUuid } from '@/utils/idUtils';
import { reportFallback } from '@/lib/fallbacks/fallbacks';

export type TurnLogKind =
  /** A sitting began or ended, naming the tab. */
  | 'session'
  /** What the conversation's own state became (listening, a window, a lock, the microphone given to another tab, what the screen shows). */
  | 'state'
  /** Words the recognizer still had in progress, a few a second at most. */
  | 'partial'
  /** Words the recognizer finished, with its guesses. */
  | 'heard'
  /** What a heard phrase became, or why it became nothing. */
  | 'routed'
  /** A question sent to the assistant. */
  | 'request'
  | 'context'
  | 'latency'
  | 'note'
  /** The assistant's whole reply as the server returned it. */
  | 'reply'
  /** One line said aloud, with the voice that said it. */
  | 'spoken'
  | 'action'
  | 'done'
  | 'held'
  | 'failed'
  | 'error'
  /** What the browser said about listening (an error's raw code, a permission change). */
  | 'browser';

export type TurnLogValue =
  | string
  | number
  | boolean
  | null
  | TurnLogValue[]
  | { [key: string]: TurnLogValue };

export type TurnLogData = Record<string, TurnLogValue>;

export interface TurnLogEntry {
  at: number;
  kind: TurnLogKind;
  text: string;
  data: TurnLogData | null;
}

const KEPT = 2000;
const MAX_TEXT_CHARS = 1200;
const MAX_CHARS_BY_KIND: Partial<Record<TurnLogKind, number>> = {
  context: 40_000,
};
const KEY = 'speech:turn-log';
const OWNER_KEY = 'speech:turn-log-owner';
const DROPPED_KEY = 'speech:turn-log-dropped';
const TAB_KEY = 'speech:tab-id';

const KIND_NOTES: Record<TurnLogKind, string> = {
  session: 'a sitting began or ended',
  state: 'how the conversation or screen changed',
  partial: 'words still being heard',
  heard: 'a finished phrase',
  routed: 'what became of it',
  request: 'a question sent to the assistant',
  context: 'what the assistant was given',
  latency: 'how long it took',
  note: 'a side note',
  reply: 'the assistant’s whole answer',
  spoken: 'a line said aloud',
  action: 'something done',
  done: 'the end of an answer',
  held: 'stopped by a limit',
  failed: 'did not work',
  error: 'went wrong',
  browser: 'what the browser reported',
};

const KINDS = Object.keys(KIND_NOTES) as TurnLogKind[];

/** One line saying what each kind of event is, for a log read away from the app. */
export const TURN_LOG_LEGEND = `Kinds: ${Object.entries(KIND_NOTES)
  .map(([kind, note]) => `${kind} = ${note}`)
  .join('; ')}`;

const isEntry = (value: unknown): value is TurnLogEntry => {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Partial<TurnLogEntry>;
  return (
    typeof entry.at === 'number' &&
    typeof entry.text === 'string' &&
    KINDS.includes(entry.kind as TurnLogKind) &&
    (entry.data === null || typeof entry.data === 'object')
  );
};

const readKept = (): TurnLogEntry[] => {
  try {
    const kept: unknown = JSON.parse(
      window.sessionStorage.getItem(KEY) ?? '[]',
    );
    return Array.isArray(kept) ? kept.filter(isEntry).slice(-KEPT) : [];
  } catch {
    return [];
  }
};

const reportPageOnly = (stage: string, error: unknown) =>
  reportFallback({
    key: 'turn-log-page-only',
    feature: 'Conversation log',
    wanted: "keeping the log in this tab's storage",
    used: 'this page only, so a reload loses it',
    reason: "the browser refused this tab's storage",
    cause: {
      stage,
      detail:
        error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(error),
    },
  });

const readDropped = () => {
  try {
    const dropped = Number(window.sessionStorage.getItem(DROPPED_KEY) ?? '0');
    return Number.isFinite(dropped) && dropped > 0 ? dropped : 0;
  } catch (error) {
    reportPageOnly('reading the count of events let go', error);
    return 0;
  }
};

const tab = { id: null as string | null };

const readTabId = () => {
  if (tab.id !== null) return tab.id;
  try {
    const kept = window.sessionStorage.getItem(TAB_KEY);
    tab.id = kept ?? generateUuid().slice(0, 8);
    if (kept === null) window.sessionStorage.setItem(TAB_KEY, tab.id);
  } catch (error) {
    reportPageOnly("reading this tab's id", error);
    tab.id = generateUuid().slice(0, 8);
  }
  return tab.id;
};

const store = {
  entries: typeof window === 'undefined' ? [] : readKept(),
  dropped: typeof window === 'undefined' ? 0 : readDropped(),
  isRecording: false,
  listeners: new Set<() => void>(),
};

const writeKept = (entries: TurnLogEntry[], dropped: number) => {
  window.sessionStorage.setItem(KEY, JSON.stringify(entries));
  window.sessionStorage.setItem(DROPPED_KEY, String(dropped));
};

const dropOldest = (count: number) => {
  store.dropped += Math.min(count, store.entries.length);
  store.entries = store.entries.slice(count);
};

const isStorageFull = (error: unknown) =>
  error instanceof DOMException &&
  (error.name === 'QuotaExceededError' ||
    error.name === 'NS_ERROR_DOM_QUOTA_REACHED');

// A full storage keeps only the newest events that fit, so a reload still shows the latest; this page keeps them all.
const saveFrom = (from: number): void => {
  try {
    writeKept(store.entries.slice(from), store.dropped + from);
  } catch (error) {
    if (!isStorageFull(error)) {
      reportPageOnly('saving the log', error);
      return;
    }
    if (from >= store.entries.length) {
      window.sessionStorage.removeItem(KEY);
      return;
    }
    saveFrom(from + Math.ceil((store.entries.length - from) / 4));
  }
};

const save = () => {
  if (typeof window === 'undefined') return;
  saveFrom(0);
};

const notify = () => store.listeners.forEach((listener) => listener());

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

const clipValue = (value: TurnLogValue, max: number): TurnLogValue => {
  if (typeof value === 'string') return clip(value, max);
  if (Array.isArray(value)) return value.map((inner) => clipValue(inner, max));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, clipValue(inner, max)]),
    );
  }
  return value;
};

/** Turns recording on for a viewer who may see the log; nothing is recorded while it is off. */
export const setTurnLogRecording = (isRecording: boolean) => {
  store.isRecording = isRecording;
};

/** Notes one event of a spoken conversation, for the debug viewers' log. Never pass a token or any secret in `text` or `data`. */
export const recordTurn = (
  kind: TurnLogKind,
  text: string,
  data: TurnLogData | null = null,
) => {
  if (!store.isRecording) return;
  const max = MAX_CHARS_BY_KIND[kind] ?? MAX_TEXT_CHARS;
  const entry: TurnLogEntry = {
    at: Date.now(),
    kind,
    text: clip(text, max),
    data: data === null ? null : (clipValue(data, max) as TurnLogData),
  };
  store.entries = [...store.entries, entry];
  if (store.entries.length > KEPT) dropOldest(store.entries.length - KEPT);
  save();
  notify();
};

/** Marks the start or end of a sitting (one screen's use of the conversation in this tab), so a log that spans several reads in parts. */
export const recordTurnSession = (
  text: string,
  data: TurnLogData | null = null,
) => recordTurn('session', text, { tab: readTabId(), ...data });

export const clearTurnLog = () => {
  store.entries = [];
  store.dropped = 0;
  save();
  notify();
};

const claimed: { owner: string | null | undefined } = { owner: undefined };

const isStoredOwner = (uid: string | null) => {
  try {
    return window.sessionStorage.getItem(OWNER_KEY) === uid;
  } catch (error) {
    reportPageOnly('reading whose log this tab holds', error);
    // A page with no storage started its log empty, so its first claim owns it.
    return claimed.owner === undefined;
  }
};

/** Keeps the log for one signed-in person: a different one, or nobody, starts it empty (the log holds what someone said and what was done for them). */
export const claimTurnLog = (uid: string | null) => {
  if (claimed.owner === uid) return;
  const isSameOwner = isStoredOwner(uid);
  claimed.owner = uid;
  if (isSameOwner) return;
  try {
    if (uid === null) window.sessionStorage.removeItem(OWNER_KEY);
    else window.sessionStorage.setItem(OWNER_KEY, uid);
  } catch {
    // Without storage the log lives for this page only, so nothing outlives the person.
  }
  clearTurnLog();
};

/** Calls back whenever the log changes, for `useSyncExternalStore`. */
export const subscribeTurnLog = (listener: () => void) => {
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
  };
};

/** The last 2000 events, oldest first, kept across a reload; a new array each time the log changes. */
export const readTurnLog = () => store.entries;

/** This tab's short id, the same across a reload, so logs from two tabs open at once tell apart. */
export const readTurnLogTab = () =>
  typeof window === 'undefined' ? '' : readTabId();

/** How many of the oldest events were let go to stay under the cap or the browser's storage. */
export const readTurnLogDropped = () => store.dropped;

const formatClock = (ms: number) => {
  const tenths = Math.max(0, Math.round(ms / 100));
  const minutes = Math.floor(tenths / 600);
  const seconds = ((tenths % 600) / 10).toFixed(1);
  return `${String(minutes).padStart(2, '0')}:${seconds.padStart(4, '0')}`;
};

const formatValue = (value: TurnLogValue): string => {
  if (typeof value === 'string') {
    return /[\s,=]/.test(value) || value === '' ? JSON.stringify(value) : value;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? '(none)' : value.map(formatValue).join(' | ');
  }
  if (value !== null && typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const formatData = (data: TurnLogData | null) =>
  data === null || Object.keys(data).length === 0
    ? ''
    : `  [${Object.entries(data)
        .map(([key, value]) => `${key}: ${formatValue(value)}`)
        .join(', ')}]`;

/** The log as plain text to paste, in turns that each start at a phrase heard. */
export const formatTurnLog = (
  entries: TurnLogEntry[],
  header: string[] = [],
) => {
  const first = entries[0]?.at ?? 0;
  const turnAt = new Map(
    entries
      .flatMap((entry, index) => (entry.kind === 'heard' ? [index] : []))
      .map((index, count) => [index, count + 1]),
  );
  const lines = entries.flatMap((entry, index) => {
    const turnLabel =
      entry.kind === 'session'
        ? `\n══ ${entry.text} ══`
        : entry.kind === 'heard'
          ? `\n── Turn ${turnAt.get(index)} ──`
          : index === 0
            ? '\n── Before the first phrase ──'
            : null;
    return [
      ...(turnLabel === null ? [] : [turnLabel]),
      `${formatClock(entry.at - first)}  ${entry.kind.padEnd(7)} ${entry.text}${formatData(entry.data)}`,
    ];
  });
  return [
    ...header,
    `Events: ${entries.length}`,
    ...(entries.length === 0
      ? ['', 'Nothing recorded yet.']
      : [
          `Started: ${new Date(first).toLocaleString()}`,
          ...(store.dropped > 0
            ? [`Earlier events let go: ${store.dropped}`]
            : []),
          ...lines,
        ]),
  ].join('\n');
};

export interface TurnLogRunning {
  /** What is expected to listen, for before any phrase was heard. */
  listening: string;
  /** What is expected to speak, for before any line was said. */
  voice: string;
  /** What is expected to answer, for before any reply came. */
  answers: string;
}

const STAND_IN_ANSWER = 'stand-in reply (no Anthropic key on the server)';

const distinct = (values: string[]) => [...new Set(values)];

const describeUse = (values: string[], fallback: string) => {
  const used = distinct(values);
  const latest = values.at(-1);
  return latest === undefined
    ? fallback
    : used.length === 1
      ? latest
      : `${latest} (latest), earlier ${used.filter((value) => value !== latest).join(', ')}`;
};

const readText = (entry: TurnLogEntry, key: string) => {
  const value = entry.data?.[key];
  return typeof value === 'string' ? value : null;
};

/** What actually ran, in plain words, read from the events themselves: the `listener` of each `heard`, the `voice` of each `spoken` with `why` it was not the best one beside it, the `model` of each `done`. The expected values stand in until an event has said. */
export const describeRunning = (
  entries: TurnLogEntry[],
  expected: TurnLogRunning,
): string[] => {
  const heard = entries.filter((entry) => entry.kind === 'heard');
  const spoken = entries.filter((entry) => entry.kind === 'spoken');
  const answered = entries.filter((entry) => entry.kind === 'done');
  const voice = describeUse(
    spoken.flatMap((entry) => {
      const name = readText(entry, 'voice');
      const why = readText(entry, 'why');
      return name === null ? [] : `${name}${why === null ? '' : ` (${why})`}`;
    }),
    expected.voice,
  );
  return [
    `Listening: ${describeUse(
      heard.flatMap((entry) => readText(entry, 'listener') ?? []),
      expected.listening,
    )}`,
    `Voice: ${voice}`,
    `Answers: ${describeUse(
      answered.map((entry) =>
        entry.data?.isStandIn === true
          ? STAND_IN_ANSWER
          : (readText(entry, 'model') ?? 'model not reported by the server'),
      ),
      expected.answers,
    )}`,
  ];
};
