import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { isRunningInEmulator } from '../emulator.js';
import { sendBudgetedPush } from '../notifications/sendBudgetedPush.js';
import { toAppUrl } from '../notifications/sendPush.js';
import { MonitoringAccessError, readDailyTotals } from './monitoring.js';
import { getStorageDownloadSpec, USAGE_METRICS } from './pricing.js';
import {
  buildSpikePush,
  judgeMetric,
  planAlerts,
  USAGE_HISTORY_DAYS,
  SPIKE_METRICS,
  type AlertMemo,
  type SpikeFlag,
} from './usageSpikes.js';

if (getApps().length === 0) {
  initializeApp();
}

const ADMIN_EMAIL = 'nova@moondreams.dev';
const DAY_MS = 86_400_000;
const STATE_PATH = 'usageSpikes/state';
const ADMIN_PAGE_PATH = '/admin?view=firebase';
const PUSH_APP_ID = 'site-admin';
const USEFUL_FOR_MS = DAY_MS;

const getMetricType = (id: string) =>
  id === 'storage-download'
    ? getStorageDownloadSpec('').metricType
    : (USAGE_METRICS.find((spec) => spec.id === id)?.metricType ?? null);

interface SpikeState {
  claimedDay: string | null;
  memos: Record<string, AlertMemo>;
}

const readState = (
  data: FirebaseFirestore.DocumentData | undefined,
): SpikeState => ({
  claimedDay: typeof data?.claimedDay === 'string' ? data.claimedDay : null,
  memos:
    data?.memos && typeof data.memos === 'object'
      ? (data.memos as Record<string, AlertMemo>)
      : {},
});

/** Takes the day for this run, so a second run of the same day sends nothing; null when it was already taken. */
const claimDay = (firestore: Firestore, day: string) =>
  firestore.runTransaction(async (transaction) => {
    const ref = firestore.doc(STATE_PATH);
    const state = readState((await transaction.get(ref)).data());
    if (state.claimedDay === day) return null;
    transaction.set(ref, { claimedDay: day }, { merge: true });
    return state;
  });

const releaseDay = (firestore: Firestore) =>
  firestore
    .doc(STATE_PATH)
    .set({ claimedDay: null }, { merge: true })
    .catch((error: unknown) =>
      logger.error('usageSpikes.releaseFailed', { error: String(error) }),
    );

async function getAdminUid() {
  const user = await getAuth().getUserByEmail(ADMIN_EMAIL);
  return user.emailVerified ? user.uid : null;
}

async function readSeries(projectId: string, now: number) {
  const settled = await Promise.allSettled(
    SPIKE_METRICS.map(async (metric) => {
      const metricType = getMetricType(metric.id);
      if (!metricType) throw new Error(`No metric type for ${metric.id}`);
      return [
        metric.id,
        await readDailyTotals(projectId, metricType, USAGE_HISTORY_DAYS, now),
      ] as const;
    }),
  );
  const denied = settled.some(
    (result) =>
      result.status === 'rejected' &&
      result.reason instanceof MonitoringAccessError,
  );
  const series = Object.fromEntries(
    settled.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : [],
    ),
  );
  settled.forEach((result, index) => {
    if (
      result.status === 'rejected' &&
      !(result.reason instanceof MonitoringAccessError)
    ) {
      logger.error('usageSpikes.readFailed', {
        metric: SPIKE_METRICS[index].id,
        error: String(result.reason),
      });
    }
  });
  return { series, denied };
}

export async function runUsageSpikeCheck(firestore: Firestore, now: number) {
  const projectId = process.env.GCLOUD_PROJECT;
  if (!projectId || isRunningInEmulator()) {
    logger.info('usageSpikes.skipped', {
      hasProject: Boolean(projectId),
      isEmulator: isRunningInEmulator(),
    });
    return;
  }

  const day = new Date(Math.floor(now / DAY_MS) * DAY_MS - DAY_MS)
    .toISOString()
    .slice(0, 10);
  const { series, denied } = await readSeries(projectId, now);
  if (denied) {
    logger.error('usageSpikes.monitoringRoleMissing', {
      missingRole: 'roles/monitoring.viewer',
      account: 'the Cloud Functions runtime service account',
    });
    return;
  }

  const judgements = SPIKE_METRICS.flatMap((metric) =>
    Object.hasOwn(series, metric.id)
      ? [
          {
            metric,
            judgement: judgeMetric(
              metric.id,
              series[metric.id],
              metric.floor,
              metric.growthFloor,
            ),
          },
        ]
      : [],
  );
  logger.info('usageSpikes.checked', {
    day,
    metrics: Object.fromEntries(
      judgements.map(({ metric, judgement }) => [
        metric.id,
        {
          status: judgement.status,
          reason: judgement.flag?.reason ?? null,
          days: judgement.days,
          latest: judgement.latest,
          median: judgement.median,
          weekMean: judgement.weekMean,
          priorWeekMean: judgement.priorWeekMean,
          monthAgoMean: judgement.monthAgoMean,
          floor: metric.floor,
        },
      ]),
    ),
  });
  const shortOnes = judgements
    .filter(({ judgement }) => judgement.status === 'too-short')
    .map(({ metric }) => metric.id);
  if (shortOnes.length > 0)
    logger.info('usageSpikes.tooFewDays', { metrics: shortOnes });

  const flags = judgements.flatMap(({ judgement }) =>
    judgement.flag ? [judgement.flag] : [],
  );
  const state = await claimDay(firestore, day);
  if (!state) {
    logger.info('usageSpikes.alreadyRan', { day });
    return;
  }

  const { announce, memos } = planAlerts(flags, state.memos, day);
  const quiet = flags
    .filter((flag) => !announce.includes(flag))
    .map((flag) => `${flag.id}:${flag.reason}`);
  if (announce.length === 0) {
    await saveMemos(firestore, memos);
    logger.info('usageSpikes.nothingToTell', { day, quiet });
    return;
  }

  const reached = await tellAdmin(firestore, announce, now).catch(
    async (error: unknown) => {
      await releaseDay(firestore);
      throw error;
    },
  );
  if (reached === 0) {
    await releaseDay(firestore);
    return;
  }
  await saveMemos(firestore, memos);
  logger.info('usageSpikes.told', {
    day,
    flags: announce.map((flag) => `${flag.id}:${flag.reason}`),
    quiet,
    reached,
  });
}

/** A failed save never releases the day: the push has already gone out. */
const saveMemos = (firestore: Firestore, memos: Record<string, AlertMemo>) =>
  firestore
    .doc(STATE_PATH)
    .update({ memos })
    .catch((error: unknown) =>
      logger.error('usageSpikes.memosNotSaved', { error: String(error) }),
    );

async function tellAdmin(
  firestore: Firestore,
  flags: SpikeFlag[],
  now: number,
) {
  const uid = await getAdminUid();
  const url = toAppUrl(ADMIN_PAGE_PATH);
  if (!uid || !url) {
    logger.error('usageSpikes.adminNotFound', {
      hasUid: Boolean(uid),
      hasUrl: Boolean(url),
    });
    return 0;
  }
  const result = await sendBudgetedPush(firestore, getMessaging(), {
    appId: PUSH_APP_ID,
    uids: [uid],
    content: {
      ...buildSpikePush(flags),
      url,
      usefulForMs: USEFUL_FOR_MS,
      isShownInPage: true,
    },
    zone: null,
    now,
  });
  if (result.reached === 0) {
    logger.error('usageSpikes.notReached', {
      flags: flags.map((flag) => `${flag.id}:${flag.reason}`),
      devices: result.devices,
      quiet: result.quiet,
      capped: result.capped,
      unread: result.unread,
      isFailure: result.isFailure,
    });
  }
  return result.reached;
}

/** Every day: tells the admin when a billed Google service's usage jumped well above its normal, or climbed over a week or a month. */
export const checkUsageSpikes = onSchedule(
  {
    schedule: '43 16 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: 120,
    maxInstances: 1,
    retryCount: 2,
  },
  async () => {
    await runUsageSpikeCheck(getFirestore(), Date.now());
  },
);
