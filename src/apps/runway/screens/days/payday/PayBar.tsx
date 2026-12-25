import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SectionDivider from '@/components/SectionDivider';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents } from '@/utils/moneyUtils';
import { DRAFT_WORDS, PRIORITY_LABELS } from '@apps/runway/constants';
import type { getPaySplit } from '@apps/runway/utils/homeCards';
import type { Cents, Priority } from '@apps/runway/types';

interface PayBarProps {
  split: ReturnType<typeof getPaySplit>;
  groups: readonly {
    priority: Priority;
    totalCents: Cents;
    noteCount: number;
    hasFix: boolean;
    rows: ReactNode;
  }[];
}

function PartName({ part, label }: { part: string; label: string }) {
  return (
    <span className='text-muted-foreground flex items-center gap-1.5 text-sm'>
      <span
        className='size-2.5 shrink-0 rounded-full'
        style={{ background: `var(--runway-${part}-ink)` }}
        aria-hidden='true'
      />
      {label}
    </span>
  );
}

function PayBar({ split, groups }: PayBarProps) {
  const { isHidden } = useValuesHidden();
  const [chosen, setChosen] = useState<Partial<Record<Priority, boolean>>>({});
  const baseId = useId();
  const isOpen = (group: PayBarProps['groups'][number]) =>
    chosen[group.priority] ?? group.noteCount > 0;
  const freeCents =
    split.parts.find((part) => part.part === 'free')?.cents ?? 0;
  return (
    <>
      <div
        className='bg-muted flex h-3 gap-0.5 overflow-hidden rounded-full'
        aria-hidden='true'
      >
        {!isHidden &&
          split.parts
            .filter((part) => part.cents > 0)
            .map(({ part, cents }) => (
              <span
                key={part}
                style={{
                  width: `${(cents / split.drawnCents) * 100}%`,
                  background: `var(--runway-${part}-ink)`,
                }}
              />
            ))}
      </div>
      <ul className='flex flex-wrap gap-2'>
        {groups.map((group) => (
          <li key={group.priority} className='relative min-w-24 flex-1'>
            {group.hasFix && !isHidden && (
              <span className='bg-card border-border pointer-events-none absolute -top-2 -right-1 z-10 rounded-full border p-0.5'>
                <TriangleAlert
                  className='text-warning size-3.5'
                  aria-hidden='true'
                />
              </span>
            )}
            <Button
              type='button'
              variant='tertiary'
              aria-expanded={isOpen(group)}
              aria-controls={`${baseId}-${group.priority}`}
              className={join(
                'border-border text-foreground! h-auto min-h-14 w-full flex-col items-start gap-0 rounded-2xl border px-3 py-2 text-left font-normal',
                isOpen(group) ? 'bg-accent' : 'bg-card',
              )}
              onClick={() =>
                setChosen({ ...chosen, [group.priority]: !isOpen(group) })
              }
            >
              <span className='flex w-full items-center justify-between gap-1'>
                <PartName
                  part={group.priority}
                  label={PRIORITY_LABELS[group.priority]}
                />
                {group.hasFix && !isHidden && (
                  <span className='sr-only'>{DRAFT_WORDS.partNeedsFix}</span>
                )}
                <ChevronDown
                  className={join(
                    'text-muted-foreground size-4 shrink-0',
                    isOpen(group) && 'rotate-180',
                  )}
                  aria-hidden='true'
                />
              </span>
              <span className='font-semibold whitespace-nowrap tabular-nums'>
                <SensitiveValue>{formatCents(group.totalCents)}</SensitiveValue>
              </span>
            </Button>
          </li>
        ))}
        {!isHidden && freeCents > 0 && (
          <li className='flex min-h-14 min-w-24 flex-1 flex-col justify-center px-3 py-2'>
            <PartName part='free' label={DRAFT_WORDS.dayLeft} />
            <span className='font-semibold whitespace-nowrap tabular-nums'>
              <SensitiveValue>{formatCents(freeCents)}</SensitiveValue>
            </span>
          </li>
        )}
      </ul>
      {groups.map((group) => (
        <div
          key={group.priority}
          id={`${baseId}-${group.priority}`}
          className={join('space-y-2', !isOpen(group) && 'hidden')}
        >
          <SectionDivider label={PRIORITY_LABELS[group.priority]} />
          <ul className='border-border divide-border bg-card divide-y overflow-hidden rounded-2xl border'>
            {group.rows}
          </ul>
        </div>
      ))}
    </>
  );
}

export default PayBar;
