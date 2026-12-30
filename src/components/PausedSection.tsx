import { join } from '@moondreamsdev/dreamer-ui/utils';
import type { ReactNode } from 'react';

interface PausedSectionProps {
  isPaused: boolean;
  className?: string;
  children: ReactNode;
}

/** Part of a page a mode (picking several rows) can't act on: faded and out of reach while paused, kept in place so nothing below it moves. */
export function PausedSection({
  isPaused,
  className,
  children,
}: PausedSectionProps) {
  return (
    <div
      inert={isPaused}
      className={join('empty:hidden', isPaused && 'opacity-50', className)}
    >
      {children}
    </div>
  );
}

export default PausedSection;
