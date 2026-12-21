import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type SyntheticEvent,
} from 'react';

import { Button, Modal } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  Archive,
  ArchiveRestore,
  Layers,
  ListChecks,
  UserMinus,
  UserPlus,
} from 'lucide-react';

import {
  EVENT_NOTES_PLACEHOLDER,
  EventDetailLines,
  EventToDoBlock,
} from '@apps/waypoint/components/EventDetails';
import EventPeopleLine from '@apps/waypoint/components/EventPeopleLine';
import OtherOptions from '@apps/waypoint/components/OtherOptions';
import SlimTimelineRow from '@apps/waypoint/components/SlimTimelineRow';
import StopTodosSheet from '@apps/waypoint/components/StopTodosSheet';
import DragTimeHandle from '@apps/waypoint/components/DragTimeHandle';
import SelectCheck from '@apps/waypoint/components/SelectCheck';
import LinkedExpensesBadge from '@apps/waypoint/components/LinkedExpensesBadge';
import LinkedTodosBadge from '@apps/waypoint/components/LinkedTodosBadge';
import NoExpenseBadge from '@apps/waypoint/components/NoExpenseBadge';
import { getEventSubject } from '@apps/waypoint/utils/relatedSubjects';
import MapNavigationButton from '@apps/waypoint/components/MapNavigationButton';
import { getEventNavigationLocation } from '@apps/waypoint/utils/navigationLocation';
import PlaceDetailsDrawer from '@apps/waypoint/components/PlaceDetailsDrawer';
import ChooseMarkSheet from '@apps/waypoint/components/ChooseMarkSheet';
import EventMark from '@apps/waypoint/components/EventMark';
import NotesField, {
  type NoteLeave,
} from '@apps/waypoint/components/NotesField';
import { afterBackLayersClose, useSheetHistory } from '@/hooks/useBackHistory';
import FallbackImage from '@/components/FallbackImage';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { setEventAttendance } from '@apps/waypoint/store/actions/eventActions';
import { selectOptionCountByEvent } from '@apps/waypoint/store/selectors';
import {
  selectOpenDueBeforeEvent,
  type DueBeforeEventRow,
} from '@apps/waypoint/store/dueBeforeEventSelectors';
import { useRelatedFlow } from '@apps/waypoint/hooks/useRelatedFlow';
import {
  canEditExistingItem,
  canJoinEvent,
} from '@apps/waypoint/utils/roleGuards';
import { isEventForMember } from '@apps/waypoint/utils/attendeeCalculators';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useLongPress } from '@/hooks/useLongPress';
import type { HourForecast } from '@/lib/weather/types';
import type {
  ChecklistItem,
  TimelineEvent,
  TripSpace,
} from '@apps/waypoint/types';
import { describeEventDue } from '@apps/waypoint/utils/checklistDue';
import { getEventTodoBlock } from '@apps/waypoint/utils/eventTodoBlock';
import {
  formatEventStartTime,
  getEventTime,
} from '@apps/waypoint/utils/tripTime';
import {
  EVENT_LINK_KIND_LABELS,
  EXPENSE_TRACKED_EVENT_TYPES,
} from '@apps/waypoint/constants';
import { formatTimezoneAbbreviation } from '@/utils/timezoneUtils';
import { toMark } from '@apps/waypoint/marks';
import {
  getPrimaryEventLink,
  readEventLinks,
} from '@apps/waypoint/utils/eventLinks';
import {
  getEventMarkView,
  getEventPhoto,
} from '@apps/waypoint/utils/eventMark';

const NO_ITEMS: ChecklistItem[] = [];
const NO_ROWS: DueBeforeEventRow[] = [];
const WARNING_INK = 'dark:text-warning text-amber-800';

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
  onStack?: (event: TimelineEvent, onSuccess?: () => void) => void;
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
  /** To-dos ride on the stop and lead the details only with the easier-planning gate on. */
  isEasierPlanning?: boolean;
  now?: number;
}

function stopRowEvent(rowEvent: SyntheticEvent) {
  rowEvent.stopPropagation();
}

function getTravelRowTime(trip: TripSpace, event: TimelineEvent) {
  const start = formatEventStartTime(trip, event);
  const { timezone, startMs } = getEventTime(trip, event);
  return start
    ? `${start}${timezone && timezone !== trip.timezone ? ` ${formatTimezoneAbbreviation(timezone, startMs ?? undefined)}` : ''}`
    : undefined;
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
  isEasierPlanning = false,
  now = 0,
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
  const [isStopOpen, setIsStopOpen] = useState(false);
  const [isMarkOpen, setIsMarkOpen] = useState(false);
  const { startLinkChecklist, canManageChecklist } = useRelatedFlow();
  const checklistItems = useAppSelector((state) =>
    state.waypoint.checklist.tripId === trip.id
      ? state.waypoint.checklist.items
      : NO_ITEMS,
  );
  const dueRows = useAppSelector((state) =>
    isEasierPlanning
      ? selectOpenDueBeforeEvent(state, currentUserId, trip.id, now)
      : NO_ROWS,
  );
  const stopRows = dueRows.filter((row) => row.eventDue.event.id === event.id);
  const todoBlock = getEventTodoBlock({
    items: checklistItems,
    eventId: event.id,
    uid: currentUserId,
    dueAt: describeEventDue(trip, event)?.dueAt ?? null,
    startsAt: getEventTime(trip, event).startMs,
    canTickAll: canEditExistingItem(trip, currentUserId),
    isInEvent:
      !event.isArchived &&
      isEventForMember(event, Object.keys(trip.members), currentUserId),
    now,
  });
  const optionCount = useAppSelector(selectOptionCountByEvent)[event.id] ?? 0;
  const hasOtherOptions =
    isEasierPlanning && event.eventType !== 'TRAVEL' && !event.isArchived;
  const canAddTodo =
    canManageChecklist &&
    !event.isArchived &&
    getEventSubject(trip, event).tracksTodos;
  const addTodo =
    isEasierPlanning && canAddTodo
      ? () => {
          closeDrawer();
          startLinkChecklist(getEventSubject(trip, event));
        }
      : null;
  const todoBlockView = (
    <EventToDoBlock
      trip={trip}
      event={event}
      currentUserId={currentUserId}
      block={todoBlock}
      onAddTodo={addTodo}
    />
  );
  const isStopUrgent = stopRows.some((row) => row.isUrgent);
  const stopPill =
    isEasierPlanning && stopRows.length > 0 && !event.isArchived ? (
      <Button
        type='button'
        variant='base'
        size='stripped'
        aria-label={`${stopRows.length} to do before ${event.title}`}
        className={join(
          "relative inline-flex h-6 w-max min-w-max shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap before:absolute before:-inset-x-1 before:-inset-y-2 before:content-['']",
          isStopUrgent
            ? join(
                'bg-(--waypoint-warning-tint) ring-1 ring-(--waypoint-warning-edge) ring-inset',
                WARNING_INK,
              )
            : 'bg-secondary text-secondary-foreground',
        )}
        onClick={(clickEvent) => {
          clickEvent.stopPropagation();
          setIsStopOpen(true);
        }}
      >
        <ListChecks className='h-3.5 w-3.5' aria-hidden='true' />
        {stopRows.length} to do
      </Button>
    ) : null;
  const isSmallScreen = useMediaQuery().isBelow('sm');
  // Inside the gate a card is the same at every width: a tap opens its details, which hold every action.
  const opensDetails = isSmallScreen || isEasierPlanning;
  // Inside the gate the photo lives in the mark's tile, so the cover is not drawn as well.
  const imageUrl = showCover && !isEasierPlanning ? getEventPhoto(event) : null;
  const isLinkGateOpen = useIsGateOpen('waypoint', 'easier-planning');
  const primary = getPrimaryEventLink(readEventLinks(event), {
    isAnyKind: !isLinkGateOpen,
  });
  const hasHeroPhoto = getEventPhoto(event) !== null;
  const canChooseMark =
    isEasierPlanning && canChangeThis && event.isPlaceholder !== true;
  const openMarkFromDrawer = () =>
    leaveThen(() =>
      afterBackLayersClose(() => {
        closeDrawer();
        setIsMarkOpen(true);
      }),
    );
  const chosenEmojiMark = {
    ...event,
    links: [],
    linkPreview: null,
    place: null,
  };
  const titleMark =
    !isEasierPlanning ||
    event.isPlaceholder === true ||
    (hasHeroPhoto &&
      getEventMarkView(chosenEmojiMark).kind !== 'emoji') ? null : (
      <EventMark
        event={hasHeroPhoto ? chosenEmojiMark : event}
        onClick={canChooseMark ? openMarkFromDrawer : undefined}
      />
    );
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
      if (opensDetails) setIsDrawerOpen(true);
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
    if (opensDetails) setIsDrawerOpen(true);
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
  // Sheets opened from inside the card are portalled, but their events still bubble to the card's press handlers.
  const keepPressInside = {
    onPointerDown: stopRowEvent,
    onPointerUp: stopRowEvent,
    onPointerMove: stopRowEvent,
    onPointerCancel: stopRowEvent,
    onClick: stopRowEvent,
    onContextMenu: stopRowEvent,
  };
  const drawerTriggerProps =
    opensDetails || isSelecting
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
      {canModify && onStack && (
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
          onClick={() =>
            leaveThen(() => {
              closeDrawer();
              onChangeTime(event);
            })
          }
        >
          Change time
        </Button>
      )}
      {onMoveToDay && (
        <Button
          type='button'
          size='sm'
          variant='secondary'
          onClick={() =>
            leaveThen(() => {
              closeDrawer();
              onMoveToDay(event);
            })
          }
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
              rowPress !== undefined || opensDetails
                ? handleRowClick
                : undefined
            }
            className={join(
              'border-border bg-card relative overflow-hidden rounded-lg border',
              imageUrl && 'md:flex',
              (opensDetails || isSelecting) && 'cursor-pointer',
              isEasierPlanning &&
                'focus-visible:outline-primary [@media(hover:hover)]:hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2',
              isPicked && isSelecting && 'border-primary',
              event.isArchived && 'opacity-60',
            )}
          >
            {isSelecting && !isEasierPlanning && (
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
                  isSelecting && !imageUrl && !isEasierPlanning && 'pl-12',
                )}
              >
                {isEasierPlanning && (
                  <span className='relative shrink-0'>
                    <EventMark
                      event={event}
                      onClick={
                        canChooseMark && !opensDetails && !isSelecting
                          ? () => setIsMarkOpen(true)
                          : undefined
                      }
                    />
                    {isSelecting && (
                      <SelectCheck
                        isSelected={isPicked}
                        className='absolute -top-2.5 -left-2.5'
                      />
                    )}
                  </span>
                )}
                <div className='min-w-0 flex-1 space-y-1'>
                  <EventDetailLines
                    trip={trip}
                    event={event}
                    showTitle
                    showNotes={false}
                    showNotesIndicator={opensDetails}
                    showAttendees={showAttendees}
                    peopleLine={getPeopleLine(!isSmallScreen)}
                    weather={weather}
                    weatherPlace={weatherPlace}
                    canEdit={canChangeThis}
                    onSaveNotes={onSaveNotes}
                    trailing={opensDetails ? null : stopPill}
                    hasTodoBadge={!isEasierPlanning}
                  />
                  {hasOtherOptions && optionCount > 0 && (
                    <p className='text-muted-foreground truncate text-xs'>
                      {optionCount} other{' '}
                      {optionCount === 1 ? 'option' : 'options'}
                    </p>
                  )}
                </div>
                {!isSmallScreen && (
                  <div className='flex shrink-0 gap-2'>
                    {!isEasierPlanning && (
                      <>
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
                              event.isArchived
                                ? 'Unarchive event'
                                : 'Archive event'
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
                        {canModify && onStack && (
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
                      </>
                    )}
                    {onShift && isDesktop && !isSelecting && (
                      <span {...(isEasierPlanning ? keepPressInside : {})}>
                        <DragTimeHandle
                          event={event}
                          onShift={(minutes) => onShift(event, minutes)}
                        />
                      </span>
                    )}
                  </div>
                )}
              </div>
              {!opensDetails && (hasDesktopNotes || hasDesktopBadges) && (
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
                      {!isEasierPlanning && (
                        <LinkedTodosBadge
                          getSubject={() => getEventSubject(trip, event)}
                        />
                      )}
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
          {opensDetails &&
            EXPENSE_TRACKED_EVENT_TYPES.includes(event.eventType) &&
            !event.isArchived && (
              <div className='flex items-center justify-end gap-2 pr-4'>
                {stopPill}
                {!isEasierPlanning && (
                  <LinkedTodosBadge
                    variant='tab'
                    getSubject={() => getEventSubject(trip, event)}
                  />
                )}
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
      {isTravel && !opensDetails && (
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
      {opensDetails && (
        <PlaceDetailsDrawer
          isOpen={isDrawerOpen}
          onClose={closeDrawer}
          noteLeaveRef={noteLeaveRef}
          title={event.title}
          imageUrl={getEventPhoto(event)}
          titleMark={titleMark}
          onChooseMark={
            canChooseMark && hasHeroPhoto && titleMark === null
              ? openMarkFromDrawer
              : null
          }
          location={getEventNavigationLocation(event)}
          linkUrl={primary?.url ?? null}
          linkLabel={primary ? EVENT_LINK_KIND_LABELS[primary.kind] : null}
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
            canModify && onStack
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
          lead={isEasierPlanning && todoBlock.leads ? todoBlockView : undefined}
          isTodoRowHidden={isEasierPlanning}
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
            hasTodoBadge={!isEasierPlanning}
          />
          {isEasierPlanning &&
            !todoBlock.leads &&
            !event.isArchived &&
            todoBlockView}
          {hasOtherOptions && (
            <OtherOptions
              trip={trip}
              event={event}
              currentUserId={currentUserId}
            />
          )}
        </PlaceDetailsDrawer>
      )}
      {canChooseMark && (
        <ChooseMarkSheet
          isOpen={isMarkOpen}
          onClose={() => setIsMarkOpen(false)}
          trip={trip}
          event={event}
          currentUserId={currentUserId}
        />
      )}
      {(stopRows.length > 0 || isStopOpen) && (
        <StopTodosSheet
          isOpen={isStopOpen}
          onClose={() => setIsStopOpen(false)}
          trip={trip}
          event={event}
          rows={stopRows}
          currentUserId={currentUserId}
          onOpenEvent={
            opensDetails
              ? () => {
                  setIsStopOpen(false);
                  setIsDrawerOpen(true);
                }
              : null
          }
        />
      )}
    </>
  );
}

export default EventCard;
