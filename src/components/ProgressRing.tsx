import type { ReactNode } from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

interface ProgressRingProps {
  /** How far along, 0 to 1. */
  value: number;
  /** The ring's outer size in pixels; the child fills what is inside the stroke. */
  size: number;
  strokeWidth?: number;
  /** `alert` draws the ring in the attention colour with a halo that pulses (and holds still under reduced motion). */
  tone?: 'default' | 'alert';
  children: ReactNode;
  className?: string;
}

/** A round picture (a photo, an avatar) with a ring around it that fills clockwise from the top as something progresses. */
function ProgressRing({
  value,
  size,
  strokeWidth = 3,
  tone = 'default',
  children,
  className,
}: ProgressRingProps) {
  const radius = (size - strokeWidth) / 2;
  const length = 2 * Math.PI * radius;
  const filled = Math.min(Math.max(value, 0), 1);
  const inner = size - strokeWidth * 2 - 2;

  return (
    <span
      className={join(
        'relative inline-grid shrink-0 place-items-center',
        tone === 'alert'
          ? 'text-[var(--progress-ring-alert,var(--color-destructive))]'
          : 'text-[var(--progress-ring,var(--color-primary))]',
        className,
      )}
      style={{ width: size, height: size }}
    >
      {tone === 'alert' && (
        <span
          aria-hidden='true'
          className='pointer-events-none absolute -inset-[3px] rounded-full border-2 border-current motion-safe:animate-pulse'
        />
      )}
      <svg
        aria-hidden='true'
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className='absolute inset-0 -rotate-90'
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill='none'
          strokeWidth={strokeWidth}
          className='stroke-border'
        />
        {filled > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill='none'
            stroke='currentColor'
            strokeWidth={strokeWidth}
            strokeLinecap='round'
            strokeDasharray={`${length * filled} ${length}`}
          />
        )}
      </svg>
      <span
        className='relative inline-flex overflow-hidden rounded-full'
        style={{ width: inner, height: inner }}
      >
        {children}
      </span>
    </span>
  );
}

export default ProgressRing;
