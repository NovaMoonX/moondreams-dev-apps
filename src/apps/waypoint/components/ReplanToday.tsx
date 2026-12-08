import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  Archive,
  CalendarDays,
  ChevronDown,
  Clock,
  Eye,
  Search,
} from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import Subview from '@/components/Subview';
import { useAppSelector } from '@/store';
import { getLocalDayIndex } from '@/utils/dateRangeUtils';
import { formatClockTime } from '@/utils/formatUtils';

import FindPlaceSheet, {
  type NearbyRequest,
} from '@apps/waypoint/components/FindPlaceSheet';
import QuickAdd from '@apps/waypoint/components/QuickAdd';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { selectStays } from '@apps/waypoint/store/selectors';
import type { Stay, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getEventBadge } from '@apps/waypoint/utils/eventBadge';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import { getRemainingToday } from '@apps/waypoint/utils/remainingToday';
import {
  getEventTime,
  getStayTime,
  toTripDayTime,
} from '@apps/waypoint/utils/tripTime';

interface ReplanTodayProps {
  trip: TripSpace;
  events: TimelineEvent[];
  currentUserId: string;
  now: number;
  onClose: () => void;
  onChangeTime: (event: TimelineEvent) => void;
  onMoveToDay: (event: TimelineEvent) => void;
  onArchive: (event: TimelineEvent) => void;
  onOpenEvent: (event: TimelineEvent) => void;
}

/** The next free half hour after `now`, in the trip's own zone, never past 23:30. */
const getNextHalfHour = (
  trip: TripSpace,
  remaining: TimelineEvent[],
  now: number,
) => {
  const { time } = toTripDayTime(trip, now);
  const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const taken = new Set(
    remaining.map((event) => getEventTime(trip, event).startTime),
  );
  const toClock = (total: number) =>
    `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  const firstFree = (total: number): number =>
    total >= 23 * 60 + 30
      ? 23 * 60 + 30
      : taken.has(toClock(total))
        ? firstFree(total + 30)
        : total;
  return toClock(firstFree(Math.ceil((minutes + 1) / 30) * 30));
};

/** The stay open today, else the first one: where "near" falls back to when no stop has a place. */
const getTodayStay = (trip: TripSpace, stays: Stay[], todayIndex: number) =>
  stays.find((stay) => {
    const { checkIn, checkOut } = getStayTime(trip, stay);
    return (
      checkIn.dayIndex !== null &&
      checkOut.dayIndex !== null &&
      checkIn.dayIndex <= todayIndex &&
      checkOut.dayIndex >= todayIndex
    );
  }) ??
  stays[0] ??
  null;

function ReplanToday({
  trip,
  events,
  currentUserId,
  now,
  onClose,
  onChangeTime,
  onMoveToDay,
  onArchive,
  onOpenEvent,
}: ReplanTodayProps) {
  const stays = useAppSelector(selectStays);
  const [openId, setOpenId] = useState<string | null>(null);
  const [nearby, setNearby] = useState<NearbyRequest | null>(null);
  const todayIndex = getLocalDayIndex(trip.startDate, now);
  const remaining = getRemainingToday(trip, events, now);
  const withPlace = remaining.filter(
    (event) => event.latitude !== null && event.longitude !== null,
  );
  const isStarted = (event: TimelineEvent) =>
    (getEventTime(trip, event).startMs ?? Number.MAX_SAFE_INTEGER) <= now;
  const anchor =
    withPlace.find(isStarted) ??
    withPlace.find((event) => !isStarted(event)) ??
    null;
  const stay = getTodayStay(trip, stays, todayIndex);
  const anchorPoint = anchor
    ? { lat: anchor.latitude as number, lng: anchor.longitude as number }
    : stay && stay.latitude !== null && stay.longitude !== null
      ? { lat: stay.latitude, lng: stay.longitude }
      : null;
  const placeName =
    (anchor && (anchor.locationName ?? anchor.title)) ??
    stay?.name ??
    trip.city?.name ??
    'you';

  const renderRow = (event: TimelineEvent) => {
    const { startTime, endTime } = getEventTime(trip, event);
    const isOpen = openId === event.id;
    const timeText = () => {
      if (startTime === null) return 'No time yet';
      if (!isStarted(event)) return formatClockTime(startTime);
      return endTime === null ? 'Now' : `Now · until ${formatClockTime(endTime)}`;
    };
    return (
      <li key={event.id}>
        <div className='flex items-center'>
          <Button
            type='button'
            variant='tertiary'
            aria-expanded={isOpen}
            onClick={() => setOpenId(isOpen ? null : event.id)}
            className='h-auto min-w-0 flex-1 justify-start gap-3 rounded-none px-3 py-2.5 text-left transition-none'
          >
            <span
              aria-hidden
              className='bg-muted flex h-6 w-6 shrink-0 items-center justify-center rounded-full'
            >
              <WaypointMark
                mark={getEventBadge(event).mark}
                className='h-3.5 w-3.5'
              />
            </span>
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-sm font-medium'>
                {formatEventTitle(event)}
              </span>
              <span className='text-muted-foreground block truncate text-xs'>
                {[timeText(), event.locationName]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className={join(
                'text-muted-foreground h-4 w-4 shrink-0 transition-transform',
                isOpen && 'rotate-180',
              )}
            />
          </Button>
          {startTime && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='relative mr-1 shrink-0 before:absolute before:-inset-2 before:content-[""] max-[399px]:size-10 max-[399px]:justify-center max-[399px]:p-0 max-[399px]:before:hidden'
              onClick={() => onChangeTime(event)}
            >
              <Clock className='h-3.5 w-3.5' aria-hidden='true' />
              <span className='max-[399px]:sr-only'>Change time</span>
            </Button>
          )}
        </div>
        {isOpen && (
          <div className='border-border space-y-1 border-t p-2'>
            <ActionRow
              icon={<Eye className='size-4' aria-hidden='true' />}
              label='See details'
              onClick={() => onOpenEvent(event)}
            />
            <ActionRow
              icon={<CalendarDays className='size-4' aria-hidden='true' />}
              label='Move to another day'
              onClick={() => onMoveToDay(event)}
            />
            <ActionRow
              icon={<Archive className='size-4' aria-hidden='true' />}
              label='Archive'
              onClick={() => onArchive(event)}
            />
          </div>
        )}
      </li>
    );
  };

  return (
    <Subview overlay title='Replan today' onClose={onClose}>
      <div className='space-y-6 pb-6'>
        <p className='text-muted-foreground text-sm'>
          {`From now · ${remaining.length} left today`}
        </p>
        {remaining.length > 0 ? (
          <ul className='divide-border border-border divide-y overflow-hidden rounded-xl border'>
            {remaining.map(renderRow)}
          </ul>
        ) : (
          <p className='text-muted-foreground text-sm'>
            Nothing left on today. Add something below.
          </p>
        )}
        <QuickAdd
          trip={trip}
          events={events}
          currentUserId={currentUserId}
          defaultDayIndex={todayIndex}
          todayIndex={todayIndex}
          canAddForEveryone
        />
        <ActionRow
          icon={<Search className='size-4' aria-hidden='true' />}
          label='Find something nearby'
          subtitle={`Your ideas first, then places near ${placeName}`}
          hasChevron
          onClick={() =>
            setNearby({
              dayIndex: todayIndex,
              startTime: getNextHalfHour(trip, remaining, now),
              bias: anchorPoint,
              biasLabel: anchor || stay ? placeName : null,
            })
          }
        />
        {nearby && (
          <FindPlaceSheet
            event={null}
            nearby={nearby}
            onClose={() => setNearby(null)}
            trip={trip}
            events={events}
            currentUserId={currentUserId}
            canChange
            onEdit={onOpenEvent}
          />
        )}
      </div>
    </Subview>
  );
}

export default ReplanToday;
