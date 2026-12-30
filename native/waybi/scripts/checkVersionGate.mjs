// The version gate's decision (src/versionGate/required.ts), with Google Play's answer made up (#1935): the store-wide
// version asks at once, the Play version only when Play has the update, and no answer never blocks. Then the start
// itself (src/versionGate/gateStore.ts), on a made-up clock: a version that must update never shows its map first (the
// map flashed before "Time for an update" on 0.1.5, owner, Dec 28), and no signal never keeps the app shut.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { requiredVersion, isOlder } = await import('../src/versionGate/required.ts');

const play = (availability) => async () => (availability === null ? null : { availability, versionCode: 42 });
const cases = [
  ['older than androidVersion asks at once', 'android', '0.1.5', { androidVersion: '0.1.6' }, play('none'), '0.1.6'],
  ['up to date asks nothing', 'android', '0.1.6', { androidVersion: '0.1.6' }, play('available'), null],
  ['Play version, Play has it', 'android', '0.1.5', { androidPlayVersion: '1.0.0' }, play('available'), '1.0.0'],
  ['Play version, still in review', 'android', '0.1.5', { androidPlayVersion: '1.0.0' }, play('none'), null],
  ['Play version, Play cannot answer', 'android', '0.1.5', { androidPlayVersion: '1.0.0' }, play('unknown'), null],
  ['Play version, no module', 'android', '0.1.5', { androidPlayVersion: '1.0.0' }, play(null), null],
  ['Play version means nothing on iPhone', 'ios', '0.1.5', { androidPlayVersion: '1.0.0' }, play('available'), null],
  ['iPhone keeps iosVersion', 'ios', '0.1.5', { iosVersion: '0.1.6' }, play(null), '0.1.6'],
  ['already on the Play version', 'android', '1.0.0', { androidPlayVersion: '1.0.0' }, play('available'), null],
];
for (const [title, os, installed, data, ask, want] of cases) {
  assert.equal(await requiredVersion(os, installed, data, ask), want, title);
}
assert.equal(isOlder('0.9.3', '0.10.0'), true);

const { createGateStore, RETURN_COVER_MS, STALE_AFTER_MS, START_COVER_MS } = await import(
  '../src/versionGate/gateStore.ts'
);
const OLD = { androidVersion: '0.1.5' };
const NEW = { androidVersion: '0.1.6' };

/**
 * A phone on 0.1.5 with a made-up clock. `server` is what the server says and how long it takes (null: no signal),
 * `saved` the phone's own copy, there after 20 ms unless `savedAt` says later. `log` is every change of what the person sees.
 */
function phone({ server, saved = null, savedAt = 20, play = async () => null, installed = '0.1.5' }) {
  let clock = 0;
  const timers = [];
  const log = [];
  const at = (ms, run) => timers.push({ at: clock + ms, run });
  const line = { server, onData: null, reads: 0 };
  const openings = [];
  const store = createGateStore({
    required: installed === null ? null : (data) => requiredVersion('android', installed, data, play),
    readServer: () =>
      new Promise((resolve, reject) => {
        line.reads += 1;
        const answer = line.server;
        if (answer === null) return;
        at(answer.ms, () => (answer.error ? reject(answer.error) : resolve(answer.data)));
      }),
    watch: (onData) => {
      line.onData = onData;
      if (saved !== null) at(savedAt, () => onData(saved, true));
    },
    onError: () => {},
    onOpening: (opening) => openings.push(opening),
    now: () => clock,
    after: at,
  });
  const sees = () => (store.get().minimum !== null ? 'update' : store.get().covered ? 'Pip' : 'app');
  const note = () => {
    if (log.at(-1)?.[1] !== sees()) log.push([clock, sees()]);
  };
  store.subscribe(note);
  const settle = async () => {
    for (let turn = 0; turn < 20; turn += 1) await null;
  };
  return {
    store,
    line,
    openings,
    log,
    note,
    sees,
    async run(ms) {
      const end = clock + ms;
      for (;;) {
        await settle();
        const next = timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers.splice(timers.indexOf(next), 1);
        clock = next.at;
        next.run();
      }
      clock = end;
      await settle();
    },
  };
}
async function opened(options, ms = 5000) {
  const it = phone(options);
  it.store.start();
  it.note();
  await it.run(ms);
  return it;
}

let checks = cases.length + 1;
const check = (got, want, title) => {
  assert.deepEqual(got, want, title);
  checks += 1;
};

// Opening Waybi.
let it = await opened({ server: { ms: 900, data: NEW }, saved: OLD });
check(it.log, [[0, 'Pip'], [900, 'update']], 'a version released since last time: never the app first');
it = await opened({ server: { ms: 900, data: NEW } });
check(it.log, [[0, 'Pip'], [900, 'update']], 'the same with nothing saved on the phone');
it = await opened({ server: { ms: 900, data: NEW }, saved: NEW });
check(it.log, [[0, 'Pip'], [20, 'update']], 'already told once: at once from the saved copy');
it = await opened({ server: null, saved: NEW });
check(it.log, [[0, 'Pip'], [20, 'update']], 'and with no signal too');
it = await opened({ server: { ms: 300, data: OLD }, saved: OLD });
check(it.log, [[0, 'Pip'], [300, 'app']], 'up to date: the app as soon as the server answers');
it = await opened({ server: null, saved: OLD });
check(it.log, [[0, 'Pip'], [START_COVER_MS, 'app']], 'no signal: the app opens anyway');
it = await opened({ server: { ms: 100, error: new Error('unavailable') }, saved: OLD });
check(it.log, [[0, 'Pip'], [100, 'app']], 'a gate that cannot be read never blocks, or waits');
it = await opened({ server: { ms: 4000, data: NEW }, saved: OLD });
check(it.log, [[0, 'Pip'], [START_COVER_MS, 'app'], [4000, 'update']], 'a slow answer still counts');
it = await opened({ server: { ms: 300, data: OLD }, installed: null });
check([it.log, it.line.reads], [[[0, 'app']], 0], 'a phone that does not say its version is never held');
check(START_COVER_MS <= 1500 && RETURN_COVER_MS <= 1000, true, 'nobody waits long on a poor signal');
const slowPlay = { server: { ms: 300, data: { androidPlayVersion: '0.1.6' } } };
it = await opened({ ...slowPlay, play: async () => ({ availability: 'available', versionCode: 7 }) });
check(it.log, [[0, 'Pip'], [300, 'update']], 'a version waiting on Google Play, once Play has it');

// Coming back to Waybi.
const back = async (awayMs, answer) => {
  const phone_ = await opened({ server: { ms: 300, data: OLD }, saved: OLD });
  phone_.log.length = 0;
  phone_.store.left();
  await phone_.run(awayMs);
  phone_.line.server = answer;
  phone_.store.opened();
  phone_.note();
  await phone_.run(5000);
  const openedAt = 5000 + awayMs;
  return phone_.log.map(([ms, what]) => [ms - openedAt, what]);
};
check(await back(STALE_AFTER_MS, { ms: 400, data: NEW }), [[0, 'Pip'], [400, 'update']], 'back after hours to a new version');
check(await back(STALE_AFTER_MS, { ms: 400, data: OLD }), [[0, 'Pip'], [400, 'app']], 'back after hours, still up to date');
check(await back(STALE_AFTER_MS, null), [[0, 'Pip'], [RETURN_COVER_MS, 'app']], 'back after hours with no signal');
check(await back(STALE_AFTER_MS - 1, { ms: 400, data: OLD }), [[0, 'app']], 'back within the hour: nothing in the way');

// Started by a notification hours ago, with nobody looking, then opened.
it = await opened({ server: { ms: 300, data: OLD }, saved: OLD }, 2 * STALE_AFTER_MS);
it.line.server = { ms: 400, data: NEW };
it.log.length = 0;
it.store.opened();
it.note();
await it.run(5000);
check(it.log.map(([, what]) => what), ['Pip', 'update'], 'started by a notification, opened hours later');

// The app itself uses it: asked as the code starts, and every screen sits under the cover.
const layout = readFileSync(new URL('../src/app/_layout.tsx', import.meta.url), 'utf8');
check(/^startVersionGate\(\);$/m.test(layout), true, 'src/app/_layout.tsx asks before anything draws');
check(/<OpeningCover>\s*<Routes \/>/.test(layout), true, 'src/app/_layout.tsx keeps every screen under OpeningCover');

// What the wait adds to a start, as scripts/ciOpenTime.sh reads it from a phone: nothing while the app itself loads.
const added = async (server, readyAt, saved = OLD) => {
  const start = phone({ server, saved });
  start.store.start();
  await start.run(readyAt);
  start.store.ready();
  start.store.ready();
  await start.run(5000);
  return start.openings;
};
const opening = (readyMs, liftedMs, addedMs, why) => [{ readyMs, liftedMs, addedMs, why }];
check(await added({ ms: 300, data: OLD }, 700), opening(700, 300, 0, 'answered'), 'answered while the app loads: adds nothing');
check(await added({ ms: 900, data: OLD }, 700), opening(700, 900, 200, 'answered'), 'answered after: adds the rest');
check(await added(null, 700), opening(700, START_COVER_MS, START_COVER_MS - 700, 'time up'), 'no answer: up to the limit');
check(await added({ ms: 800, error: new Error('offline') }, 700), opening(700, 800, 100, 'no signal'), 'told there is no signal');
check(await added({ ms: 900, data: NEW }, 700), [], 'an update screen is not an opening');

it = await opened({ server: { ms: 300, data: NEW }, saved: OLD, savedAt: 700 });
check(it.log, [[0, 'Pip'], [300, 'update']], 'a saved copy that turns up after the server cannot bring the app back');

// The plain request, which answers before Firebase's own reader has started.
const { firstAnswer, gateUrl, parseGate, readGatePlainly } = await import('../src/versionGate/gateRead.ts');
const says = (status, body) => async () => ({ status, ok: status < 300, json: async () => body });
const fromServer = {
  name: 'projects/p/databases/(default)/documents/appConfig/waybi',
  fields: { androidVersion: { stringValue: '0.1.6' }, iosStoreUrl: { stringValue: 'itms-beta://' }, other: { integerValue: '3' } },
};
check(gateUrl('https://firestore.googleapis.com', 'p'), `https://firestore.googleapis.com/v1/${fromServer.name}`, 'the gate address');
check(await readGatePlainly('u', says(200, fromServer)), { androidVersion: '0.1.6', iosStoreUrl: 'itms-beta://' }, 'the gate as Firestore writes it');
check([parseGate(null), parseGate({}), parseGate({ fields: { androidVersion: {} } })], [{}, {}, {}], 'an empty gate asks for nothing');
check(await readGatePlainly('u', says(404, {})), {}, 'no gate at all is an answer');
await assert.rejects(readGatePlainly('u', says(403, {})), /403/, 'a refusal is not an answer: Firebase\'s own reader decides');
const later = (ms, value) => new Promise((resolve, reject) => setTimeout(() => (value instanceof Error ? reject(value) : resolve(value)), ms));
check(await firstAnswer([later(5, 'plain'), later(30, 'Firebase')]), 'plain', 'the first answer counts');
check(await firstAnswer([later(5, new Error('403')), later(30, 'Firebase')]), 'Firebase', 'one refused: the other decides');
await assert.rejects(firstAnswer([later(5, new Error('a')), later(10, new Error('b'))]), /b/, 'both failed: no signal');
checks += 2;

console.log(`version gate checks passed (${checks})`);
