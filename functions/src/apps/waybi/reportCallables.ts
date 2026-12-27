import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';
import {
  type CallableRequest,
  HttpsError,
  onCall,
} from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { isRunningInEmulator } from '../../emulator.js';
import { cleanName } from './invites.js';
import {
  answerReport,
  claimNews,
  clearOldReports,
  copyToPerson,
  isReportNumber,
  readReport,
  ReportRefusal,
  sendReport,
} from './problemReports.js';
import { reportStore } from './reportStore.js';
import { pushToWaybi } from './waybiDevices.js';

const CALLABLE_OPTIONS = {
  region: 'us-central1',
  maxInstances: 5,
  timeoutSeconds: 60,
  enforceAppCheck: !isRunningInEmulator(),
} as const;

/** News waits a day for a phone that is off: it is still true tomorrow. */
const NEWS_TTL_SECONDS = 24 * 60 * 60;

const signedIn = (auth: CallableRequest['auth']) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  return auth.uid;
};

/** Never logs what was sent: a report's words and picture stay in the report. */
async function answer<T>(event: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ReportRefusal) {
      logger.info(`${event}.refused`, { reason: error.reason });
      throw new HttpsError(error.code, error.message, { reason: error.reason });
    }
    if (error instanceof HttpsError) throw error;
    logger.error(`${event}.failed`, {
      name: error instanceof Error ? error.name : 'unknown',
    });
    throw new HttpsError('internal', 'That report could not be taken.');
  }
}

/** Keeps a problem someone reports from the app, with its picture when they added one. */
export const sendWaybiReport = onCall(CALLABLE_OPTIONS, (request) =>
  answer('waybi.reports.send', async () => {
    const uid = signedIn(request.auth);
    const name = cleanName((await getAuth().getUser(uid)).displayName);
    const { number, isRepeat } = await sendReport(
      { store: reportStore(), uid, name, now: Date.now() },
      request.data,
    );
    logger.info('waybi.reports.sent', { number, isRepeat });
    return { number };
  }),
);

/** Adds what the person wrote back to their own report. */
export const answerWaybiReport = onCall(CALLABLE_OPTIONS, (request) =>
  answer('waybi.reports.answer', () =>
    answerReport(
      {
        store: reportStore(),
        uid: signedIn(request.auth),
        now: Date.now(),
      },
      request.data,
    ),
  ),
);

/**
 * Whenever a report changes: the person's copy follows it, and they are notified once when it asks them something, is
 * fixed or stays the same. Reads the report again rather than the event, so late or repeated events end the same way.
 */
export const syncWaybiReport = onValueWritten(
  {
    region: 'us-central1',
    maxInstances: 5,
    timeoutSeconds: 60,
    ref: '/waybi/problemReports/{number}',
  },
  async (event) => {
    const { number } = event.params;
    if (!isReportNumber(number)) return;
    const owner =
      readReport(event.data.after.val()) ?? readReport(event.data.before.val());
    if (owner === null) return;
    const store = reportStore();
    await copyToPerson(store, number, owner.uid);
    const news = await claimNews(store, number);
    if (news === null) return;
    const { uid, ...push } = news;
    const result = await pushToWaybi(getDatabase().ref(), [uid], {
      ...push,
      ttlSeconds: NEWS_TTL_SECONDS,
    });
    logger.info('waybi.reports.notified', { number, ...result });
  },
);

/** Once a day: removes pictures 30 days old and reports a year old. */
export const clearOldWaybiReports = onSchedule(
  {
    schedule: '20 5 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    timeoutSeconds: 300,
  },
  async () => {
    const cleared = await clearOldReports(reportStore(), Date.now());
    if (cleared.failed > 0) logger.error('waybi.reports.clearFailed', cleared);
    else logger.info('waybi.reports.cleared', cleared);
  },
);
