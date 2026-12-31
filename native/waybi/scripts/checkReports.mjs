// What a problem report is made of, before anything is sent: when a shake counts, which details go (and that no
// location, name or id can), what waits on the phone with no signal, and that every screen has a name for a report.
// The app has no test runner, so this runs the pure files with Node's type stripping. Run: npm run -s reports:check
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cleanErrorCode, healthLog, reportDetails } from '../../../packages/shared/src/reports/details.ts';
import { addWaiting, afterTry, isStuck, looksOffline, MAX_TRIES, MAX_WAITING, nextToSend, tryAgain } from '../../../packages/shared/src/reports/outbox.ts';
import { createShakeDetector, SHAKE_READ_MS } from '../../../packages/shared/src/reports/shake.ts';
import { AFTER_SEND, PERSON_GONE, personLeftOut, personSentRows, REASONS, reportTitle } from '../src/reports/personReport.ts';
import {
  conversation,
  MAX_WORDS,
  questionsWaiting,
  readMyReports,
  reportLine,
  reportPathOf,
  reportsLine,
  STATUS_LOOK,
  statusLook,
  thanksLine,
  whenLine,
} from '../src/reports/reportModel.ts';
import { topOutset } from '../src/reports/wide.ts';
import { REPORT_SCREENS, reportScreen } from '../src/reports/screens.ts';
import { leftOutLine, pictureLine, sentRows } from '../src/reports/sentCopy.ts';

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
check('a try that hung with no signal and ended after it came back is followed by a new one at once, then by waits', () => {
  // Begun at 0, the signal back at 40 s, given up at 60 s (Dec 28: the report still waited 90 seconds later).
  const hung = afterTry(addWaiting([], made('a', 0)), 'a', 'unreached', 60_000, 0);
  assert.equal(nextToSend(hung, 60_000, 40_000).key, 'a');
  // The signal never came back: it waits from when the try ended, so tries don't run one after the other.
  assert.equal(nextToSend(hung, 61_000), null);
  assert.equal(nextToSend(hung, 90_000).key, 'a');
  // Failing with the signal back, the waits grow as before.
  const again = (all, fromMs, toMs) => afterTry(all, 'a', 'later', toMs, fromMs);
  const once = again(hung, 60_000, 70_000);
  const twice = again(once, 100_000, 110_000);
  assert.deepEqual([99_000, 100_000].map((ms) => nextToSend(once, ms, 40_000)?.key ?? null), [null, 'a']);
  assert.deepEqual([169_000, 170_000].map((ms) => nextToSend(twice, ms, 40_000)?.key ?? null), [null, 'a']);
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
  // No signal: kept, tried again a little later, and no try used up.
  const cutOff = afterTry(one, 'a', 'unreached', 1000);
  assert.equal(cutOff[0].tries, 0);
  assert.equal(nextToSend(cutOff, 1001), null);
  assert.equal(nextToSend(cutOff, 31_000).key, 'a');
  assert.equal(afterTry(one, 'b', 'sent', 1).length, 1);
});
check('a send with no answer soon says it waits for a signal, and the send itself is left alone', () => {
  // On a phone that knows it is offline, after a few seconds.
  assert.deepEqual([4_000, 5_000].map((ms) => looksOffline(ms, false, false)), [false, true]);
  // The signal just dropped and the phone hasn't noticed (Dec 28: "It's on its way" still stood after 30 seconds).
  assert.deepEqual([9_000, 10_000].map((ms) => looksOffline(ms, true, false)), [false, true]);
  // A picture on a live connection is only slow.
  assert.equal(looksOffline(50_000, true, true), false);
  assert.equal(looksOffline(5_000, false, true), true);
});
check('a full list refuses the new report and keeps every old one', () => {
  const full = Array.from({ length: MAX_WAITING }, (_, i) => i).reduce((all, i) => addWaiting(all, made(`r${i}`, i)), []);
  assert.equal(full.length, MAX_WAITING);
  assert.equal(addWaiting(full, made('one more', 99)), null);
});

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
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
  assert.equal(reportScreen(['reports']).name, 'Your reports');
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

const DETAILS = reportDetails({
  appVersion: '0.1.7',
  build: '12',
  platform: 'android',
  systemVersion: '16',
  phone: 'OnePlus CPH2583',
  screen: 'Map',
  textScale: 1.3,
  windowWidth: 412,
  windowHeight: 915,
  theme: 'light',
  isOnline: true,
  locationAccess: 'always',
  isBatterySaverOn: false,
  errorCode: 'functions/unavailable',
});
const OTHER = {
  appVersion: '9.9.9',
  build: '99',
  platform: 'ios',
  systemVersion: '99',
  phone: 'iPhone',
  screen: 'Places',
  textScale: 2,
  windowWidth: 999,
  windowHeight: 999,
  theme: 'dark',
  isOnline: false,
  locationAccess: 'off',
  isBatterySaverOn: true,
  errorCode: 'auth/internal-error',
};
const ALWAYS_KNOWN = ['appVersion', 'platform', 'screen'];
check('What’s sent shows every detail that is sent: changing any one changes a row', () => {
  const rows = (details) => JSON.stringify(sentRows(details, 'Sam Rivera', false));
  for (const key of Object.keys(DETAILS)) {
    assert.ok(key in OTHER, `give ${key} another value here`);
    assert.notEqual(rows({ ...DETAILS, [key]: OTHER[key] }), rows(DETAILS), `${key} is sent but has no row in sentRows`);
    if (!ALWAYS_KNOWN.includes(key))
      assert.doesNotMatch(rows({ ...DETAILS, [key]: null }), /null|undefined|NaN/, `${key} not known`);
  }
  assert.match(JSON.stringify(sentRows(DETAILS, 'Sam Rivera', true)), /Added by you/);
  // The connection can rest on a phone with a perfect signal (Dec 28), so a report never says there was none.
  assert.doesNotMatch(rows({ ...DETAILS, isOnline: false }), /signal/i);
});

const MIN = 60_000;
const at = (text) => new Date(text).getTime();
const mine = (status, more = {}) => ({ words: 'The map is blank', sentAt: 1000, status, ...more });

check('a person’s own reports read newest first, and a broken row is left out', () => {
  const read = readMyReports({
    'WB-1': mine('new'),
    'WB-2': mine('fixed', { sentAt: 3000, fixedIn: '0.1.8' }),
    'WB-3': { status: 'new' },
    'not-a-number': mine('new'),
    'WB-4': mine('something later', { sentAt: 2000 }),
  });
  assert.deepEqual(read.map(({ number, status }) => [number, status]), [
    ['WB-2', 'fixed'],
    ['WB-4', 'new'],
    ['WB-1', 'new'],
  ]);
  assert.equal(read[0].fixedIn, '0.1.8');
  for (const nothing of [null, undefined, 'x', 7]) assert.deepEqual(readMyReports(nothing), []);
});
check('a question counts until it is answered, and comes before what is being fixed', () => {
  const read = readMyReports({ 'WB-1': mine('question'), 'WB-2': mine('fixing'), 'WB-3': mine('new') });
  assert.equal(questionsWaiting(read), 1);
  assert.equal(reportsLine(read), 'A question for you');
  assert.equal(reportsLine(readMyReports({ 'WB-2': mine('fixing') })), '1 being fixed');
  assert.equal(reportsLine(readMyReports({ 'WB-3': mine('new') })), null);
  assert.equal(reportsLine([], 2), '2 waiting to be sent');
  // Nothing to tell, so no line: "What you told us and where it stands" only said what Your reports already says.
  assert.equal(reportsLine([]), null);
});
check('a conversation starts with the report and always ends on an answer once there is one', () => {
  const [asked] = readMyReports({
    'WB-1': mine('question', { messages: { b: { from: 'waybi', at: 3000, text: 'Which circle?' }, a: { from: 'you', at: 2000, text: 'More' }, bad: { from: 'someone', at: 1, text: 'x' } } }),
  });
  assert.deepEqual(conversation(asked, false).map(({ text }) => text), ['The map is blank', 'More', 'Which circle?']);
  const [fixed] = readMyReports({ 'WB-1': mine('fixed', { fixedIn: '9.0.0' }) });
  assert.match(conversation(fixed, false).at(-1).text, /in the new Waybi/);
  assert.match(conversation(fixed, true).at(-1).text, /have the fix/);
  assert.equal(conversation(readMyReports({ 'WB-1': mine('new') })[0], true).length, 1);
});
check('when something was said reads as people say it', () => {
  const now = at('2026-12-28T15:00:00');
  assert.equal(whenLine(now - MIN, now), 'Just now');
  assert.equal(whenLine(now + MIN, now), 'Just now');
  assert.equal(whenLine(now + 60 * MIN, now), 'Today');
  assert.equal(whenLine(at('2026-12-28T00:05:00'), now), 'Today');
  assert.equal(whenLine(at('2026-12-27T23:55:00'), now), 'Yesterday');
  assert.equal(whenLine(at('2026-12-22T12:00:00'), now), 'Tuesday');
  assert.equal(whenLine(at('2026-12-21T12:00:00'), now), 'Dec 21');
  assert.equal(whenLine(at('2025-12-28T12:00:00'), now), 'Dec 28, 2025');
});
check('thanks uses the first name only, and a notification opens only a report', () => {
  assert.equal(thanksLine('Sam Rivera'), 'Thanks, Sam. We got it.');
  assert.equal(thanksLine('  '), 'Thanks. We got it.');
  assert.equal(reportPathOf('/reports/WB-12'), '/reports/WB-12');
  assert.equal(reportPathOf('/reports/WP-3'), '/reports/WP-3');
  for (const other of ['/reports/WB-12/../../account', '/person/abc', 'https://example.com/reports/WB-1', '/reports/', null, 7])
    assert.equal(reportPathOf(other), null);
});
check('the app and the server agree on the paths, the statuses and the longest report', () => {
  const server = readFileSync(join(ROOT, 'functions/src/apps/waybi/problemReports.ts'), 'utf8');
  assert.ok(server.includes('path: `/reports/${number}`'), 'the server opens another path');
  assert.equal(Number(/MAX_WORDS = (\d+)/.exec(server)?.[1]), MAX_WORDS);
  const statuses = /REPORT_STATUSES = \[([^\]]+)\]/.exec(server)?.[1].match(/[a-z]+/g);
  assert.deepEqual(statuses, Object.keys(STATUS_LOOK));
});
check('Report a problem is a round button on the map only, and a row in words on Your account', () => {
  const button = readFileSync(join(ROOT, 'native/waybi/src/reports/ReportButton.tsx'), 'utf8');
  // Owner, Dec 29: "the bug icon only needs to be on the map tab". TabTop is the top of every other tab.
  const drawsIt = (file) => /<ReportButton\b/.test(readFileSync(join(ROOT, `native/waybi/src/${file}.tsx`), 'utf8'));
  assert.ok(drawsIt('app/(tabs)/map'), 'the map has no bug button');
  for (const file of ['app/(tabs)/places', 'app/(tabs)/sharing', 'reports/TabTop'])
    assert.ok(!drawsIt(file), `${file} has the bug button`);
  const group = readFileSync(join(ROOT, 'native/waybi/src/reports/ProblemsGroup.tsx'), 'utf8');
  assert.match(group, /title='Report a problem' onPress=\{\(\) => void openReport\(\)\}/);
  assert.ok(!/^\s*Report a problem\s*$/m.test(button), 'it shows its words');
  assert.ok(/accessibilityLabel=\{[^}]*'Report a problem'\}/s.test(button.replace(/\$\{[^}]*\}/g, '')), 'a screen reader hears no name');
});

check('no tab explains itself under its title, and the map has no line that says to tap someone', () => {
  // Nova, Dec 28: no helper text for what the screen already shows.
  const src = join(ROOT, 'native/waybi/src');
  const top = readFileSync(join(src, 'reports/TabTop.tsx'), 'utf8');
  assert.equal(top.match(/<Text\b/g)?.length, 1, 'something is written under the title');
  for (const tab of ['places', 'sharing'])
    assert.ok(!/<TabTop\b[^>]*\bline=/.test(readFileSync(join(src, `app/(tabs)/${tab}.tsx`), 'utf8')), tab);
  assert.ok(!/Tap someone/i.test(readFileSync(join(src, 'app/(tabs)/map.tsx'), 'utf8')), 'the map says to tap someone');
});

check('every tab has your picture in its corner, the one way to Your account', () => {
  const app = join(ROOT, 'native/waybi/src/app/(tabs)');
  for (const tab of ['map', 'places', 'sharing']) {
    const source = readFileSync(join(app, `${tab}.tsx`), 'utf8');
    assert.ok(/<(TabTop|AccountButton)\b/.test(source), `${tab} has no picture of you`);
    assert.ok(!source.includes("push('/account')"), `${tab} opens Your account another way too`);
  }
});

check('every address the app names in its code is a screen it has', () => {
  // A screen that is taken out leaves its address behind in lists and links, where nothing else fails.
  const here = join(ROOT, 'native/waybi/src');
  const files = readdirSync(here, { recursive: true }).map(String).filter((file) => /\.tsx?$/.test(file));
  const screens = files
    .filter((file) => file.startsWith('app/') && !/^[_+]/.test(file.split('/').at(-1)))
    .map((file) => file.slice(3, -4).replace(/\/\([^)]*\)/g, '').replace(/\/index$/, '') || '/');
  const known = screens.map((path) => new RegExp(`^${path.replace(/\[[^\]]+\]/g, '[^/]+')}$`));
  const lost = files.flatMap((file) =>
    [...readFileSync(join(here, file), 'utf8').matchAll(/(startsWith\()?'(\/[a-z[\]()/-]*)'/g)]
      .filter(([, isStart, path]) => !isStart && !known.some((screen) => screen.test(path.replace(/\/\([^)]*\)/g, '') || '/')))
      .map(([, , path]) => `${file}: ${path}`),
  );
  assert.ok(screens.includes('/sharing') && screens.includes('/circles/[cid]'), 'the screens were not found');
  assert.deepEqual(lost, []);
});

check('on an unfolded phone the top of Places reaches the same corners as Sharing', () => {
  // A readable column of 600, centred, with 20 inside it, against Sharing's 32 from the edge.
  for (const width of [731, 800, 840]) assert.equal((width - 600) / 2 + 20 - topOutset(width, 600), 32, `${width}`);
  for (const width of [360, 412, 600, 690]) assert.equal(topOutset(width, 600), 0, `${width}`);
});

check('a report about a person is listed with no name and no words, and is answered, never fixed', () => {
  const [about] = readMyReports({ 'WP-5': mine('same', { words: '', reason: 'scared' }) });
  assert.equal(reportLine(about), 'About a person');
  assert.equal(reportLine({ words: 'They follow me', reason: 'scared' }), 'About a person');
  assert.equal(statusLook(about).label, 'Answered');
  assert.equal(statusLook(readMyReports({ 'WB-6': mine('same') })[0]).label, 'Staying the same');
  assert.deepEqual(conversation(about, true).map(({ text }) => text), [
    'They scare me or follow me',
    'Thanks for telling us. We looked into it.',
  ]);
  const [typed] = readMyReports({ 'WP-7': mine('new', { words: 'Every day', reason: 'other' }) });
  assert.equal(conversation(typed, true)[0].text, 'Something else\n\nEvery day');
  assert.equal(readMyReports({ 'WP-8': mine('new', { reason: 'later one' }) })[0].reason, null);
});
check('a report about a person is said to be read by one person and no AI, in the app and on the privacy page', () => {
  const sent = readFileSync(join(ROOT, 'native/waybi/src/app/report/person-sent.tsx'), 'utf8');
  assert.match(sent, /Only Waybi’s maker reads a report about a person, never AI\./);
  const privacy = readFileSync(join(ROOT, 'src/screens/waybi/WaybiPrivacy.tsx'), 'utf8').replace(/\s+/g, ' ');
  assert.match(privacy, /A report about a person is read only by Waybi&apos;s maker, never by AI/);
});

check('the app and the server offer the same reasons in the same words', () => {
  const server = readFileSync(join(ROOT, 'functions/src/apps/waybi/personReports.ts'), 'utf8');
  const listed = /PERSON_REASONS = \{([^}]+)\}/.exec(server)?.[1] ?? '';
  const reasons = [...listed.matchAll(/(\w+): '([^']+)'/g)].map(([, reason, label]) => ({ reason, label }));
  assert.deepEqual(reasons, REASONS);
});
check('What’s sent about a person has a row for all of it, and thanks shows only once it has arrived', () => {
  const rows = personSentRows('Nia Rivera', 'Alex', 'scared', true);
  assert.deepEqual(rows.map(({ label }) => label), ['From', 'About', 'What’s wrong', 'Your words', 'Alex’s name and picture']);
  assert.equal(rows[2].value, 'They scare me or follow me');
  assert.match(personLeftOut('Alex'), /where you are, where Alex is, or who else is in your circles/);
  assert.equal(reportTitle(null), 'Report this person');
  // Someone hurt by a person who has since deleted their account still gets a way to reach Waybi, and time to read it.
  const gone = `${PERSON_GONE.title} ${PERSON_GONE.description('help@example.com')}`;
  assert.match(gone, /can’t take a report.*serious.*write to us at help@example\.com/);
  assert.doesNotMatch(gone, /nothing left/);
  const sending = readFileSync(join(ROOT, 'native/waybi/src/reports/outbox.ts'), 'utf8');
  assert.match(sending, /reason === 'person-gone'\)[^}]*tellPersonGone\(error\)/);
  assert.match(sending, /mailto:\$\{WAYBI_SUPPORT_EMAIL\}/);
  assert.deepEqual(Object.entries(AFTER_SEND).filter(([, { title }]) => /got it/.test(title)).map(([arrival]) => arrival), ['here']);
  const outbox = readFileSync(join(ROOT, 'native/waybi/src/reports/outbox.ts'), 'utf8');
  assert.match(outbox, /about \? \{ key, words, about \} :/, 'nothing about the phone goes with a report about a person');
});

check('a report’s picture opens full screen on a tap, over the form, so what was typed stays', () => {
  const card = readFileSync(join(ROOT, 'native/waybi/src/reports/PictureCard.tsx'), 'utf8');
  assert.match(card, /<Pressable\s+testID='picture-in'[\s\S]*?onPress=\{\(\) => setIsFull\(true\)\}/);
  assert.match(card, /<PictureViewer\b[^>]*isOpen=\{isFull\}/);
  const dir = join(ROOT, 'native/waybi/src/reports');
  const stills = readdirSync(dir).filter((file) => file !== 'PictureCard.tsx' && file.endsWith('.tsx') && /<Image\b/.test(readFileSync(join(dir, file), 'utf8')));
  assert.deepEqual(stills, [], 'a picture shown in a report without its full view');
});

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
