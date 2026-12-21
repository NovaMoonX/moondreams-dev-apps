import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, ChevronDown } from 'lucide-react';
import { shallowEqual } from 'react-redux';

import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useAppSelector } from '@/store';
import { formatClockTime } from '@/utils/formatUtils';

import {
  getLiveEventStatus,
  selectEventsByDay,
  selectSortedTimelineEvents,
} from '@apps/waypoint/store/selectors';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import {
  buildTimelineItems,
  canUseOutings,
  type EventGroup,
} from '@apps/waypoint/utils/eventGroups';
import {
  formatEventArriveBy,
  formatEventStartTime,
  getEventArriveByMs,
  getEventSortTime,
  toTripMoment,
} from '@apps/waypoint/utils/tripTime';
import {
  toMinutes,
  type LogisticsEntry,
} from '@apps/waypoint/utils/timelineLogistics';
import { getEventBadge, getGroupBadge } from '@apps/waypoint/utils/eventBadge';
import { formatStopCount } from '@apps/waypoint/utils/outingFormat';
import FlightStatusText from '@apps/waypoint/components/FlightStatusText';
import TravelMarkerIcon from '@apps/waypoint/components/TravelMarkerIcon';
import {
  getGroupLine,
  groupDayMarkers,
  isFoldedGroup,
  type TravelRowGroup,
} from '@apps/waypoint/utils/travelRows';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import {
  formatMarkerTime,
  type TravelMarker,
} from '@apps/waypoint/utils/travelInfo';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';

interface TodayAgendaProps {
  trip: TripSpace;
  currentUserId: string;
  title: string;
  dayIndex: number;
  now: number;
  limit?: number;
  onViewAll?: () => void;
  /** Sits at the heading's end, beside See all. */
  headerAction?: ReactNode;
  onOpenEvent: (event: TimelineEvent) => void;
  /** A day's check-ins, check-outs, pick-ups and returns, placed among the events by time. */
  logistics?: LogisticsEntry[];
  onOpenLogistics?: (entry: LogisticsEntry) => void;
  /** The day's arrivals and departures, shown whatever else the agenda holds. */
  travel?: TravelMarker[];
  onOpenTravel?: (group: TravelRowGroup) => void;
}

/** A slim row for one way in or out, or for several folded together. */
export function TravelAgendaRow({
  trip,
  group,
  now,
  onOpen,
}: {
  trip: TripSpace;
  group: TravelRowGroup;
  now: number;
  onOpen: (group: TravelRowGroup) => void;
}) {
  const memberName = useMemberNames(trip);
  const nameOf = (uid: string) => memberName(uid) ?? 'Someone';
  const [first] = group.markers;
  const isFold = isFoldedGroup(group);
  const at = first.time ? toTripMoment(trip, first.dayIndex, first.time) : null;
  const isDone = at !== null && at < now;
  const line = getGroupLine(group, nameOf);
  const time = isFold ? null : formatMarkerTime(first);
  return (
    <li>
      <Button
        type='button'
        variant='tertiary'
        onClick={() => onOpen(group)}
        className='h-auto w-full justify-start gap-3 rounded-none px-3 py-2.5 text-left'
      >
        <span
          aria-hidden
          className={join(
            'bg-muted flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs',
            isDone && 'text-muted-foreground',
          )}
        >
          <TravelMarkerIcon
            marker={isFold ? null : first}
            className='h-3.5 w-3.5'
          />
        </span>
        <span className='min-w-0 flex-1 sm:flex sm:items-center sm:gap-3'>
          <span
            className={join(
              'block truncate text-sm font-medium sm:min-w-0 sm:flex-1',
              isDone && 'text-muted-foreground',
            )}
          >
            {line}
          </span>
          {!isFold && (
            <FlightStatusText
              trip={trip}
              marker={first}
              className='block text-sm! sm:shrink-0 sm:whitespace-nowrap'
            />
          )}
        </span>
        {time && (
          <span className='text-muted-foreground shrink-0 text-xs whitespace-nowrap'>
            {time}
          </span>
        )}
      </Button>
    </li>
  );
}

function TodayAgenda({
  trip,
  currentUserId,
  title,
  dayIndex,
  now,
  limit,
  onViewAll,
  headerAction,
  onOpenEvent,
  logistics = [],
  onOpenLogistics,
  travel = [],
  onOpenTravel,
}: TodayAgendaProps) {
  const dayEvents = useAppSelector(
    selectEventsByDay(dayIndex, trip, currentUserId),
    shallowEqual,
  );
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const tripEvents = useAppSelector(selectSortedTimelineEvents);
  const liveDayEvents = dayEvents.filter((event) => !event.isArchived);
  const eventItems = buildTimelineItems(
    liveDayEvents.sort(
      (a, b) =>
        (toMinutes(getEventSortTime(trip, a)) ?? -1) -
        (toMinutes(getEventSortTime(trip, b)) ?? -1),
    ),
    {
      readsLegacyOutings: canUseOutings(trip),
      allEvents: tripEvents,
      splitsStacks: isEasierPlanning && canUseOutings(trip),
    },
  ).map((item) => {
    const first =
      item.kind === 'event'
        ? item.event
        : item.kind === 'outing'
          ? (item.outing.parent ?? item.outing.stops[0])
          : item.events[0];
    const outingMinutes =
      item.kind === 'outing' ? toMinutes(item.outing.startTime) : null;
    return {
      item,
      minutes:
        outingMinutes ??
        (first && toMinutes(getEventSortTime(trip, first))) ??
        -1,
    };
  });
  const logisticsItems = logistics.map((entry) => ({
    item: { kind: 'logistics' as const, key: entry.key, entry },
    minutes: toMinutes(entry.time) ?? -1,
  }));
  const travelItems = groupDayMarkers(travel).map((group) => ({
    item: { kind: 'travel' as const, key: group.key, group },
    minutes: group.minutes,
  }));
  const items = [...eventItems, ...logisticsItems, ...travelItems]
    .sort((first, second) => first.minutes - second.minutes)
    .map(({ item }) => item)
    .slice(0, limit);

  if (items.length === 0) {
    return null;
  }

  const renderRow = (event: TimelineEvent, isNested = false) => {
    const status = getLiveEventStatus(trip, event, liveDayEvents, now);
    const isDone = status === 'COMPLETED';
    const arriveByMs = getEventArriveByMs(trip, event);
    const arriveBy =
      arriveByMs !== null && arriveByMs > now
        ? formatEventArriveBy(trip, event)
        : null;

    return (
      <li key={event.id}>
        <Button
          type='button'
          variant='tertiary'
          onClick={() => onOpenEvent(event)}
          className={join(
            'h-auto w-full justify-start gap-3 rounded-none px-3 py-2.5 text-left transition-none',
            isNested && 'pl-6',
          )}
        >
          <span
            aria-hidden
            className={join(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs',
              isDone && 'bg-muted text-muted-foreground',
              status === 'ACTIVE' && 'bg-emerald-500/15 text-emerald-600',
              status === 'UPCOMING' && 'bg-muted',
            )}
          >
            {isDone ? (
              <Check className='h-3.5 w-3.5' />
            ) : (
              <WaypointMark
                mark={getEventBadge(event).mark}
                className='h-3.5 w-3.5'
              />
            )}
          </span>
          <span className='min-w-0 flex-1'>
            <span
              className={join(
                'block truncate text-sm font-medium',
                isDone && 'text-muted-foreground',
              )}
            >
              {formatEventTitle(event)}
            </span>
            {event.locationName && (
              <span className='text-muted-foreground block truncate text-xs'>
                {event.locationName}
              </span>
            )}
          </span>
          <span
            className={join(
              'shrink-0 text-right text-xs',
              status === 'ACTIVE'
                ? 'font-medium text-emerald-600'
                : 'text-muted-foreground',
            )}
          >
            {status === 'ACTIVE' ? (
              'Now'
            ) : (
              <>
                {arriveBy && (
                  <span className='text-foreground block font-medium whitespace-nowrap'>
                    Arrive {arriveBy}
                  </span>
                )}
                <span className='block whitespace-nowrap'>
                  {arriveBy && 'Starts '}
                  {formatEventStartTime(trip, event) || 'Not timed yet'}
                </span>
              </>
            )}
          </span>
        </Button>
      </li>
    );
  };

  const renderLogisticsRow = (entry: LogisticsEntry) => {
    const at = entry.time
      ? toTripMoment(trip, entry.dayIndex, entry.time)
      : null;
    const isDone = at !== null && at < now;
    return (
      <li key={entry.key}>
        <Button
          type='button'
          variant='tertiary'
          onClick={() => onOpenLogistics?.(entry)}
          className='h-auto w-full justify-start gap-3 rounded-none px-3 py-2.5 text-left'
        >
          <span
            aria-hidden
            className={join(
              'bg-muted flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs',
              isDone && 'text-muted-foreground',
            )}
          >
            {isDone ? (
              <Check className='h-3.5 w-3.5' />
            ) : (
              <WaypointMark mark={entry.mark} className='h-3.5 w-3.5' />
            )}
          </span>
          <span
            className={join(
              'min-w-0 flex-1 truncate text-sm font-medium',
              isDone && 'text-muted-foreground',
            )}
          >
            {entry.verb} · {entry.name}
          </span>
          {entry.time && (
            <span className='text-muted-foreground shrink-0 text-xs whitespace-nowrap'>
              {formatClockTime(entry.time)}
            </span>
          )}
        </Button>
      </li>
    );
  };

  return (
    <section className='space-y-1'>
      <div className='flex items-center justify-between px-1'>
        <h3 className='text-muted-foreground text-xs font-medium tracking-wide uppercase'>
          {title}
        </h3>
        {headerAction}
        {onViewAll && (
          <Button
            type='button'
            variant='link'
            size='sm'
            className='h-auto p-0 text-xs'
            onClick={onViewAll}
          >
            See all
          </Button>
        )}
      </div>
      <ul className='divide-border border-border divide-y rounded-xl border'>
        {items.map((item) =>
          item.kind === 'logistics' ? (
            renderLogisticsRow(item.entry)
          ) : item.kind === 'travel' ? (
            <TravelAgendaRow
              key={item.key}
              trip={trip}
              group={item.group}
              now={now}
              onOpen={(group) => onOpenTravel?.(group)}
            />
          ) : item.kind === 'stack' ? (
            <AgendaGroup
              key={item.key}
              group={{
                kind: 'group',
                key: item.key,
                label: item.label,
                eventType: item.eventType,
                events: item.events,
              }}
              summary={`${item.members.length} ${item.members.length === 1 ? 'trip' : 'trips'}`}
              renderRow={renderRow}
            />
          ) : item.kind === 'outing' ? (
            <AgendaGroup
              key={item.outing.key}
              group={{
                kind: 'group',
                key: item.outing.key,
                label: item.outing.name,
                eventType: 'OUTING',
                events: item.outing.stops,
              }}
              summary={formatStopCount(item.outing.stops.length)}
              renderRow={renderRow}
            />
          ) : item.kind === 'group' ? (
            <AgendaGroup key={item.key} group={item} renderRow={renderRow} />
          ) : (
            renderRow(item.event)
          ),
        )}
      </ul>
    </section>
  );
}

interface AgendaGroupProps {
  group: EventGroup;
  summary?: string;
  renderRow: (event: TimelineEvent, isNested?: boolean) => React.ReactNode;
}

function AgendaGroup({ group, summary, renderRow }: AgendaGroupProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <li>
      <Button
        type='button'
        variant='tertiary'
        aria-expanded={isExpanded}
        onClick={() => setIsExpanded((current) => !current)}
        className='h-auto w-full justify-start gap-3 rounded-none px-3 py-2.5 text-left'
      >
        <span
          aria-hidden
          className='bg-muted flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs'
        >
          <WaypointMark
            mark={getGroupBadge(group.events).mark}
            className='h-3.5 w-3.5'
          />
        </span>
        <span className='min-w-0 flex-1'>
          <span className='block truncate text-sm font-medium'>
            {group.label}
          </span>
          <span className='text-muted-foreground block text-xs'>
            {summary ?? `${group.events.length} events`}
          </span>
        </span>
        <ChevronDown
          className={join(
            'h-4 w-4 shrink-0 transition-transform',
            isExpanded && 'rotate-180',
          )}
        />
      </Button>
      {isExpanded && (
        <ul className='divide-border border-border divide-y border-t'>
          {group.events.map((event) => renderRow(event, true))}
        </ul>
      )}
    </li>
  );
}

export default TodayAgenda;
