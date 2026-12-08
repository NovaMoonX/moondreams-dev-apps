import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { sendBudgetedPush } from '../../notifications/sendBudgetedPush.js';
import { APP_ORIGIN, toAppUrl } from '../../notifications/sendPush.js';
import {
  DUE_EVENT_FIELDS,
  EVENING_DUE_HOUR,
  getDueLinesByPerson,
  getEveningDuePush,
  getTripDayAtHour,
  readDueEvent,
  readDueItem,
  type DueEventRead,
  type DueItemRead,
} from './dueBeforeEventPushes.js';
import { getMemberUids, getToDoLink, getTripLink } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const DAY_MS = 86_400_000;
const STATE_PATH = 'apps/waypoint/pushState';
const ITEM_LIMIT = 300;

/** The events the given to-dos are due before, by id, read with only the fields the pushes need. */
export async function readLinkedDueEvents(
  firestore: Firestore,
  tripId: string,
  items: DueItemRead[],
): Promise<Map<string, DueEventRead>> {
  const ids = Array.from(new Set(items.flatMap((item) => (item.dueRule === 'BEFORE_EVENT' && item.eventId !== null ? [item.eventId] : []))));
  if (ids.length === 0) {
    return new Map();
  }
  const docs = await firestore.getAll(...ids.map((id) => firestore.doc(`apps/waypoint/trips/${tripId}/events/${id}`)), {
    fieldMask: DUE_EVENT_FIELDS,
  });
  return new Map(docs.filter((doc) => doc.exists).map((doc) => [doc.id, readDueEvent(doc.id, doc.data() ?? {})]));
}

/** Takes the trip's evening inside a transaction, so overlapping runs send one; written before the pushes, so a failed send skips the evening rather than doubling it. */
const claimEvening = (firestore: Firestore, tripId: string, date: string) =>
  firestore.runTransaction(async (transaction) => {
    const ref = firestore.doc(`${STATE_PATH}/${tripId}`);
    const snapshot = await transaction.get(ref);
    if (snapshot.get('lastEveningDueDay') === date) {
      return false;
    }
    transaction.set(ref, { lastEveningDueDay: date }, { merge: true });
    return true;
  });

async function sendTripEvening(
  firestore: Firestore,
  messaging: Messaging,
  tripId: string,
  trip: DocumentData,
  now: number,
): Promise<number> {
  const day = getTripDayAtHour(trip, now, EVENING_DUE_HOUR);
  const memberUids = getMemberUids(trip);
  if (trip.isArchived === true || day === null || memberUids.length === 0) {
    return 0;
  }
  const snapshot = await firestore
    .collection(`apps/waypoint/trips/${tripId}/checklist`)
    .where('dueRule', '==', 'BEFORE_EVENT')
    .where('isCompleted', '==', false)
    .limit(ITEM_LIMIT)
    .get();
  const items = snapshot.docs.map((doc) => readDueItem(doc.id, doc.data()));
  const tomorrow = day.dayIndex + 1;
  const lines = getDueLinesByPerson(
    items,
    await readLinkedDueEvents(firestore, tripId, items),
    { startDate: trip.startDate, timezone: trip.timezone },
    memberUids,
    now,
    tomorrow,
    tomorrow,
  );
  if (lines.size === 0 || !(await claimEvening(firestore, tripId, day.date))) {
    return 0;
  }

  const results = await Promise.all(
    Array.from(lines, ([uid, personLines]) =>
      sendBudgetedPush(firestore, messaging, {
        appId: 'waypoint',
        uids: [uid],
        content: {
          ...getEveningDuePush(personLines, trip.title),
          url:
            toAppUrl(personLines.length === 1 ? getToDoLink(tripId, personLines[0].itemId) : getTripLink(tripId, 'checklist')) ??
            APP_ORIGIN,
        },
        zone: trip.timezone,
        now,
      }),
    ),
  );
  if (results.some((result) => result.quiet + result.capped > 0)) {
    logger.info('Evening due push held back', {
      tripId,
      quiet: results.reduce((total, result) => total + result.quiet, 0),
      capped: results.reduce((total, result) => total + result.capped, 0),
    });
  }
  return results.reduce((total, result) => total + result.devices, 0);
}

/** One run over every trip still going: sends the evening-before push where it is the 18:00 hour. */
export async function runEveningDuePush(firestore: Firestore, messaging: Messaging, now: number) {
  const trips = await firestore
    .collection('apps/waypoint/trips')
    .where('endDate', '>=', now - 2 * DAY_MS)
    .get();
  const results = await Promise.allSettled(
    trips.docs.map((trip) => sendTripEvening(firestore, messaging, trip.id, trip.data(), now)),
  );
  results.forEach((result) => {
    if (result.status === 'rejected') {
      logger.error('Evening due push failed for one trip', {
        error: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    }
  });
  return {
    checked: trips.size,
    devices: results.reduce((total, result) => total + (result.status === 'fulfilled' ? result.value : 0), 0),
  };
}

/**
 * At 18:00 trip time, one push per person with open to-dos due before tomorrow's events, folded
 * when there are several. Nothing due sends and writes nothing.
 */
export const sendEveningDuePush = onSchedule({ schedule: 'every 30 minutes', timeoutSeconds: 300 }, async () => {
  logger.info('Evening due push', await runEveningDuePush(getFirestore(), getMessaging(), Date.now()));
});

export default sendEveningDuePush;
