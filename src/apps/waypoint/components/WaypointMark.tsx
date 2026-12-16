import type { ReactNode } from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getMarkParts, type MarkRef } from '@apps/waypoint/marks';

interface WaypointMarkProps {
  mark: MarkRef;
  /** Sizes the icon; the emoji takes its size from the text around it. */
  className?: string;
  /** The words the mark leads: today's emoji then a space, or the icon then the words. */
  children?: ReactNode;
}

function WaypointMark({ mark, className, children }: WaypointMarkProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const { Icon, emoji } = getMarkParts(mark);
  const hasWords = children !== undefined;

  if (hasEmoji) {
    return hasWords ? (
      <>
        <span aria-hidden='true'>{emoji}</span> {children}
      </>
    ) : (
      <span aria-hidden='true'>{emoji}</span>
    );
  }
  const icon = (
    <Icon aria-hidden='true' className={join('h-4 w-4 shrink-0', className)} />
  );
  return hasWords ? (
    <span className='inline-flex min-w-0 items-center gap-1.5'>
      {icon}
      {children}
    </span>
  ) : (
    icon
  );
}

export default WaypointMark;
