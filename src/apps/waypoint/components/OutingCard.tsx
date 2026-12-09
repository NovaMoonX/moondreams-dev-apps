import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, Route } from 'lucide-react';

import EventAttendeeAvatars from '@apps/waypoint/components/EventAttendeeAvatars';
import type { TripSpace } from '@apps/waypoint/types';
import type { Outing } from '@apps/waypoint/utils/eventGroups';
import {
  formatOutingSpan,
  formatStopCount,
} from '@apps/waypoint/utils/outingFormat';

interface OutingCardProps {
  trip: TripSpace;
  outing: Outing;
  showAttendees: boolean;
  onOpen: (outing: Outing) => void;
}

/** One timeline row for an outing: its name, when it runs, how many stops and who is on it. */
function OutingCard({ trip, outing, showAttendees, onOpen }: OutingCardProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={`${outing.name}, ${formatOutingSpan(outing.startTime, outing.endTime)}, ${formatStopCount(outing.stops.length)}`}
      className='border-border bg-popover text-foreground! h-auto min-h-16 w-full justify-start gap-3 rounded-lg border px-3 py-3 text-left font-normal'
      onClick={() => onOpen(outing)}
    >
      <span
        className='bg-secondary text-secondary-foreground grid size-10 shrink-0 place-items-center rounded-xl'
        aria-hidden='true'
      >
        <Route className='size-5' />
      </span>
      <span className='min-w-0 flex-1 space-y-0.5'>
        <span className='block truncate font-semibold'>{outing.name}</span>
        <span className='text-muted-foreground block text-sm'>
          {formatOutingSpan(outing.startTime, outing.endTime)} ·{' '}
          {formatStopCount(outing.stops.length)}
        </span>
        {showAttendees && (
          <EventAttendeeAvatars
            trip={trip}
            events={outing.parent ? [outing.parent] : outing.stops}
            includeEveryone
          />
        )}
      </span>
      <ChevronRight
        className='text-muted-foreground size-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default OutingCard;
