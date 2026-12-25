import { useEffect, useState } from 'react';

// Longer than the gap between two keys, so a figure still being typed is not worked out.
const SETTLE_MS = 600;
// Lets the screen paint before the work starts.
const PAINT_MS = 50;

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
          if (!isCancelled) console.error(error);
        },
      );
    }, PAINT_MS);
    return () => {
      isCancelled = true;
      window.clearTimeout(timer);
    };
  }, [read]);

  const isDone = read !== null && done?.read === read;
  return {
    value: isDone ? done.value : null,
    isPending: read !== null && !isDone,
  };
}
