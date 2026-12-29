/**
 * The order of the daily points cleanup (`pruneWaybiPoints`), kept free of Firebase so `check:waybi-job-runs` runs it.
 * The working copy of today's day (`waybi/historyWork`) holds places, so the 30-day promise covers it too: its removal
 * goes after the points and is caught on its own, so neither its failing nor its taking long stops them, but the job only
 * counts as done (`markJobDone`, which keeps waybi-job-runs.yml quiet) when both the removal and a whole points pass
 * worked. A failed removal therefore opens the stopped-job issue a day later, like a points pass that stopped.
 */
export type PointsCleanupSteps<R extends { stoppedAt: unknown }> = {
  removeOldWork: () => Promise<number>;
  prunePoints: () => Promise<R>;
  markDone: () => Promise<void>;
};

export type PointsCleanupOutcome<R> = {
  /** How many working copies were removed, or null when the removal failed. */
  workRemoved: number | null;
  /** The removal's error message, or null when it worked. */
  workError: string | null;
  points: R;
  /** Whether the run counted as done. */
  markedDone: boolean;
};

export async function runPointsCleanup<R extends { stoppedAt: unknown }>(
  steps: PointsCleanupSteps<R>,
): Promise<PointsCleanupOutcome<R>> {
  const points = await steps.prunePoints();
  let workRemoved: number | null = null;
  let workError: string | null = null;
  try {
    workRemoved = await steps.removeOldWork();
  } catch (error) {
    workError = (error as Error)?.message ?? 'unknown';
  }
  const markedDone = workError === null && points.stoppedAt === null;
  if (markedDone) await steps.markDone();
  return { workRemoved, workError, points, markedDone };
}
