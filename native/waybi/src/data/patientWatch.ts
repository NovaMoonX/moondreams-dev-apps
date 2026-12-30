// A read the database refuses for a moment is often a grant the server hasn't written yet (a break that just
// ended, a level just raised), not a failure. Pure, with no imports, so scripts/checkMapReads.mjs runs it on a fake
// clock.

/** The waits before each new try after a refused read; once they run out the refusal is reported. */
export const RETRY_WAITS_MS: readonly number[] = [2_000, 5_000, 15_000];

/** The database's answer for a read or write its rules refuse; anything else, such as no signal, isn't one. */
export const isRefusal = (error: unknown) =>
  /permission|denied/i.test(String((error as { message?: string } | null)?.message ?? error));

type Stop = () => void;
type Watch<T> = (onValue: (value: T) => void, onError: (error: Error) => void) => Stop;
export type Timers = {
  setTimeout: (run: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
};

const realTimers: Timers = {
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Watches through `watch`, starting again after each refusal with the waits in `waits`, and hands the last refusal
 * to `onGiveUp` only once they have run out. A value that arrives starts the waits over. `onRetrying`, when given,
 * hears each error that will be tried again, at once: a spot the rules refuse shows as Hidden on the first refusal,
 * not after the waits (owner, Dec 29), and a later try that's let in shows them again through `onValue`.
 */
export function watchPatiently<T>(
  watch: Watch<T>,
  onValue: (value: T) => void,
  onGiveUp: (error: Error) => void,
  waits: readonly number[] = RETRY_WAITS_MS,
  timers: Timers = realTimers,
  onRetrying?: (error: Error) => void,
): Stop {
  const state: { tries: number; stop: Stop | null; timer: unknown; stopped: boolean } = {
    tries: 0,
    stop: null,
    timer: null,
    stopped: false,
  };
  const start = () => {
    state.timer = null;
    state.stop = watch(
      (value) => {
        state.tries = 0;
        onValue(value);
      },
      (error) => {
        if (state.stopped) return;
        if (state.tries >= waits.length) {
          onGiveUp(error);
          return;
        }
        state.timer = timers.setTimeout(start, waits[state.tries]);
        state.tries += 1;
        onRetrying?.(error);
      },
    );
  };
  start();
  return () => {
    state.stopped = true;
    if (state.timer !== null) timers.clearTimeout(state.timer);
    state.stop?.();
  };
}
