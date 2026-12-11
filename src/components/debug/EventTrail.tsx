import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight } from 'lucide-react';

import { useNow } from '@/hooks/useNow';
import { formatTimeAgo } from '@/utils/formatUtils';

export interface EventTrailItem {
  id: string;
  at: number;
  title: string;
  detail?: string | null;
  tone?: 'default' | 'warning';
  onOpen?: () => void;
}

interface EventTrailProps {
  items: EventTrailItem[];
  emptyText?: string;
}

const formatAbsolute = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** What happened and when, newest first; a row with `onOpen` opens its record. Place it inside a debug-only surface. */
function EventTrail({
  items,
  emptyText = 'Nothing has happened yet.',
}: EventTrailProps) {
  const now = useNow();
  if (items.length === 0) {
    return <p className='text-muted-foreground text-sm'>{emptyText}</p>;
  }
  const sorted = [...items].sort((a, b) => b.at - a.at);

  return (
    <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border'>
      {sorted.map((item) => {
        const body = (
          <span className='min-w-0 flex-1'>
            <span
              className={join(
                'block text-[15px] leading-5 font-medium wrap-break-word',
                item.tone === 'warning' && 'text-warning',
              )}
            >
              {item.title}
            </span>
            <span className='text-muted-foreground block text-[13px] leading-4 font-normal wrap-break-word'>
              {item.detail ? `${item.detail} · ` : ''}
              {formatAbsolute(item.at)} · {formatTimeAgo(item.at, now, true)}
            </span>
          </span>
        );
        const chevron = item.onOpen && (
          <ChevronRight
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        );
        return (
          <li key={item.id}>
            {item.onOpen ? (
              <Button
                type='button'
                variant='tertiary'
                rounded='none'
                className='text-foreground! h-auto min-h-11 w-full justify-start gap-3 py-2 text-left font-normal whitespace-normal'
                onClick={item.onOpen}
              >
                {body}
                {chevron}
              </Button>
            ) : (
              <div className='flex min-h-11 items-center gap-3 px-4 py-2'>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default EventTrail;
