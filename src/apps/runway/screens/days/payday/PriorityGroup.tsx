import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SensitiveValue from '@/components/SensitiveValue';
import { formatCents } from '@/utils/moneyUtils';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  PAYDAY_WORDS,
  PRIORITY_LABELS,
  PRIORITY_MEANINGS,
} from '@apps/runway/constants';
import type { Cents, Priority } from '@apps/runway/types';

interface PriorityGroupProps {
  priority: Priority;
  totalCents: Cents;
  noteCount: number;
  children: ReactNode;
}

function PriorityGroup({
  priority,
  totalCents,
  noteCount,
  children,
}: PriorityGroupProps) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const bodyId = useId();
  const isOpen = chosen ?? noteCount > 0;
  return (
    <div className='border-border overflow-hidden rounded-2xl border bg-(--color-card)'>
      <Button
        type='button'
        variant='tertiary'
        aria-expanded={isOpen}
        aria-controls={bodyId}
        className='text-foreground! h-auto min-h-14 w-full justify-start gap-3 rounded-none px-3 py-2 text-left font-normal whitespace-normal'
        onClick={() => setChosen(!isOpen)}
      >
        <PriorityMark kind={priority} />
        <span className='min-w-0 flex-1'>
          <span className='block font-medium'>{PRIORITY_LABELS[priority]}</span>
          <span className='text-muted-foreground block text-sm'>
            {PRIORITY_MEANINGS[priority]}
          </span>
        </span>
        <span className='shrink-0 text-right'>
          <span className='block font-semibold whitespace-nowrap tabular-nums'>
            <SensitiveValue>{formatCents(totalCents)}</SensitiveValue>
          </span>
          {noteCount > 0 && (
            <span className='text-muted-foreground block text-xs whitespace-nowrap'>
              {PAYDAY_WORDS.notes(noteCount)}
            </span>
          )}
        </span>
        <ChevronDown
          className={join(
            'text-muted-foreground size-4 shrink-0',
            isOpen && 'rotate-180',
          )}
          aria-hidden='true'
        />
      </Button>
      <ul
        id={bodyId}
        className={join(
          'border-border divide-border divide-y border-t',
          !isOpen && 'hidden',
        )}
      >
        {children}
      </ul>
    </div>
  );
}

export default PriorityGroup;
