/**
 * Waybi's scheduled jobs each write when they last finished well, to `waybi/jobRuns/{job}` (a time in ms), and
 * `.github/workflows/waybi-job-runs.yml` opens a GitHub issue when one hasn't for more than STALE_AFTER_MS. Nothing
 * here is about a person: only job names and times. Server-only: database.rules.json grants no one access, and each
 * run replaces its own time. Kept free of Firebase so `npm run check:waybi-job-runs` runs it on a fixed clock.
 */

/** Every Waybi `onSchedule` function, by its exported name. The check expects each of them. */
export const WAYBI_JOBS = [
  'pruneWaybiPoints', // daily: removes points 30 days old
  'pruneWaybiVisits', // daily: removes visits 30 days old
  'clearOldWaybiReports', // daily: removes old report pictures and reports
  'matchWaybiReportDrive', // daily: matches reports to the Drive sheet again
  'deleteDueWaybiAccounts', // hourly: deletes accounts whose 14 days are up
  'sendWaybiReportAnswers', // every 10 minutes: sends the answers ticked in the sheet
  'sendWaybiPersonReportAnswers', // every 10 minutes: sends the answers ticked in the sheet of reports about people
  'matchWaybiPersonReportDrive', // daily: matches reports about people to their Drive sheet again
  'nudgeQuietWaybiPhones', // every 15 minutes: asks a quiet phone for a spot
] as const;

export type WaybiJob = (typeof WAYBI_JOBS)[number];

export const JOB_RUNS_PATH = 'waybi/jobRuns';

/**
 * Set once, by the first job to finish well after the deploy that added these writes. A job with no time yet only
 * counts as stopped once this is FIRST_RUN_GRACE_MS old, so the check doesn't open an issue the day it ships.
 */
export const WATCHING_SINCE_KEY = 'watchingSince';

const HOUR_MS = 60 * 60 * 1000;
/** A daily job may run a little late; 26 hours means one whole missed day. */
export const STALE_AFTER_MS = 26 * HOUR_MS;
/** A day for every daily job to run once after the deploy, plus some slack. */
export const FIRST_RUN_GRACE_MS = 30 * HOUR_MS;

export type StaleJob = { name: WaybiJob; lastFinishedAt: string | null };

export type JobRunsVerdict =
  /** No job has written yet: the deploy with the writes hasn't happened (or hasn't run anything). */
  { watching: false; stale: [] } | { watching: true; stale: StaleJob[] };

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Which jobs haven't finished well for too long, from what `waybi/jobRuns` holds now. */
export function staleJobs(runs: unknown, now: number): JobRunsVerdict {
  const kept =
    runs !== null && typeof runs === 'object'
      ? (runs as Record<string, unknown>)
      : {};
  const since = kept[WATCHING_SINCE_KEY];
  if (!isTime(since)) return { watching: false, stale: [] };
  const stale = WAYBI_JOBS.flatMap((name): StaleJob[] => {
    const at = kept[name];
    if (isTime(at))
      return now - at > STALE_AFTER_MS
        ? [{ name, lastFinishedAt: new Date(at).toISOString() }]
        : [];
    return now - since > FIRST_RUN_GRACE_MS
      ? [{ name, lastFinishedAt: null }]
      : [];
  });
  return { watching: true, stale };
}
