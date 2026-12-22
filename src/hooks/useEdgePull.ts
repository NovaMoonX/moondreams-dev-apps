import { useEffect, useRef } from 'react';

import { hasDialogOnTop } from '@/utils/dialogUtils';

// Wider than the strip a phone keeps for its own Back swipe, so a thumb that lands just inside that strip still works.
const EDGE_PX = 44;
const SLOP_PX = 8;
// A browser can hold back a finger's first moves; a quick pull is then followed from here, not from wherever the first one arrives.
const MAX_SLOP_PX = 16;
const AXIS_RATIO = 1.5;
const MAX_REST_MS = 400;
const ZOOMED_SCALE = 1.05;
const OPEN_POPUP =
  '[aria-haspopup][aria-expanded="true"], [role="listbox"], [role="menu"]';
const SLIDER = 'input[type="range"], [role="slider"]';
const FIELD = 'input, textarea, select, [contenteditable="true"]';

/** Whether something under the finger already answers a drag to the right: a field, a slider, a map or handle that takes every touch, a `data-no-swipe` block, or a sideways row scrolled away from its start. A row still at its start has nowhere to go, so it gives the drag up. */
const hasOwnDrag = (target: Element, x: number) => {
  if (target.closest(SLIDER) !== null) return true;
  // A browser can hand a field a touch that landed in the margin beside it.
  const field = target.closest(FIELD);
  if (field !== null && x >= field.getBoundingClientRect().left) return true;
  const climb = (element: Element | null): boolean => {
    if (element === null) return false;
    const { overflowX, touchAction } = getComputedStyle(element);
    const isScroller =
      (overflowX === 'auto' || overflowX === 'scroll') &&
      element.scrollWidth > element.clientWidth + 1;
    if (touchAction === 'none' || (isScroller && element.scrollLeft > 0)) {
      return true;
    }
    if (!isScroller && element.hasAttribute('data-no-swipe')) return true;
    return climb(element.parentElement);
  };
  return climb(target);
};

// A closed menu can stay on the page, inert, so finding one is not enough.
const hasOpenPopup = () =>
  Array.from(document.querySelectorAll(OPEN_POPUP)).some(
    (popup) => popup.closest('[inert], [aria-hidden="true"]') === null,
  );

const isPageBusy = () => {
  const root = document.documentElement;
  return (
    root.hasAttribute('data-subview-open') ||
    (window.visualViewport?.scale ?? 1) > ZOOMED_SCALE ||
    hasDialogOnTop() ||
    hasOpenPopup()
  );
};

interface EdgePullOptions {
  isEnabled: boolean;
  /** The pull took hold; `startedAt` is when the finger landed. */
  onStart: (startedAt: number) => void;
  /** The finger's travel since the pull took hold; below zero once it goes back past that point. */
  onMove: (dx: number, at: number) => void;
  /** The finger lifted. */
  onEnd: (at: number) => void;
  /** The phone took the touch, or a second finger landed. */
  onCancel: () => void;
}

interface Gesture {
  id: number;
  target: Element;
  x: number;
  y: number;
  startedAt: number;
  pointerId: number | null;
  isPulling: boolean;
}

/**
 * One finger pulled right from the screen's left edge, anywhere on the page. It takes hold only for a drag that starts
 * within the edge strip, sets off at once and mostly sideways, over nothing that owns a sideways drag and with no sheet,
 * menu or subview open; until then the touch stays the page's. From then on the page neither scrolls, swipes nor taps.
 */
export function useEdgePull(options: EdgePullOptions) {
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  });

  const { isEnabled } = options;
  useEffect(() => {
    if (!isEnabled) return;
    const state: {
      gesture: Gesture | null;
      pointerId: number | null;
      handled: Event | null;
    } = { gesture: null, pointerId: null, handled: null };

    const find = (list: TouchList) =>
      Array.from(list).find((touch) => touch.identifier === state.gesture?.id);

    const forget = () => {
      const { gesture } = state;
      state.gesture = null;
      if (gesture) watch(gesture.target, false);
      return gesture?.isPulling ?? false;
    };

    const cancel = () => {
      if (forget()) optionsRef.current.onCancel();
    };

    const takeHold = (gesture: Gesture, x: number) => {
      gesture.isPulling = true;
      gesture.x = x;
      // Whatever was following this finger (a swipe between views, a press and hold) lets go.
      if (gesture.pointerId !== null) {
        gesture.target.dispatchEvent(
          new PointerEvent('pointercancel', {
            bubbles: true,
            pointerId: gesture.pointerId,
            pointerType: 'touch',
            isPrimary: true,
          }),
        );
      }
      optionsRef.current.onStart(gesture.startedAt);
    };

    const onPointerDown = (event: PointerEvent) => {
      state.pointerId = event.pointerType === 'touch' ? event.pointerId : null;
    };

    const onPointer = (event: PointerEvent) => {
      const { gesture } = state;
      if (!gesture?.isPulling || !event.isTrusted) return;
      if (event.pointerId === gesture.pointerId) {
        event.stopImmediatePropagation();
      }
    };

    const onStart = (event: TouchEvent) => {
      cancel();
      const touch = event.touches[0];
      const { target } = event;
      if (
        event.touches.length !== 1 ||
        touch.clientX > EDGE_PX ||
        !(target instanceof Element) ||
        isPageBusy() ||
        hasOwnDrag(target, touch.clientX)
      ) {
        return;
      }
      state.gesture = {
        id: touch.identifier,
        target,
        x: touch.clientX,
        y: touch.clientY,
        startedAt: event.timeStamp,
        pointerId: state.pointerId,
        isPulling: false,
      };
      watch(target, true);
    };

    const onMove = (event: TouchEvent) => {
      const { gesture } = state;
      if (!gesture || state.handled === event) return;
      state.handled = event;
      const touch = find(event.touches);
      if (!touch) return;
      const dx = touch.clientX - gesture.x;
      if (!gesture.isPulling) {
        const dy = Math.abs(touch.clientY - gesture.y);
        if (Math.abs(dx) < SLOP_PX && dy < SLOP_PX) return;
        const isPull =
          dx >= SLOP_PX &&
          dx >= dy * AXIS_RATIO &&
          event.cancelable &&
          event.timeStamp - gesture.startedAt < MAX_REST_MS &&
          !isPageBusy();
        if (!isPull) {
          forget();
          return;
        }
        event.preventDefault();
        const from = gesture.x + Math.min(dx, MAX_SLOP_PX);
        takeHold(gesture, from);
        optionsRef.current.onMove(touch.clientX - from, event.timeStamp);
        return;
      }
      if (event.cancelable) event.preventDefault();
      optionsRef.current.onMove(dx, event.timeStamp);
    };

    const onEnd = (event: TouchEvent) => {
      if (!find(event.changedTouches)) return;
      if (state.gesture?.isPulling && event.cancelable) event.preventDefault();
      if (forget()) optionsRef.current.onEnd(event.timeStamp);
    };

    // A row redrawn under the finger leaves the page, and its touches then reach only the row itself.
    const watch = (target: Element, isOn: boolean) => {
      const element = target as HTMLElement;
      if (isOn) {
        element.addEventListener('touchmove', onMove, { passive: false });
        element.addEventListener('touchend', onEnd);
        element.addEventListener('touchcancel', cancel);
        return;
      }
      element.removeEventListener('touchmove', onMove);
      element.removeEventListener('touchend', onEnd);
      element.removeEventListener('touchcancel', cancel);
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointer, true);
    window.addEventListener('pointerup', onPointer, true);
    document.addEventListener('touchstart', onStart, {
      capture: true,
      passive: true,
    });
    document.addEventListener('touchmove', onMove, {
      capture: true,
      passive: false,
    });
    document.addEventListener('touchend', onEnd, true);
    document.addEventListener('touchcancel', cancel, true);
    return () => {
      cancel();
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointer, true);
      window.removeEventListener('pointerup', onPointer, true);
      document.removeEventListener('touchstart', onStart, true);
      document.removeEventListener('touchmove', onMove, true);
      document.removeEventListener('touchend', onEnd, true);
      document.removeEventListener('touchcancel', cancel, true);
    };
  }, [isEnabled]);
}
