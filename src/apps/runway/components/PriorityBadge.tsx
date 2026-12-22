import { join } from '@moondreamsdev/dreamer-ui/utils';

import PriorityMark from '@apps/runway/components/PriorityMark';
import { PRIORITY_LABELS } from '@apps/runway/constants';
import type { Priority } from '@apps/runway/types';

const TONES: Record<Priority, string> = {
  must: 'bg-(--runway-must-tint) text-(--runway-must-ink)',
  should: 'bg-(--runway-should-tint) text-(--runway-should-ink)',
  want: 'bg-(--runway-want-tint) text-(--runway-want-ink)',
};

interface PriorityBadgeProps {
  priority: Priority;
}

/** Must, Should or Want with its mark, on that mark's tint. */
function PriorityBadge({ priority }: PriorityBadgeProps) {
  return (
    <span
      className={join(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-full pr-2.5 pl-1 text-xs font-medium whitespace-nowrap',
        TONES[priority],
      )}
    >
      <PriorityMark kind={priority} size='small' />
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

export default PriorityBadge;
