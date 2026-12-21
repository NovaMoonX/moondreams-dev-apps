import type {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  Firestore,
  QueryDocumentSnapshot,
} from 'firebase-admin/firestore';

import { zonedDateTimeToEpoch } from '../../../notifications/zonedTime.js';

const DAY_MS = 86_400_000;
// An event may be dated this many days before the first day or after the last (the app's MAX_DAYS_OUTSIDE_TRIP).
const DAYS_OUTSIDE_TRIP = 3;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function formatLead(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [
    hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : '',
    rest ? `${rest} minutes` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function getReminderInstant(
  trip: DocumentData,
  event: DocumentData,
): number | null {
  const dayCount = Math.max(
    1,
    Math.floor((trip.endDate - trip.startDate) / DAY_MS) + 1,
  );
  const { dayIndex, startTime } = event;
  const zone = event.timezone ?? trip.timezone;
  const isScheduled =
    typeof dayIndex === 'number' &&
    dayIndex >= -DAYS_OUTSIDE_TRIP &&
    dayIndex < dayCount + DAYS_OUTSIDE_TRIP &&
    typeof startTime === 'string' &&
    TIME_PATTERN.test(startTime) &&
    typeof zone === 'string';
  if (!isScheduled) {
    return null;
  }

  try {
    const date = new Date(trip.startDate + dayIndex * DAY_MS)
      .toISOString()
      .slice(0, 10);
    return (
      zonedDateTimeToEpoch(date, startTime, zone) -
      event.reminderMinutesBefore * 60_000
    );
  } catch {
    return null;
  }
}

/** A parent with no clock time of its own reminds at its earliest live stop's start. */
async function withStopTime(tripRef: DocumentReference, event: DocumentData, eventId: string): Promise<DocumentData> {
  if (event.eventType !== 'OUTING' || (typeof event.startTime === 'string' && TIME_PATTERN.test(event.startTime))) {
    return event;
  }
  const stops = (await tripRef.collection('events').where('outingId', '==', eventId).get()).docs
    .filter((stop) => stop.get('isArchived') !== true && TIME_PATTERN.test(String(stop.get('startTime'))))
    .sort((first, second) => String(first.get('startTime')).localeCompare(String(second.get('startTime'))));
  return stops.length === 0
    ? event
    : { ...event, startTime: stops[0].get('startTime'), dayIndex: event.dayIndex ?? stops[0].get('dayIndex') };
}

/** Brings each event's reminder in line with its stored day, time, zone and archived state. */
export async function syncEventReminders(
  firestore: Firestore,
  tripRef: DocumentReference,
  trip: DocumentData,
  eventDocs: QueryDocumentSnapshot[],
) {
  const now = Date.now();
  // A subset of the trip's events still has to know whether a stop's parent is live.
  const knownIds = new Set(eventDocs.map((eventDoc) => eventDoc.id));
  const otherParentIds = Array.from(
    new Set(
      eventDocs.flatMap((eventDoc) => {
        const outingId = eventDoc.get('outingId');
        return typeof outingId === 'string' && !knownIds.has(outingId) ? [outingId] : [];
      }),
    ),
  );
  const otherParents: DocumentSnapshot[] =
    otherParentIds.length > 0
      ? await firestore.getAll(...otherParentIds.map((id) => tripRef.collection('events').doc(id)))
      : [];
  const liveParentIds = new Set(
    [...eventDocs, ...otherParents]
      .filter(
        (eventDoc) => eventDoc.exists && eventDoc.get('eventType') === 'OUTING' && eventDoc.get('isArchived') !== true,
      )
      .map((eventDoc) => eventDoc.id),
  );

  const writes = (
    await Promise.all(
      eventDocs.map(async (eventDoc) => {
        const stored = eventDoc.data();
        if (stored.reminderEnabled !== true) {
          return [];
        }

        const isSilenced =
          stored.isArchived === true ||
          stored.isPlaceholder === true ||
          (typeof stored.outingId === 'string' && liveParentIds.has(stored.outingId));
        const event = isSilenced ? stored : await withStopTime(tripRef, stored, eventDoc.id);
        const scheduledFor = isSilenced ? null : getReminderInstant(trip, event);
        const reminderRef =
          typeof event.reminderId === 'string'
            ? firestore.doc(`reminders/${event.reminderId}`)
            : null;
        const reminder = reminderRef
          ? (await reminderRef.get()).data()
          : undefined;
        const isPending = reminder?.status === 'pending';

        const cancelPending = () =>
          reminderRef && isPending
            ? [
                (batch: FirebaseFirestore.WriteBatch) =>
                  batch.update(reminderRef, { status: 'cancelled' }),
              ]
            : [];

        // A reminder moved to a time that already passed would be delivered all at once.
        if (scheduledFor === null || scheduledFor <= now) {
          return cancelPending();
        }
        if (isPending && reminderRef) {
          return [
            (batch: FirebaseFirestore.WriteBatch) =>
              batch.update(reminderRef, {
                scheduledFor,
                link: `/waypoint?trip=${encodeURIComponent(tripRef.id)}`,
              }),
          ];
        }

        // Triggers can be delivered more than once; a fixed id per event means a repeat rewrites
        // the same document instead of creating a second one that would also be sent.
        const newReminderRef = firestore.doc(
          `reminders/waypoint-${tripRef.id}-${eventDoc.id}`,
        );
        const assigned: string[] = Array.isArray(event.assignedMemberIds)
          ? event.assignedMemberIds
          : [];
        const targetUids =
          assigned.length > 0 ? assigned : Object.keys(trip.members ?? {});
        return [
          (batch: FirebaseFirestore.WriteBatch) =>
            batch.set(newReminderRef, {
              id: newReminderRef.id,
              appId: 'waypoint',
              targetUids,
              title: event.title,
              body: `Starting in ${formatLead(event.reminderMinutesBefore)}.`,
              scheduledFor,
              status: 'pending',
              channels: ['push'],
              relatedEntityPath: `apps/waypoint/trips/${tripRef.id}/events/${eventDoc.id}`,
              link: `/waypoint?trip=${encodeURIComponent(tripRef.id)}`,
              recurrence: 'none',
              createdBy: event.createdBy,
              createdAt: now,
            }),
          (batch: FirebaseFirestore.WriteBatch) =>
            batch.update(eventDoc.ref, { reminderId: newReminderRef.id }),
        ];
      }),
    )
  ).flat();

  const BATCH_LIMIT = 450;
  const chunks = Array.from(
    { length: Math.ceil(writes.length / BATCH_LIMIT) },
    (_, index) => writes.slice(index * BATCH_LIMIT, (index + 1) * BATCH_LIMIT),
  );
  await chunks.reduce(async (previous, chunk) => {
    await previous;
    const batch = firestore.batch();
    chunk.forEach((write) => write(batch));
    await batch.commit();
  }, Promise.resolve());
}
