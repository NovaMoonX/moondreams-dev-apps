const SERVER_WAIT_MS = 3_000;

type LateFailureListener = (error: unknown) => void;

const state = {
  listener: null as LateFailureListener | null,
  held: [] as unknown[],
  silentListener: null as (() => void) | null,
  unanswered: 0,
};

const reportLate = (error: unknown) => {
  console.error('A write failed after its screen moved on', error);
  if (state.listener) state.listener(error);
  else state.held = [...state.held, error];
};

/** Hears each write refused after its caller stopped waiting, including any refused before anyone listened. */
export const subscribeLateWriteFailures = (listener: LateFailureListener) => {
  state.listener = listener;
  state.held.forEach(listener);
  state.held = [];
  return () => {
    if (state.listener === listener) state.listener = null;
  };
};

/** Hears once when a queued write first goes without an answer; again only after every unanswered one is answered. */
export const subscribeSilentWrites = (listener: () => void) => {
  state.silentListener = listener;
  return () => {
    if (state.silentListener === listener) state.silentListener = null;
  };
};

/**
 * Waits for a write only while the server is likely to answer: offline it resolves at once, and after a few silent seconds it lets go.
 * A refusal in that time rejects; a later one goes to `subscribeLateWriteFailures`. A transaction or call is not queued by going through this, so it passes `isQueued: false`.
 */
export const settleQueuedWrite = (
  write: Promise<unknown>,
  { isQueued = true }: { isQueued?: boolean } = {},
): Promise<void> =>
  new Promise((resolve, reject) => {
    const wait = {
      isOver: false,
      isUnanswered: false,
      timer: undefined as ReturnType<typeof setTimeout> | undefined,
    };
    const stop = () => {
      wait.isOver = true;
      clearTimeout(wait.timer);
      if (typeof window !== 'undefined')
        window.removeEventListener('offline', letGoUnanswered);
    };
    function letGo() {
      stop();
      resolve();
    }
    function letGoUnanswered() {
      if (isQueued) {
        wait.isUnanswered = true;
        state.unanswered += 1;
        if (state.unanswered === 1) state.silentListener?.();
      }
      letGo();
    }
    const answered = () => {
      if (wait.isUnanswered) state.unanswered -= 1;
    };
    write.then(
      () => {
        answered();
        letGo();
      },
      (error: unknown) => {
        answered();
        if (wait.isOver) return reportLate(error);
        stop();
        reject(error);
      },
    );
    // One write already unanswered means a chain of them must not each wait again.
    if (
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      state.unanswered > 0
    ) {
      letGoUnanswered();
      return;
    }
    if (typeof window !== 'undefined')
      window.addEventListener('offline', letGoUnanswered);
    wait.timer = setTimeout(letGoUnanswered, SERVER_WAIT_MS);
  });
