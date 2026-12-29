import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import {
  claimNews,
  clearOldReports,
  copyToPerson,
  isReportNumber,
  readReport,
} from './problemReports.js';
import { markJobDone } from './jobRunsDone.js';
import { reportStore } from './reportStore.js';
import { pushToWaybi } from './waybiDevices.js';

/** News waits a day for a phone that is off: it is still true tomorrow. */
const NEWS_TTL_SECONDS = 24 * 60 * 60;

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
    // Not tried again: writing that down would run this once more, and the person still sees it in Your reports.
    if (result.sent === 0)
      logger.warn('waybi.reports.notNotified', { number, ...result });
    else logger.info('waybi.reports.notified', { number, ...result });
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
    else {
      logger.info('waybi.reports.cleared', cleared);
      await markJobDone('clearOldWaybiReports');
    }
  },
);
