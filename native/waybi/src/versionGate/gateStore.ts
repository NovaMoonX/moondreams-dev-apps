import type { GateDoc } from './required';

// Whether this install must update, and whether Pip still covers the app while the server is asked. Kept apart from
// React Native, with the reads, the clock and the timer passed in, so a plain check can run it
// (scripts/checkVersionGate.mjs).

/** `covered`: the server hasn't answered yet, so Pip stays over the app and nobody sees a map they're about to lose. */
export type GateState = { minimum: string | null; data: GateDoc; covered: boolean };

/** The longest a start waits for the server, counted from when Waybi's code starts. The app loads underneath. */
export const START_COVER_MS = 1500;
/** The longest Pip covers the app when someone comes back to it. */
export const RETURN_COVER_MS = 1000;
/** Away this long, the last answer may be out of date: a new version can be out by now. */
export const STALE_AFTER_MS = 60 * 60 * 1000;

/** How a start went: when the app was ready to show, when Pip came off, and what the wait added, all in ms. */
export type Opening = { readyMs: number; liftedMs: number; addedMs: number; why: 'answered' | 'no signal' | 'time up' };

export function createGateStore(options: {
  /**
   * The version this install must reach, if it must update now (./required.ts); null when the phone doesn't say its
   * own version: then nothing is asked and nothing is covered.
   */
  required: ((data: GateDoc) => Promise<string | null>) | null;
  /** Asks the server itself, never the phone's saved copy. Rejects with no signal. */
  readServer: () => Promise<GateDoc>;
  /** The phone's saved copy first (`saved`), then every change. */
  watch: (onData: (data: GateDoc, saved: boolean) => void, onError: (error: unknown) => void) => void;
  onError: (error: unknown) => void;
  /** Once per start that opens the app, for the check on how long opening takes (scripts/ciOpenTime.sh). */
  onOpening?: (opening: Opening) => void;
  now?: () => number;
  after?: (ms: number, run: () => void) => void;
}) {
  const { required, readServer, watch, onError } = options;
  const now = options.now ?? Date.now;
  const after = options.after ?? ((ms: number, run: () => void) => void setTimeout(run, ms));

  let state: GateState = { minimum: null, data: {}, covered: required !== null };
  let started = false;
  let check = 0;
  let cover = 0;
  /** The cover the server has answered: the next decision takes it off, in the same step. */
  let answered = 0;
  /** The server has spoken since Waybi started: the saved copy, which can turn up later, no longer counts. */
  let heard = false;
  let leftAtMs: number | null = null;
  const listeners = new Set<() => void>();
  let startedAtMs = 0;
  let readyMs: number | null = null;
  let lifted: { atMs: number; why: Opening['why'] } | null = null;
  let told = false;

  const tellOpening = () => {
    if (told || readyMs === null || lifted === null || state.minimum !== null) return;
    told = true;
    const addedMs = Math.max(0, lifted.atMs - readyMs);
    options.onOpening?.({ readyMs, liftedMs: lifted.atMs, addedMs, why: lifted.why });
  };
  const noteLift = (why: Opening['why']) => {
    if (state.covered || lifted !== null) return;
    lifted = { atMs: now() - startedAtMs, why };
    tellOpening();
  };

  const set = (next: Partial<GateState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };

  const decide = async (data: GateDoc) => {
    if (required === null) return;
    const mine = (check += 1);
    const minimum = await required(data);
    // Newer data came in the meantime, and decides instead.
    if (mine !== check) return;
    set({ minimum, data, covered: state.covered && answered !== cover });
    noteLift('answered');
  };

  /** Asks the server, with Pip over the app until it answers or `ms` is up. A later answer still counts. */
  const ask = (ms: number) => {
    const mine = (cover += 1);
    const lift = (why: Opening['why']) => {
      if (mine !== cover || !state.covered) return;
      set({ covered: false });
      noteLift(why);
    };
    if (!state.covered) set({ covered: true });
    after(ms, () => lift('time up'));
    readServer()
      .then((data) => {
        heard = true;
        if (mine === cover) answered = mine;
        return decide(data);
      })
      .catch((error: unknown) => {
        // No signal, or a gate that can't be read: the app opens, and the next answer decides.
        onError(error);
        lift('no signal');
      });
  };

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Once, as Waybi's code starts, so the answer travels while the fonts and the sign-in are read. */
    start() {
      if (started || required === null) return;
      started = true;
      // A notification can start Waybi's code with nobody looking, hours before someone opens it.
      startedAtMs = leftAtMs = now();
      // An unreadable or missing gate never blocks.
      watch(
        (data, saved) => {
          if (saved && heard) return;
          if (!saved) heard = true;
          void decide(data).catch(onError);
        },
        (error) => {
          onError(error);
          if (heard) return;
          check += 1;
          set({ minimum: null, covered: false });
          noteLift('no signal');
        },
      );
      ask(START_COVER_MS);
    },
    /** The app has something to show: from here on, Pip is only there for the server's answer. */
    ready() {
      if (!started || readyMs !== null) return;
      readyMs = now() - startedAtMs;
      tellOpening();
    },
    /** The app went to the background. */
    left() {
      leftAtMs = now();
    },
    /**
     * The app came back to the front. After a long time away the server is asked before the app shows again. A version
     * waiting on Google Play is asked about every time, since Play's answer changes without the gate changing.
     */
    opened() {
      const awayMs = leftAtMs === null ? 0 : now() - leftAtMs;
      leftAtMs = null;
      if (!started) return;
      if (state.minimum === null && awayMs >= STALE_AFTER_MS) ask(RETURN_COVER_MS);
      else if (state.data.androidPlayVersion) void decide(state.data).catch(onError);
    },
  };
}
