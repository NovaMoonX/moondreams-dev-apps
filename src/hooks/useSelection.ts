import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { hasDialogOnTop } from '@/utils/dialogUtils';
import { keepRowInPlace } from '@/utils/keepInPlace';

const NOTHING: ReadonlySet<string> = new Set();

const RESTORE_WINDOW_MS = 300;

const OPEN_POPUP_SELECTOR =
  '[aria-haspopup][aria-expanded="true"], [role="listbox"], [role="menu"]';

/** Ticks every id given, or unticks them all when they are all ticked already. */
export const toggleIds = (
  current: ReadonlySet<string>,
  ids: readonly string[],
): ReadonlySet<string> => {
  const given = new Set(ids);
  const isAllTicked = ids.every((id) => current.has(id));
  return new Set(
    isAllTicked
      ? [...current].filter((id) => !given.has(id))
      : [...current, ...given],
  );
};

export interface Selection {
  /** Whether the screen is in its pick-several mode; ticks show only then. */
  isActive: boolean;
  ids: ReadonlySet<string>;
  start: () => void;
  /** Starts the mode with these ids ticked (a row pressed and held), or ticks them like `toggle` when it is already on. */
  begin: (ids: readonly string[]) => void;
  exit: () => void;
  /** Ticks every id given, or unticks them all when they are all ticked already: one tap on a row that stands for several, or on a "select all" shortcut. */
  toggle: (ids: readonly string[]) => void;
}

/** A pick-several mode for a list (started with `initialIds` ticked when a screen is opened to act on them): which ids are ticked, with Escape leaving the mode unless a dialog or an open menu is above it. The screen leaves it on the back gesture through its own `onBack`, and reads what is ticked against what is still on screen, so an id that has gone is never counted. Rows carry `data-item-id`, which keeps the list still as the mode starts and ends. */
export function useSelection(
  initialIds: readonly string[] | null = null,
): Selection {
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(() =>
    initialIds === null ? null : new Set(initialIds),
  );
  const isActive = selected !== null;
  const placeRef = useRef(0);

  const start = useCallback(
    () => keepRowInPlace(null, () => setSelected(NOTHING)),
    [],
  );
  const begin = useCallback(
    (ids: readonly string[]) =>
      keepRowInPlace(ids[0] ?? null, () =>
        setSelected((current) => toggleIds(current ?? NOTHING, ids)),
      ),
    [],
  );
  const exit = useCallback(() => {
    keepRowInPlace(null, () => setSelected(null));
    placeRef.current = window.scrollY;
  }, []);
  const toggle = useCallback(
    (ids: readonly string[]) =>
      setSelected((current) =>
        current === null ? current : toggleIds(current, ids),
      ),
    [],
  );

  // The back gesture ends the mode and the browser then puts the page back where the earlier history entry left it, not where the person scrolled to.
  useEffect(() => {
    if (!isActive) return;

    const startedAt = window.scrollY;
    placeRef.current = startedAt;
    const handleScroll = () => {
      placeRef.current = window.scrollY;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      const restore = () => {
        const isPutBack =
          window.scrollY === 0 || Math.abs(window.scrollY - startedAt) < 1;
        if (isPutBack && Math.abs(window.scrollY - placeRef.current) >= 1)
          window.scrollTo({ top: placeRef.current, behavior: 'instant' });
      };
      window.addEventListener('scroll', restore, { passive: true });
      window.setTimeout(
        () => window.removeEventListener('scroll', restore),
        RESTORE_WINDOW_MS,
      );
    };
  }, [isActive]);

  // Capture, so a dialog on top is still there to be seen before it closes itself on this keydown.
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;

      const isPopupOpen =
        event.target instanceof Element &&
        event.target.closest(OPEN_POPUP_SELECTOR) !== null;
      if (isPopupOpen || hasDialogOnTop()) return;

      exit();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isActive, exit]);

  const selection = useMemo(
    () => ({ isActive, ids: selected ?? NOTHING, start, begin, exit, toggle }),
    [isActive, selected, start, begin, exit, toggle],
  );
  return selection;
}
