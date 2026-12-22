import assert from 'node:assert/strict';

import {
  fetchWithRateLimitRetry,
  isRateLimited,
  rateLimitWaitMs,
} from '../github/retry.ts';
import { versionLabelVerdict } from '../github/versionLabel.ts';

const NOW = 1_800_000_000_000;
const headers = (values: Record<string, string>) => new Headers(values);
const limited = (values: Record<string, string> = {}, status = 403) =>
  new Response('{"message":"API rate limit exceeded for installation ID 1."}', {
    status,
    headers: headers(values),
  });
const ok = () => new Response('[]', { status: 200 });

const run = async (responses: Response[]) => {
  const waits: number[] = [];
  const queue = [...responses];
  const response = await fetchWithRateLimitRetry(
    async () => queue.shift() ?? ok(),
    {
      sleep: async (ms) => {
        waits.push(ms);
      },
      now: () => NOW,
      log: () => {},
    },
  );
  return { response, waits, calls: responses.length - queue.length };
};

assert.ok(isRateLimited(429, headers({}), ''));
assert.ok(isRateLimited(403, headers({ 'x-ratelimit-remaining': '0' }), ''));
assert.ok(
  isRateLimited(403, headers({}), 'You have exceeded a secondary rate limit'),
);
assert.ok(
  !isRateLimited(403, headers({}), 'Resource not accessible by integration'),
);
assert.ok(!isRateLimited(404, headers({}), 'rate limit'));

assert.equal(rateLimitWaitMs(headers({ 'retry-after': '30' }), 0, NOW), 30_000);
assert.equal(
  rateLimitWaitMs(
    headers({
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': String(NOW / 1000 + 90),
    }),
    0,
    NOW,
  ),
  91_000,
);
assert.deepEqual(
  [0, 1, 2].map((attempt) => rateLimitWaitMs(headers({}), attempt, NOW)),
  [60_000, 120_000, 240_000],
);

{
  const { response, waits } = await run([
    limited({
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': String(NOW / 1000 + 120),
    }),
  ]);
  assert.equal(
    response.status,
    200,
    'a primary limit is waited out until its reset',
  );
  assert.deepEqual(waits, [121_000]);
}
{
  const { response, waits } = await run([limited({}, 429), limited(), ok()]);
  assert.equal(
    response.status,
    200,
    'a secondary limit backs off and tries again',
  );
  assert.deepEqual(waits, [60_000, 120_000]);
}
{
  const { response, waits, calls } = await run(
    Array.from({ length: 10 }, () => limited()),
  );
  assert.equal(
    response.status,
    403,
    'gives up with the last answer after ten minutes',
  );
  assert.ok(waits.reduce((sum, ms) => sum + ms, 0) <= 600_000);
  assert.equal(calls, 4);
  assert.match(
    await response.text(),
    /rate limit/,
    'the given-up answer can still be read',
  );
}
{
  const { response, waits } = await run([
    limited({
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': String(NOW / 1000 + 3600),
    }),
  ]);
  assert.equal(
    response.status,
    403,
    'a reset past ten minutes is not waited for',
  );
  assert.deepEqual(waits, []);
}
{
  const forbidden = new Response('{"message":"Resource not accessible"}', {
    status: 403,
  });
  const { response, waits } = await run([forbidden]);
  assert.equal(response.status, 403, 'another 403 is not retried');
  assert.deepEqual(waits, []);
}

const label = (files: string[] | null, labels: string[]) =>
  versionLabelVerdict(files, labels).pass;
assert.ok(label(['native/waybi/app.json'], []), 'mobile-only needs no label');
assert.ok(
  label(
    ['.github/workflows/mobile-android.yml', 'packages/native-ui/a.ts'],
    [],
  ),
);
assert.ok(
  !label(['src/a.ts', 'native/waybi/app.json'], []),
  'a site file needs a label',
);
assert.ok(!label([], []), 'no files read as changed still needs a label');
assert.ok(label(['src/a.ts'], ['patch']));
assert.ok(!label(['src/a.ts'], ['patch', 'minor']), 'two labels fail');
assert.ok(label(null, ['minor']), 'unread files pass on a label');
assert.ok(!label(null, []), 'unread files and no label fail');

console.log('GitHub retry and version label checks passed.');
