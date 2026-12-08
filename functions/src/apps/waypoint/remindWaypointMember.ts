import { getApps, initializeApp } from 'firebase-admin/app';
import {
  getFirestore,
  type DocumentData,
  type Firestore,
} from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { sendBudgetedPush } from '../../notifications/sendBudgetedPush.js';
import { APP_ORIGIN, toAppUrl } from '../../notifications/sendPush.js';
import {
  getMissingLegs,
  getRemindPush,
  getTripToday,
  getWaitingTodos,
  toShortName,
  type RemindFrom,
  type WaitingThing,
} from './remindPush.js';
import { computeOwedCents, readExpense } from './share/balances.js';
import {
  getLocalClock,
  getMemberUids,
  getSafeName,
  getTripLink,
} from './tripPushes.js';

if (getApps().length === 0) {
  initializeApp();
}

const FROM_VALUES: readonly RemindFrom[] = ['PEOPLE', 'DUES', 'TODO'];

interface RemindInput {
  tripId: string;
  targetUid: string;
  from: RemindFrom;
  itemId: string | null;
}

function parseInput(data: unknown): RemindInput {
  const payload = (data ?? {}) as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim() : '';
  const tripId = text(payload.tripId);
  const targetUid = text(payload.targetUid);
  const from = FROM_VALUES.find((value) => value === payload.from);
  const itemId =
    payload.itemId === null || payload.itemId === undefined
      ? null
      : text(payload.itemId);
  if (
    !tripId ||
    !targetUid ||
    !from ||
    (from === 'TODO') !== (itemId !== null) ||
    itemId === ''
  ) {
    throw new HttpsError(
      'invalid-argument',
      "We couldn't tell who to remind. Please try again.",
    );
  }
  return { tripId, targetUid, from, itemId };
}

const firstNameOf = async (firestore: Firestore, uid: string) => {
  const profile = await firestore
    .doc(`users/${uid}`)
    .get()
    .catch(() => null);
  const name = getSafeName(profile?.get('displayName'));
  return name === 'Someone' ? 'them' : name.split(' ')[0];
};

const readTripMoney = async (
  firestore: Firestore,
  tripId: string,
  trip: DocumentData,
  debtor: string,
  creditor: string,
) => {
  const expenses = await firestore
    .collection(`apps/waypoint/trips/${tripId}/expenses`)
    .select(
      'status',
      'payerUid',
      'amount',
      'amountMin',
      'amountMax',
      'paidAmount',
      'isPerPerson',
      'targetType',
      'targetMemberIds',
      'splitAmounts',
      'paidMemberStatus',
      'earlyPayments',
    )
    .get();
  return computeOwedCents(
    expenses.docs.map(readExpense),
    getMemberUids(trip),
    debtor,
    creditor,
  );
};

/** One push to a trip member naming what is waiting on them; once per sender, person and trip day. */
export const remindWaypointMember = onCall(
  {
    region: 'us-central1',
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request) => {
    const senderUid = request.auth?.uid;
    if (!senderUid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to send a reminder.',
      );
    }
    const { tripId, targetUid, from, itemId } = parseInput(request.data);

    const firestore = getFirestore();
    const tripSnapshot = await firestore
      .doc(`apps/waypoint/trips/${tripId}`)
      .get();
    const trip = tripSnapshot.data();
    if (!trip) {
      throw new HttpsError('not-found', "We couldn't find this trip.");
    }
    const memberIds = getMemberUids(trip);
    if (
      !memberIds.includes(senderUid) ||
      !memberIds.includes(targetUid) ||
      senderUid === targetUid
    ) {
      throw new HttpsError(
        'permission-denied',
        "You can't send that reminder.",
      );
    }

    const isAdmin = trip.members[senderUid]?.role === 'ADMIN';
    const now = Date.now();
    const zone = typeof trip.timezone === 'string' ? trip.timezone : null;
    const targetName = await firstNameOf(firestore, targetUid);
    const nothingWaiting = new HttpsError(
      'failed-precondition',
      `Nothing is waiting on ${targetName} right now.`,
    );

    const owedCents =
      from === 'DUES'
        ? await readTripMoney(firestore, tripId, trip, targetUid, senderUid)
        : 0;
    const checklist =
      from === 'DUES'
        ? []
        : (
            await firestore
              .collection(`apps/waypoint/trips/${tripId}/checklist`)
              .get()
          ).docs;
    const item = checklist.find((doc) => doc.id === itemId);
    const isItemCreator = item?.get('createdBy') === senderUid;
    const mayRemind =
      isAdmin ||
      (from === 'DUES' && owedCents > 0) ||
      (from === 'TODO' && isItemCreator);
    if (!mayRemind) {
      throw new HttpsError(
        'permission-denied',
        "You can't send that reminder.",
      );
    }

    const todos = getWaitingTodos(
      checklist.map((doc) => ({ id: doc.id, data: doc.data() })),
      targetUid,
      getTripToday(trip, now),
    );
    const events =
      from === 'PEOPLE'
        ? (
            await firestore
              .collection(`apps/waypoint/trips/${tripId}/events`)
              .where('eventType', '==', 'TRAVEL')
              .get()
          ).docs.map((doc) => doc.data())
        : [];
    const legs =
      from === 'PEOPLE' ? getMissingLegs(trip, events, targetUid, now) : [];
    const todoThings: WaitingThing[] = todos.map((todo) => ({
      kind: 'TODO',
      title: todo.title,
    }));
    const things: WaitingThing[] =
      from === 'TODO'
        ? [
            ...todoThings.filter((_, index) => todos[index].id === itemId),
            ...todoThings.filter((_, index) => todos[index].id !== itemId),
          ]
        : [
            ...legs.map((leg): WaitingThing => ({ kind: leg, title: '' })),
            ...todoThings,
          ];

    const isWaiting =
      from === 'DUES'
        ? owedCents > 0
        : from === 'TODO'
          ? todos.some((todo) => todo.id === itemId)
          : things.length > 0;
    if (!isWaiting) {
      throw nothingWaiting;
    }

    const day = getLocalClock(now, zone).date;
    const logRef = firestore.doc(
      `apps/waypoint/remindLog/${tripId}_${senderUid}_${targetUid}_${day}`,
    );
    try {
      await logRef.create({
        tripId,
        senderUid,
        targetUid,
        day,
        from,
        sentAt: now,
      });
    } catch (error) {
      if ((error as { code?: unknown }).code === 6) {
        throw new HttpsError(
          'already-exists',
          `You already reminded ${targetName} today.`,
        );
      }
      throw error;
    }

    try {
      const sender = await firestore
        .doc(`users/${senderUid}`)
        .get()
        .catch(() => null);
      const content = getRemindPush({
        senderName: toShortName(getSafeName(sender?.get('displayName'))),
        tripTitle: trip.title,
        from,
        things,
        owedCents,
        currency:
          typeof trip.defaultCurrency === 'string'
            ? trip.defaultCurrency
            : null,
      });
      const result = await sendBudgetedPush(firestore, getMessaging(), {
        appId: 'waypoint',
        uids: [targetUid],
        content: {
          ...content,
          url: toAppUrl(getTripLink(tripId)) ?? APP_ORIGIN,
        },
        zone,
        now,
      });
      if (result.devices === 0) {
        await logRef.delete();
        const who = targetName === 'them' ? 'They' : targetName;
        throw new HttpsError(
          'failed-precondition',
          result.quiet > 0
            ? `It's quiet hours on this trip, so nothing was sent to ${targetName}. Try again after 8 AM trip time.`
            : result.capped > 0
              ? `${who} ${who === 'They' ? 'have' : 'has'} had enough Waypoint notifications today, so nothing was sent. Try again tomorrow.`
              : `${who} ${who === 'They' ? "don't" : "doesn't"} get Waypoint notifications yet, so nothing was sent.`,
        );
      }
      return { status: 'SENT' as const };
    } catch (error) {
      if (error instanceof HttpsError) {
        throw error;
      }
      await logRef.delete().catch(() => undefined);
      throw new HttpsError(
        'internal',
        "We couldn't send that reminder. Please try again.",
      );
    }
  },
);

export default remindWaypointMember;
