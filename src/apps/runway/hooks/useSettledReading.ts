import { useEffect, useState } from 'react';

// Longer than the gap between two keys, so a figure still being typed is not worked out.
const SETTLE_MS = 600;
// Lets the screen paint before the work starts.
const PAINT_MS = 50;
// Short enough that a tap or Back is answered between two slices.
const SLICE_MS = 30;

/** Runs `steps`, handing the screen back whenever a slice has had its time. */
export async function runSliced<T>(
  steps: Generator<void, T>,
  pause: () => Promise<void>,
  since = performance.now(),
): Promise<T> {
  const step = steps.next();
  if (step.done) return step.value;
  if (performance.now() - since < SLICE_MS)
    return runSliced(steps, pause, since);
  await pause();
  return runSliced(steps, pause);
}

/** `value` once it has stopped changing; null at once, since there is nothing to work out. */
export function useSettledValue<T>(value: T | null) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return value === null ? null : settled;
}

/**
 * A slow reading worked out after the screen has painted, never during render. `read` is null when
 * there is nothing to work out, and must be memoized: a new one cancels the last at its next pause.
 */
export function useSettledReading<T>(
  read: ((pause: () => Promise<void>) => Promise<T>) | null,
) {
  const [done, setDone] = useState<{ read: unknown; value: T } | null>(null);
  const [failed, setFailed] = useState<{
    read: unknown;
    attempt: number;
    error: unknown;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (read === null) return;
    let isCancelled = false;
    const pause = () =>
      new Promise<void>((resolve, reject) => {
        window.setTimeout(() => (isCancelled ? reject() : resolve()), 0);
      });
    const timer = window.setTimeout(() => {
      read(pause).then(
        (value) => {
          if (!isCancelled) setDone({ read, value });
        },
        (error: unknown) => {
          if (isCancelled) return;
          console.error(error);
          setFailed({ read, attempt, error });
        },
      );
    }, PAINT_MS);
    return () => {
      isCancelled = true;
      window.clearTimeout(timer);
    };
  }, [read, attempt]);

  const isDone = read !== null && done?.read === read;
  const hasFailed =
    !isDone &&
    read !== null &&
    failed?.read === read &&
    failed.attempt === attempt;
  return {
    value: isDone ? done.value : null,
    last: read === null || done === null ? null : done.value,
    isPending: read !== null && !isDone && !hasFailed,
    error: hasFailed ? failed.error : null,
    retry: () => setAttempt((value) => value + 1),
  };
}
