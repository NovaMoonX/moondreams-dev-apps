import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';

import { getDialogsAbove } from '@/utils/dialogUtils';
import { generateUuid } from '@/utils/idUtils';

type LayerKind = 'page' | 'dialog' | 'step';

interface BackLayer {
  key: string;
  seq: number;
  kind: LayerKind;
  dialogId: string | null;
  goBack: () => void;
}

export const STEP_TIMEOUT_MS = 1000;
// A dialog's exit animation (Dreamer UI's modal fades for 150ms, a drawer slides for 300ms).
const EXIT_MS = 200;
const UNMOUNT_MS = 350;

const layers: BackLayer[] = [];
const waiting: BackLayer[] = [];
let lastSeq = 0;
let steppedAt = 0;
let isFlushQueued = false;
let adoptUrl: string | null = null;
let isAnsweringPop = false;
let isLeavingStepOnPop = false;
let returnArmedAt = 0;
const RETURN_WINDOW_MS = 1500;
// Marks the entries this page load kept, so one kept before a reload (an update's restart) never counts as dead.
const LOAD_ID = generateUuid();

const readEntry = () => {
  const state: unknown = window.history.state;
  const fields =
    typeof state === 'object' && state !== null
      ? (state as Record<string, unknown>)
      : {};
  const entry = {
    key: typeof fields.backLayerKey === 'string' ? fields.backLayerKey : null,
    seq: typeof fields.backLayerSeq === 'number' ? fields.backLayerSeq : 0,
  };
  return entry;
};

// An entry kept from before a reload belongs to no layer: it becomes a plain one, so closing a
// layer never steps back into the page as it was.
if (typeof window !== 'undefined' && readEntry().key !== null) {
  window.history.replaceState(
    {
      ...window.history.state,
      backLayerKey: undefined,
      backLayerSeq: undefined,
    },
    '',
  );
}

// Clock-based so an entry kept from an earlier page load never outranks a layer opened now.
const nextSeq = () => {
  lastSeq = Math.max(lastSeq + 1, Date.now());
  return lastSeq;
};

const isStepping = () => Date.now() - steppedAt < STEP_TIMEOUT_MS;

const readKeptFor = () => {
  const { keptFor, keptLoad } = window.history.state ?? {};
  const result =
    typeof keptFor === 'string' && keptLoad === LOAD_ID ? keptFor : null;
  return result;
};

// An entry pushed to keep a closing layer's place (`keepEntryFor`) is dead once its param is gone.
const isKeptEntryDone = () => {
  const keptFor = readKeptFor();
  if (keptFor === null) return false;
  const result = !new URLSearchParams(window.location.search).has(keptFor);
  return result;
};

const isOnDeadEntry = () => {
  const { key } = readEntry();
  const result =
    (key !== null && !layers.some((layer) => layer.key === key)) ||
    (key === null && isKeptEntryDone());
  return result;
};

// An entry left to reopen its layer (`leaveEntryToReopen`) is that layer's again while its param holds, across a reload too.
const isReopenEntry = () => {
  const { reopenFor } = window.history.state ?? {};
  const result =
    typeof reopenFor === 'string' &&
    new URLSearchParams(window.location.search).has(reopenFor);
  return result;
};

const writeEntry = (layer: BackLayer) => {
  const { reopenFor, ...state } = window.history.state ?? {};
  void reopenFor;
  const next = { ...state, backLayerKey: layer.key, backLayerSeq: layer.seq };
  if (isOnDeadEntry() || isReopenEntry()) {
    window.history.replaceState(next, '');
    return;
  }
  window.history.pushState(next, '');
};

const leaveDeadEntry = (isClosing = false) => {
  if (isStepping() || !isOnDeadEntry()) return;
  steppedAt = Date.now();
  adoptUrl = isClosing ? window.location.href : null;
  // A step that never lands (no entry below) must not leave the address waiting for a later, unrelated pop.
  window.setTimeout(() => {
    adoptUrl = null;
  }, STEP_TIMEOUT_MS);
  window.history.back();
};

// A sheet's id sits inside its dialog; a popover's sits on the box that holds its trigger and its dialog.
const findDialog = (dialogId: string) => {
  const node = document.getElementById(dialogId);
  const dialog =
    node?.querySelector(':scope > [role="dialog"]') ??
    node?.closest('[role="dialog"]') ??
    null;
  return dialog;
};

const getDialog = (layer: BackLayer | undefined) => {
  if (!layer?.dialogId) return null;
  return findDialog(layer.dialogId);
};

const closePopped = (popped: BackLayer[]) => {
  const top = popped[popped.length - 1];
  const holder = layers
    .slice(0, layers.indexOf(top) + 1)
    .reverse()
    .find((layer) => layer.kind === 'dialog');
  if (getDialogsAbove(getDialog(holder)).length > 0) {
    popped.forEach(writeEntry);
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    return;
  }
  // A layer opened while one answers Back (a question before closing) waits, so its entry lands above the one given back.
  isAnsweringPop = true;
  try {
    [...popped].reverse().every((layer) => {
      flushSync(layer.goBack);
      return !layers.includes(layer);
    });
  } finally {
    isAnsweringPop = false;
  }
  // A layer still open stepped back inside itself or asked first, so it gets its entry back.
  // A layer that answered by stepping off an entry of its own (`stepBackFromLayer`) closes on the next pop, so its entry stays given back.
  if (isLeavingStepOnPop) {
    isLeavingStepOnPop = false;
    return;
  }
  popped.filter((layer) => layers.includes(layer)).forEach(writeEntry);
};

const handlePop = () => {
  steppedAt = 0;
  const wasClosing = adoptUrl !== null;
  // A layer closed by its own control leaves its entry; stepping off it keeps the screen as it is,
  // so the entry below takes this address, or a param it still carries reopens what just closed.
  // Runs before the router's own listener, which reads the address after it.
  if (adoptUrl !== null) {
    window.history.replaceState(window.history.state, '', adoptUrl);
    adoptUrl = null;
  }
  const { seq } = readEntry();
  const popped = layers.filter(
    (layer) => layer.seq > seq && !waiting.includes(layer),
  );
  if (popped.length > 0) {
    closePopped(popped);
  }
  waiting.splice(0).forEach(writeEntry);
  leaveDeadEntry(wasClosing);
};

const OPEN_POPUP_SELECTOR =
  '[aria-haspopup][aria-expanded="true"], [role="listbox"], [role="menu"]';

// Escape takes a swapped-in view back one step, like the back gesture, before the sheet under it
// (or, on a plain page, nothing) sees it as a close. Capture, so the sheet's own listener never gets it.
const handleEscape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const top = layers[layers.length - 1];
  const holder = [...layers].reverse().find((layer) => layer.kind !== 'step');
  if (top?.kind !== 'step' || (holder && holder.kind !== 'dialog')) return;
  const isPopupOpen =
    (event.target instanceof Element &&
      event.target.closest(OPEN_POPUP_SELECTOR) !== null) ||
    document.querySelector('[role="tooltip"]') !== null;
  if (isPopupOpen || getDialogsAbove(getDialog(holder)).length > 0) return;
  event.preventDefault();
  event.stopPropagation();
  top.goBack();
};

// Always listening, so landing on an entry kept from before a reload steps on instead of costing a press.
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', handlePop);
  window.addEventListener('keydown', handleEscape, true);
}

const queueFlush = () => {
  if (isFlushQueued) return;
  isFlushQueued = true;
  // Stepping off the dead entry re-renders the route, which would freeze the closing dialog's fade.
  window.setTimeout(() => {
    isFlushQueued = false;
    leaveDeadEntry(true);
  }, EXIT_MS);
};

const open = (layer: BackLayer) => {
  layers.push(layer);
  if (isStepping() || isAnsweringPop) {
    waiting.push(layer);
    return;
  }
  writeEntry(layer);
};

// Dreamer UI's dialog unlocks the page as it unmounts, even with another dialog still open under it.
const keepScrollLocked = () => {
  if (document.querySelector('[role="dialog"][aria-modal="true"]') === null)
    return;
  document.body.style.overflow = 'hidden';
};

const close = (layer: BackLayer) => {
  const index = layers.indexOf(layer);
  if (index === -1) return;
  const nextNonStep = layers.findIndex(
    (other, at) => at > index && other.kind !== 'step',
  );
  const getEnd = () => {
    if (layer.kind !== 'dialog') return index + 1;
    return nextNonStep === -1 ? layers.length : nextNonStep;
  };
  const removed = layers.splice(index, getEnd() - index);
  const stillWaiting = waiting.filter((other) => !removed.includes(other));
  waiting.splice(0, waiting.length, ...stillWaiting);
  queueFlush();
  if (layer.kind === 'dialog') window.setTimeout(keepScrollLocked, UNMOUNT_MS);
};

const useHistoryLayer = (
  isOpen: boolean,
  onBack: () => void,
  kind: LayerKind,
  dialogId: string | null,
) => {
  const onBackRef = useRef(onBack);

  useEffect(() => {
    onBackRef.current = onBack;
  });

  useEffect(() => {
    if (!isOpen) return;
    const layer: BackLayer = {
      key: generateUuid(),
      seq: nextSeq(),
      kind,
      dialogId,
      goBack: () => onBackRef.current(),
    };
    open(layer);
    return () => close(layer);
  }, [isOpen, kind, dialogId]);
};

const PUSH_SETTLE_MS = [0, 100];

/** A pick that closes a layer and pushes an address in one tap: the push (React Router's or nuqs's, which may copy the entry's state) must not carry the closing layer's mark, or the new page would read as that layer's dead entry and be stepped off. Pass the layer entry's key and the history length from before the pick. */
export function keepPushOffClosedLayer(key: unknown, lengthBefore: number) {
  if (typeof key !== 'string') return;
  const clean = () => {
    const state = window.history.state as Record<string, unknown> | null;
    if (state?.backLayerKey !== key) return;
    if (window.history.length <= lengthBefore) return;
    const { backLayerKey, backLayerSeq, ...entry } = state;
    void backLayerKey;
    void backLayerSeq;
    window.history.replaceState(entry, '');
  };
  clean();
  PUSH_SETTLE_MS.forEach((ms) => window.setTimeout(clean, ms));
}

/** Marks the current entry as a step this page load pushed, so Back may pop it; a mark an earlier load left never counts. */
export function markHistoryStep(
  flag: string,
  state: Record<string, unknown> = window.history.state ?? {},
) {
  window.history.replaceState({ ...state, [flag]: LOAD_ID }, '');
}

/** Pushes a step entry whose address carries `changes` (null removes a param), marked as `flag`, before a door writes what it opens with one replace, so that lands above the entry Back returns to. */
export function pushAddressStep(
  changes: Record<string, string | null>,
  flag: string,
) {
  const address = new URL(window.location.href);
  Object.entries(changes).forEach(([key, value]) => {
    if (value === null) {
      address.searchParams.delete(key);
      return;
    }
    address.searchParams.set(key, value);
  });
  const { backLayerKey, backLayerSeq, returnTo, ...entry } =
    window.history.state ?? {};
  void backLayerKey;
  void backLayerSeq;
  void returnTo;
  window.history.pushState(entry, '', address);
  markHistoryStep(flag, entry);
}

/** Steps back over an entry a door pushed (`pushAddressStep`), from a layer's own close. Answering Back, the layer stays open until that step lands, so its entry is not written again. */
export function stepBackFromLayer() {
  if (isAnsweringPop) isLeavingStepOnPop = true;
  armReturn();
  window.history.back();
}

/** Answering Back, a layer whose screen closes by the address alone (Back already took its param off) keeps its entry given back while it unmounts. */
export function closeLayerByAddress() {
  if (isAnsweringPop) isLeavingStepOnPop = true;
  armReturn();
}

type ReturnMark = { key: string; value: unknown; load: string };

const readMark = (): ReturnMark | null => {
  const mark = (window.history.state as { returnTo?: ReturnMark } | null)
    ?.returnTo;
  return mark && mark.load === LOAD_ID ? mark : null;
};

/** Notes on the current entry that `key`'s sheet was open as `value`, before a door pushes a screen over it, so Back to this entry reopens the sheet (`useReturnedSheet`). */
function armReturn() {
  if (!isSteppingBack) returnArmedAt = Date.now();
}

function dropReturnMark() {
  const state = window.history.state as Record<string, unknown> | null;
  if (!state || !('returnTo' in state)) return;
  const { returnTo, ...entry } = state;
  void returnTo;
  window.history.replaceState(entry, '');
}

export function markReturn(key: string, value: unknown) {
  const state = (window.history.state ?? {}) as Record<string, unknown>;
  window.history.replaceState(
    { ...state, returnTo: { key, value, load: LOAD_ID } },
    '',
  );
}

/** The sheet `key` was open as when a door left this entry, for the sheet's host to reopen it on Back; null when none was. */
function readReturn<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  if (Date.now() - returnArmedAt > RETURN_WINDOW_MS) return null;
  const mark = readMark();
  return mark?.key === key ? (mark.value as T) : null;
}

const clearReturn = (key: string) => {
  if (readMark()?.key !== key) return;
  const { returnTo, ...entry } = window.history.state as Record<
    string,
    unknown
  >;
  void returnTo;
  window.history.replaceState(entry, '');
};

/** What a host has open, starting from the sheet `markReturn` noted under `key` when Back returns to it. */
export function useReturnedSheet<T>(key: string) {
  const [open, setOpen] = useState<T | null>(() => readReturn<T>(key));
  // A kept view (`KeptViews`) is shown again without being rebuilt, so the note is read here too, not only when the state is made.
  useLayoutEffect(() => {
    const returned = readReturn<T>(key);
    clearReturn(key);
    if (returned !== null) queueMicrotask(() => setOpen(returned));
  }, [key]);
  return [open, setOpen] as const;
}

/** Whether the current entry is a step this page load marked with `markHistoryStep`. */
export function isHistoryStep(flag: string) {
  const state: unknown = window.history.state;
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as Record<string, unknown>)[flag] === LOAD_ID
  );
}

/** A screen opened over a layer about to close would take that layer's history entry, so Back would skip the layer; a plain entry pushed first keeps it. Only when the URL (or `address`, pushed with it) carries `param`; every kept entry is written here, so it carries this load's stamp. */
export function keepEntryFor(param: string, address?: URL) {
  const search = address?.search ?? window.location.search;
  if (!new URLSearchParams(search).has(param)) return;
  const { backLayerKey, backLayerSeq, ...entry } = window.history.state ?? {};
  void backLayerKey;
  void backLayerSeq;
  window.history.pushState(
    { ...entry, keptFor: param, keptLoad: LOAD_ID },
    '',
    address,
  );
}

/** Leaves the current layer's entry for a screen pushed over it, so Back lands on it and the layer its `param` reopens takes the entry over instead of pushing a second one. */
export function leaveEntryToReopen(param: string) {
  const { backLayerKey, backLayerSeq, ...entry } = window.history.state ?? {};
  void backLayerKey;
  void backLayerSeq;
  window.history.replaceState({ ...entry, reopenFor: param }, '');
}

const MAX_BACK_STEPS = 6;
const BACK_STEP_TIMEOUT_MS = 1500;
let isSteppingBack = false;
let isStepStopped = false;

/** Ends a wait for the open layers to close without its action, because a layer it stepped into is asking the person something. */
export function stopSteppingBack() {
  isStepStopped = isSteppingBack;
}

/** Runs `action` once the history entries of every open sheet have been stepped back over (the sheets close as for a back gesture), or at once when none is open, so a route change made from inside a sheet never replaces the sheet's own entry. A call made while another is stepping is ignored, and a sheet that keeps its entry stops the stepping after a few presses. With `keepsPage` it stops at a full-page screen under the sheets, for a door that leaves that screen to be returned to. */
export function afterBackLayersClose(
  action: () => void,
  { keepsPage = false }: { keepsPage?: boolean } = {},
) {
  if (isSteppingBack) return;
  const step = (stepsLeft: number) => {
    if (isStepStopped) {
      isSteppingBack = false;
      isStepStopped = false;
      return;
    }
    // A kept entry only holds a closing layer's place, and a dead-entry step already under way lands on its own.
    const isLeavingDead = isStepping();
    const isLayerEntry = readEntry().key !== null || readKeptFor() !== null;
    const entryKey = readEntry().key;
    const isAtKeptPage =
      keepsPage &&
      !isLeavingDead &&
      layers.some((layer) => layer.key === entryKey && layer.kind === 'page');
    if (isAtKeptPage || (!isLeavingDead && !isLayerEntry) || stepsLeft === 0) {
      isSteppingBack = false;
      dropReturnMark();
      action();
      return;
    }
    const onPop = () => {
      window.clearTimeout(timer);
      step(stepsLeft - 1);
    };
    const timer = window.setTimeout(() => {
      window.removeEventListener('popstate', onPop);
      isSteppingBack = false;
      // A dead-entry step with nothing under it never lands; the sheets are closed all the same.
      if (isLeavingDead) {
        dropReturnMark();
        action();
      }
    }, BACK_STEP_TIMEOUT_MS);
    window.addEventListener('popstate', onPop, { once: true });
    if (isLeavingDead) return;
    window.history.back();
  };
  isSteppingBack = true;
  isStepStopped = false;
  step(MAX_BACK_STEPS);
}

/** A full-page screen's own history entry, so the back gesture calls `onBack` instead of leaving the page under it. */
export function usePageHistory(onBack: () => void) {
  useHistoryLayer(true, onBack, 'page', null);
}

/** A swapped-in view of a drawer or sheet (a "‹ Back" view) takes the back gesture and Escape while `isActive`, stepping back to the view before it. With `keepsPlace` a tap that leaves the screen (`afterBackLayersClose`) doesn't step back, for a flow that saves the step it is on. */
export function useBackStep(
  isActive: boolean,
  onBack: () => void,
  { keepsPlace = false }: { keepsPlace?: boolean } = {},
) {
  const [isLeaving, setIsLeaving] = useState(false);
  const stepBack = () => {
    if (!keepsPlace || !isSteppingBack) {
      onBack();
      return;
    }
    setIsLeaving(true);
    window.setTimeout(() => setIsLeaving(false), BACK_STEP_TIMEOUT_MS);
  };
  useHistoryLayer(isActive && !isLeaving, stepBack, 'step', null);
}

/**
 * A drawer, modal or panel's history entry while it is open, so the back gesture closes it before
 * anything under it. Give the dialog `dialogId` as its `id` and `onDialogClose` as its `onClose`:
 * an Escape meant for a dialog opened above it (a confirm, a help note) then leaves it open.
 */
export function useSheetHistory(isOpen: boolean, onClose: () => void) {
  const dialogId = useId();
  const onCloseRef = useRef(onClose);
  const isEscapeForAboveRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useHistoryLayer(isOpen, onClose, 'dialog', dialogId);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const dialog = findDialog(dialogId);
      if (dialog === null || getDialogsAbove(dialog).length === 0) return;
      isEscapeForAboveRef.current = true;
      window.setTimeout(() => {
        isEscapeForAboveRef.current = false;
      }, 0);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, dialogId]);

  const onDialogClose = useCallback(() => {
    if (!isEscapeForAboveRef.current) onCloseRef.current();
  }, []);

  return { dialogId, onDialogClose };
}
