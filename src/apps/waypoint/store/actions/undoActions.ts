import { arrayUnion, doc, updateDoc } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { deferAction } from '@/lib/undo/deferredUndo';
import { store, type AppDispatch } from '@/store';
import { generateUuid, getErrorMessage } from '@/utils';
import { toHeldWrite } from '@/utils/heldWrites';
import {
  buildChangeSnapshot,
  deleteEvent,
  getMissingEventFields,
  getParentAttendeeUpdates,
  resolveEventReminderId,
  withStopTime,
  writeParentAttendees,
} from '@apps/waypoint/store/actions/eventActions';
import { runHeldTransaction } from '@apps/waypoint/store/actions/heldTransaction';
import { deleteRental } from '@apps/waypoint/store/actions/rentalActions';
import { deleteStay, getMissingStayFields } from '@apps/waypoint/store/actions/stayActions';
import { canWriteTravel } from '@apps/waypoint/store/actions/travelInfoActions';
import { waypointHeldActions } from '@apps/waypoint/store/heldLists';
import type {
  HistoryItemKind,
  Stay,
  TimelineEvent,
  TrackedValue,
  TripSpace,
} from '@apps/waypoint/types';
import { getLiveOutingId } from '@apps/waypoint/utils/eventGroups';
import { pickTracked } from '@apps/waypoint/utils/planAt';
import {
  canChangeEvent,
  canEditExistingItem,
  hasTripStarted,
  isTripActive,
} from '@apps/waypoint/utils/roleGuards';
import type { UndoItemPlan, UndoPlan } from '@apps/waypoint/utils/undo';

const COLLECTION: Record<HistoryItemKind, 'events' | 'stays' | 'rentals' | 'travelInfo'> = {
  EVENT: 'events',
  STAY: 'stays',
  RENTAL: 'rentals',
  TRAVEL: 'travelInfo',
};

/** Travel is never held or deferred, so the held-list paths only see the others. */
const heldKind = (kind: HistoryItemKind) =>
  COLLECTION[kind] as Exclude<(typeof COLLECTION)[HistoryItemKind], 'travelInfo'>;

const itemRef = (tripId: string, kind: HistoryItemKind, id: string) =>
  doc(db, 'apps', 'waypoint', 'trips', tripId, COLLECTION[kind], id);

export type RemovalWay =
  | { way: 'DELETE' }
  | { way: 'ARCHIVE'; reason: 'started' | 'linked'; linkedCount: number };

/** How an undo takes away an item its change added: deleted before the trip, archived once it has started or while a to-do or expense links to it. */
export function getRemovalWay(trip: TripSpace, kind: HistoryItemKind, id: string): RemovalWay {
  if (kind !== 'EVENT') return { way: 'DELETE' };
  const { expenses, checklist } = store.getState().waypoint;
  const isLinked = (item: { linkedTo: { kind: string; id: string } | null; tripId: string }) =>
    item.tripId === trip.id && item.linkedTo?.kind === 'EVENT' && item.linkedTo.id === id;
  const linkedCount = expenses.items.filter(isLinked).length + checklist.items.filter(isLinked).length;
  if (hasTripStarted(trip)) return { way: 'ARCHIVE', reason: 'started', linkedCount };
  return linkedCount > 0 ? { way: 'ARCHIVE', reason: 'linked', linkedCount } : { way: 'DELETE' };
}

interface DeferRemovalInput {
  tripId: string;
  message: string;
  removals: { kind: 'events' | 'stays' | 'rentals' | 'checklist' | 'expenses'; id: string }[];
  /** Items the same write changes, shown as they will read until it lands. */
  changes?: { kind: 'events' | 'stays' | 'rentals'; id: string; value: unknown }[];
  /** Names what else the same Undo hides, such as a booking removed with its stop (`travelDeleteKey`); defaults to a key of its own. */
  key?: string;
  /** Resolves to a sentence for the person when the write fails, or null. */
  commit: () => Promise<string | null>;
}

/** Hides the items at once and writes their removal only once the Undo has passed, so nobody else sees them go and come back. */
export function deferTripRemoval({ tripId, message, removals, changes = [], key, commit }: DeferRemovalInput) {
  const token = generateUuid();
  const writes = [...removals.map((removal) => ({ ...removal, value: null })), ...changes].reduce<
    Partial<Record<string, ReturnType<typeof toHeldWrite<unknown>>[]>>
  >(
    (found, { kind, id, value }) => ({
      ...found,
      [kind]: [...(found[kind] ?? []), toHeldWrite<unknown>(id, value, [], token)],
    }),
    {},
  );
  store.dispatch(waypointHeldActions.hold({ token, scope: tripId, writes }));
  deferAction(
    key ?? `waypoint-remove:${tripId}:${token}`,
    message,
    async () => {
      const failure = await commit().catch((error: unknown) => getErrorMessage(error, "That didn't save. Try again in a moment."));
      store.dispatch(failure === null ? waypointHeldActions.settle(token) : waypointHeldActions.drop(token));
      return failure;
    },
    () => store.dispatch(waypointHeldActions.drop(token)),
  );
}

const isSame = (a: TrackedValue | undefined, b: TrackedValue | undefined) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((value, index) => value === b[index])
    : (a ?? null) === (b ?? null);

const canChangeItem = (
  trip: TripSpace,
  uid: string,
  kind: HistoryItemKind,
  data: Record<string, unknown>,
  write: UndoItemPlan['write'],
) => {
  if (kind === 'EVENT') return canChangeEvent(trip, uid, data as unknown as TimelineEvent);
  if (kind === 'TRAVEL') {
    const was = data.travellerIds as string[];
    const next = write !== 'REMOVE' && Array.isArray(write.travellerIds) ? write.travellerIds : was;
    const direction = data.direction === 'BETWEEN' ? 'BETWEEN' : null;
    return canWriteTravel(trip, uid, was, direction) && canWriteTravel(trip, uid, next, direction);
  }
  return canEditExistingItem(trip, uid);
};

/** Legs are tracked as JSON text; the journey stores them as a list. */
const parseLegs = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
};

const parseList = (value: unknown): unknown[] => {
  const parsed = typeof value === 'string' ? parseLegs(value) : value;
  return Array.isArray(parsed) ? parsed : [];
};

const toStoredFields = (kind: HistoryItemKind, fields: Record<string, unknown>) => {
  if (kind === 'TRAVEL' && typeof fields.legs === 'string') return { ...fields, legs: parseLegs(fields.legs) };
  if (kind === 'EVENT' && 'links' in fields) return { ...fields, links: parseList(fields.links) };
  return fields;
};

const readTripEvents = (tripId: string) => {
  const { events } = store.getState().waypoint;
  return events.tripId === tripId ? events.items : [];
};

const START_FIELDS = ['startAt', 'dayIndex', 'startTime', 'timezone', 'arriveByTime'];

export type UndoOutcome =
  | { kind: 'done'; batchId: string }
  | { kind: 'deferred' }
  | { kind: 'failed'; message: string };

interface ApplyUndoInput {
  trip: TripSpace;
  uid: string;
  plan: UndoPlan;
  batchKind: 'UNDO' | 'REDO';
  dispatch: AppDispatch;
}

/**
 * Writes an undo or a put-back as one batch under the normal rules, after checking each item still reads as the plan expects.
 * An item it removes before the trip is deleted only once the toast's Undo has passed.
 */
export async function applyUndo({ trip, uid, plan, batchKind, dispatch }: ApplyUndoInput): Promise<UndoOutcome> {
  const isDeleted = (item: UndoItemPlan) =>
    item.write === 'REMOVE' &&
    item.itemKind !== 'TRAVEL' &&
    getRemovalWay(trip, item.itemKind, item.itemId).way === 'DELETE';
  const deletesAsked = plan.items.filter(isDeleted);
  const batchId = generateUuid();
  const reminders: { event: TimelineEvent; written: Record<string, unknown> }[] = [];
  const removedEvents = new Map<string, TimelineEvent>();

  const write = async (): Promise<string | null> => {
    const deletes = plan.items.filter(isDeleted);
    const failure = await runHeldTransaction(trip.id, async (transaction) => {
      reminders.length = 0;
      removedEvents.clear();
      const snapshots = await Promise.all(
        plan.items.map((item) => transaction.get(itemRef(trip.id, item.itemKind, item.itemId))),
      );
      const problem = plan.items
        .map((item, index): string | null => {
          const snapshot = snapshots[index];
          if (!snapshot.exists()) return `${item.title} was deleted, so this can't be undone.`;
          const data = snapshot.data();
          if (!canChangeItem(trip, uid, item.itemKind, data, item.write)) return `You can't change ${item.title}.`;
          const now = pickTracked(item.itemKind, data);
          const isUnchanged = Object.entries(item.expected).every(([field, value]) => isSame(now[field], value));
          return isUnchanged ? null : `Someone changed ${item.title} just now. Look again and try once more.`;
        })
        .find((message) => message !== null);
      if (problem) return problem;
      const changedEvents: Record<string, TimelineEvent | null> = {};
      plan.items.forEach((item: UndoItemPlan, index) => {
        const data = snapshots[index].data() ?? {};
        if (deletes.includes(item)) {
          if (item.itemKind === 'EVENT') {
            removedEvents.set(item.itemId, { ...data, id: item.itemId } as TimelineEvent);
            changedEvents[item.itemId] = null;
          }
          return;
        }
        if (item.itemKind === 'TRAVEL' && item.write === 'REMOVE') {
          transaction.delete(itemRef(trip.id, item.itemKind, item.itemId));
          return;
        }
        const fields = toStoredFields(item.itemKind, item.write === 'REMOVE' ? { isArchived: true } : item.write);
        if (item.itemKind === 'EVENT') {
          changedEvents[item.itemId] = { ...data, id: item.itemId, ...fields } as TimelineEvent;
        }
        const archive =
          'isArchived' in fields
            ? fields.isArchived === true
              ? { archivedBy: uid, archivedAt: Date.now() }
              : { archivedBy: null, archivedAt: null }
            : {};
        const missing =
          item.itemKind === 'EVENT'
            ? getMissingEventFields(data as TimelineEvent)
            : item.itemKind === 'STAY'
              ? getMissingStayFields(data as Stay)
              : {};
        const snapshot =
          item.itemKind === 'EVENT' && isTripActive(trip)
            ? buildChangeSnapshot(trip, data as TimelineEvent, { ...data, ...fields } as TimelineEvent, uid)
            : null;
        transaction.update(itemRef(trip.id, item.itemKind, item.itemId), {
          ...missing,
          ...fields,
          ...archive,
          ...(snapshot ? { changeHistory: arrayUnion(snapshot) } : {}),
          historyBatchId: batchId,
          historyBatchKind: batchKind,
          historyRelatedId: plan.relatedId,
          lastEditedAt: Date.now(),
        });
        const isReminderTouched = [...START_FIELDS, 'isArchived', 'isPlaceholder'].some((field) => field in fields);
        if (item.itemKind === 'EVENT' && isReminderTouched) {
          reminders.push({ event: data as TimelineEvent, written: fields });
        }
      });
      if (canEditExistingItem(trip, uid)) {
        writeParentAttendees(
          { update: (ref, data) => transaction.update(ref, data) },
          trip.id,
          getParentAttendeeUpdates(trip, readTripEvents(trip.id), changedEvents),
        );
      }
      return null;
    });
    if (failure !== null) return failure;
    await Promise.allSettled(
      reminders.map(async ({ event, written }) => {
        const next = { ...event, ...written } as TimelineEvent;
        const tripEvents = readTripEvents(trip.id);
        const reminderId = await resolveEventReminderId(trip, uid, event, {
          ...withStopTime(next, tripEvents),
          outingId: getLiveOutingId(next, tripEvents),
          reminderEnabled: next.reminderEnabled && !next.isPlaceholder && !next.isArchived,
        });
        if (reminderId !== event.reminderId) {
          await updateDoc(itemRef(trip.id, 'EVENT', event.id), { reminderId });
        }
      }),
    );
    const removed = await Promise.allSettled(
      deletes.map((item) =>
        item.itemKind === 'EVENT'
          ? dispatch(deleteEvent({ uid, trip, eventId: item.itemId, event: removedEvents.get(item.itemId) })).unwrap()
          : item.itemKind === 'STAY'
            ? dispatch(deleteStay({ uid, trip, stayId: item.itemId })).unwrap()
            : dispatch(deleteRental({ uid, trip, rentalId: item.itemId })).unwrap(),
      ),
    );
    return removed.some((result) => result.status === 'rejected')
      ? "Something couldn't be removed. Try again in a moment."
      : null;
  };

  if (deletesAsked.length > 0) {
    deferTripRemoval({
      tripId: trip.id,
      message: deletesAsked.length === 1 ? `Removed ${deletesAsked[0].title}` : `Removed ${deletesAsked.length} items`,
      removals: deletesAsked.map((item) => ({ kind: heldKind(item.itemKind), id: item.itemId })),
      changes: plan.items.filter((item) => !deletesAsked.includes(item) && item.itemKind !== 'TRAVEL').flatMap((item) => {
        const shown = store.getState().waypoint[heldKind(item.itemKind)].items.find(
          (candidate) => candidate.id === item.itemId,
        );
        const fields = toStoredFields(item.itemKind, item.write === 'REMOVE' ? { isArchived: true } : item.write);
        return shown ? [{ kind: heldKind(item.itemKind), id: item.itemId, value: { ...shown, ...fields } }] : [];
      }),
      commit: write,
    });
    return { kind: 'deferred' };
  }
  const failure = await write().catch((error: unknown) => getErrorMessage(error, "That didn't save. Try again in a moment."));
  return failure === null ? { kind: 'done', batchId } : { kind: 'failed', message: failure };
}
