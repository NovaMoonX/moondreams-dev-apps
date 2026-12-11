import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { GripVertical } from 'lucide-react';

import { formatClockTime } from '@/utils/formatUtils';
import {
  canShiftWithinDay,
  getStartMinutes,
  toClock,
} from '@apps/waypoint/utils/shift';
import type { TimelineEvent } from '@apps/waypoint/types';

const SNAP_MINUTES = 15;
const PX_PER_MINUTE = 2;

interface Drag {
  startY: number;
  x: number;
  y: number;
}

interface DragTimeHandleProps {
  event: TimelineEvent;
  /** Called once with the minutes to move by; the caller writes and shows the Undo. */
  onShift: (minutes: number) => void;
}

/** A desktop grip: drag it up or down to move an event's start in 15-minute steps; the arrow keys do the same. */
function DragTimeHandle({ event, onShift }: DragTimeHandleProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const start = getStartMinutes(event);
  const isDragging = drag !== null;

  const getMinutes = (current: Drag) =>
    Math.round((current.y - current.startY) / PX_PER_MINUTE / SNAP_MINUTES) *
    SNAP_MINUTES;

  const update = (next: Drag | null) => {
    dragRef.current = next;
    setDrag(next);
  };

  useEffect(() => {
    if (!isDragging) return;
    const handleKeyDown = (keyEvent: globalThis.KeyboardEvent) => {
      if (keyEvent.key !== 'Escape') return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      dragRef.current = null;
      setDrag(null);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isDragging]);

  if (start === null) return null;

  const minutes = drag === null ? 0 : getMinutes(drag);
  const isAllowed = canShiftWithinDay(event, minutes);
  const label = isAllowed
    ? formatClockTime(toClock(start + minutes))
    : 'Can’t move past midnight';

  const handlePointerDown = (pointerEvent: PointerEvent<HTMLButtonElement>) => {
    if (pointerEvent.button !== 0) return;
    pointerEvent.currentTarget.setPointerCapture(pointerEvent.pointerId);
    update({
      startY: pointerEvent.clientY,
      x: pointerEvent.clientX,
      y: pointerEvent.clientY,
    });
  };
  const handlePointerMove = (pointerEvent: PointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (current === null) return;
    update({ ...current, x: pointerEvent.clientX, y: pointerEvent.clientY });
  };
  const handlePointerUp = () => {
    const current = dragRef.current;
    update(null);
    if (current === null) return;
    const moved = getMinutes(current);
    if (moved !== 0 && canShiftWithinDay(event, moved)) onShift(moved);
  };
  const handleKeyDown = (keyEvent: KeyboardEvent<HTMLButtonElement>) => {
    if (keyEvent.key !== 'ArrowUp' && keyEvent.key !== 'ArrowDown') return;
    keyEvent.preventDefault();
    const step = keyEvent.key === 'ArrowUp' ? -SNAP_MINUTES : SNAP_MINUTES;
    if (!keyEvent.repeat && canShiftWithinDay(event, step)) onShift(step);
  };

  return (
    <>
      <Button
        type='button'
        variant='tertiary'
        size='sm'
        data-no-swipe=''
        aria-label='Drag to change time'
        title='Drag to change time'
        className="text-muted-foreground relative ml-2 size-10 cursor-grab touch-none justify-center p-0 active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => update(null)}
        onKeyDown={handleKeyDown}
      >
        <GripVertical className='h-4 w-4' aria-hidden='true' />
      </Button>
      {drag !== null &&
        createPortal(
          <div
            role='status'
            className='bg-foreground text-background pointer-events-none fixed z-30 -translate-x-full -translate-y-1/2 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap shadow-md'
            style={{ left: drag.x - 16, top: drag.y }}
          >
            {label}
          </div>,
          document.body,
        )}
    </>
  );
}

export default DragTimeHandle;
