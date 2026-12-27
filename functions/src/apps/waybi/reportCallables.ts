import { getAuth } from 'firebase-admin/auth';
import { logger } from 'firebase-functions';
import {
  type CallableRequest,
  HttpsError,
  onCall,
} from 'firebase-functions/v2/https';

import { isRunningInEmulator } from '../../emulator.js';
import { cleanName } from './invites.js';
import { answerReport, ReportRefusal, sendReport } from './problemReports.js';
import { reportStore } from './reportStore.js';

const CALLABLE_OPTIONS = {
  region: 'us-central1',
  maxInstances: 5,
  timeoutSeconds: 60,
  enforceAppCheck: !isRunningInEmulator(),
} as const;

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
