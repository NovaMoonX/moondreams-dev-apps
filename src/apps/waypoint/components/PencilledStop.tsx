import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import { formatClockTime } from '@/utils/formatUtils';
import { MEAL_TYPE_LABELS, TIME_BLOCK_LABELS } from '@apps/waypoint/constants';
import { EVENT_TYPE_ICONS } from '@apps/waypoint/marks';
import type { TimelineEvent } from '@apps/waypoint/types';

interface PencilledStopProps {
  event: TimelineEvent;
  onOpen: (event: TimelineEvent) => void;
}

const getWhenWord = (event: TimelineEvent) => {
  if (event.startTime) return formatClockTime(event.startTime);
  if (event.partOfDay) return TIME_BLOCK_LABELS[event.partOfDay];
  const details = event.eventDetails;
  return details && 'mealType' in details
    ? MEAL_TYPE_LABELS[details.mealType]
    : null;
};

/** A held time with no place yet: a dashed tile that opens the place picker. */
function PencilledStop({ event, onOpen }: PencilledStopProps) {
  const Icon = EVENT_TYPE_ICONS[event.eventType];
  const word = getWhenWord(event);
  const when =
    word && word.toLowerCase() !== event.title.trim().toLowerCase()
      ? word
      : null;
  const detail = [when, 'To decide'].filter(Boolean).join(' · ');
  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={`${event.title}, ${detail}, find a place`}
      data-to-decide=''
      onClick={() => onOpen(event)}
      className='border-muted-foreground/60 text-foreground! h-auto min-h-12 w-full justify-start gap-3 rounded-lg border border-dashed bg-transparent px-3 py-2 text-left font-normal'
    >
      <span className='border-muted-foreground/60 text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed'>
        <Icon className='size-3.5' aria-hidden='true' />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='line-clamp-1 font-medium'>{event.title}</span>
        <span className='text-muted-foreground line-clamp-1 text-sm'>
          {detail}
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground size-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default PencilledStop;
