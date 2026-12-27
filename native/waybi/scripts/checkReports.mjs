// What a problem report is made of, before anything is sent: when a shake counts, which details go (and that no
// location, name or id can), what waits on the phone with no signal, and that every screen has a name for a report.
// The app has no test runner, so this runs the pure files with Node's type stripping. Run: npm run -s reports:check
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cleanErrorCode, healthLog, reportDetails } from '../../../packages/shared/src/reports/details.ts';
import { addWaiting, afterTry, isStuck, MAX_TRIES, MAX_WAITING, nextToSend, tryAgain } from '../../../packages/shared/src/reports/outbox.ts';
import { createShakeDetector, SHAKE_READ_MS } from '../../../packages/shared/src/reports/shake.ts';
import { REPORT_SCREENS, reportScreen } from '../src/reports/screens.ts';
import { leftOutLine, pictureLine } from '../src/reports/sentCopy.ts';

let passed = 0;
let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n${error.message}`);
  }
};

// Runs `seconds` of motion through a fresh detector; `push(t)` is what's added to a phone held upright, in g.
const shakes = (seconds, push, everyMs = SHAKE_READ_MS) => {
  const isShake = createShakeDetector();
  const readings = Array.from({ length: Math.floor((seconds * 1000) / everyMs) }, (_, i) => i * everyMs);
  return readings.filter((atMs) => {
    const [x, y, z] = push(atMs / 1000);
    return isShake({ x, y: y + 1, z, atMs });
  }).length;
};
const swing = (hz, g) => (t) => [g * Math.sin(2 * Math.PI * hz * t), 0, 0];

check('a shake from side to side counts, at the speeds people shake', () => {
  for (const hz of [2.5, 3, 4, 5]) assert.equal(shakes(1.6, swing(hz, 2.6)), 1, `${hz} times a second`);
});
check('one long shake asks once, not again and again', () => {
  assert.equal(shakes(4, swing(4, 2.6)), 1);
});
check('a second shake after a rest counts', () => {
  const push = (t) => (t < 1.5 || t > 8 ? swing(4, 2.6)(t) : [0, 0, 0]);
  assert.equal(shakes(10, push), 2);
});
check('a still phone, a turn in the hand and a walk do nothing', () => {
  assert.equal(shakes(10, () => [0, 0, 0]), 0);
  assert.equal(shakes(4, (t) => [Math.sin(t), Math.cos(t) - 1, 0]), 0);
  assert.equal(shakes(30, (t) => [0, 0.5 * Math.sin(2 * Math.PI * 2 * t), 0]), 0);
});
check('a run does nothing: each step lands the same way', () => {
  const run = (t) => [0, (t * 2.8) % 1 < 0.2 ? 2.4 : -0.6, 0];
  assert.equal(shakes(60, run), 0);
});
check('a run with the phone in a swinging hand does nothing', () => {
  for (const g of [1.5, 1.8, 2.2, 2.5]) {
    const run = (t) => [g * Math.sin(2 * Math.PI * 1.4 * t), (t * 2.8) % 1 < 0.2 ? 1.6 : -0.4, 0];
    assert.equal(shakes(60, run), 0, `a ${g} g swing`);
  }
});
check('a drop and a bump in the road do nothing', () => {
  assert.equal(shakes(3, (t) => (t > 1 && t < 1.05 ? [0, 6, 0] : [0, 0, 0])), 0);
  assert.equal(shakes(3, (t) => (t > 1 && t < 1.1 ? [0, 3, 0] : t > 1.2 && t < 1.3 ? [0, -2, 0] : [0, 0, 0])), 0);
});

// Everything the app could have at hand, with a place, a name and an id next to and inside what is read.
const SECRETS = ['30.2672', '-97.7431', 'Kai', 'Maple', 'uid_9f8e7d'];
const carriesSecret = (value) => SECRETS.filter((secret) => JSON.stringify(value).includes(secret));

check('details are the fixed list, and nothing beside it comes along', () => {
  const sent = reportDetails({
    appVersion: '0.1.7',
    build: '19',
    platform: 'android',
    systemVersion: '16',
    phone: 'OnePlus 12',
    screen: 'Map',
    textScale: 1.3,
    windowWidth: 360,
    windowHeight: 792.123,
    theme: 'light',
    isOnline: true,
    locationAccess: 'always',
    isBatterySaverOn: false,
    errorCode: 'functions/unavailable',
    lastPoint: { lat: 30.2672, lon: -97.7431 },
    circle: 'Kai on Maple',
    uid: 'uid_9f8e7d',
  });
  assert.deepEqual(carriesSecret(sent), []);
  assert.equal(sent.phone, 'OnePlus 12');
  assert.equal(sent.windowHeight, 792.12);
  assert.equal(Object.keys(sent).length, 14);
});
check('a detail that is not what it should be is left empty', () => {
  const sent = reportDetails({
    appVersion: null,
    build: 19,
    platform: 'Kai',
    systemVersion: '',
    phone: { name: 'Kai' },
    screen: undefined,
    textScale: Number.NaN,
    windowWidth: '360',
    windowHeight: null,
    theme: 'Maple',
    isOnline: 'yes',
    locationAccess: '30.2672,-97.7431',
    isBatterySaverOn: 1,
    errorCode: 'Kai is not in this circle',
  });
  assert.deepEqual(carriesSecret(sent), []);
  assert.equal(sent.screen, 'Unknown');
  assert.equal(sent.locationAccess, null);
});
check('only a code is kept from a failure, never its words or an address with an id', () => {
  assert.equal(cleanErrorCode('functions/not-found'), 'functions/not-found');
  assert.equal(cleanErrorCode('appCheck/token-error'), 'appCheck/token-error');
  for (const words of ['Kai left', 'kai', 'kai/maple-street', 'waybi/circles/uid_9f8e7d', 'permission_denied at /waybi/live/abc', 'a/b/c', '', null, 7])
    assert.equal(cleanErrorCode(words), null, String(words));
});
check("a phone's own name and a screen's address stay out", () => {
  const read = (phone, screen) => {
    const sent = reportDetails({ phone, screen });
    return [sent.phone, sent.screen];
  };
  assert.deepEqual(read("Kai's iPhone", '/circles/uid_9f8e7d/sees'), [null, 'Unknown']);
  assert.deepEqual(read('Kai’s iPhone', 'circles/uid_9f8e7d'), [null, 'Unknown']);
  assert.deepEqual(read('SM-F971U', 'What a circle sees'), ['SM-F971U', 'What a circle sees']);
});
check("the app's log keeps counts and battery, and no points, trips or people", () => {
  const log = healthLog({
    counters: {
      'kept.moving': 12,
      serviceDownMs: 0,
      'foregroundStart.refused.ForegroundServiceStartNotAllowedException': 2,
      'profileMs.high_accuracy': 9000,
      'near.30.2672': 1,
      uid_9f8e7d: 3,
      'from.Kai Maple': 2,
      'kept.stop': 'Maple',
    },
    countersSinceMs: 1000,
    battery: [
      { atMs: 200, levelPct: 80, charging: true, lat: 30.2672, reason: 'Kai' },
      { atMs: 100, levelPct: 81, charging: false },
      { atMs: 'x', levelPct: 50, charging: false },
    ],
    points: [{ lat: 30.2672, lon: -97.7431 }],
    trips: [{ notes: ['Maple'] }],
  });
  assert.deepEqual(carriesSecret(log), []);
  assert.deepEqual(log.counters, {
    'kept.moving': 12,
    serviceDownMs: 0,
    'foregroundStart.refused.ForegroundServiceStartNotAllowedException': 2,
    'profileMs.high_accuracy': 9000,
  });
  assert.deepEqual(
    log.battery.map((row) => row.atMs),
    [100, 200],
  );
});
check('the log stays small', () => {
  const battery = Array.from({ length: 5000 }, (_, i) => ({ atMs: i, levelPct: 50, charging: false }));
  const kept = healthLog({ counters: {}, countersSinceMs: null, battery }).battery;
  assert.equal(kept.length, 200);
  assert.equal(kept.at(-1).atMs, 4999);
});

const made = (key, madeAtMs) => ({ key, madeAtMs, report: { words: key } });

check('a report made with no signal waits, and goes at once when the signal is back', () => {
  const one = addWaiting([], made('a', 0));
  assert.equal(nextToSend(one, 0).key, 'a');
  const tried = afterTry(one, 'a', 'later', 0);
  assert.equal(nextToSend(tried, 1000), null);
  assert.equal(nextToSend(tried, 1000, 900).key, 'a');
  assert.equal(nextToSend(afterTry(tried, 'a', 'later', 1000), 1000, 900), null);
  assert.equal(nextToSend(tried, 30_000).key, 'a');
});
check('back online, each waiting report gets one try, not the oldest over and over', () => {
  const both = ['old', 'new'].map((key, i) => ({ ...made(key, i), tries: 3, lastTryMs: 0 }));
  const first = nextToSend(both, 1000, 900);
  const second = nextToSend(afterTry(both, first.key, 'later', 1000), 1001, 900);
  assert.deepEqual([first.key, second.key], ['old', 'new']);
});
check('tries stop by themselves in the end, but the report stays until the person decides', () => {
  const worn = [{ ...made('a', 0), tries: MAX_TRIES, lastTryMs: 0 }];
  assert.equal(nextToSend(worn, 9e9, 8e9), null);
  assert.ok(isStuck(worn[0]) && worn.length === 1);
  assert.equal(nextToSend(tryAgain(worn, 'a'), 9e9).key, 'a');
});
check('waits grow to an hour at most', () => {
  const tired = [{ ...made('a', 0), tries: 40, lastTryMs: 0 }];
  assert.equal(nextToSend(tired, 59 * 60_000), null);
  assert.equal(nextToSend(tired, 60 * 60_000).key, 'a');
  assert.equal(afterTry(tired, 'a', 'later', 1).length, 1);
});
check('a phone clock set back does not hold a report', () => {
  assert.equal(nextToSend([{ ...made('a', 0), tries: 1, lastTryMs: 9_000_000 }], 5).key, 'a');
});
check('the oldest goes first, and one that must wait does not hold the next', () => {
  const both = addWaiting(addWaiting([], made('new', 20)), made('old', 10));
  assert.equal(nextToSend(both, 30).key, 'old');
  assert.equal(nextToSend(afterTry(both, 'old', 'later', 30), 31).key, 'new');
});
check('a report leaves only once it is sent or refused, and the same one is not kept twice', () => {
  const one = addWaiting([], made('a', 0));
  assert.equal(addWaiting(one, made('a', 0)).length, 1);
  assert.deepEqual(afterTry(one, 'a', 'sent', 1), []);
  assert.deepEqual(afterTry(one, 'a', 'refused', 1), []);
  assert.equal(afterTry(one, 'b', 'sent', 1).length, 1);
});
check('a full list refuses the new report and keeps every old one', () => {
  const full = Array.from({ length: MAX_WAITING }, (_, i) => i).reduce((all, i) => addWaiting(all, made(`r${i}`, i)), []);
  assert.equal(full.length, MAX_WAITING);
  assert.equal(addWaiting(full, made('one more', 99)), null);
});

const APP = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'app');
const routes = readdirSync(APP, { recursive: true })
  .map((file) => String(file).replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.tsx') && !/(^|\/)(_layout|\+[\w-]+)\.tsx$/.test(file) && !file.startsWith('dev/'))
  .map((file) => file.replace(/\.tsx$/, ''));

check('every screen has a name for a report, and no name is left over', () => {
  assert.ok(routes.length > 20, `only ${routes.length} screens found`);
  assert.deepEqual(routes.filter((route) => !REPORT_SCREENS[route]), [], 'add these to src/reports/screens.ts');
  assert.deepEqual(Object.keys(REPORT_SCREENS).filter((route) => !routes.includes(route)), [], 'these screens are gone');
});
check('a screen is found from its address, and one it does not know counts as showing where people are', () => {
  assert.equal(reportScreen(['(tabs)', 'map']).name, 'Map');
  assert.equal(reportScreen(['circles']).name, 'Your circles');
  assert.deepEqual(reportScreen(['circles', '[cid]', 'sees']).shows, ['people', 'places']);
  assert.equal(reportScreen([]).name, 'Opening');
  assert.deepEqual(reportScreen(['person', 'uid_9f8e7d']), { name: 'Another screen', shows: ['where'] });
});

check('the words follow what is in the report: a picture that shows people is never followed by a flat promise', () => {
  assert.equal(leftOutLine(false).title, 'What stays out');
  assert.equal(leftOutLine(true).title, 'Besides your picture');
  for (const hasPicture of [true, false]) assert.doesNotMatch(JSON.stringify(leftOutLine(hasPicture)), /never/i);
  assert.match(pictureLine(reportScreen(['(tabs)', 'map']).shows), /where you or your people are/);
  assert.match(pictureLine(reportScreen(['places', '[key]']).shows), /places/);
  assert.match(pictureLine(reportScreen(['circles', '[cid]']).shows), /people in your circles, your places and an invite code\.$/);
  assert.equal(pictureLine(reportScreen(['welcome']).shows), 'It shows this screen as it was.');
});

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
