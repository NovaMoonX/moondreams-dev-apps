// The invite code is ready, or says it's on its way, the moment a screen shows it (owner, Dec 22: after making a circle
// the code screen sat empty for a few seconds). Checks the shared request on a fake clock, and that the screens use it:
// making a circle starts the request before the ready screen opens, a circle's screen starts it for a member, and both
// code screens show "Making your code…" while it travels.
// Run by `npm run invite:check` and the Mobile checks workflow.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { INVITE_REUSE_MS, makeInviteCache } from '../src/data/inviteCache.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let checks = 0;
const check = async (name, run) => {
  try {
    await run();
    checks += 1;
  } catch (error) {
    console.error(`FAILED: ${name}`);
    throw error;
  }
};

let clock = 0;
const calls = [];
let fail = false;
const cache = makeInviteCache(
  async (cid) => {
    calls.push(cid);
    if (fail) throw new Error('offline');
    return { code: `CODE${calls.length}`, expiresAt: 1 };
  },
  () => clock,
);

await check(
  'a prefetch and the screen that opens next share one request',
  async () => {
    cache.prefetch('a');
    const code = await cache.get('a');
    assert.equal(code.code, 'CODE1');
    assert.deepEqual(calls, ['a']);
  },
);
await check(
  'a code fetched a minute ago is reused; after the reuse window it is asked again',
  async () => {
    clock = 60_000;
    await cache.get('a');
    assert.equal(calls.length, 1);
    clock = INVITE_REUSE_MS + 1;
    await cache.get('a');
    assert.equal(calls.length, 2);
  },
);
await check(
  'a failed request is forgotten, so Try again asks the server',
  async () => {
    fail = true;
    await assert.rejects(cache.get('b'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    fail = false;
    assert.equal((await cache.get('b')).code, 'CODE4');
  },
);
await check(
  'a prefetch that fails stays quiet (the screen that needs the code reports it)',
  async () => {
    fail = true;
    cache.prefetch('c');
    await new Promise((resolve) => setTimeout(resolve, 0));
    fail = false;
  },
);

await check(
  'making a circle starts fetching its code before the ready screen opens',
  () => {
    const start = read('src/app/onboarding/start.tsx');
    const prefetch = start.indexOf('prefetchInvite(making.cid)');
    assert.ok(prefetch > -1, 'start.tsx must call prefetchInvite(making.cid)');
    assert.ok(
      prefetch < start.indexOf("pathname: '/onboarding/ready'"),
      'prefetch before opening the ready screen',
    );
  },
);
await check("a circle's screen starts fetching the code for a member", () => {
  assert.match(read('src/app/circles/[cid].tsx'), /prefetchInvite\(cid\)/);
});
await check('both code screens say the code is on its way', () => {
  assert.match(
    read('src/app/onboarding/ready.tsx'),
    /<CodeBoxes[\s\S]*?loading=\{invite === null/,
  );
  assert.match(
    read('src/app/circles/[cid].tsx'),
    /<CodeBoxes[\s\S]*?loading=\{invite === null/,
  );
  assert.match(read('src/circles/parts.tsx'), /Making your code…/);
});

console.log(`Invite code ready: ${checks} checks pass.`);
