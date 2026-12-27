import { join } from '@moondreamsdev/dreamer-ui/utils';
import { House, PiggyBank, Smile, Sun } from 'lucide-react';

import type { Priority } from '@apps/runway/types';

const MARKS = {
  must: {
    Icon: House,
    tone: 'bg-(--runway-must-tint) text-(--runway-must-ink)',
  },
  should: {
    Icon: PiggyBank,
    tone: 'bg-(--runway-should-tint) text-(--runway-should-ink)',
  },
  want: {
    Icon: Smile,
    tone: 'bg-(--runway-want-tint) text-(--runway-want-ink)',
  },
  free: {
    Icon: Sun,
    tone: 'bg-(--runway-free-tint) text-(--runway-free-ink)',
  },
};

interface PriorityMarkProps {
  kind: Priority | 'free';
  size?: 'small' | 'regular';
  className?: string;
}

/** A priority's (or Free to Spend's) tile, always drawn beside its word. */
function PriorityMark({
  kind,
  size = 'regular',
  className,
}: PriorityMarkProps) {
  const { Icon, tone } = MARKS[kind];
  return (
    <span
      className={join(
        'inline-grid shrink-0 place-items-center',
        size === 'small' ? 'size-4 rounded-[5px]' : 'size-5 rounded-md',
        tone,
        className,
      )}
      aria-hidden='true'
    >
      <Icon className={size === 'small' ? 'size-3' : 'size-3.5'} />
    </span>
  );
}

export default PriorityMark;
