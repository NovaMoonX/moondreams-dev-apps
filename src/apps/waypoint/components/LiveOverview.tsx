import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight } from 'lucide-react';

import FallbackImage from '@/components/FallbackImage';
import { formatClockTime } from '@/utils/formatUtils';
import { getDisplayImage } from '@/utils/enrichmentUtils';

import BeforeYouHeadOut from '@apps/waypoint/components/BeforeYouHeadOut';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import type { HeadsUp } from '@apps/waypoint/hooks/useHeadsUp';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getEventBadge } from '@apps/waypoint/utils/eventBadge';
import {
  getHeadsUpWeight,
  type HeadsUpLine,
} from '@apps/waypoint/utils/headsUp';
import {
  formatEventStartTime,
  getEventTime,
} from '@apps/waypoint/utils/tripTime';

interface LiveOverviewProps {
  trip: TripSpace;
  currentUserId: string;
  todayIndex: number;
  headsUp: HeadsUp;
  activeEvent: TimelineEvent | null;
  upNextEvent: TimelineEvent | null;
  onOpenEvent: (event: TimelineEvent) => void;
  onOpenEventById: (eventId: string) => void;
  onOpenToDo: (itemId: string) => void;
  onOpenWeather: (line: HeadsUpLine) => void;
}

function LiveOverview({
  trip,
  currentUserId,
  todayIndex,
  headsUp,
  activeEvent,
  upNextEvent,
  onOpenEvent,
  onOpenEventById,
  onOpenToDo,
  onOpenWeather,
}: LiveOverviewProps) {
  const [held, setHeld] = useState<HeadsUpLine[]>([]);
  const weight =
    headsUp.weight ??
    getHeadsUpWeight(
      held,
      headsUp.window,
      headsUp.firstEventStart,
      headsUp.now,
    );
  const position = weight?.position ?? null;
  const block = (
    <BeforeYouHeadOut
      trip={trip}
      currentUserId={currentUserId}
      headsUp={{ ...headsUp, weight }}
      held={held}
      onHeldChange={setHeld}
      onOpenToDo={onOpenToDo}
      onOpenEvent={onOpenEventById}
      onOpenWeather={onOpenWeather}
    />
  );
  const startOf = (event: TimelineEvent) => formatEventStartTime(trip, event);
  const nextTime = upNextEvent ? getEventTime(trip, upNextEvent) : null;
  const isNextToday = nextTime?.dayIndex === todayIndex;
  const imageUrl = upNextEvent ? getDisplayImage(upNextEvent) : null;
  const isCompact = position === 'LEAD';
  const activeEnd = activeEvent
    ? getEventTime(trip, activeEvent).endTime
    : null;

  return (
    <div className='space-y-4'>
      {position === 'LEAD' && block}
      <section aria-label='Now and next' className='space-y-2'>
        {activeEvent && (
          <Button
            type='button'
            variant='tertiary'
            onClick={() => onOpenEvent(activeEvent)}
            className='h-auto min-h-10 w-full justify-start gap-2 rounded-lg px-1 py-1.5 text-left text-sm'
          >
            <span className='font-semibold text-emerald-700 dark:text-emerald-400'>
              Now
            </span>
            <span className='min-w-0 flex-1 truncate font-medium'>
              {activeEvent.title}
            </span>
            {activeEnd && (
              <span className='text-muted-foreground shrink-0 text-xs'>
                until {formatClockTime(activeEnd)}
              </span>
            )}
          </Button>
        )}
        {upNextEvent && isNextToday && (
          <Button
            type='button'
            variant='tertiary'
            onClick={() => onOpenEvent(upNextEvent)}
            className={join(
              'h-auto w-full flex-col items-stretch gap-0 overflow-hidden p-0 text-left',
              isCompact
                ? 'rounded-lg'
                : 'border-border bg-card rounded-2xl border',
            )}
          >
            {!isCompact && imageUrl && (
              <FallbackImage
                src={imageUrl}
                alt=''
                className='h-28 w-full object-cover'
              />
            )}
            <span
              className={join(
                'flex items-center gap-3',
                isCompact ? 'min-h-16 px-1 py-2' : 'p-3',
              )}
            >
              <span className='bg-muted flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg'>
                {isCompact && imageUrl ? (
                  <FallbackImage
                    src={imageUrl}
                    alt=''
                    className='h-full w-full object-cover'
                    fallback={
                      <WaypointMark
                        mark={getEventBadge(upNextEvent).mark}
                        className='h-5 w-5'
                      />
                    }
                  />
                ) : (
                  <WaypointMark
                    mark={getEventBadge(upNextEvent).mark}
                    className='h-5 w-5'
                  />
                )}
              </span>
              <span className='min-w-0 flex-1'>
                <span className='text-muted-foreground block text-xs font-medium'>
                  Next up
                </span>
                <span className='line-clamp-2 text-sm font-semibold'>
                  {startOf(upNextEvent)} · {upNextEvent.title}
                </span>
                {upNextEvent.locationName && (
                  <span className='text-muted-foreground block truncate text-xs'>
                    {upNextEvent.locationName}
                  </span>
                )}
              </span>
              <ChevronRight
                aria-hidden
                className='text-muted-foreground h-4 w-4 shrink-0'
              />
            </span>
          </Button>
        )}
        {!activeEvent && !isNextToday && (
          <div className='px-1'>
            <p className='text-sm font-semibold'>Nothing else today</p>
            {upNextEvent && nextTime?.dayIndex === todayIndex + 1 && (
              <Button
                type='button'
                variant='tertiary'
                onClick={() => onOpenEvent(upNextEvent)}
                className='text-muted-foreground h-auto min-h-10 w-full justify-start px-0 py-1 text-left text-sm'
              >
                Tomorrow {startOf(upNextEvent)} · {upNextEvent.title}
              </Button>
            )}
          </div>
        )}
      </section>
      {position === 'BELOW' && block}
    </div>
  );
}

export default LiveOverview;
