import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

import {
  FIRST_RUN_GRACE_MS,
  STALE_AFTER_MS,
  staleJobs,
  WATCHING_SINCE_KEY,
  WAYBI_JOBS,
} from '../../functions/src/apps/waybi/jobRuns.ts';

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

console.log(`\n${passed} checks passed`);
