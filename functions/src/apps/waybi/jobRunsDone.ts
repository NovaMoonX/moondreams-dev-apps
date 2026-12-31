import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';

import { JOB_RUNS_PATH, WATCHING_SINCE_KEY, type WaybiJob } from './jobRuns.js';

/**
 * The last step of a scheduled job's run that finished well: stores the time, replacing the one before (jobRuns.ts).
 * A failed write is logged, not thrown, since the job's own work is already done; the check then opens an issue.
 */
export async function markJobDone(name: WaybiJob, now = Date.now()) {
  const runs = getDatabase().ref(JOB_RUNS_PATH);
  try {
    // Only the first write ever sets it; returning undefined leaves a stored time as it is.
    await runs
      .child(WATCHING_SINCE_KEY)
      .transaction((current) =>
        typeof current === 'number' ? undefined : now,
      );
    await runs.child(name).set(now);
  } catch (error) {
    logger.error('waybi.jobRuns.notSaved', {
      job: name,
      name: error instanceof Error ? error.name : 'unknown',
    });
  }
}
