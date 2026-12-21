import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import { Badge, Button, Modal } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  Archive,
  ArchiveRestore,
  DoorOpen,
  Layers,
  UserMinus,
  UserPlus,
} from 'lucide-react';

import ChangeBadge from '@apps/waypoint/components/ChangeBadge';
import EventAttendeeAvatars from '@apps/waypoint/components/EventAttendeeAvatars';
import EventPeopleLine from '@apps/waypoint/components/EventPeopleLine';
import EventWeatherChip from '@apps/waypoint/components/EventWeatherChip';
import LocationLink from '@apps/waypoint/components/LocationLink';
import SlimTimelineRow from '@apps/waypoint/components/SlimTimelineRow';
import DragTimeHandle from '@apps/waypoint/components/DragTimeHandle';
import SelectCheck from '@apps/waypoint/components/SelectCheck';
import LinkedExpensesBadge from '@apps/waypoint/components/LinkedExpensesBadge';
import LinkedTodosBadge from '@apps/waypoint/components/LinkedTodosBadge';
import NoExpenseBadge from '@apps/waypoint/components/NoExpenseBadge';
import { getEventSubject } from '@apps/waypoint/utils/relatedSubjects';
import MapNavigationButton from '@apps/waypoint/components/MapNavigationButton';
import { getEventNavigationLocation } from '@apps/waypoint/utils/navigationLocation';
import PlaceDetailsDrawer from '@apps/waypoint/components/PlaceDetailsDrawer';
import NotesField, {
  type NoteLeave,
} from '@apps/waypoint/components/NotesField';
import { useSheetHistory } from '@/hooks/useBackHistory';
import FallbackImage from '@/components/FallbackImage';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { setEventAttendance } from '@apps/waypoint/store/actions/eventActions';
import { canJoinEvent } from '@apps/waypoint/utils/roleGuards';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useLongPress } from '@/hooks/useLongPress';
import ExternalLinkText from '@/components/ExternalLinkText';
import type { HourForecast } from '@/lib/weather/types';
import { formatClockTime } from '@/utils/formatUtils';
import { getDisplayImage } from '@/utils/enrichmentUtils';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import {
  formatEventArriveBy,
  formatEventStartTime,
  formatEventTimeRange,
  getEventTime,
  type ZoneStyle,
} from '@apps/waypoint/utils/tripTime';
import {
  ACTIVITY_SETTING_LABELS,
  EVENT_LINK_KIND_LABELS,
  EXPENSE_TRACKED_EVENT_TYPES,
  MEAL_TYPE_LABELS,
  TRANSIT_TYPE_LABELS,
} from '@apps/waypoint/constants';
import { formatTimezoneAbbreviation } from '@/utils/timezoneUtils';
import { getEventBadge } from '@apps/waypoint/utils/eventBadge';
import {
  getFlightTrackingUrl,
  getTransitSummary,
} from '@apps/waypoint/utils/transitDetails';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { toMark } from '@apps/waypoint/marks';
import { formatEventTitle } from '@apps/waypoint/utils/eventTitle';

const EVENT_NOTES_PLACEHOLDER =
  'Reservation name, what to bring, where to meet…';

interface EventCardProps {
  trip: TripSpace;
  event: TimelineEvent;
  currentUserId: string;
  /** Stacking, which only the plan's stewards do. */
  canEdit: boolean;
  /** Modify and notes: the plan's stewards, or the author of their own thing. */
  canChange: boolean;
  /** Only an admin may archive or restore an event — everyone else, including editors who
   * could otherwise modify it, sees an archived event fully read-only. */
  canArchive: boolean;
  showCover: boolean;
  showAttendees: boolean;
  isStacked: boolean;
  /** The event belongs to a group of legs, so stacking it stacks the whole group. */
  isGrouped?: boolean;
  /** Opens the stack editor for this event; `onSuccess` closes the mobile drawer once it's done. */
  onStack: (event: TimelineEvent, onSuccess?: () => void) => void;
  /** Only true once the trip has started — archiving is unavailable for an upcoming trip. */
  showArchiveToggle: boolean;
  /** `onSuccess`, when given, is the mobile details drawer's own close — call it only once
   * the edit actually completes, not just because the edit modal was opened. */
  onEdit: (event: TimelineEvent, onSuccess?: () => void) => void;
  onSaveNotes: (event: TimelineEvent, notes: string) => Promise<void>;
  onToggleArchived: (event: TimelineEvent, onSuccess?: () => void) => void;
  /** Offered in the opened details only; `undefined` when this person can't suggest. */
  onSuggest?: (event: TimelineEvent) => void;
  /** Offered in the opened details only; `undefined` when this person can't change the time or the screen has no such sheet. */
  onChangeTime?: (event: TimelineEvent) => void;
  /** Offered beside Change time under the same conditions. */
  onMoveToDay?: (event: TimelineEvent) => void;
  weather?: HourForecast | null;
  weatherPlace?: string | null;
  /** Set when this event can be picked with others: a hold starts picking, and while picking a tap toggles it instead of opening. */
  selection?: {
    isActive: boolean;
    isSelected: boolean;
    onToggle: () => void;
    onHold: () => void;
  };
  /** Set on desktop when this event's start can be dragged; moves it by these minutes. */
  onShift?: (event: TimelineEvent, minutes: number) => void;
}

function getTravelRowTime(trip: TripSpace, event: TimelineEvent) {
  const start = formatEventStartTime(trip, event);
  const { timezone, startMs } = getEventTime(trip, event);
  return start
    ? `${start}${timezone && timezone !== trip.timezone ? ` ${formatTimezoneAbbreviation(timezone, startMs ?? undefined)}` : ''}`
    : undefined;
}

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
  const { startMs, endMs } = getEventTime(trip, event);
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
                <LinkedTodosBadge
                  getSubject={() => getEventSubject(trip, event)}
                  isStatic
                />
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
      {locationLabel && (
        <LocationLink
          {...getEventNavigationLocation(event)}
          label={locationLabel}
          showCopy={!showTitle}
        />
      )}
      {(event.venueOpenTime || event.venueCloseTime) && (
        <p className='text-muted-foreground text-sm'>
          Open{' '}
          {event.venueOpenTime ? formatClockTime(event.venueOpenTime) : '?'} -{' '}
          {event.venueCloseTime ? formatClockTime(event.venueCloseTime) : '?'}
        </p>
      )}
      {event.linkUrl && (
        <div
          className='flex min-w-0 items-center gap-1.5'
          onClick={(clickEvent) => clickEvent.stopPropagation()}
        >
          {event.linkKind && (
            <span className='text-muted-foreground shrink-0 text-sm'>
              {EVENT_LINK_KIND_LABELS[event.linkKind]}:
            </span>
          )}
          <ExternalLinkText href={event.linkUrl} />
        </div>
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

export function EventCard({
  trip,
  event,
  currentUserId,
  canEdit,
  canChange,
  canArchive,
  showCover,
  showAttendees,
  isStacked,
  isGrouped = false,
  onStack,
  showArchiveToggle,
  onEdit,
  onSaveNotes,
  onToggleArchived,
  onSuggest,
  onChangeTime,
  onMoveToDay,
  weather = null,
  weatherPlace = null,
  selection,
  onShift,
}: EventCardProps) {
  // An archived event is read-only for everyone but an admin, who may only unarchive it.
  const canModify = canEdit && !event.isArchived;
  const canChangeThis = canChange && !event.isArchived;
  const canToggleArchive = canArchive;
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [justSet, setJustSet] = useState<boolean | null>(null);
  const isIn = event.assignedMemberIds.includes(currentUserId);
  // The last person on an event removes it rather than leaving it empty.
  const canJoinOrLeave =
    canJoinEvent(trip, currentUserId, event) &&
    !(isIn && event.assignedMemberIds.length === 1);
  const setAttendance = async (nextIsIn: boolean, isUndo = false) => {
    try {
      await dispatch(
        setEventAttendance({
          uid: currentUserId,
          trip,
          eventId: event.id,
          isIn: nextIsIn,
        }),
      ).unwrap();
      setJustSet(isUndo ? null : nextIsIn);
    } catch (attendanceError) {
      addToast({
        title: 'Couldn’t change that',
        description: getErrorMessage(attendanceError, 'Please try again.'),
        type: 'error',
      });
    }
  };
  const joinAction =
    canJoinOrLeave || justSet !== null
      ? {
          label: isIn ? 'I’m out' : 'I’m in',
          isIn,
          onClick: () => void setAttendance(!isIn),
        }
      : null;
  const getPeopleLine = (isDetailed: boolean) => (
    <EventPeopleLine
      trip={trip}
      event={event}
      currentUserId={currentUserId}
      isDetailed={isDetailed}
      justSet={
        justSet === null
          ? null
          : { isIn: justSet, onUndo: () => void setAttendance(!justSet, true) }
      }
    />
  );
  const stackActionLabel = isStacked
    ? 'Edit stack'
    : isGrouped
      ? 'Stack whole group'
      : 'Stack event';
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const hasDesktopNotes = Boolean(event.notes) || canChangeThis;
  const hasDesktopBadges =
    EXPENSE_TRACKED_EVENT_TYPES.includes(event.eventType) && !event.isArchived;
  const noteLeaveRef = useRef<NoteLeave | null>(null);
  const leaveThen = (then: () => void) => {
    const leave = noteLeaveRef.current;
    if (leave) leave(then);
    else then();
  };
  const closeDrawer = () => {
    setIsDrawerOpen(false);
    setJustSet(null);
  };
  const isSmallScreen = useMediaQuery().isBelow('sm');
  const imageUrl = showCover ? getDisplayImage(event) : null;
  const isTravel = event.eventType === 'TRAVEL';
  const isDetailsModal = isDrawerOpen && isTravel && !isSmallScreen;
  const { dialogId, onDialogClose } = useSheetHistory(isDetailsModal, () =>
    leaveThen(closeDrawer),
  );
  const transitMark = toMark(
    'transit',
    event.eventDetails && 'transitType' in event.eventDetails
      ? event.eventDetails.transitType
      : 'OTHER',
  );
  const isSelecting = selection?.isActive === true;
  const isPicked = selection?.isSelected === true;
  const press = useLongPress(() => selection?.onHold());
  const isDesktop = useMediaQuery().isAtLeast('md');
  const handleRowClick = (clickEvent: MouseEvent<HTMLElement>) => {
    if (selection === undefined) {
      if (isSmallScreen) setIsDrawerOpen(true);
      return;
    }
    press.onClick(clickEvent);
    if (clickEvent.defaultPrevented) return;
    if (selection.isActive) {
      const control =
        clickEvent.target instanceof Element
          ? clickEvent.target.closest('button, a, input, textarea')
          : null;
      if (control === null || control === clickEvent.currentTarget)
        selection.onToggle();
      return;
    }
    if (isSmallScreen) setIsDrawerOpen(true);
  };
  const activateFromKey = (keyEvent: KeyboardEvent<HTMLElement>) => {
    if (
      keyEvent.target === keyEvent.currentTarget &&
      (keyEvent.key === 'Enter' || keyEvent.key === ' ')
    ) {
      keyEvent.preventDefault();
      if (selection?.isActive) selection.onToggle();
      else setIsDrawerOpen(true);
    }
  };
  const rowPress =
    selection === undefined ? undefined : { ...press, onClick: handleRowClick };
  const drawerTriggerProps =
    isSmallScreen || isSelecting
      ? {
          role: 'button',
          tabIndex: 0,
          'aria-label': isSelecting
            ? `${isPicked ? 'Deselect' : 'Select'} ${event.title}`
            : `Open details for ${event.title}`,
          'aria-pressed': isSelecting ? isPicked : undefined,
          onKeyDown: activateFromKey,
        }
      : {};

  const actionButtons = (
    <div className='flex flex-wrap gap-2'>
      {!event.isArchived && (
        <MapNavigationButton {...getEventNavigationLocation(event)} />
      )}
      {canToggleArchive && showArchiveToggle && (
        <Button
          type='button'
          size='sm'
          variant='secondary'
          aria-label={event.isArchived ? 'Unarchive event' : 'Archive event'}
          onClick={() => leaveThen(() => onToggleArchived(event, closeDrawer))}
        >
          {event.isArchived ? (
            <ArchiveRestore className='h-4 w-4' />
          ) : (
            <Archive className='h-4 w-4' />
          )}
        </Button>
      )}
      {canModify && (
        <Button
          type='button'
          size='sm'
          variant='secondary'
          aria-label={stackActionLabel}
          title={stackActionLabel}
          onClick={() =>
            leaveThen(() => {
              closeDrawer();
              onStack(event);
            })
          }
        >
          <Layers
            className={join(
              'h-4 w-4',
              isStacked && 'text-primary fill-current',
            )}
          />
        </Button>
      )}
      {onSuggest && (
        <Button
          type='button'
          size='sm'
          variant='secondary'
          onClick={() =>
            leaveThen(() => {
              closeDrawer();
              onSuggest(event);
            })
          }
        >
          Suggest a change
        </Button>
      )}
      {joinAction && (
        <Button
          type='button'
          size='sm'
          variant='secondary'
          onClick={joinAction.onClick}
        >
          {joinAction.isIn ? (
            <UserMinus className='h-4 w-4' />
          ) : (
            <UserPlus className='h-4 w-4' />
          )}
          {joinAction.label}
        </Button>
      )}
      {onChangeTime && (
        <Button
          type='button'
          size='sm'
          variant='secondary'
          onClick={() => {
            closeDrawer();
            onChangeTime(event);
          }}
        >
          Change time
        </Button>
      )}
      {onMoveToDay && (
        <Button
          type='button'
          size='sm'
          variant='secondary'
          onClick={() => {
            closeDrawer();
            onMoveToDay(event);
          }}
        >
          Move to another day
        </Button>
      )}
      {canChangeThis && (
        <Button
          type='button'
          size='sm'
          variant='secondary'
          onClick={() =>
            leaveThen(() => {
              closeDrawer();
              onEdit(event);
            })
          }
        >
          Modify
        </Button>
      )}
    </div>
  );

  return (
    <>
      {isTravel && (
        <SlimTimelineRow
          mark={transitMark}
          label={event.title}
          time={getTravelRowTime(trip, event)}
          ariaLabel={`Open details for ${event.title}`}
          className={event.isArchived ? 'opacity-60' : undefined}
          onOpen={() => setIsDrawerOpen(true)}
          isSelected={isSelecting ? isPicked : undefined}
          pressProps={rowPress}
        />
      )}
      {!isTravel && (
        <div>
          <article
            {...rowPress}
            {...drawerTriggerProps}
            onClick={
              rowPress !== undefined || isSmallScreen
                ? handleRowClick
                : undefined
            }
            className={join(
              'border-border bg-card relative overflow-hidden rounded-lg border',
              imageUrl && 'md:flex',
              (isSmallScreen || isSelecting) && 'cursor-pointer',
              isPicked && isSelecting && 'border-primary',
              event.isArchived && 'opacity-60',
            )}
          >
            {isSelecting && (
              <SelectCheck
                isSelected={isPicked}
                className='absolute top-3 left-3 z-10'
              />
            )}
            {imageUrl && (
              <FallbackImage
                src={imageUrl}
                alt=''
                className='aspect-video w-full object-cover sm:aspect-2/1 md:aspect-auto md:w-44 md:shrink-0 md:self-stretch'
              />
            )}
            <div
              className={join(
                imageUrl && 'md:flex md:min-w-0 md:flex-1 md:flex-col',
              )}
            >
              <div
                className={join(
                  'flex items-start justify-between gap-3 p-4',
                  isSelecting && !imageUrl && 'pl-12',
                )}
              >
                <div className='min-w-0 flex-1 space-y-1'>
                  <EventDetailLines
                    trip={trip}
                    event={event}
                    showTitle
                    showNotes={false}
                    showNotesIndicator={isSmallScreen}
                    showAttendees={showAttendees}
                    peopleLine={getPeopleLine(!isSmallScreen)}
                    weather={weather}
                    weatherPlace={weatherPlace}
                    canEdit={canChangeThis}
                    onSaveNotes={onSaveNotes}
                  />
                </div>
                {!isSmallScreen && (
                  <div className='flex shrink-0 gap-2'>
                    {!event.isArchived && (
                      <MapNavigationButton
                        {...getEventNavigationLocation(event)}
                      />
                    )}
                    {canToggleArchive && showArchiveToggle && (
                      <Button
                        type='button'
                        size='sm'
                        variant='secondary'
                        aria-label={
                          event.isArchived ? 'Unarchive event' : 'Archive event'
                        }
                        onClick={() => onToggleArchived(event)}
                      >
                        {event.isArchived ? (
                          <ArchiveRestore className='h-4 w-4' />
                        ) : (
                          <Archive className='h-4 w-4' />
                        )}
                      </Button>
                    )}
                    {canModify && (
                      <Button
                        type='button'
                        size='sm'
                        variant='secondary'
                        aria-label={stackActionLabel}
                        title={stackActionLabel}
                        onClick={() => onStack(event)}
                      >
                        <Layers
                          className={join(
                            'h-4 w-4',
                            isStacked && 'text-primary fill-current',
                          )}
                        />
                      </Button>
                    )}
                    {joinAction && (
                      <Button
                        type='button'
                        size='sm'
                        variant='secondary'
                        className='ml-2'
                        onClick={joinAction.onClick}
                      >
                        {joinAction.isIn ? (
                          <UserMinus className='h-4 w-4' />
                        ) : (
                          <UserPlus className='h-4 w-4' />
                        )}
                        {joinAction.label}
                      </Button>
                    )}
                    {canChangeThis && (
                      <Button
                        type='button'
                        size='sm'
                        variant='secondary'
                        onClick={() => onEdit(event)}
                      >
                        Modify
                      </Button>
                    )}
                    {onShift && isDesktop && !isSelecting && (
                      <DragTimeHandle
                        event={event}
                        onShift={(minutes) => onShift(event, minutes)}
                      />
                    )}
                  </div>
                )}
              </div>
              {!isSmallScreen && (hasDesktopNotes || hasDesktopBadges) && (
                <div className='-mt-2 flex items-end gap-3 px-4 pb-3'>
                  <div className='min-w-0 flex-1'>
                    {hasDesktopNotes && (
                      <NotesField
                        key={event.id}
                        notes={event.notes}
                        canEdit={canChangeThis}
                        onSave={(notes) => onSaveNotes(event, notes)}
                        variant='subtle'
                        onEditingChange={setIsEditingNotes}
                        placeholder={EVENT_NOTES_PLACEHOLDER}
                      />
                    )}
                  </div>
                  {hasDesktopBadges && (
                    <div
                      className={join(
                        'flex shrink-0 items-center gap-2',
                        isEditingNotes && 'hidden',
                      )}
                    >
                      <LinkedTodosBadge
                        getSubject={() => getEventSubject(trip, event)}
                      />
                      <LinkedExpensesBadge
                        getSubject={() => getEventSubject(trip, event)}
                      />
                      <NoExpenseBadge
                        getSubject={() => getEventSubject(trip, event)}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </article>
          {isSmallScreen &&
            EXPENSE_TRACKED_EVENT_TYPES.includes(event.eventType) &&
            !event.isArchived && (
              <div className='flex justify-end gap-2 pr-4'>
                <LinkedTodosBadge
                  variant='tab'
                  getSubject={() => getEventSubject(trip, event)}
                />
                <LinkedExpensesBadge
                  variant='tab'
                  getSubject={() => getEventSubject(trip, event)}
                />
                <NoExpenseBadge
                  variant='tab'
                  getSubject={() => getEventSubject(trip, event)}
                />
              </div>
            )}
        </div>
      )}
      {isTravel && !isSmallScreen && (
        <Modal
          id={dialogId}
          isOpen={isDrawerOpen}
          onClose={onDialogClose}
          title={event.title}
        >
          <div className='space-y-3'>
            <EventDetailLines
              trip={trip}
              event={event}
              zoneStyle='long'
              weather={weather}
              weatherPlace={weatherPlace}
              showTitle={false}
              showNotes
              peopleLine={getPeopleLine(true)}
              canEdit={canChangeThis}
              onSaveNotes={onSaveNotes}
              noteLeaveRef={noteLeaveRef}
            />
            {actionButtons}
          </div>
        </Modal>
      )}
      {isSmallScreen && (
        <PlaceDetailsDrawer
          isOpen={isDrawerOpen}
          onClose={closeDrawer}
          noteLeaveRef={noteLeaveRef}
          title={event.title}
          imageUrl={getDisplayImage(event)}
          location={getEventNavigationLocation(event)}
          linkUrl={event.linkUrl}
          onEdit={
            canChangeThis
              ? () => {
                  closeDrawer();
                  onEdit(event);
                }
              : null
          }
          join={joinAction}
          stackLabel={stackActionLabel}
          onStack={
            canModify
              ? () => {
                  closeDrawer();
                  onStack(event);
                }
              : null
          }
          onSuggest={
            onSuggest
              ? () => {
                  closeDrawer();
                  onSuggest(event);
                }
              : null
          }
          onChangeTime={
            onChangeTime
              ? () => {
                  closeDrawer();
                  onChangeTime(event);
                }
              : null
          }
          onMoveToDay={
            onMoveToDay
              ? () => {
                  closeDrawer();
                  onMoveToDay(event);
                }
              : null
          }
          expenseTarget={
            EXPENSE_TRACKED_EVENT_TYPES.includes(event.eventType) &&
            !event.isArchived
              ? {
                  link: { kind: 'EVENT', id: event.id },
                  getSubject: () => getEventSubject(trip, event),
                }
              : null
          }
          archiveLabel={event.isArchived ? 'Unarchive event' : 'Archive event'}
          onArchive={
            canToggleArchive && showArchiveToggle
              ? () => onToggleArchived(event, closeDrawer)
              : null
          }
        >
          <EventDetailLines
            trip={trip}
            event={event}
            zoneStyle='long'
            weather={weather}
            weatherPlace={weatherPlace}
            showTitle={false}
            showNotes
            peopleLine={getPeopleLine(true)}
            canEdit={canChangeThis}
            onSaveNotes={onSaveNotes}
            noteLeaveRef={noteLeaveRef}
          />
        </PlaceDetailsDrawer>
      )}
    </>
  );
}

export default EventCard;
