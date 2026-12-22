import type { Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';

import { getLocalClock } from './localClock.js';
import { decidePush, readPushCount } from './pushBudget.js';
import { sendPushReport, type PushContent } from './sendPush.js';

export interface BudgetedPush {
  /** The app's id; the count is kept per app and never shared with another. */
  appId: string;
  uids: string[];
  content: PushContent;
  /** IANA zone whose clock decides quiet hours and the day; `null` reads as UTC. */
  zone: string | null;
  now: number;
}

export interface BudgetedPushResult {
  devices: number;
  /** Devices the push service accepted it for; fewer than `devices` when some were gone or refused it. */
  reached: number;
  /** Every good device refused it, so nothing reached the person. */
  isFailure: boolean;
  quiet: number;
  capped: number;
  /** People skipped because their count couldn't be read. */
  unread: number;
}

/** Takes one push from a person's day inside a transaction, so overlapping runs can't pass the cap; the count is written before the send, so a failed send spends it. Admin SDK only: no rule matches `apps/{appId}/pushBudget`. */
const spendPush = (
  firestore: Firestore,
  appId: string,
  uid: string,
  day: string,
  hour: number,
) =>
  firestore.runTransaction(async (transaction) => {
    const ref = firestore.doc(`apps/${appId}/pushBudget/${uid}`);
    const snapshot = await transaction.get(ref);
    const count = readPushCount(snapshot.data(), day);
    const verdict = decidePush(count, hour);
    if (verdict === 'send') {
      transaction.set(ref, { day, count: count + 1 });
    }
    return verdict;
  });

/** The one way an app sends a push nobody asked for: dropped overnight and past the daily cap, per person. Reminders a person set themselves go straight to `sendPushToUsers`. */
export async function sendBudgetedPush(
  firestore: Firestore,
  messaging: Messaging,
  { appId, uids, content, zone, now }: BudgetedPush,
): Promise<BudgetedPushResult> {
  const { date, hour } = getLocalClock(now, zone);
  const settled = await Promise.allSettled(
    uids.map((uid) => spendPush(firestore, appId, uid, date, hour)),
  );
  // A count that couldn't be read never silences everyone else's push; that one person is skipped.
  const verdicts = settled.map((result) =>
    result.status === 'fulfilled' ? result.value : 'unread',
  );
  settled.forEach((result, index) => {
    if (result.status === 'rejected') {
      logger.warn('A push was skipped: its daily count could not be read', {
        appId,
        uid: uids[index],
        error:
          result.reason instanceof Error
            ? result.reason.message
            : String(result.reason),
      });
    }
  });
  const allowed = uids.filter((_, index) => verdicts[index] === 'send');
  const report =
    allowed.length > 0
      ? await sendPushReport(firestore, messaging, allowed, content)
      : { devices: 0, reached: 0, isFailure: false };
  return {
    ...report,
    quiet: verdicts.filter((verdict) => verdict === 'quiet').length,
    capped: verdicts.filter((verdict) => verdict === 'capped').length,
    unread: verdicts.filter((verdict) => verdict === 'unread').length,
  };
}
