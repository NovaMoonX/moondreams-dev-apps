import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { ADMIN_EMAIL } from '../../appAccess.js';
import {
  claimNews,
  claimOwnerNews,
  clearOldReports,
  copyToPerson,
  isReportNumber,
  readReport,
} from './problemReports.js';
import { markJobDone } from './jobRunsDone.js';
import { readReportDrive } from './reportDrive.js';
import { reportStore } from './reportStore.js';
import { pushToWaybi } from './waybiDevices.js';

/** News waits a day for a phone that is off: it is still true tomorrow. */
const NEWS_TTL_SECONDS = 24 * 60 * 60;

/** Tells the owner that a report about a person came in, so it is read within a day. Says nothing of who or what. */
async function tellOwner(number: string) {
  const { uid } = await getAuth().getUserByEmail(ADMIN_EMAIL);
  const drive = await readReportDrive();
  const isConnected = drive !== null && !drive.needsReconnect;
  const result = await pushToWaybi(getDatabase().ref(), [uid], {
    title: 'A report about a person',
    body: isConnected
      ? 'Read it today. It’s in your Drive, in Waybi reports about people.'
      : 'Connect Google Drive on the admin page to read it today.',
    collapseKey: `person.${number}`,
    ttlSeconds: NEWS_TTL_SECONDS,
  });
  if (result.sent === 0)
    logger.error('waybi.reports.ownerNotTold', { number, ...result });
  else logger.info('waybi.reports.ownerTold', { number, ...result });
}

/**
 * Whenever a report changes: the person's copy follows it, and they are notified once when it asks them something, is
 * fixed or stays the same. Reads the report again rather than the event, so late or repeated events end the same way.
 */
async function followReport({
  params: { number },
  data: { before, after },
}: {
  params: { number: string };
  data: { before: { val(): unknown }; after: { val(): unknown } };
}) {
  if (!isReportNumber(number)) return;
  const owner = readReport(after.val()) ?? readReport(before.val());
  if (owner === null) return;
  const store = reportStore();
  await copyToPerson(store, number, owner.uid);
  // Never in the way of the person's own news; one that didn't go is in the log, and the report is in the sheet.
  if (await claimOwnerNews(store, number))
    await tellOwner(number).catch((error: unknown) =>
      logger.error('waybi.reports.ownerNotTold', {
        number,
        name: error instanceof Error ? error.name : 'unknown',
      }),
    );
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
}

const FOLLOWS = {
  region: 'us-central1',
  maxInstances: 5,
  timeoutSeconds: 60,
} as const;

export const syncWaybiReport = onValueWritten(
  { ...FOLLOWS, ref: '/waybi/problemReports/{number}' },
  followReport,
);

/** The same for a report about a person, which is kept apart. */
export const syncWaybiPersonReport = onValueWritten(
  { ...FOLLOWS, ref: '/waybi/personReports/{number}' },
  followReport,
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
