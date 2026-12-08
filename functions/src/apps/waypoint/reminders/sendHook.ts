import type { DocumentData, Firestore } from 'firebase-admin/firestore';

import type { ReminderSendHook } from '../../../notifications/sendScheduledReminders.js';

const EVENT_PATH = /^apps\/waypoint\/trips\/([A-Za-z0-9_-]{1,128})\/events\/([A-Za-z0-9_-]{1,128})$/;

const memberIdsOf = (trip: DocumentData | undefined): string[] =>
  trip?.members && typeof trip.members === 'object' ? Object.keys(trip.members) : [];

/** Who an event's reminder goes to now: the people who are in, or the whole trip when nobody is named. */
export function eventReminderTargets(trip: DocumentData | undefined, event: DocumentData): string[] {
  const members = memberIdsOf(trip);
  const assigned: unknown = event.assignedMemberIds;
  const named = Array.isArray(assigned)
    ? assigned.filter((uid): uid is string => typeof uid === 'string' && members.includes(uid))
    : [];

  return named.length > 0 ? named : members;
}

/**
 * Sends an event's reminder to whoever is in at the second it goes out, so a person who joined
 * or left after it was planned is reached or skipped without anyone rewriting the reminder.
 */
export const waypointReminderSendHook: ReminderSendHook = {
  async prepare(firestore, reminder) {
    const stored = { title: reminder.title as string, body: reminder.body as string };
    const match = EVENT_PATH.exec(String(reminder.relatedEntityPath ?? ''));

    if (!match) {
      return stored;
    }

    const [, tripId, eventId] = match;
    const tripRef = firestore.doc(`apps/waypoint/trips/${tripId}`);
    const [trip, event] = await Promise.all([
      tripRef.get(),
      tripRef.collection('events').doc(eventId).get(),
    ]);

    if (!event.exists) {
      return stored;
    }

    const targetUids = eventReminderTargets(trip.data(), event.data() ?? {});

    return targetUids.length > 0 ? { ...stored, targetUids } : null;
  },
  async settle() {},
};
