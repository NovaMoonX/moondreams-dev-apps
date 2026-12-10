import { useRef, useState, type ReactNode } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { UNDO_WINDOW_MS } from '@/lib/undo';
import { getPlaceBiasFromItems } from '@/lib/places/placesApi';
import { useUserInfo } from '@/hooks/useUserInfo';
import { getErrorMessage } from '@/utils/errorUtils';
import { store, useAppDispatch, useAppSelector } from '@/store';
import ChangeTimeSheet from '@apps/waypoint/components/ChangeTimeSheet';
import MoveToDaySheet from '@apps/waypoint/components/MoveToDaySheet';
import EventFormModal, {
  type DeleteLinked,
  type EventFormValues,
  type EventPrefill,
  type NextLegSeed,
  type SubmitOptions,
} from '@apps/waypoint/components/EventFormModal';
import { useRelatedFlow } from '@apps/waypoint/hooks/useRelatedFlow';
import { useSyncBookings } from '@apps/waypoint/hooks/useSyncBookings';
import { travelDeleteKey } from '@apps/waypoint/hooks/useShownTravelInfos';
import { deleteChecklistItem } from '@apps/waypoint/store/actions/checklistActions';
import {
  createEvent,
  deleteEvent,
  deleteEvents as deleteEventsAction,
  setEventsArchived,
  updateEvent,
} from '@apps/waypoint/store/actions/eventActions';
import { deleteBetweenBooking } from '@apps/waypoint/store/actions/travelInfoActions';
import { deleteExpense } from '@apps/waypoint/store/actions/expenseActions';
import { applyUndo, deferTripRemoval } from '@apps/waypoint/store/actions/undoActions';
import { selectStays } from '@apps/waypoint/store/selectors';
import type { TimelineEvent, TripSpace } from '@apps/waypoint/types';
import { getEventSubject, isWorthFollowUp } from '@apps/waypoint/utils/relatedSubjects';
import { canArchiveEvent, canChangeEvent } from '@apps/waypoint/utils/roleGuards';
import { getStartMinutes } from '@apps/waypoint/utils/shift';
import { getBookedMode } from '@apps/waypoint/utils/bookedLegs';
import { getEventTime } from '@apps/waypoint/utils/tripTime';
import { toEventsUndoPlan } from '@apps/waypoint/utils/undo';

function describeRemoved({ checklistItemIds, expenseIds, bookings }: DeleteLinked) {
  const parts = [
    checklistItemIds.length > 0 ? `${checklistItemIds.length} ${checklistItemIds.length === 1 ? 'to-do' : 'to-dos'}` : null,
    expenseIds.length > 0 ? `${expenseIds.length} ${expenseIds.length === 1 ? 'expense' : 'expenses'}` : null,
  ].filter((part): part is string => part !== null);
  const booked =
    bookings.length === 0 ? '' : ` and the ${bookings.length === 1 ? (getBookedMode(bookings[0]) === 'BOAT' ? 'boat' : 'flight') : `${bookings.length} bookings`}`;
  return `${booked}${parts.length > 0 ? ` and its ${parts.join(' and ')}` : ''}`;
}

/** The event form with its save and delete, for any screen that opens it (Timeline, Overview). */
export function useEventEditor(trip: TripSpace, currentUserId: string, events: TimelineEvent[]) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { startFollowUp } = useRelatedFlow();
  const syncBookings = useSyncBookings(trip.id);
  const stays = useAppSelector(selectStays);
  const [isOpen, setIsOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<TimelineEvent | undefined>();
  const [changingTimeId, setChangingTimeId] = useState<string | null>(null);
  const [changingTimeIds, setChangingTimeIds] = useState<string[] | null>(null);
  const [movingIds, setMovingIds] = useState<string[] | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [legSeed, setLegSeed] = useState<NextLegSeed | undefined>();
  const [legCount, setLegCount] = useState(0);
  const [newDayIndex, setNewDayIndex] = useState<number | undefined>();
  const [newPrefill, setNewPrefill] = useState<EventPrefill | undefined>();
  // The mobile details drawer's own close, threaded through from whichever card opened the edit
  // form — invoked only once that edit actually succeeds, never on cancel.
  const editSuccessRef = useRef<(() => void) | undefined>(undefined);
  const memberIds = Object.keys(trip.members);
  const members = useUserInfo(memberIds)?.map ?? {};
  const memberOptions = memberIds.map((uid) => ({
    label: members[uid]?.displayName?.trim() || 'Trip member',
    value: uid,
  }));
  const placeBias = getPlaceBiasFromItems([...stays, ...events]);

  const resolveEditSuccess = () => {
    editSuccessRef.current?.();
    editSuccessRef.current = undefined;
  };

  const handleSubmit = async (event: EventFormValues, options?: SubmitOptions) => {
    setIsSubmitting(true);
    try {
      if (editingEvent) {
        await dispatch(
          updateEvent({
            uid: currentUserId,
            trip,
            eventId: editingEvent.id,
            event: { ...editingEvent, ...event },
            previousEvent: editingEvent,
          }),
        ).unwrap();
        await syncBookings(editingEvent.id, options?.bookings);
      } else {
        const created = await dispatch(createEvent({ uid: currentUserId, trip, event })).unwrap();
        const hasBookings = await syncBookings(created.id, options?.bookings);
        if (!options?.addLeg && isWorthFollowUp(created)) {
          startFollowUp(getEventSubject(trip, created), { hasBookings });
        }
      }
      setEditingEvent(undefined);
      if (options?.addLeg) {
        setLegSeed({ previous: event, arrivalPlace: options.arrivalPlace ?? null });
        setLegCount((count) => count + 1);
      } else {
        setLegSeed(undefined);
        setIsOpen(false);
      }
      resolveEditSuccess();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (event: TimelineEvent, linked: DeleteLinked) => {
    if (!canChangeEvent(trip, currentUserId, event)) {
      addToast({ title: 'Unable to delete event', description: 'You can only delete events you can change.', type: 'error' });
      return;
    }
    const { expenses } = store.getState().waypoint;
    const linkedExpenses = linked.expenseIds.flatMap((expenseId) =>
      expenses.items.filter((candidate) => candidate.id === expenseId && candidate.tripId === trip.id),
    );
    setIsOpen(false);
    setEditingEvent(undefined);
    resolveEditSuccess();
    deferTripRemoval({
      tripId: trip.id,
      key: linked.bookings.length > 0 ? travelDeleteKey(...linked.bookings.map((info) => info.id)) : undefined,
      message: `Deleted ${event.title}${describeRemoved(linked)}`,
      removals: [
        { kind: 'events', id: event.id },
        ...linked.checklistItemIds.map((id) => ({ kind: 'checklist' as const, id })),
        ...linkedExpenses.map(({ id }) => ({ kind: 'expenses' as const, id })),
      ],
      commit: async () => {
        await dispatch(deleteEvent({ uid: currentUserId, trip, eventId: event.id, event })).unwrap();
        const results = await Promise.allSettled([
          ...linked.bookings.map((info) =>
            dispatch(
              deleteBetweenBooking({
                uid: currentUserId,
                trip,
                travelInfo: info,
                clearsLegOf:
                  events.find((other) => other.id === info.betweenStops?.toEventId && other.id !== event.id && other.travelFromPrevious?.travelInfoId === info.id)?.id ?? null,
              }),
            ).unwrap(),
          ),
          ...linked.checklistItemIds.map((itemId) =>
            dispatch(deleteChecklistItem({ trip, uid: currentUserId, itemId, isPrivate: false })).unwrap(),
          ),
          ...linkedExpenses.map((expense) => dispatch(deleteExpense(expense)).unwrap()),
        ]);
        const failedCount = results.filter((result) => result.status === 'rejected').length;
        return failedCount > 0
          ? `Deleted ${event.title}, but ${failedCount === 1 ? '1 linked item' : `${failedCount} linked items`} could not be deleted. You can remove ${failedCount === 1 ? 'it' : 'them'} from the checklist or Expenses.`
          : null;
      },
    });
  };

  const openEditor = (event: TimelineEvent, onSuccess?: () => void) => {
    setEditingEvent(event);
    setIsOpen(true);
    editSuccessRef.current = onSuccess;
  };

  const openNew = (dayIndex?: number, prefill?: EventPrefill) => {
    setEditingEvent(undefined);
    setNewDayIndex(dayIndex);
    setNewPrefill(prefill);
    setIsOpen(true);
  };

  const changingTime = changingTimeId === null ? null : (events.find((event) => event.id === changingTimeId) ?? null);
  const changingSelection =
    changingTimeIds === null ? null : events.filter((event) => changingTimeIds.includes(event.id));
  const movingEvents = movingIds === null ? null : events.filter((event) => movingIds.includes(event.id));

  const openChangeTime = (event: TimelineEvent, selection?: TimelineEvent[]) => {
    const timed = (selection ?? []).filter(
      (candidate) => getStartMinutes(candidate) !== null && canChangeEvent(trip, currentUserId, candidate),
    );
    const [earliest] = [...timed].sort(
      (a, b) => (getEventTime(trip, a).startMs ?? 0) - (getEventTime(trip, b).startMs ?? 0),
    );
    if (timed.length > 1) {
      setChangingTimeIds(timed.map((candidate) => candidate.id));
      setChangingTimeId(earliest.id);
      return;
    }
    setChangingTimeIds(null);
    setChangingTimeId(timed.length === 1 ? timed[0].id : event.id);
  };

  const openMoveToDay = (selected: TimelineEvent[]) => {
    setMovingIds(selected.map((event) => event.id));
  };

  const archiveEvents = async (selected: TimelineEvent[]) => {
    if (selected.length === 0) return;
    if (!canArchiveEvent(trip, currentUserId)) {
      addToast({ title: 'Unable to archive', description: 'Only an admin can archive events.', type: 'error' });
      return;
    }
    try {
      const result = await dispatch(
        setEventsArchived({ uid: currentUserId, trip, events: selected, isArchived: true }),
      ).unwrap();
      addToast({
        title: result.next.length === 1 ? `Archived ${result.next[0].title}` : `Archived ${result.next.length} things`,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            void applyUndo({
              trip,
              uid: currentUserId,
              plan: toEventsUndoPlan(result.batchId, result.previous, result.next, ['isArchived']),
              batchKind: 'UNDO',
              dispatch,
            }).then((outcome) => {
              if (outcome.kind === 'failed') {
                addToast({ title: "Couldn't undo that", description: outcome.message, type: 'error' });
              }
            });
          },
        },
      });
    } catch (error) {
      addToast({
        title: 'Unable to archive',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const deleteEvents = (selected: TimelineEvent[]) => {
    if (selected.length === 0) return;
    if (selected.some((event) => !canChangeEvent(trip, currentUserId, event))) {
      addToast({ title: 'Unable to delete', description: 'You can only delete events you can change.', type: 'error' });
      return;
    }
    deferTripRemoval({
      tripId: trip.id,
      message: selected.length === 1 ? `Deleted ${selected[0].title}` : `Deleted ${selected.length} things`,
      removals: [
        ...selected,
        ...events.filter((event) => event.outingId && selected.some((parent) => parent.eventType === 'OUTING' && parent.id === event.outingId)),
      ].map((event) => ({ kind: 'events' as const, id: event.id })),
      commit: async () => {
        await dispatch(deleteEventsAction({ uid: currentUserId, trip, events: selected })).unwrap();
        return null;
      },
    });
  };

  const editor: ReactNode = (
    <>
      <ChangeTimeSheet
        key={`time-${changingTimeId ?? 'none'}`}
        trip={trip}
        currentUserId={currentUserId}
        event={changingTime}
        events={events}
        selection={changingSelection}
        onClose={() => {
          setChangingTimeId(null);
          setChangingTimeIds(null);
        }}
      />
      <MoveToDaySheet
        key={`move-${movingIds?.join(',') ?? 'none'}`}
        trip={trip}
        currentUserId={currentUserId}
        events={movingEvents}
        allEvents={events}
        onClose={() => setMovingIds(null)}
      />
      <EventFormModal
        key={`${editingEvent?.id ?? 'new'}-${isOpen ? 'open' : 'closed'}-${legCount}`}
        isOpen={isOpen}
        legFrom={legSeed}
        trip={trip}
        currentUserId={currentUserId}
        memberOptions={memberOptions}
        event={editingEvent}
        events={events}
        initialDayIndex={newDayIndex}
        prefill={newPrefill}
        placeBias={placeBias}
        isSubmitting={isSubmitting}
        onSubmit={handleSubmit}
        onDelete={editingEvent ? (linked) => handleDelete(editingEvent, linked) : undefined}
        onClose={() => {
          setIsOpen(false);
          setEditingEvent(undefined);
          setLegSeed(undefined);
          // Canceling leaves the mobile drawer open, if it's the one that opened this form.
          editSuccessRef.current = undefined;
        }}
      />
    </>
  );

  return { openEditor, openNew, openChangeTime, openMoveToDay, archiveEvents, deleteEvents, editor, memberOptions };
}
