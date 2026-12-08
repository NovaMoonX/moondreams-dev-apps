import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { createOptionMatcher } from '../../vendor/optionMatchUtils.js';
import { getMemberUids } from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const DAY_MS = 86_400_000;
export const MAX_LABEL_LENGTH = 40;
export const MAX_WRITES = 450;

export interface ChangeLabelInput {
  tripId: string;
  from: string;
  to: string | null;
}

export function parseInput(data: unknown): ChangeLabelInput {
  const payload = (data ?? {}) as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim() : null;
  const tripId = text(payload.tripId);
  const from = text(payload.from);
  const to =
    payload.to === null || payload.to === undefined ? null : text(payload.to);
  if (!tripId || !from) {
    throw new HttpsError(
      'invalid-argument',
      "We couldn't tell which label to change. Please try again.",
    );
  }
  if (
    from.length > MAX_LABEL_LENGTH ||
    (payload.to !== null && payload.to !== undefined && !to) ||
    (to !== null && to.length > MAX_LABEL_LENGTH)
  ) {
    throw new HttpsError(
      'invalid-argument',
      `A label needs a name of 1 to ${MAX_LABEL_LENGTH} characters.`,
    );
  }
  return { tripId, from, to };
}

/** Mirrors the rules' `canEditTripPlan`: an Admin always, an Editor while the trip is not on. */
export function mayChangeLabels(
  trip: DocumentData,
  uid: string,
  now: number,
): boolean {
  const role = (
    trip.members as Record<string, { role?: unknown }> | undefined
  )?.[uid]?.role;
  const isActive =
    typeof trip.startDate === 'number' &&
    typeof trip.endDate === 'number' &&
    now >= trip.startDate &&
    now < trip.endDate + DAY_MS;
  return isActive ? role === 'ADMIN' : role === 'ADMIN' || role === 'EDITOR';
}

const labelMatcher = createOptionMatcher<string>({ foldPlurals: true });

/** The saved label a to-do's typed label shows under, matched exactly as the checklist screen matches it ("gift" shows under "Gifts"). */
export function findSavedLabel(
  label: unknown,
  labels: readonly string[],
): string | null {
  const text = typeof label === 'string' ? label.trim() : '';
  return text === '' ? null : labelMatcher.match(text, [...labels]);
}

export interface LabelPlan {
  labels: string[];
  itemCount: number;
}

const countWords = (count: number) =>
  count === 1 ? '1 to-do' : `${count} to-dos`;

/** What the trip's labels become and how many items are rewritten, or the refusal. */
export function planLabelChange(input: {
  labels: string[];
  from: string;
  to: string | null;
  sharedCount: number;
  privateCount: number;
}): LabelPlan {
  const { labels, from, to, sharedCount, privateCount } = input;
  if (!labels.includes(from)) {
    throw new HttpsError('not-found', "That label isn't saved any more.");
  }
  if (to === null) {
    if (sharedCount > 0) {
      throw new HttpsError(
        'failed-precondition',
        `${from} is on ${countWords(sharedCount)}. Move ${sharedCount === 1 ? 'it' : 'them'} to another label first.`,
      );
    }
    return { labels: labels.filter((label) => label !== from), itemCount: 0 };
  }
  const isTaken =
    findSavedLabel(
      to,
      labels.filter((label) => label !== from),
    ) !== null;
  if (isTaken) {
    throw new HttpsError(
      'already-exists',
      `There's already a label called ${to}.`,
    );
  }
  const itemCount = sharedCount + privateCount;
  if (itemCount + 1 > MAX_WRITES) {
    throw new HttpsError(
      'failed-precondition',
      `${from} is on ${itemCount} to-dos, more than one rename can reach. Move some to another label first.`,
    );
  }
  return {
    labels: labels.map((label) => (label === from ? to : label)),
    itemCount,
  };
}

/** Renames or removes one saved checklist label for a whole trip, rewriting the to-dos that use it. */
export const changeWaypointChecklistLabel = onCall(
  {
    region: 'us-central1',
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to change a label.',
      );
    }
    const { tripId, from, to } = parseInput(request.data);
    const firestore = getFirestore();
    const tripRef = firestore.doc(`apps/waypoint/trips/${tripId}`);

    const changedCount = await firestore.runTransaction(async (transaction) => {
      const trip = (await transaction.get(tripRef)).data();
      if (!trip) {
        throw new HttpsError('not-found', "We couldn't find this trip.");
      }
      const now = Date.now();
      if (!getMemberUids(trip).includes(uid)) {
        throw new HttpsError(
          'permission-denied',
          "You can't change labels on this trip.",
        );
      }
      if (!mayChangeLabels(trip, uid, now)) {
        throw new HttpsError(
          'permission-denied',
          "Only the trip's Admins can change labels during the trip.",
        );
      }
      const labels: string[] = Array.isArray(trip.checklistLabels)
        ? trip.checklistLabels.filter(
            (label: unknown): label is string => typeof label === 'string',
          )
        : [];

      const carriesLabel = (doc: DocumentData) =>
        doc.category === 'OTHER' &&
        findSavedLabel(doc.customCategoryLabel, labels) === from;
      const shared = (
        await transaction.get(
          tripRef.collection('checklist').where('category', '==', 'OTHER'),
        )
      ).docs.filter((doc) => carriesLabel(doc.data()));
      const privateItems = (
        await Promise.all(
          getMemberUids(trip).map((memberUid) =>
            transaction.get(
              firestore
                .collection(
                  `apps/waypoint/personalChecklist/${memberUid}/items`,
                )
                .where('tripId', '==', tripId)
                .where('category', '==', 'OTHER'),
            ),
          ),
        )
      )
        .flatMap((snapshot) => snapshot.docs)
        .filter((doc) => carriesLabel(doc.data()));

      const plan = planLabelChange({
        labels,
        from,
        to,
        sharedCount: shared.length,
        privateCount: privateItems.length,
      });
      transaction.update(tripRef, { checklistLabels: plan.labels });
      if (to !== null) {
        [...shared, ...privateItems].forEach((doc) =>
          transaction.update(doc.ref, {
            customCategoryLabel: to,
            lastEditedAt: now,
          }),
        );
      }
      return plan.itemCount;
    });

    return { changedCount };
  },
);

export default changeWaypointChecklistLabel;
