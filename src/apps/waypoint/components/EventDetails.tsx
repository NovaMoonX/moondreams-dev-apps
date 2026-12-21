import { useState, type ReactNode, type RefObject } from 'react';

import { Badge, Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  Archive,
  ChevronRight,
  CircleCheck,
  DoorOpen,
  ListChecks,
  Plus,
  Route,
  Shirt,
} from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import AppCheckbox from '@/components/AppCheckbox';
import ExternalLinkText from '@/components/ExternalLinkText';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import type { HourForecast } from '@/lib/weather/types';
import { formatClockTime } from '@/utils/formatUtils';
import { getMapNavigationUrl } from '@/utils/mapUrlUtils';
import ChangeBadge from '@apps/waypoint/components/ChangeBadge';
import EventAttendeeAvatars from '@apps/waypoint/components/EventAttendeeAvatars';
import {
  AddEventLink,
  EventLinksRow,
} from '@apps/waypoint/components/EventLinks';
import EventWeatherChip from '@apps/waypoint/components/EventWeatherChip';
import LinkedExpensesBadge from '@apps/waypoint/components/LinkedExpensesBadge';
import LinkedTodosBadge from '@apps/waypoint/components/LinkedTodosBadge';
import HowFarFromMe from '@apps/waypoint/components/HowFarFromMe';
import LocationLink from '@apps/waypoint/components/LocationLink';
import NoExpenseBadge from '@apps/waypoint/components/NoExpenseBadge';
import NotesField, {
  type NoteLeave,
} from '@apps/waypoint/components/NotesField';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import {
  ACTIVITY_SETTING_LABELS,
  ATTIRE_EVENT_TYPES,
  EVENT_LINK_KIND_LABELS,
  EVENT_LINK_KINDS_BY_TYPE,
  EXPENSE_TRACKED_EVENT_TYPES,
  MEAL_TYPE_LABELS,
  TRANSIT_TYPE_LABELS,
} from '@apps/waypoint/constants';
import { getTripStatus } from '@apps/waypoint/store/selectors';
import { useEventLeg } from '@apps/waypoint/hooks/useEventLeg';
import { useMemberNames } from '@apps/waypoint/hooks/useMemberNames';
import { useTickTodo } from '@apps/waypoint/hooks/useTickTodo';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import {
  describeEventDue,
  getWhoLabel,
} from '@apps/waypoint/utils/checklistDue';
import { getEventBadge } from '@apps/waypoint/utils/eventBadge';
import {
  getPrimaryEventLink,
  readEventLinks,
} from '@apps/waypoint/utils/eventLinks';
import {
  formatLegLabel,
  formatLegMinutes,
  isTightLeg,
} from '@apps/waypoint/utils/legs';
import type {
  EventTodoBlock,
  EventTodoRow,
} from '@apps/waypoint/utils/eventTodoBlock';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';
import { getEventNavigationLocation } from '@apps/waypoint/utils/navigationLocation';
import { getEventSubject } from '@apps/waypoint/utils/relatedSubjects';
import {
  checkVenueHours,
  getTripWeekday,
  getWeekdayLabel,
} from '@apps/waypoint/utils/timeFit';
import {
  getFlightTrackingUrl,
  getTransitSummary,
} from '@apps/waypoint/utils/transitDetails';
import {
  formatEventArriveBy,
  formatEventLeaveBy,
  formatEventStartTime,
  formatEventTimeRange,
  getEventTime,
  type ZoneStyle,
} from '@apps/waypoint/utils/tripTime';

export const EVENT_NOTES_PLACEHOLDER =
  'Reservation name, what to bring, where to meet…';

const WARNING_INK = 'dark:text-warning text-amber-800';
const DAY_MS = 86_400_000;
const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

function getQuickField(
  event: TimelineEvent,
  isCompact: boolean,
): string | null {
  const details = event.eventDetails;
  if (event.eventType === 'TRAVEL' && details && 'transitType' in details) {
    return TRANSIT_TYPE_LABELS[details.transitType] ?? details.transitType;
  }
  if (event.eventType === 'DINING' && details && 'mealType' in details) {
    const cuisines = (details.cuisines ?? []).join(', ');
    return [MEAL_TYPE_LABELS[details.mealType] ?? details.mealType, cuisines]
      .filter(Boolean)
      .join(' · ');
  }
  if (event.eventType === 'ACTIVITY' && details && 'settings' in details) {
    return isCompact && details.settings.length > 1
      ? 'Both'
      : details.settings
          .map((setting) => ACTIVITY_SETTING_LABELS[setting] ?? setting)
          .join(' / ');
  }
  return null;
}

export interface EventDetailLinesProps {
  trip: TripSpace;
  event: TimelineEvent;
  showTitle: boolean;
  showNotes: boolean;
  showNotesIndicator?: boolean;
  showChangeHistory?: boolean;
  showAttendees?: boolean;
  /** Stands in for the faces of who's coming. */
  peopleLine?: ReactNode;
  /** Cards abbreviate the zone ("PDT"); the full details view spells it out. */
  zoneStyle?: ZoneStyle;
  weather?: HourForecast | null;
  weatherPlace?: string | null;
  canEdit: boolean;
  onSaveNotes: (event: TimelineEvent, notes: string) => Promise<void>;
  noteLeaveRef?: RefObject<NoteLeave | null>;
  /** Ends the time line, after the weather. */
  trailing?: ReactNode;
  /** Off when the event's to-dos are shown in their own block. */
  hasTodoBadge?: boolean;
}

export function EventDetailLines({
  trip,
  event,
  showTitle,
  showNotes,
  showNotesIndicator,
  showChangeHistory = true,
  showAttendees = true,
  peopleLine = null,
  zoneStyle = 'short',
  weather = null,
  weatherPlace = null,
  canEdit,
  onSaveNotes,
  noteLeaveRef,
  trailing = null,
  hasTodoBadge = true,
}: EventDetailLinesProps) {
  const isCompact = useMediaQuery().isBelow('sm');
  const quickField = getQuickField(event, isCompact && showTitle);
  // On a phone the card leaves an activity's setting for its details drawer.
  const isSettingHidden =
    isCompact && showTitle && event.eventType === 'ACTIVITY';
  const badge = getEventBadge(event);
  const arriveByLabel = formatEventArriveBy(trip, event);
  const locationLabel = [event.locationName, event.address]
    .filter(Boolean)
    .join(' · ');
  const { startMs, endMs, dayIndex, startTime, endTime } = getEventTime(
    trip,
    event,
  );
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const now = useNow();
  const isTripOver = getTripStatus(trip, now) === 'PAST';
  const { leg, minutes: legMinutes } = useEventLeg(
    trip,
    isEasierPlanning ? event.id : null,
    dayIndex,
  );
  const leaveByLabel =
    legMinutes === null ? null : formatEventLeaveBy(trip, event, legMinutes);
  const isLegTight = leg !== null && isTightLeg(legMinutes, leg.gapMinutes);
  const links = readEventLinks(event);
  const firstLink = links[0] ?? null;
  const hasFooterLink =
    getMapNavigationUrl(getEventNavigationLocation(event)) === null &&
    getPrimaryEventLink(links, { isAnyKind: !isEasierPlanning }) !== null;
  const isLinkable = EVENT_LINK_KINDS_BY_TYPE[event.eventType].length > 0;
  const hoursWeekday =
    event.hoursSource === 'GOOGLE_MAPS' ? (event.hoursWeekday ?? null) : null;
  const hoursDayLabel =
    hoursWeekday !== null &&
    dayIndex !== null &&
    getTripWeekday(trip, dayIndex).day !== hoursWeekday
      ? getWeekdayLabel(hoursWeekday)
      : null;
  const closedLine =
    isEasierPlanning &&
    hoursDayLabel === null &&
    event.venueOpenTime &&
    event.venueCloseTime &&
    dayIndex !== null &&
    startTime !== null
      ? checkVenueHours({
          hours: {
            kind: 'OPEN',
            open: event.venueOpenTime,
            close: event.venueCloseTime,
          },
          startTime,
          endTime,
          eventType: event.eventType,
          weekdayLabel: getTripWeekday(trip, dayIndex).label,
        })
      : null;
  const impliedDurationMs =
    startMs !== null && endMs !== null && endMs > startMs
      ? endMs - startMs
      : null;
  const transitLines =
    event.eventType === 'TRAVEL' &&
    event.eventDetails &&
    'transitType' in event.eventDetails
      ? getTransitSummary(
          event.eventDetails.transitType,
          event.eventDetails.transitDetails,
          event.title,
          impliedDurationMs,
        )
      : [];
  const trackingUrl =
    event.eventType === 'TRAVEL' &&
    event.eventDetails &&
    'transitType' in event.eventDetails
      ? getFlightTrackingUrl(
          event.eventDetails.transitType,
          event.eventDetails.transitDetails,
        )
      : null;

  return (
    <>
      <div className='flex min-w-0 items-center gap-2'>
        <Badge variant='base' className={join(badge.className, 'shrink-0')}>
          <WaypointMark mark={badge.mark} className='h-3.5 w-3.5'>
            {badge.label}
          </WaypointMark>
        </Badge>
        <span
          className='text-muted-foreground shrink-0 text-sm whitespace-nowrap'
          title={formatEventTimeRange(trip, event, zoneStyle)}
        >
          {formatEventTimeRange(trip, event, zoneStyle)}
        </span>
        <span className='ml-auto flex min-w-0 shrink items-center gap-2'>
          {weather && (
            <EventWeatherChip weather={weather} placeName={weatherPlace} />
          )}
          {trailing}
          {showNotesIndicator && event.notes && (
            <span
              className='bg-primary inline-block h-1.5 w-1.5 shrink-0 rounded-full'
              role='img'
              aria-label='Has notes'
              title='Has notes'
            />
          )}
        </span>
      </div>
      {(event.isArchived ||
        (!showTitle &&
          EXPENSE_TRACKED_EVENT_TYPES.includes(event.eventType) &&
          !event.isArchived)) && (
        <div className='flex flex-wrap items-center gap-2'>
          {event.isArchived && (
            <Badge variant='muted' outline className='items-center gap-1'>
              <Archive className='h-3 w-3' /> Archived
            </Badge>
          )}
          {!showTitle &&
            EXPENSE_TRACKED_EVENT_TYPES.includes(event.eventType) &&
            !event.isArchived && (
              <>
                {hasTodoBadge && (
                  <LinkedTodosBadge
                    getSubject={() => getEventSubject(trip, event)}
                    isStatic
                  />
                )}
                <LinkedExpensesBadge
                  getSubject={() => getEventSubject(trip, event)}
                  isStatic
                />
                <NoExpenseBadge
                  getSubject={() => getEventSubject(trip, event)}
                  isStatic
                />
              </>
            )}
        </div>
      )}
      {showTitle && (
        <h3 className='font-semibold'>{formatEventTitle(event)}</h3>
      )}
      {quickField &&
        !isSettingHidden &&
        !event.title.toLowerCase().includes(quickField.toLowerCase()) && (
          <p className='text-muted-foreground text-sm'>{quickField}</p>
        )}
      {transitLines.length > 0 && (
        <dl className='text-muted-foreground grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm'>
          {transitLines.map((line) => (
            <div key={line.label} className='contents'>
              <dt>{line.label}</dt>
              <dd className='text-foreground'>{line.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {trackingUrl && (
        <div onClick={(clickEvent) => clickEvent.stopPropagation()}>
          <ExternalLinkText href={trackingUrl} label='Track flight status' />
        </div>
      )}
      {showAttendees &&
        event.attendeeTargetType !== 'EVERYONE_INCLUDING_FUTURE' &&
        (peopleLine ?? <EventAttendeeAvatars trip={trip} events={[event]} />)}
      {arriveByLabel && (
        <div className='space-y-0.5 text-sm'>
          <p className='flex items-center gap-2 font-medium'>
            <DoorOpen
              className='text-muted-foreground h-4 w-5 shrink-0'
              aria-hidden='true'
            />
            <span>
              Arrive by {arriveByLabel}
              <span className='text-muted-foreground font-normal'>
                {' '}
                · starts {formatEventStartTime(trip, event)}
              </span>
            </span>
          </p>
          {event.arriveByNote && (
            <p className='text-muted-foreground pl-7 italic'>
              {event.arriveByNote}
            </p>
          )}
        </div>
      )}
      {leg !== null && legMinutes !== null && leaveByLabel && (
        <p
          className={join(
            'flex items-center gap-2 text-sm font-medium',
            isLegTight && WARNING_INK,
          )}
        >
          <Route
            className={join(
              'h-4 w-5 shrink-0',
              !isLegTight && 'text-muted-foreground',
            )}
            aria-hidden='true'
          />
          <span>
            Leave by {leaveByLabel}
            <span
              className={join(
                'font-normal',
                !isLegTight && 'text-muted-foreground',
              )}
            >
              {' · '}
              {formatLegLabel(leg.mode, legMinutes)}
              {isLegTight && leg.gapMinutes !== null && leg.gapMinutes > 0
                ? ` · ${formatLegMinutes(leg.gapMinutes)} between`
                : ''}
            </span>
          </span>
        </p>
      )}
      {locationLabel && (
        <LocationLink
          {...getEventNavigationLocation(event)}
          label={locationLabel}
          showCopy={!showTitle}
        />
      )}
      {isEasierPlanning &&
        !showTitle &&
        showNotes &&
        !event.isArchived &&
        !isTripOver &&
        event.latitude !== null &&
        event.longitude !== null && <HowFarFromMe trip={trip} event={event} />}
      {(event.venueOpenTime || event.venueCloseTime) && (
        <div className='space-y-0.5 text-sm'>
          <p className='text-muted-foreground'>
            Open{' '}
            <span className='whitespace-nowrap'>
              {event.venueOpenTime ? formatClockTime(event.venueOpenTime) : '?'}
            </span>
            {' – '}
            <span className='whitespace-nowrap'>
              {event.venueCloseTime
                ? formatClockTime(event.venueCloseTime)
                : '?'}
            </span>
          </p>
          {event.hoursSource === 'GOOGLE_MAPS' && (
            <p className='text-muted-foreground text-xs'>
              {hoursDayLabel
                ? `${hoursDayLabel}’s hours from Google Maps`
                : 'From Google Maps'}
            </p>
          )}
          {closedLine && (
            <p className='dark:text-warning text-amber-800'>
              {closedLine.text}
            </p>
          )}
        </div>
      )}
      {isEasierPlanning &&
        showNotes &&
        event.attire &&
        ATTIRE_EVENT_TYPES.includes(event.eventType) && (
          <p className='flex items-center gap-2 text-sm'>
            <Shirt
              className='text-muted-foreground h-4 w-5 shrink-0'
              aria-hidden='true'
            />
            <span className='min-w-0 break-words'>
              <span className='text-muted-foreground'>What to wear · </span>
              {event.attire}
            </span>
          </p>
        )}
      {isEasierPlanning && showNotes ? (
        <>
          <EventLinksRow links={links} hasFooterLink={hasFooterLink} />
          {links.length === 0 && canEdit && isLinkable && (
            <AddEventLink trip={trip} event={event} links={links} />
          )}
        </>
      ) : (
        firstLink && (
          <div
            className='flex min-w-0 items-center gap-1.5'
            onClick={(clickEvent) => clickEvent.stopPropagation()}
          >
            <span className='text-muted-foreground shrink-0 text-sm'>
              {EVENT_LINK_KIND_LABELS[firstLink.kind]}:
            </span>
            <ExternalLinkText href={firstLink.url} />
          </div>
        )
      )}
      {showNotes && (
        <NotesField
          key={event.id}
          notes={event.notes}
          canEdit={canEdit}
          onSave={(notes) => onSaveNotes(event, notes)}
          variant='link'
          leaveRef={noteLeaveRef}
          placeholder={EVENT_NOTES_PLACEHOLDER}
        />
      )}
      {showChangeHistory && (
        <div onClick={(clickEvent) => clickEvent.stopPropagation()}>
          <ChangeBadge changeHistory={event.changeHistory ?? []} />
        </div>
      )}
    </>
  );
}

const SMALL_HIT =
  "relative before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']";

function AddToDoRow({
  event,
  onClick,
}: {
  event: TimelineEvent;
  onClick: () => void;
}) {
  return (
    <ActionRow
      isRoomy
      hasChevron
      icon={<Plus aria-hidden='true' />}
      label='Add a to-do'
      subtitle={`Something to do or bring before ${event.title}`}
      onClick={onClick}
    />
  );
}

interface EventToDoBlockProps {
  trip: TripSpace;
  event: TimelineEvent;
  currentUserId: string;
  block: EventTodoBlock;
  /** `null` for anyone who may not add a shared to-do. */
  onAddTodo: (() => void) | null;
}

/** An event's shared to-dos in one muted block: leading its details when the viewer has one open due before it, else the quiet state for what is left. */
export function EventToDoBlock({
  trip,
  event,
  currentUserId,
  block,
  onAddTodo,
}: EventToDoBlockProps) {
  const [isDoneShown, setIsDoneShown] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const getName = useMemberNames(trip);
  const { tick, untick } = useTickTodo(trip.id, currentUserId);
  const due = describeEventDue(trip, event);
  const mineOpen = block.open.filter((row) => row.isMine && row.canTick);

  const renderRow = ({ item, isMine, isDueBefore, canTick }: EventTodoRow) => {
    const isWarning =
      block.isUrgent && isMine && canTick && isDueBefore && !item.isCompleted;
    const dueWords = isDueBefore
      ? !block.isUrgent && due && `by ${due.when}`
      : item.completeByDayIndex !== null &&
        `due ${weekdayFormatter.format(trip.startDate + item.completeByDayIndex * DAY_MS)}`;
    const isLast =
      isMine && mineOpen.length === 1 && mineOpen[0].item.id === item.id;
    return (
      <li key={item.id} className='flex min-h-14 items-center gap-3'>
        <AppCheckbox
          checked={item.isCompleted}
          disabled={!canTick}
          tone={isWarning ? 'warning' : 'primary'}
          aria-label={
            item.isCompleted
              ? `Mark ${item.title} not done`
              : `Mark ${item.title} done`
          }
          onCheckedChange={(checked) =>
            checked ? tick(item, event.title, isLast) : void untick(item)
          }
        />
        <span className='min-w-0 flex-1'>
          <span
            className={join(
              'line-clamp-2 text-sm font-medium text-pretty',
              (!isMine || !canTick || item.isCompleted) &&
                'text-muted-foreground',
            )}
          >
            {item.title}
          </span>
          <span className='text-muted-foreground block truncate text-xs'>
            {getWhoLabel(item, currentUserId, false, getName)}
            {dueWords && (
              <span className={join(isWarning && WARNING_INK)}>
                {' '}
                · {dueWords}
              </span>
            )}
          </span>
        </span>
      </li>
    );
  };

  const addChip = onAddTodo && (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      className={join('gap-1 rounded-full', SMALL_HIT)}
      onClick={onAddTodo}
    >
      <Plus className='h-3.5 w-3.5' aria-hidden='true' />
      Add a to-do
    </Button>
  );

  if (block.open.length > 0) {
    return (
      <section
        aria-label={`To-dos before ${event.title}`}
        className='bg-muted/50 rounded-2xl p-3'
      >
        <div className='flex min-h-10 items-center gap-2'>
          <ListChecks className='h-4 w-4 shrink-0' aria-hidden='true' />
          <h3 className='line-clamp-2 min-w-0 flex-1 text-sm font-semibold'>
            To do first · {block.open.length}
          </h3>
          {block.isUrgent && due && (
            <span
              className={join(
                'shrink-0 rounded-full bg-(--waypoint-warning-tint) px-2 py-0.5 text-xs font-medium ring-1 ring-(--waypoint-warning-edge) ring-inset',
                WARNING_INK,
              )}
            >
              by {due.when}
            </span>
          )}
        </div>
        <ul>
          {block.open.map(renderRow)}
          {isDoneShown && block.done.map(renderRow)}
        </ul>
        {(block.done.length > 0 || addChip) && (
          <div className='mt-1 flex min-h-10 items-center justify-between gap-2'>
            {block.done.length > 0 ? (
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                className={join('text-muted-foreground px-0!', SMALL_HIT)}
                onClick={() => setIsDoneShown((current) => !current)}
              >
                {isDoneShown ? 'Hide done' : `Show done · ${block.done.length}`}
              </Button>
            ) : (
              <span />
            )}
            {addChip}
          </div>
        )}
      </section>
    );
  }

  if (block.done.length > 0) {
    return (
      <div className={join(isExpanded && 'bg-muted/50 rounded-2xl pb-2')}>
        <Button
          type='button'
          variant='tertiary'
          aria-expanded={isExpanded}
          className='h-auto min-h-14 w-full justify-start gap-3 px-3 py-2 text-left font-normal'
          onClick={() => setIsExpanded((current) => !current)}
        >
          <span
            className='bg-muted grid size-10 shrink-0 place-items-center rounded-full'
            aria-hidden='true'
          >
            <CircleCheck className='text-primary size-5' />
          </span>
          <span className='min-w-0 flex-1 text-sm font-medium'>
            To-dos · all {block.done.length} done
          </span>
          <ChevronRight
            className={join(
              'text-muted-foreground size-4 shrink-0',
              isExpanded && 'rotate-90',
            )}
            aria-hidden='true'
          />
        </Button>
        {isExpanded && (
          <div className='px-3'>
            <ul>{block.done.map(renderRow)}</ul>
            {addChip && <div className='mt-1 flex justify-end'>{addChip}</div>}
          </div>
        )}
      </div>
    );
  }

  return onAddTodo ? <AddToDoRow event={event} onClick={onAddTodo} /> : null;
}
