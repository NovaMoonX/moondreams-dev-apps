import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { createPortal, flushSync } from 'react-dom';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { X } from 'lucide-react';

import { useSheetHistory } from '@/hooks/useBackHistory';
import { useEdgePull } from '@/hooks/useEdgePull';
import { useIsViewShown } from '@/hooks/useIsViewShown';
import { getDialogsAbove } from '@/utils/dialogUtils';

const SLOP_PX = 8;
const MAX_SLOP_PX = 16;
const AXIS_RATIO = 1.5;
const SWIPE_CLOSE_PX = 72;
const OPEN_SHARE = 0.4;
const FLICK_PX_PER_MS = 0.5;
const FLICK_MIN_PX = 32;
const SPEED_WINDOW_MS = 80;
const SLIDE_MS = 260;
const SLIDE_MIN_MS = 140;
const SLIDE_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
/** How fast that curve sets off, as a multiple of its average speed, so a slide starts at the finger's speed. */
const SLIDE_EASE_START = 0.72 / 0.32;
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SideSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Lets a pull from the screen's left edge draw the sheet out under the finger; called once the pull is let go far or fast enough to open it. */
  onOpen?: () => void;
  title: string;
  /** A function child gets `close`, for a row that only closes the sheet; one that opens a page goes through `afterBackLayersClose`. */
  children: ReactNode | ((close: () => void) => ReactNode);
  footer?: ReactNode;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  startedAt: number;
  /** Where the panel was when the drag took hold; null until it does. */
  from: number | null;
}

/** Moves the panel and its scrim straight on the page, never through a render, so they keep up with a finger. `x` is 0 when open and minus the panel's width when away. */
function useSlide() {
  const panelRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const samplesRef = useRef<{ x: number; at: number }[]>([]);

  const draw = (x: number, transition: string) => {
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!panel || !scrim) return;
    panel.style.transition = transition && `transform ${transition}`;
    scrim.style.transition = transition && `opacity ${transition}`;
    panel.style.transform = `translate3d(${x}px, 0, 0)`;
    scrim.style.opacity = String(1 + x / panel.offsetWidth);
  };

  const getWidth = () => panelRef.current?.offsetWidth ?? 0;

  const readX = () =>
    panelRef.current
      ? new DOMMatrixReadOnly(getComputedStyle(panelRef.current).transform).m41
      : 0;

  /** `at` is the touch's own time, so a page that falls behind never misreads how fast the finger went. */
  const place = (x: number, at: number) => {
    const placed = Math.min(0, Math.max(-getWidth(), x));
    samplesRef.current = [
      // The one just before always counts, since a slow page hears of the finger less often than this.
      ...samplesRef.current.filter(
        (sample, index, all) =>
          at - sample.at < SPEED_WINDOW_MS || index === all.length - 1,
      ),
      { x: placed, at },
    ];
    draw(placed, '');
  };

  /** Stops the panel where it is, mid-slide included, and says where that is. */
  const hold = () => {
    samplesRef.current = [];
    const x = readX();
    draw(x, '');
    return x;
  };

  /** Pixels a millisecond over the last moments, positive to the right; 0 once the finger has rested. A finger that turned back counts from its turn. */
  const getSpeed = (at: number) => {
    const recent = samplesRef.current;
    const last = recent.at(-1);
    if (!last || at - last.at >= SPEED_WINDOW_MS) return 0;
    const xs = recent.map((sample) => sample.x);
    const turnIndex = Math.max(
      ...[Math.min(...xs), Math.max(...xs)]
        .map((x) => xs.lastIndexOf(x))
        .filter((index) => index < xs.length - 1),
      0,
    );
    const isTurn = Math.abs(last.x - recent[turnIndex].x) >= SLOP_PX;
    const from = recent[isTurn ? turnIndex : 0];
    return last.at === from.at ? 0 : (last.x - from.x) / (last.at - from.at);
  };

  /** Slides the rest of the way, setting off at `speed`, and returns how long that takes. */
  const settle = (isOpening: boolean, speed = 0) => {
    const target = isOpening ? 0 : -getWidth();
    const distance = Math.abs(target - readX());
    const isStill =
      distance < 1 ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const atSpeed =
      speed === 0 ? SLIDE_MS : (SLIDE_EASE_START * distance) / Math.abs(speed);
    const ms = isStill
      ? 0
      : Math.round(Math.min(SLIDE_MS, Math.max(SLIDE_MIN_MS, atSpeed)));
    draw(target, ms === 0 ? '' : `${ms}ms ${SLIDE_EASE}`);
    return ms;
  };

  return { panelRef, scrimRef, getWidth, place, hold, getSpeed, settle };
}

type Slide = ReturnType<typeof useSlide>;

interface SideSheetPanelProps extends Omit<SideSheetProps, 'onOpen'> {
  slide: Slide;
  /** Back was pressed: the sheet has to count as closed at once, and slides away after. */
  onBack: () => void;
}

function SheetBody({
  body,
  close,
}: {
  body: SideSheetProps['children'];
  close: () => void;
}) {
  return typeof body === 'function' ? body(close) : body;
}

function SideSheetPanel({
  isOpen,
  onClose,
  onBack,
  title,
  children,
  footer,
  slide,
}: SideSheetPanelProps) {
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const [isFromPull] = useState(!isOpen);
  const { panelRef, scrimRef } = slide;
  const dragRef = useRef<DragState | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const isPlacedRef = useRef(false);
  const slideRef = useRef(slide);
  const keepOpen = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = null;
  };
  const { dialogId } = useSheetHistory(isOpen, () => {
    keepOpen();
    onBack();
  });

  useLayoutEffect(() => {
    slideRef.current = slide;
  });

  useLayoutEffect(() => {
    const { place, getWidth, settle } = slideRef.current;
    if (!isPlacedRef.current) {
      isPlacedRef.current = true;
      place(-getWidth(), performance.now());
    }
    // A pull let go to open is already on its way, at the finger's speed.
    const isOnItsWay = panelRef.current?.style.transform.includes('(0px');
    if (isOpen && !isOnItsWay) settle(true);
  }, [isOpen, panelRef]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    },
    [],
  );

  const close = (speed = 0) => {
    if (closeTimerRef.current !== null) {
      return;
    }
    closeTimerRef.current = window.setTimeout(
      onClose,
      slide.settle(false, speed),
    );
  };

  useEffect(() => {
    if (!isOpen) return;
    const panel = panelRef.current;
    // A finger gets no focus ring, which a button focused after a touch would show.
    const first = isFromPull
      ? panel
      : panel?.querySelector<HTMLElement>('[data-autofocus]');
    first?.focus({ preventScroll: true });
    const root = document.documentElement;
    const { overflow, scrollbarGutter } = root.style;
    root.style.overflow = 'hidden';
    root.style.scrollbarGutter = 'stable';

    return () => {
      root.style.overflow = overflow;
      root.style.scrollbarGutter = scrollbarGutter;
      if (
        opener?.isConnected &&
        !opener.matches('input, textarea, select, [contenteditable]')
      ) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [isOpen, isFromPull, opener, panelRef]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (getDialogsAbove(panelRef.current).length > 0) {
        return;
      }
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const focusable = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!first || !last) {
        return;
      }
      if (!active || !panelRef.current?.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (
        event.shiftKey &&
        (active === first || active === panelRef.current)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  });

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') {
      return;
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startedAt: event.timeStamp,
      from: null,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const dx = event.clientX - drag.startX;
    if (drag.from !== null) {
      slide.place(drag.from + dx, event.timeStamp);
      return;
    }
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) < SLOP_PX || Math.abs(dx) < Math.abs(dy) * AXIS_RATIO) {
      return;
    }
    keepOpen();
    drag.from = slide.hold();
    slide.place(drag.from, drag.startedAt);
    drag.startX += Math.sign(dx) * Math.min(Math.abs(dx), MAX_SLOP_PX);
    slide.place(drag.from + event.clientX - drag.startX, event.timeStamp);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.from === null) {
      return;
    }
    const speed = slide.getSpeed(event.timeStamp);
    const dx = event.clientX - drag.startX;
    const isFlick =
      Math.abs(speed) >= FLICK_PX_PER_MS && Math.abs(dx) >= FLICK_MIN_PX;
    if (isFlick ? speed < 0 : drag.from + dx < -SWIPE_CLOSE_PX) {
      close(speed);
      return;
    }
    slide.settle(true, speed);
  };

  const handlePointerCancel = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && drag.from !== null) {
      slide.settle(true);
    }
  };

  return createPortal(
    <div
      className='fixed inset-0 z-[90] touch-pan-y'
      inert={!isOpen}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      <div
        ref={scrimRef}
        aria-hidden='true'
        className='absolute inset-0 bg-black/40'
        onClick={() => close()}
      />
      <div
        ref={panelRef}
        id={dialogId}
        role='dialog'
        aria-modal='true'
        aria-label={title}
        tabIndex={-1}
        inert={!isOpen}
        className='bg-background border-border absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] touch-pan-y flex-col overscroll-y-contain border-r shadow-xl will-change-transform outline-none'
      >
        <div className='flex shrink-0 items-center justify-between gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 pl-[max(1rem,env(safe-area-inset-left))]'>
          <h2 className='text-foreground text-xl font-semibold'>{title}</h2>
          <Button
            type='button'
            variant='tertiary'
            size='stripped'
            data-autofocus
            aria-label={`Close ${title.toLowerCase()}`}
            className='text-foreground! grid h-10 w-10 place-items-center rounded-full'
            onClick={() => close()}
          >
            <X className='h-5 w-5' />
          </Button>
        </div>
        <div className='min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-y-contain px-4 pb-4 pl-[max(1rem,env(safe-area-inset-left))]'>
          <SheetBody body={children} close={() => close()} />
        </div>
        {footer && (
          <div className='border-border shrink-0 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]'>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** A panel that slides in from the left over a scrim: Escape, a scrim tap, a swipe left or the close button dismiss it, and with `onOpen` a pull from the screen's left edge draws it out. */
function SideSheet({ isOpen, onOpen, onClose, ...panelProps }: SideSheetProps) {
  const isViewShown = useIsViewShown();
  const [isPulled, setIsPulled] = useState(false);
  const slide = useSlide();
  const fromRef = useRef(0);
  const putAwayTimerRef = useRef<number | null>(null);

  const keepOut = () => {
    if (putAwayTimerRef.current !== null) {
      window.clearTimeout(putAwayTimerRef.current);
    }
    putAwayTimerRef.current = null;
  };

  const putAway = (speed = 0) => {
    keepOut();
    putAwayTimerRef.current = window.setTimeout(
      () => setIsPulled(false),
      slide.settle(false, speed),
    );
  };

  const handleBack = () => {
    setIsPulled(true);
    onClose();
    putAway();
  };

  useEffect(() => keepOut, []);

  useEdgePull({
    isEnabled: onOpen !== undefined && isViewShown && !isOpen,
    onStart: (startedAt) => {
      keepOut();
      flushSync(() => setIsPulled(true));
      fromRef.current = slide.hold();
      slide.place(fromRef.current, startedAt);
    },
    onMove: (dx, at) => {
      slide.place(fromRef.current + dx, at);
    },
    onEnd: (at) => {
      const speed = slide.getSpeed(at);
      const x = slide.hold();
      const isFlick =
        Math.abs(speed) >= FLICK_PX_PER_MS &&
        Math.abs(x - fromRef.current) >= FLICK_MIN_PX;
      const isMostlyOut = 1 + x / slide.getWidth() >= OPEN_SHARE;
      if (!(isFlick ? speed > 0 : isMostlyOut)) {
        putAway(speed);
        return;
      }
      slide.settle(true, speed);
      onOpen?.();
      setIsPulled(false);
    },
    onCancel: () => putAway(),
  });

  if (!(isOpen || isPulled) || !isViewShown) {
    return null;
  }

  return (
    <SideSheetPanel
      {...panelProps}
      isOpen={isOpen}
      onClose={onClose}
      onBack={handleBack}
      slide={slide}
    />
  );
}

export default SideSheet;
