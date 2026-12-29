import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { onValueWritten } from 'firebase-functions/v2/database';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { GOOGLE_SECRETS } from '../../connections/tokens.js';
import { markJobDone } from './jobRunsDone.js';
import { withPersonDrive } from './personDrive.js';
import { isPersonNumber } from './problemReports.js';
import { copyToDesk, matchDesk, sendAnswers } from './reportDesk.js';
import { reportStore } from './reportStore.js';

// The same three jobs as for problem reports (reportDeskJobs.ts), for the sheet of reports about people.

const JOB = {
  region: 'us-central1',
  maxInstances: 1,
  secrets: GOOGLE_SECRETS,
} as const;

/** Keeps a report's file, picture and row up to date, one report at a time. The first one makes the folder. */
export const copyWaybiPersonReportToDrive = onValueWritten(
  {
    ...JOB,
    concurrency: 1,
    // Long enough to make the folder too, so a run never stops half way through it.
    timeoutSeconds: 300,
    ref: '/waybi/personReports/{number}',
  },
  async (event) => {
    const { number } = event.params;
    if (!isPersonNumber(number)) return;
    await withPersonDrive(
      'waybi.personReports.drive',
      async (desk, zone) => {
        const outcome = await copyToDesk(reportStore(), desk, number, zone);
        logger.info('waybi.personReports.drive', { number, outcome });
      },
      { isMaking: event.data.after.exists() },
    );
  },
);

/** Every 10 minutes: sends the answers the owner ticked in the sheet. */
export const sendWaybiPersonReportAnswers = onSchedule(
  {
    ...JOB,
    schedule: 'every 10 minutes',
    timeZone: 'UTC',
    timeoutSeconds: 540,
  },
  async () => {
    const outcome = await withPersonDrive(
      'waybi.personReports.answers',
      async (desk, zone) => {
        const counts = await sendAnswers(reportStore(), desk, Date.now(), zone);
        if (counts.sent + counts.heldBack > 0)
          logger.info('waybi.personReports.answersSent', counts);
      },
      { isMaking: false },
    );
    // As sendWaybiReportAnswers: no Drive connected means nothing to send, a good finish; reconnect or failed isn't.
    if (outcome === 'done' || outcome === 'not-connected') await markJobDone('sendWaybiPersonReportAnswers');
  },
);

/** Makes the owner's sheet match the reports about people: every report has its files and one row, and nothing else does. */
export async function matchPersonReports(): Promise<boolean> {
  const reports = ((await getDatabase().ref('waybi/personReports').get()).val() ??
    {}) as Record<string, unknown>;
  let partly = false;
  const outcome = await withPersonDrive(
    'waybi.personReports.match',
    async (desk, zone) => {
      const counts = await matchDesk(reportStore(), desk, reports, zone);
      partly = counts.failed > 0;
      if (partly)
        logger.error('waybi.personReports.matchPartly', counts);
      else logger.info('waybi.personReports.matched', counts);
    },
    { isMaking: Object.keys(reports).length > 0, isChecking: true },
  );
  // A whole pass only: a row or file left unmatched is tried again tomorrow, and the job doesn't count as finished.
  return (outcome === 'done' && !partly) || outcome === 'not-connected';
}

/** Once a day, after old reports are cleared. */
export const matchWaybiPersonReportDrive = onSchedule(
  {
    ...JOB,
    schedule: '50 5 * * *',
    timeZone: 'UTC',
    timeoutSeconds: 540,
  },
  async () => {
    if (await matchPersonReports()) await markJobDone('matchWaybiPersonReportDrive');
  },
);
