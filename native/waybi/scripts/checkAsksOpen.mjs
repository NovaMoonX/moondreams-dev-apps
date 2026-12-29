// The permission asks and the circle step after sign-in never wait on a screen that never opened (Dec 28, the more part
// on #1996: a new person said Don't allow, then turned location on in Android's settings, and landed on an empty map
// with no notifications ask and no Start a circle or join one). Drives the plan in src/onboarding/afterSignInPlan.ts on a
// fake clock, and checks that each ask screen marks itself as opened, so a push alone never counts as shown.
// Run by `npm run asks:check` and the Mobile checks workflow.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { planPermissions, RETRY_MS } from '../src/onboarding/afterSignInPlan.ts';
import { forgetOpened, markOpened, permissionsShown, showOnce } from '../src/permissions/shownThisRun.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let checks = 0;
const check = (name, run) => {
  try {
    run();
    checks += 1;
  } catch (error) {
    console.error(`FAILED: ${name}`);
    throw error;
  }
};

// One person's way through Home, as useAfterSignIn runs it: each look at Home asks the plan what to do, a push is
// either shown (the screen marks itself) or lost, and the person's answer moves the waiting route on.
function walk(steps) {
  forgetOpened();
  let now = 0;
  let sent = null;
  const log = [];
  for (const { route, lost = false, wait = 0 } of steps) {
    now += wait;
    const plan = planPermissions({
      now,
      route,
      opened: route !== null && permissionsShown(route),
      sentAt: route !== null && sent?.key === route ? sent.at : null,
    });
    log.push(plan.kind === 'open' ? `open ${plan.key}` : plan.kind);
    if (plan.kind === 'open') {
      sent = { key: plan.key, at: now };
      if (!lost) markOpened(plan.key);
    }
  }
  return log;
}

check('a notifications ask that was pushed but never opened is pushed again, and the circle step waits for it', () => {
  const log = walk([
    { route: '/notify-ask', lost: true }, // back from Android's settings: the push is lost behind the leaving screen
    { route: '/notify-ask', wait: 300 }, // the next look, too soon to send it again
    { route: '/notify-ask', wait: RETRY_MS }, // sent again, and this time it opens
  ]);
  assert.deepEqual(log, ['open /notify-ask', 'retry-at', 'open /notify-ask']);
});

check('the circle step never goes while a waiting ask has not opened, however long it takes', () => {
  const log = walk([
    { route: '/notify-ask', lost: true },
    { route: '/notify-ask', lost: true, wait: RETRY_MS },
    { route: '/notify-ask', lost: true, wait: RETRY_MS },
  ]);
  assert.ok(!log.includes('step'), log.join(', '));
});

check('an ask that opened and was put off with Not now lets the circle step go', () => {
  assert.deepEqual(walk([{ route: '/notify-ask' }, { route: '/notify-ask', wait: 100 }]), ['open /notify-ask', 'step']);
});

check("Don't allow on the notifications ask leaves nothing waiting, so the circle step goes", () => {
  assert.deepEqual(walk([{ route: '/notify-ask' }, { route: null, wait: 100 }]), ['open /notify-ask', 'step']);
});

check('the asks open in order, each only once it is the one waiting', () => {
  const log = walk([
    { route: '/location-ask' },
    { route: '/location-needed', wait: 100 }, // Don't allow: location-needed opens (and marks itself)
    { route: '/notify-ask', wait: 100, lost: true }, // location turned on in settings: the next push is lost
    { route: '/notify-ask', wait: RETRY_MS },
    { route: null, wait: 100 },
  ]);
  assert.deepEqual(log, ['open /location-ask', 'open /location-needed', 'open /notify-ask', 'open /notify-ask', 'step']);
});

check('a restart in the middle starts each ask afresh', () => {
  walk([{ route: '/location-ask' }]);
  assert.equal(permissionsShown('/location-ask'), true);
  forgetOpened(); // a new run of the app starts with nothing opened
  assert.equal(permissionsShown('/location-ask'), false);
  assert.deepEqual(walk([{ route: '/location-ask' }]), ['open /location-ask']);
});

check('pushing alone never marks a permission screen as shown', () => {
  forgetOpened();
  assert.equal(showOnce('deletion-check'), true);
  assert.equal(permissionsShown('/notify-ask'), false);
  assert.equal(showOnce('/notify-ask'), true);
  assert.equal(permissionsShown('/notify-ask'), false, 'a once-a-run decision is not a screen that opened');
});

check('each ask screen marks itself as opened when it comes into view', () => {
  for (const [file, route] of [
    ['src/app/location-ask.tsx', '/location-ask'],
    ['src/app/location-needed.tsx', '/location-needed'],
    ['src/app/notify-ask.tsx', '/notify-ask'],
  ]) {
    const text = read(file);
    assert.match(text, new RegExp(`useFocusEffect\\(useCallback\\(\\(\\) => markOpened\\('${route}'\\)`), `${file} marks ${route}`);
  }
});

check('the steps after sign-in use the plan, and nothing counts a push as shown', () => {
  const text = read('src/onboarding/afterSignIn.ts');
  assert.match(text, /planPermissions\(/);
  assert.doesNotMatch(text, /showOnce\(/, 'showOnce marks before the screen opens');
  for (const file of ['src/app/(tabs)/_layout.tsx', 'src/onboarding/afterSignIn.ts']) {
    assert.doesNotMatch(read(file), /showOnce\((permissions\.)?route\)/, `${file} must not mark a permission route on push`);
  }
});

check('a retry goes to the screen rather than stacking a second copy, and only ever from Home', () => {
  const text = read('src/onboarding/afterSignIn.ts');
  assert.match(text, /if \(again\) router\.navigate\(route\);\s*else router\.push\(route\);/);
  assert.match(text, /if \(stepAgain\) router\.navigate\(step\);\s*else router\.push\(step\);/);
  const gate = text.indexOf('!HOME_PATHS.includes(pathname)');
  assert.ok(gate > 0 && gate < text.indexOf('planPermissions({'), 'nothing is pushed unless the person is on Home');
});

console.log(`asks open: ${checks} checks pass.`);
