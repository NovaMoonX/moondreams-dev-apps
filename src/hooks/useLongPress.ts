import { useRef, type MouseEvent, type PointerEvent } from 'react';

/** How long a finger rests on something before it counts as a press and hold. */
export const LONG_PRESS_MS = 450;

const HOLDING_ATTRIBUTE = 'data-pressing';

/** A finger that travels this far is scrolling or swiping, not holding. */
const MOVE_SLOP_PX = 10;

const preventDefault = (event: Event) => event.preventDefault();

let releaseGuard: (() => void) | null = null;

// What a hold opens can move the page, so the click that ends it may land on a neighbour; it is swallowed
// wherever it lands, until the next touch begins.
function swallowReleaseClick() {
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    stop();
  };
  const stop = () => {
    document.removeEventListener('click', swallow, true);
    document.removeEventListener('pointerdown', stop, true);
    window.clearTimeout(timer);
  };
  document.addEventListener('click', swallow, true);
  document.addEventListener('pointerdown', stop, true);
  const timer = window.setTimeout(stop, 400);
}

// What a hold opens slides in under the finger, where the phone's own long press would select text.
// A new hold replaces the last guard, so a lost pointerup can never leave the page unselectable.
function guardPageUntilRelease(pointerId: number, didHold: () => boolean) {
  releaseGuard?.();
  const root = document.documentElement;
  // A phone fires its own long-press menu after ours, at whatever row now sits under the finger.
  const blockMenu = (event: Event) => {
    event.preventDefault();
    if (didHold()) event.stopPropagation();
  };
  root.setAttribute(HOLDING_ATTRIBUTE, '');
  document.addEventListener('selectstart', preventDefault, true);
  document.addEventListener('contextmenu', blockMenu, true);

  const release = (isLifted = false) => {
    root.removeAttribute(HOLDING_ATTRIBUTE);
    document.removeEventListener('selectstart', preventDefault, true);
    document.removeEventListener('contextmenu', blockMenu, true);
    window.removeEventListener('pointerup', onPointerEnd, true);
    window.removeEventListener('pointercancel', onPointerEnd, true);
    if (didHold()) {
      window.getSelection()?.removeAllRanges();
      if (isLifted) swallowReleaseClick();
    }
    releaseGuard = null;
  };
  const onPointerEnd = (event: globalThis.PointerEvent) => {
    if (event.pointerId === pointerId) release(event.type === 'pointerup');
  };
  window.addEventListener('pointerup', onPointerEnd, true);
  window.addEventListener('pointercancel', onPointerEnd, true);
  releaseGuard = release;
}

/**
 * Press and hold on touch or pen, right-click or the context-menu key on a computer, all calling
 * `onLongPress`; spread the handlers on a link or button and its ordinary tap still works. A scroll
 * or a sideways swipe cancels the hold, the tap that ends a hold doesn't also activate the element, and nothing gets selected
 * while the finger is down.
 */
export function useLongPress(onLongPress: () => void, delayMs = LONG_PRESS_MS) {
  const timerRef = useRef<number | null>(null);
  const didHoldRef = useRef(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const cancel = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  return {
    onPointerDown: (event: PointerEvent) => {
      didHoldRef.current = false;
      cancel();
      // A mouse has right-click for this, so a slow click still activates the element.
      if (event.pointerType === 'mouse') return;
      startRef.current = { x: event.clientX, y: event.clientY };
      guardPageUntilRelease(event.pointerId, () => didHoldRef.current);
      timerRef.current = window.setTimeout(() => {
        didHoldRef.current = true;
        onLongPress();
      }, delayMs);
    },
    onPointerMove: (event: PointerEvent) => {
      const start = startRef.current;
      if (timerRef.current === null || start === null) return;
      const travel = Math.hypot(
        event.clientX - start.x,
        event.clientY - start.y,
      );
      if (travel > MOVE_SLOP_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (event: MouseEvent) => {
      event.preventDefault();
      cancel();
      if (!didHoldRef.current) onLongPress();
    },
    onClick: (event: MouseEvent) => {
      if (didHoldRef.current) event.preventDefault();
      didHoldRef.current = false;
    },
  };
}
