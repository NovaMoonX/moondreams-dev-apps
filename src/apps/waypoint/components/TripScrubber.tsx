import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight, Flag, House, Thermometer } from 'lucide-react';

import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { formatClockTime } from '@/utils/formatUtils';

import EventMark from '@apps/waypoint/components/EventMark';
import type { Stay, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import {
  buildScrubberNotches,
  formatScrubberEvent,
  getDayGap,
  getDayStepIndex,
  getNearestNotchIndex,
  getNotchValueText,
  getNowOffset,
  getScrubberDayLine,
  getScrubberStayLine,
  getTrackX,
} from '@apps/waypoint/utils/scrubber';
import {
  formatEventStartTime,
  toTripDayTime,
} from '@apps/waypoint/utils/tripTime';

interface TripScrubberProps {
  trip: TripSpace;
  currentUserId: string;
  /** Sorted, as the timeline shows them. */
  events: TimelineEvent[];
  stays: Stay[];
  now: number;
  /** The day's forecast high, already loaded; `null` when there is none. */
  getHigh: (dayIndex: number) => number | null;
  onOpenEvent: (event: TimelineEvent) => void;
  onViewDay: (dayIndex: number) => void;
}

const PREVIEW_MS = 4000;
const DAY_MS = 86_400_000;
const weekdayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});
const dayOfMonthFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  timeZone: 'UTC',
});

/** The live Overview's "Day 3 of 4" strip: drag or step through the viewer's events to preview any point of the trip. */
function TripScrubber({
  trip,
  currentUserId,
  events,
  stays,
  now,
  getHigh,
  onOpenEvent,
  onViewDay,
}: TripScrubberProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [shownKey, setShownKey] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(track);
    return () => observer.disconnect();
  }, []);
  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const layout = useMemo(
    () => buildScrubberNotches(trip, events, currentUserId, width),
    [trip, events, currentUserId, width],
  );
  const trackWidth = width ?? 0;
  const { dayCount, notches } = layout;
  const xOf = (dayIndex: number, offset: number) =>
    getTrackX(trackWidth, dayCount, dayIndex, offset);
  const tripNow = useMemo(() => toTripDayTime(trip, now), [trip, now]);
  const nowPosition = getNowOffset(layout, tripNow.dayIndex, tripNow.time);
  const nowX = xOf(nowPosition.dayIndex, nowPosition.offset);
  const notchXs = notches.map((notch) => xOf(notch.dayIndex, notch.offset));
  const nowIndex = notchXs.filter((x) => x <= nowX).length - 1;
  const foundIndex =
    shownKey === null
      ? -1
      : notches.findIndex((notch) => notch.key === shownKey);
  const shownIndex = foundIndex === -1 ? null : foundIndex;
  const shownNotch = shownIndex === null ? null : notches[shownIndex];
  const isShowing = isOpen && shownIndex !== null;
  const knobX = isShowing && shownIndex !== null ? notchXs[shownIndex] : nowX;
  const currentDay = Math.min(dayCount, Math.max(1, tripNow.dayIndex + 1));
  const lastDay = trip.startDate + (dayCount - 1) * DAY_MS;
  const restText = `Day ${currentDay} of ${dayCount}, ${weekdayFormat.format(trip.startDate + (currentDay - 1) * DAY_MS)}`;

  const clearTimer = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  };
  const close = () => {
    clearTimer();
    setIsOpen(false);
  };
  const closeLater = () => {
    clearTimer();
    timerRef.current = window.setTimeout(() => setIsOpen(false), PREVIEW_MS);
  };
  const show = (index: number) => {
    const previous =
      isShowing && shownIndex !== null ? notches[shownIndex] : null;
    if (
      (!previous || index !== shownIndex) &&
      navigator.userActivation?.hasBeenActive !== false
    ) {
      navigator.vibrate?.(
        previous && previous.dayIndex !== notches[index].dayIndex ? 20 : 8,
      );
    }
    clearTimer();
    setShownKey(notches[index].key);
    setIsOpen(true);
  };
  const indexAt = (clientX: number) => {
    const left = trackRef.current?.getBoundingClientRect().left ?? 0;
    return getNearestNotchIndex(layout, trackWidth, clientX - left);
  };

  const handlePointerDown = (pointerEvent: PointerEvent<HTMLDivElement>) => {
    if (
      notches.length === 0 ||
      !pointerEvent.isPrimary ||
      pointerEvent.button !== 0
    )
      return;
    pointerEvent.currentTarget.setPointerCapture(pointerEvent.pointerId);
    setIsDragging(true);
    show(indexAt(pointerEvent.clientX));
  };
  const handlePointerMove = (pointerEvent: PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !pointerEvent.isPrimary) return;
    const index = indexAt(pointerEvent.clientX);
    if (index !== shownIndex) show(index);
  };
  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    closeLater();
  };

  const handleKeyDown = (keyEvent: KeyboardEvent<HTMLDivElement>) => {
    if (keyEvent.altKey || keyEvent.ctrlKey || keyEvent.metaKey) return;
    const from = isShowing && shownIndex !== null ? shownIndex : nowIndex;
    const last = notches.length - 1;
    const steps: Record<string, () => number> = {
      ArrowRight: () => Math.min(last, isShowing ? from + 1 : nowIndex + 1),
      ArrowUp: () => Math.min(last, isShowing ? from + 1 : nowIndex + 1),
      ArrowLeft: () => Math.max(0, isShowing ? from - 1 : nowIndex),
      ArrowDown: () => Math.max(0, isShowing ? from - 1 : nowIndex),
      PageUp: () => getDayStepIndex(layout, from, 1),
      PageDown: () => getDayStepIndex(layout, from, -1),
      Home: () => 0,
      End: () => last,
    };
    if (keyEvent.key === 'Escape' && isShowing) {
      keyEvent.preventDefault();
      close();
      return;
    }
    const enterEvent = shownNotch
      ? (shownNotch.event ?? layout.eventsByDay[shownNotch.dayIndex][0] ?? null)
      : null;
    if (keyEvent.key === 'Enter' && isShowing && enterEvent) {
      keyEvent.preventDefault();
      afterBackLayersClose(() => {
        close();
        onOpenEvent(enterEvent);
      });
      return;
    }
    const step = steps[keyEvent.key];
    if (!step || notches.length === 0) return;
    keyEvent.preventDefault();
    show(step());
    closeLater();
  };

  const openEvent = (event: TimelineEvent) =>
    afterBackLayersClose(() => {
      close();
      onOpenEvent(event);
    });

  const renderPreview = () => {
    if (shownNotch === null) return null;
    const dayEvents = layout.eventsByDay[shownNotch.dayIndex];
    const high = getHigh(shownNotch.dayIndex);
    const stayLine = getScrubberStayLine(
      trip,
      stays,
      shownNotch.dayIndex,
      formatClockTime,
    );
    const dayLine = getScrubberDayLine(trip, shownNotch.dayIndex);
    const stayRow = (stayLine !== null || high !== null) && (
      <span className='text-muted-foreground flex items-center gap-3 text-xs'>
        {stayLine !== null && (
          <span className='flex min-w-0 items-center gap-1.5'>
            <House aria-hidden className='h-3.5 w-3.5 shrink-0' />
            <span className='truncate'>{stayLine}</span>
          </span>
        )}
        {high !== null && (
          <span className='flex shrink-0 items-center gap-1'>
            <Thermometer aria-hidden className='h-3.5 w-3.5' />
            High {Math.round(high)}°
          </span>
        )}
      </span>
    );
    const { event } = shownNotch;

    if (event) {
      const next =
        dayEvents[
          dayEvents.findIndex((candidate) => candidate.id === event.id) + 1
        ] ?? null;
      const nextTime = next ? formatEventStartTime(trip, next) : '';
      return (
        <Button
          type='button'
          variant='tertiary'
          onClick={() => openEvent(event)}
          className='h-auto w-full flex-col items-stretch gap-2 rounded-3xl p-4 text-left'
        >
          <span className='text-muted-foreground block text-xs'>{dayLine}</span>
          <span className='flex items-center gap-3'>
            <EventMark event={event} />
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-sm font-semibold'>
                {formatScrubberEvent(trip, event)}
              </span>
              {event.locationName && (
                <span className='text-muted-foreground block truncate text-xs'>
                  {event.locationName}
                </span>
              )}
            </span>
          </span>
          {next && (
            <span className='text-muted-foreground block truncate text-xs'>
              Then {nextTime ? `${nextTime} ` : ''}
              {next.title}
            </span>
          )}
          {stayRow}
        </Button>
      );
    }

    return (
      <div className='space-y-1 p-4'>
        <p className='text-muted-foreground text-xs'>
          {dayEvents.length === 0
            ? `${dayLine.split(' · ')[0]} · nothing for you yet`
            : dayLine}
        </p>
        {dayEvents.length > 0 && (
          <ul>
            {dayEvents.slice(0, 3).map((dayEvent) => (
              <li key={dayEvent.id}>
                <Button
                  type='button'
                  variant='tertiary'
                  onClick={() => openEvent(dayEvent)}
                  className='-mx-1 h-auto min-h-10 w-[calc(100%+0.5rem)] justify-start gap-2.5 rounded-lg !px-1 py-1 text-left'
                >
                  <EventMark event={dayEvent} size={28} />
                  <span className='min-w-0 flex-1 truncate text-sm font-medium'>
                    {formatScrubberEvent(trip, dayEvent)}
                  </span>
                </Button>
              </li>
            ))}
            {dayEvents.length > 3 && (
              <li>
                <Button
                  type='button'
                  variant='tertiary'
                  onClick={() => {
                    const dayIndex = shownNotch.dayIndex;
                    afterBackLayersClose(() => {
                      close();
                      onViewDay(dayIndex);
                    });
                  }}
                  className='-mx-1 h-auto min-h-10 w-[calc(100%+0.5rem)] justify-start gap-1 rounded-lg !px-1 py-1 text-left text-sm font-medium'
                >
                  {dayEvents.length - 3} more on{' '}
                  {weekdayFormat.format(
                    trip.startDate + shownNotch.dayIndex * DAY_MS,
                  )}
                  <ChevronRight aria-hidden className='h-4 w-4' />
                </Button>
              </li>
            )}
          </ul>
        )}
        {stayRow}
      </div>
    );
  };

  const gap = getDayGap(trackWidth, dayCount);
  const dayWidth = (trackWidth - gap * (dayCount - 1)) / dayCount;

  return (
    <div className='relative mx-auto w-full max-w-4xl'>
      <div
        aria-hidden={!isShowing}
        inert={!isShowing}
        className={join(
          'bg-popover border-border absolute inset-x-5 bottom-full mx-auto mb-2 max-w-[350px] overflow-hidden rounded-3xl border shadow-lg transition-opacity duration-200',
          isShowing ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        {renderPreview()}
      </div>
      <div
        role='slider'
        tabIndex={0}
        aria-label='Trip days'
        aria-valuemin={0}
        aria-valuemax={Math.max(0, notches.length - 1)}
        aria-valuenow={
          isShowing && shownIndex !== null ? shownIndex : Math.max(0, nowIndex)
        }
        aria-valuetext={
          isShowing && shownNotch
            ? getNotchValueText(trip, layout, shownNotch)
            : restText
        }
        data-no-swipe
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          if (isShowing && !isDragging) closeLater();
        }}
        className='focus-visible:ring-ring h-14 cursor-pointer touch-none px-5 pt-2 select-none focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset'
      >
        <div className='flex h-5 items-center justify-between gap-3 text-xs'>
          <span className='truncate'>
            <span className='font-semibold tabular-nums'>
              Day {currentDay} of {dayCount}
            </span>
            <span className='text-muted-foreground'>
              {' '}
              ·{' '}
              {weekdayFormat.format(trip.startDate + (currentDay - 1) * DAY_MS)}
            </span>
          </span>
          <span className='text-muted-foreground flex shrink-0 items-center gap-1'>
            {weekdayFormat.format(lastDay)} {dayOfMonthFormat.format(lastDay)}
            <Flag aria-hidden className='h-3.5 w-3.5' />
          </span>
        </div>
        <div ref={trackRef} className='relative mt-3 h-4'>
          {width !== null &&
            Array.from({ length: dayCount }, (_, dayIndex) => {
              const left = xOf(dayIndex, 0);
              const done = Math.min(dayWidth, Math.max(0, knobX - left));
              return (
                <span
                  key={dayIndex}
                  aria-hidden
                  className='bg-muted-foreground/25 absolute top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full'
                  style={{ left, width: dayWidth }}
                >
                  <span
                    className={join(
                      'block h-full bg-emerald-600 dark:bg-emerald-400',
                      !isDragging && 'transition-[width] duration-200',
                    )}
                    style={{ width: done }}
                  />
                </span>
              );
            })}
          {width !== null &&
            notches.map((notch, index) => (
              <span
                key={notch.key}
                aria-hidden
                className={join(
                  'absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full',
                  notchXs[index] <= knobX
                    ? 'bg-foreground'
                    : 'bg-muted-foreground',
                )}
                style={{ left: notchXs[index] }}
              />
            ))}
          {width !== null && (
            <span
              aria-hidden
              className={join(
                'ring-background absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-600 shadow-sm ring-2 dark:bg-emerald-400',
                !isDragging && 'transition-[left] duration-200',
              )}
              style={{ left: knobX }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default TripScrubber;
