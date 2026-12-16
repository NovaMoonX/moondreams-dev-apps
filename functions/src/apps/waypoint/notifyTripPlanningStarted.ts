import { getApps, initializeApp } from 'firebase-admin/app';
import {
  getFirestore,
  type DocumentData,
  type Firestore,
} from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onDocumentUpdated } from 'firebase-functions/v2/firestore';

import { isGateOpenForUid } from '../../gates/assertGateOpen.js';
import { sendBudgetedPush } from '../../notifications/sendBudgetedPush.js';
import { APP_ORIGIN, toAppUrl } from '../../notifications/sendPush.js';
import {
  getMemberUids,
  getPlanningStartedPush,
  getSafeName,
  getTripLink,
  type PlacedSpot,
} from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const STATE_PATH = 'apps/waypoint/pushState';
const IN_LIMIT = 30;

const isNumber = (value: unknown): value is number => typeof value === 'number';

/** Takes this start inside a transaction, so a retried or overlapping run sends one push. */
const claimPlanningStartPush = (
  firestore: Firestore,
  tripId: string,
  startedAt: number,
) =>
  firestore.runTransaction(async (transaction) => {
    const ref = firestore.doc(`${STATE_PATH}/${tripId}`);
    const snapshot = await transaction.get(ref);
    const last = snapshot.get('planningStartPushedAt');
    if (typeof last === 'number' && last >= startedAt) {
      return false;
    }
    transaction.set(ref, { planningStartPushedAt: startedAt }, { merge: true });
    return true;
  });

const readPlacedSpots = async (
  firestore: Firestore,
  tripId: string,
  startedAt: number,
  startedBy: unknown,
): Promise<PlacedSpot[]> => {
  const tripPath = `apps/waypoint/trips/${tripId}`;
  const events = await firestore
    .collection(`${tripPath}/events`)
    .where('historyBatchKind', '==', 'START_PLANNING')
    .where('createdBy', '==', startedBy)
    .where('createdAt', '==', startedAt)
    .get();
  const placeholderIds = events.docs
    .filter((doc) => doc.get('isPlaceholder') === true)
    .map((doc) => doc.id);
  const chunks = Array.from(
    { length: Math.ceil(placeholderIds.length / IN_LIMIT) },
    (_, index) =>
      placeholderIds.slice(index * IN_LIMIT, (index + 1) * IN_LIMIT),
  );
  const optionSnapshots = await Promise.all(
    chunks.map((ids) =>
      firestore
        .collection(`${tripPath}/eventOptions`)
        .where('eventId', 'in', ids)
        .get(),
    ),
  );
  const optionTitles = optionSnapshots
    .flatMap((snapshot) => snapshot.docs)
    .reduce<Record<string, string[]>>((byEvent, doc) => {
      const eventId = String(doc.get('eventId'));
      return {
        ...byEvent,
        [eventId]: [
          ...(byEvent[eventId] ?? []),
          String(doc.get('title') ?? ''),
        ],
      };
    }, {});
  return events.docs
    .map((doc) => ({
      title: String(doc.get('title') ?? ''),
      dayIndex: isNumber(doc.get('dayIndex'))
        ? (doc.get('dayIndex') as number)
        : null,
      optionTitles: optionTitles[doc.id] ?? [],
    }))
    .sort(
      (a, b) =>
        (a.dayIndex ?? Number.MAX_SAFE_INTEGER) -
        (b.dayIndex ?? Number.MAX_SAFE_INTEGER),
    );
};

const sendToGroup = (
  firestore: Firestore,
  uids: string[],
  content: { title: string; body: string },
  url: string,
  trip: DocumentData,
  now: number,
) =>
  uids.length === 0
    ? Promise.resolve(null)
    : sendBudgetedPush(firestore, getMessaging(), {
        appId: 'waypoint',
        uids,
        content: { ...content, url: toAppUrl(url) ?? APP_ORIGIN },
        zone: typeof trip.timezone === 'string' ? trip.timezone : null,
        now,
      });

/** Pushes the ideas an Admin placed when they started planning to everyone else on the trip, once per start; sends nothing when none were placed. */
export const notifyTripPlanningStarted = onDocumentUpdated(
  { document: 'apps/waypoint/trips/{tripId}', region: 'us-central1' },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) {
      return;
    }
    const tripId = event.params.tripId;
    const firestore = getFirestore();
    const wasStarted = isNumber(before.planningStartedAt);
    const startedAt = after.planningStartedAt;

    if (wasStarted && !isNumber(startedAt)) {
      await firestore
        .doc(`${STATE_PATH}/${tripId}`)
        .set({ planningStartPushedAt: null }, { merge: true });
      return;
    }
    if (wasStarted || !isNumber(startedAt)) {
      return;
    }

    const targetUids = getMemberUids(after).filter(
      (uid) => uid !== after.planningStartedBy,
    );
    if (targetUids.length === 0) {
      return;
    }

    try {
      const spots = await readPlacedSpots(
        firestore,
        tripId,
        startedAt,
        after.planningStartedBy,
      );
      if (spots.length === 0) {
        logger.info('Trip planning push skipped: no ideas were placed', {
          tripId,
        });
        return;
      }
      if (!(await claimPlanningStartPush(firestore, tripId, startedAt))) {
        logger.info('Trip planning push skipped: this start already pushed', {
          tripId,
        });
        return;
      }
      const starter =
        typeof after.planningStartedBy === 'string'
          ? await firestore
              .doc(`users/${after.planningStartedBy}`)
              .get()
              .catch((error: unknown) => {
                logger.warn('Trip planning start: starter profile unread', {
                  tripId,
                  error: String(error),
                });
                return null;
              })
          : null;
      const content = getPlanningStartedPush(
        spots,
        getSafeName(starter?.get('displayName')),
        after,
      );
      const now = Date.now();
      const isGateOpen = await Promise.all(
        targetUids.map((uid) =>
          isGateOpenForUid(uid, 'waypoint', 'easier-planning', 'testing').catch(
            (error: unknown) => {
              logger.warn(
                'Trip planning start: gate unread, sent the Overview link',
                { tripId, uid, error: String(error) },
              );
              return false;
            },
          ),
        ),
      );
      const results = await Promise.all([
        sendToGroup(
          firestore,
          targetUids.filter((_, index) => isGateOpen[index]),
          content,
          getTripLink(tripId),
          after,
          now,
        ),
        sendToGroup(
          firestore,
          targetUids.filter((_, index) => !isGateOpen[index]),
          content,
          getTripLink(tripId, 'overview'),
          after,
          now,
        ),
      ]);
      logger.info('Trip planning start pushed', { tripId, results });
    } catch (error) {
      logger.error('Trip planning start push failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
);

export default notifyTripPlanningStarted;
