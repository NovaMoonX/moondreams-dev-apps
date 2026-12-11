import { useEffect, useMemo, useRef } from 'react';

const readHeight = (storageKey: string | null) => {
  if (storageKey === null) return null;
  try {
    const height = Number(localStorage.getItem(storageKey));
    return Number.isFinite(height) && height > 0 ? height : null;
  } catch {
    return null;
  }
};

/** Holds a slot whose content arrives late at the height it last settled at on this device, so nothing below it moves when the content lands. Height only. */
export function useKeptHeight(storageKey: string | null, isSettled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const kept = useMemo(() => readHeight(storageKey), [storageKey]);

  useEffect(() => {
    const element = ref.current;
    if (!isSettled || storageKey === null || element === null) return;
    const save = () => {
      try {
        localStorage.setItem(storageKey, String(element.offsetHeight));
      } catch {
        // Private browsing can refuse storage; the slot then just isn't held next time.
      }
    };
    save();
    const observer = new ResizeObserver(save);
    observer.observe(element);
    return () => observer.disconnect();
  }, [storageKey, isSettled]);

  return { ref, minHeight: isSettled ? undefined : (kept ?? undefined) };
}
