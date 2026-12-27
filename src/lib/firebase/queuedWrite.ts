const SERVER_WAIT_MS = 3_000;

type LateFailureListener = (error: unknown) => void;

const state = {
  listener: null as LateFailureListener | null,
  held: [] as unknown[],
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

/**
 * Waits for a write only while the server is likely to answer: offline it resolves at once, and after a few silent seconds it lets go.
 * A refusal in that time rejects; a later one goes to `subscribeLateWriteFailures`. A transaction or call is not queued by going through this.
 */
export const settleQueuedWrite = (write: Promise<unknown>): Promise<void> =>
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
        window.removeEventListener('offline', letGo);
    };
    function letGo() {
      stop();
      resolve();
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
      letGo();
      return;
    }
    if (typeof window !== 'undefined')
      window.addEventListener('offline', letGo);
    wait.timer = setTimeout(() => {
      wait.isUnanswered = true;
      state.unanswered += 1;
      letGo();
    }, SERVER_WAIT_MS);
  });
