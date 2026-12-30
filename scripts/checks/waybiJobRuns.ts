import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import {
  FIRST_RUN_GRACE_MS,
  STALE_AFTER_MS,
  staleJobs,
  WATCHING_SINCE_KEY,
  WAYBI_JOBS,
} from '../../functions/src/apps/waybi/jobRuns.ts';
import { runPointsCleanup } from '../../functions/src/apps/waybi/pointsCleanup.ts';

// When one of Waybi's scheduled jobs counts as stopped, so waybi-job-runs.yml opens an issue (Dec 29), and that every
// scheduled job saves its finish. On a fixed clock. Run: npm run check:waybi-job-runs

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const HOUR = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const allAt = (at: number) =>
  Object.fromEntries(WAYBI_JOBS.map((name) => [name, at]));

check('nothing saved yet: not watching, nothing stopped', () => {
  assert.deepEqual(staleJobs(null, NOW), { watching: false, stale: [] });
  assert.deepEqual(staleJobs({ pruneWaybiPoints: NOW - 40 * HOUR }, NOW), {
    watching: false,
    stale: [],
  });
});

check('every job finished within 26 hours: none stopped', () => {
  const verdict = staleJobs(
    { [WATCHING_SINCE_KEY]: NOW - 100 * HOUR, ...allAt(NOW - STALE_AFTER_MS) },
    NOW,
  );
  assert.deepEqual(verdict, { watching: true, stale: [] });
});

check('a job last finished over 26 hours ago is stopped, with its time', () => {
  const at = NOW - STALE_AFTER_MS - 1;
  const verdict = staleJobs(
    {
      [WATCHING_SINCE_KEY]: NOW - 100 * HOUR,
      ...allAt(NOW - HOUR),
      pruneWaybiVisits: at,
    },
    NOW,
  );
  assert.deepEqual(verdict.stale, [
    { name: 'pruneWaybiVisits', lastFinishedAt: new Date(at).toISOString() },
  ]);
});

check(
  'a job with no time waits out the first 30 hours, then is stopped',
  () => {
    const { pruneWaybiPoints: _, ...rest } = allAt(NOW - HOUR);
    const young = staleJobs(
      { [WATCHING_SINCE_KEY]: NOW - FIRST_RUN_GRACE_MS, ...rest },
      NOW,
    );
    assert.deepEqual(young.stale, []);
    const old = staleJobs(
      { [WATCHING_SINCE_KEY]: NOW - FIRST_RUN_GRACE_MS - 1, ...rest },
      NOW,
    );
    assert.deepEqual(old.stale, [
      { name: 'pruneWaybiPoints', lastFinishedAt: null },
    ]);
  },
);

check('a value that is not a time counts as no time', () => {
  const verdict = staleJobs(
    {
      [WATCHING_SINCE_KEY]: NOW - 40 * HOUR,
      ...allAt(NOW - HOUR),
      clearOldWaybiReports: 'yesterday',
    },
    NOW,
  );
  assert.deepEqual(verdict.stale, [
    { name: 'clearOldWaybiReports', lastFinishedAt: null },
  ]);
});

check('every Waybi onSchedule job is listed and saves its finish', () => {
  const dir = 'functions/src/apps/waybi';
  const scheduled = readdirSync(dir)
    .filter((file) => file.endsWith('.ts'))
    .flatMap((file) => {
      const text = readFileSync(`${dir}/${file}`, 'utf8');
      return [...text.matchAll(/export const (\w+) = onSchedule\(/g)].map(
        (match) => ({ name: match[1], text }),
      );
    });
  assert.deepEqual(
    scheduled.map((job) => job.name).sort(),
    [...WAYBI_JOBS].sort(),
    'WAYBI_JOBS in jobRuns.ts must name every Waybi onSchedule function',
  );
  for (const job of scheduled)
    assert.ok(
      job.text.includes(`markJobDone('${job.name}')`),
      `${job.name} must call markJobDone('${job.name}') when it finishes well`,
    );
});

// The daily points cleanup: a failed removal of the working copy (it holds places) still lets the points go, but the
// job isn't counted as done, so the check opens its issue (Dec 29).
{
  const calls: string[] = [];
  const steps = (workFails: boolean, stoppedAt: string | null) => ({
    removeOldWork: async () => {
      calls.push('work');
      if (workFails) throw new Error('read failed');
      return 2;
    },
    prunePoints: async () => {
      calls.push('points');
      return { stoppedAt, removed: 5 };
    },
    markDone: async () => {
      calls.push('done');
    },
  });
  const failed = await runPointsCleanup(steps(true, null));
  assert.deepEqual(calls, ['points', 'work']);
  assert.equal(failed.markedDone, false);
  assert.equal(failed.workError, 'read failed');
  assert.equal(failed.points.removed, 5);
  calls.length = 0;
  const whole = await runPointsCleanup(steps(false, null));
  assert.deepEqual(calls, ['points', 'work', 'done']);
  assert.equal(whole.workRemoved, 2);
  calls.length = 0;
  const stopped = await runPointsCleanup(steps(false, 'time'));
  assert.deepEqual(calls, ['points', 'work']);
  assert.equal(stopped.markedDone, false);
  passed += 1;
  console.log('ok   a failed working-copy removal still removes the points, but the job is not marked done');
}

console.log(`\n${passed} checks passed`);
