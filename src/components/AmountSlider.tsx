import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { join } from '@moondreamsdev/dreamer-ui/utils';

interface AmountSliderProps {
  /** Names the slider for a screen reader. */
  label: string;
  value: number;
  max: number;
  /** How far the handle can go now, when that is short of `max`; the track keeps its scale. */
  limit?: number;
  step?: number;
  /** Turns a dragged position into the value it stands for; rounds to `step` by default. */
  snap?: (raw: number) => number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  disabled?: boolean;
  className?: string;
}

const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};
const PAGE_KEYS: Record<string, number> = { PageDown: -1, PageUp: 1 };

/** A one-handle slider from zero to a maximum, dragged on touch or moved with the keys, with a 44px target; a swipe view never takes its drag. */
function AmountSlider({
  label,
  value,
  max,
  limit = max,
  step = 1,
  snap,
  onChange,
  formatValue = String,
  disabled = false,
  className,
}: AmountSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const span = Math.max(max, 1);
  const cap = Math.min(max, Math.max(0, limit));
  const clamp = (raw: number) => Math.min(cap, Math.max(0, raw));
  const snapped =
    snap ?? ((raw: number) => clamp(Math.round(raw / step) * step));
  const position = `${(Math.min(max, Math.max(0, value)) / span) * 100}%`;

  const follow = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const fraction = Math.min(
      1,
      Math.max(0, (clientX - rect.left) / rect.width),
    );
    onChange(clamp(snapped(fraction * span)));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    setIsDragging(true);
    follow(event.clientX);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (isDragging) follow(event.clientX);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const page = Math.max(step, Math.round(span / 10 / step) * step);
    const target =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? cap
          : PAGE_KEYS[event.key] !== undefined
            ? value + PAGE_KEYS[event.key] * page
            : KEY_STEPS[event.key] === undefined
              ? null
              : value + KEY_STEPS[event.key] * step;
    if (target === null) return;
    event.preventDefault();
    onChange(clamp(target));
  };

  return (
    <div
      data-no-swipe=''
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onLostPointerCapture={() => setIsDragging(false)}
      className={join(
        'relative h-11 touch-none px-3 select-none',
        disabled ? 'opacity-60' : 'cursor-pointer',
        className,
      )}
    >
      <div ref={trackRef} className='relative h-full'>
        <span className='bg-muted-foreground/25 absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full' />
        <span
          className='bg-primary absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full'
          style={{ width: position }}
        />
        <div
          role='slider'
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-disabled={disabled || undefined}
          aria-valuemin={0}
          aria-valuemax={cap}
          aria-valuenow={value}
          aria-valuetext={formatValue(value)}
          onKeyDown={onKeyDown}
          className={join(
            'bg-background border-primary focus-visible:ring-primary/60 absolute top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[5px] shadow-sm focus-visible:ring-2 focus-visible:outline-none',
            isDragging && 'scale-110',
          )}
          style={{ left: position }}
        />
      </div>
    </div>
  );
}

export default AmountSlider;
