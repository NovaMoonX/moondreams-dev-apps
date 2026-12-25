import { createHash } from 'node:crypto';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { isGateOpenForUid } from '../../gates/assertGateOpen.js';
import { sendPushReport, toAppUrl } from '../../notifications/sendPush.js';
import { loadKeyring, RUNWAY_MASTER_KEYS } from './getRunwayKey.js';
import { markRework } from './figures/markRunwayRework.js';
import {
  needsHomeCountPath,
  type NeedsHomeCountDoc,
} from './figures/needsHomeCount.js';
import { reworkPath, type ReworkState } from './figures/reworkState.js';
import { ENGINE_VERSION } from './engine/engineConstants.js';
import { LINK_SECRETS } from './link/linkShared.js';
import { refreshLinkTransactions } from './link/syncRunwayLink.js';
import {
  claimPath,
  getDigestWindowDay,
  isLastDigestTick,
  isReworkSettled,
  readDigestSettings,
  getRefreshDay,
  refreshClaimPath,
  readStoredCount,
} from './needsHomeDigestPlan.js';
import {
  NEEDS_HOME_PATH,
  needsHomeBody,
  RUNWAY_PUSH_TITLE,
} from './notificationText.js';
import {
  openWithKey,
  unwrapPlanKey,
  type Keyring,
  type SealedPayload,
} from './planKey.js';

if (getApps().length === 0) {
  initializeApp();
}

const ALREADY_EXISTS = 6;
const BATCH_SIZE = 20;
/** An evening count; the next day has its own. */
const DIGEST_USEFUL_FOR_MS = 12 * 60 * 60 * 1000;

const isSealed = (value: unknown): value is SealedPayload =>
  typeof value === 'object' && value !== null && 'value' in value;

const hashUid = (uid: string) =>
  createHash('sha256').update(uid).digest('hex').slice(0, 12);

/** Creates the day's claim; false when it already exists, so a rerun never sends twice. */
const claimDay = (
  firestore: Firestore,
  uid: string,
  date: string,
  now: number,
  kind: 'needsHome' | 'refresh' = 'needsHome',
) =>
  firestore
    .doc(
      kind === 'refresh' ? refreshClaimPath(uid, date) : claimPath(uid, date),
    )
    .create({ kind, claimedAt: now })
    .then(() => true)
    .catch((error: { code?: unknown }) => {
      if (error.code === ALREADY_EXISTS) return false;
      throw error;
    });

type Outcome =
  | 'sent'
  | 'notHour'
  | 'empty'
  | 'claimed'
  | 'closed'
  | 'deferred'
  | 'unknown'
  | 'dropped'
  | 'failed'
  | 'refreshed'
  | 'refreshFailed';

/** Asks each active bank once, half an hour before the digest, for what it has; the webhook brings it in and the server sorts it before the count. Plaid bills each ask, so a day's is claimed and never repeated. */
async function refreshBeforeDigest(
  firestore: Firestore,
  keyring: Keyring,
  uid: string,
  date: string,
  now: number,
): Promise<Outcome> {
  if (!(await isGateOpenForUid(uid, 'runway', 'link-banks', 'off'))) {
    return 'closed';
  }
  const links = await firestore
    .collection(`apps/runway/plans/${uid}/links`)
    .where('status', '==', 'active')
    .select()
    .get();
  if (links.empty) return 'empty';
  if (!(await claimDay(firestore, uid, date, now, 'refresh'))) return 'claimed';
  const asked = await Promise.all(
    links.docs.map((link) =>
      refreshLinkTransactions(firestore, keyring, uid, link.id),
    ),
  );
  const askedCount = asked.filter(Boolean).length;
  logger.info('runway.needsHomeDigest.refreshed', {
    links: links.size,
    asked: askedCount,
  });
  return askedCount === 0 ? 'refreshFailed' : 'refreshed';
}

async function digestForPlan(
  firestore: Firestore,
  keyring: Keyring,
  uid: string,
  sealed: unknown,
  now: number,
): Promise<Outcome> {
  const planKey = await unwrapPlanKey(firestore, keyring, uid);
  const settings = readDigestSettings(
    isSealed(sealed) ? openWithKey(planKey.key, sealed) : {},
  );
  const refreshDay = getRefreshDay(now, settings);
  if (refreshDay) {
    return refreshBeforeDigest(firestore, keyring, uid, refreshDay, now);
  }
  const date = getDigestWindowDay(now, settings);
  if (!date) return 'notHour';
  const claim = firestore.doc(claimPath(uid, date));
  if ((await claim.get()).exists) return 'claimed';
  const rework = await firestore.doc(reworkPath(uid)).get();
  const run = rework.exists ? (rework.data() as ReworkState) : null;
  const isSettled = isReworkSettled(run, now);
  if (!isSettled && !isLastDigestTick(now, settings)) {
    logger.info('runway.digest.deferred', { uid: hashUid(uid) });
    return 'deferred';
  }
  const stored = await firestore.doc(needsHomeCountPath(uid)).get();
  const waiting = readStoredCount(
    stored.exists ? (stored.data() as Partial<NeedsHomeCountDoc>) : null,
    ENGINE_VERSION,
    run,
    now,
  );
  if (waiting === null) {
    // No count from the latest run today: ask for one so a later tick reads it, rather than send a number the screen may not show.
    if (isLastDigestTick(now, settings)) return 'unknown';
    await markRework(uid);
    return 'deferred';
  }
  if (waiting === 0) return 'empty';
  if (!(await isGateOpenForUid(uid, 'runway', 'link-banks', 'off'))) {
    return 'closed';
  }
  const url = toAppUrl(NEEDS_HOME_PATH);
  if (!url) return 'dropped';
  if (!(await claimDay(firestore, uid, date, now))) return 'claimed';
  // The person chose this hour, so the budget for pushes nobody asked for does not apply.
  const report = await sendPushReport(firestore, getMessaging(), [uid], {
    title: RUNWAY_PUSH_TITLE,
    body: needsHomeBody(waiting),
    url,
    usefulForMs: DIGEST_USEFUL_FOR_MS,
  }).catch(async (error: unknown) => {
    await claim.delete().catch(() => undefined);
    throw error;
  });
  if (report.isFailure) {
    await claim.delete();
    return 'failed';
  }
  return report.devices > 0 ? 'sent' : 'dropped';
}

export const sendRunwayNeedsHomeDigest = onSchedule(
  {
    region: 'us-central1',
    schedule: 'every 30 minutes',
    timeZone: 'UTC',
    timeoutSeconds: 300,
    secrets: [...LINK_SECRETS, RUNWAY_MASTER_KEYS],
  },
  async () => {
    const now = Date.now();
    const firestore = getFirestore();
    const keyring = loadKeyring();
    const plans = await firestore
      .collection('apps/runway/plans')
      .where('notify.needsHome', '==', true)
      .select('sealed')
      .get();
    const batches = Array.from(
      { length: Math.ceil(plans.size / BATCH_SIZE) },
      (_, index) =>
        plans.docs.slice(index * BATCH_SIZE, (index + 1) * BATCH_SIZE),
    );
    const outcomes = await batches.reduce<Promise<Outcome[]>>(
      async (done, batch) => [
        ...(await done),
        ...(await Promise.all(
          batch.map((plan) =>
            digestForPlan(
              firestore,
              keyring,
              plan.id,
              plan.data().sealed,
              now,
            ).catch((error: { code?: unknown }): Outcome => {
              logger.warn('runway.needsHomeDigest.failed', {
                uid: plan.id,
                code: typeof error?.code === 'string' ? error.code : null,
              });
              return 'failed';
            }),
          ),
        )),
      ],
      Promise.resolve([]),
    );
    logger.info('runway.needsHomeDigest.done', {
      plans: plans.size,
      ...Object.fromEntries(
        [...new Set(outcomes)].map((outcome) => [
          outcome,
          outcomes.filter((entry) => entry === outcome).length,
        ]),
      ),
    });
  },
);
