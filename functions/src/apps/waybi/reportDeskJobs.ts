import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueUpdated, onValueWritten } from 'firebase-functions/v2/database';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { GOOGLE_SECRETS } from '../../connections/tokens.js';
import { isProblemNumber } from './problemReports.js';
import { copyToDesk, matchDesk, sendAnswers } from './reportDesk.js';
import { withDrive } from './reportDrive.js';
import { reportStore } from './reportStore.js';
import { markJobDone } from './jobRunsDone.js';
import { pushToWaybi } from './waybiDevices.js';

/**
 * Keeps a report's files and row in the owner's Drive up to date. One at a time, so two changes at once can't add a row
 * twice; a change Google didn't take is made by the daily `matchWaybiReportDrive`.
 */
export const copyWaybiReportToDrive = onValueWritten(
  {
    region: 'us-central1',
    maxInstances: 1,
    concurrency: 1,
    timeoutSeconds: 120,
    secrets: GOOGLE_SECRETS,
    ref: '/waybi/problemReports/{number}',
  },
  async (event) => {
    const { number } = event.params;
    if (!isProblemNumber(number)) return;
    await withDrive('waybi.reports.drive', async (desk, zone) => {
      const outcome = await copyToDesk(reportStore(), desk, number, zone);
      logger.info('waybi.reports.drive', { number, outcome });
    });
  },
);

/** Every 10 minutes: sends the answers the owner ticked in the sheet. */
export const sendWaybiReportAnswers = onSchedule(
  {
    schedule: 'every 10 minutes',
    timeZone: 'UTC',
    region: 'us-central1',
    maxInstances: 1,
    timeoutSeconds: 540,
    secrets: GOOGLE_SECRETS,
  },
  async () => {
    const outcome = await withDrive('waybi.reports.answers', async (desk, zone) => {
      const counts = await sendAnswers(reportStore(), desk, Date.now(), zone);
      if (counts.sent + counts.heldBack > 0)
        logger.info('waybi.reports.answersSent', counts);
    });
    // No Drive connected means nothing to send, which is a good finish; a Drive that needs reconnecting or failed isn't.
    if (outcome === 'done' || outcome === 'not-connected')
      await markJobDone('sendWaybiReportAnswers');
  },
);

/** Once a day, after old reports are cleared and before they are sorted: Drive matches the reports again. */
export const matchWaybiReportDrive = onSchedule(
  {
    schedule: '40 5 * * *',
    timeZone: 'UTC',
    region: 'us-central1',
    maxInstances: 1,
    timeoutSeconds: 540,
    secrets: GOOGLE_SECRETS,
  },
  async () => {
    let partly = false;
    const outcome = await withDrive('waybi.reports.match', async (desk, zone) => {
      const reports = (
        await getDatabase().ref('waybi/problemReports').get()
      ).val() as Record<string, unknown> | null;
      const counts = await matchDesk(reportStore(), desk, reports ?? {}, zone);
      partly = counts.failed > 0;
      if (partly) logger.error('waybi.reports.matchPartly', counts);
      else logger.info('waybi.reports.matched', counts);
    });
    if ((outcome === 'done' && !partly) || outcome === 'not-connected')
      await markJobDone('matchWaybiReportDrive');
  },
);

/** Tells the owner, once each time, when Google stops taking her sign-in: until she reconnects, nothing reaches Drive. */
export const warnWaybiReportDrive = onValueUpdated(
  {
    region: 'us-central1',
    maxInstances: 1,
    timeoutSeconds: 30,
    ref: '/waybi/meta/reportDrive',
  },
  async (event) => {
    const before = event.data.before.val() as { needsReconnect?: unknown };
    const { uid, needsReconnect } = event.data.after.val() as {
      uid?: unknown;
      needsReconnect?: unknown;
    };
    if (needsReconnect !== true || before.needsReconnect === true) return;
    if (typeof uid !== 'string') return;
    await pushToWaybi(getDatabase().ref(), [uid], {
      title: 'Problem reports can’t reach your Drive',
      body: 'Connect Google Drive again on the admin page. New reports are safe until then.',
      collapseKey: 'report.drive',
      ttlSeconds: 24 * 60 * 60,
    });
  },
);
