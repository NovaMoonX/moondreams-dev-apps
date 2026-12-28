// When the What's new card shows (packages/shared/src/whatsNew.ts), on a fake phone and clock: once per version, only
// on a phone that used Waybi before it, gone once opened, closed or 14 days old, and never to someone who came for an
// invite. Also that Waybi's own list is one the card and the page can use. Run: npm run -s whats-new:check
import assert from 'node:assert/strict';

import { CARD_LASTS_MS, createNewsStore, isNewerVersion, NEW_VISIT_MS } from '../../../packages/shared/src/whatsNew.ts';
import { APP_VERSION } from '../src/constants/version.ts';
import { WHATS_NEW } from '../src/constants/whatsNew.ts';

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse('2027-01-10');
const release = (version, title, more = {}) => ({
  version,
  date: '2027-01-09',
  showModal: true,
  entries: [{ emoji: '✨', icon: 'sparkles', title, description: '' }],
  ...more,
});
const LIST = [release('0.3.0', 'Third'), release('0.2.0', 'Second'), release('0.1.0', 'First')];

/** A phone: what it has saved, its clock, and Waybi started on it with a version and a list. */
function phone(saved = {}) {
  const kept = new Map(Object.entries(saved));
  const clock = { now: START };
  const start = (current, releases = LIST, storage = {}) =>
    createNewsStore({
      storage: { getItem: async (key) => kept.get(key) ?? null, setItem: async (key, value) => void kept.set(key, value), ...storage },
      key: 'news',
      usedBeforeKey: 'intro',
      releases,
      current,
      now: () => clock.now,
      onError: () => {},
    });
  const open = async (...args) => {
    const store = start(...args);
    await store.loaded;
    return store;
  };
  return { start, open, clock, kept };
}
const USED = { intro: 'true' };

const cases = [
  ['a phone that just got its first version with the card sees that version', async () =>
    assert.equal((await phone(USED).open('0.2.0')).get()?.title, 'Second')],
  ['a new phone sees none of it, then the next version', async () => {
    const p = phone();
    assert.equal((await p.open('0.2.0')).get(), null);
    p.kept.set('intro', 'true');
    assert.equal((await p.open('0.2.0')).get(), null, 'after the intro, still nothing new to them');
    assert.equal((await p.open('0.3.0')).get()?.title, 'Third');
  }],
  ['closed once, it stays closed, until the next version', async () => {
    const p = phone(USED);
    const store = await p.open('0.2.0');
    store.close();
    assert.equal(store.get(), null);
    assert.equal((await p.open('0.2.0')).get(), null);
    assert.equal((await p.open('0.3.0')).get()?.title, 'Third');
  }],
  ["a version that isn't installed yet never shows", async () => {
    assert.equal((await phone(USED).open('0.1.0')).get()?.title, 'First');
  }],
  ['skipped versions share one card, naming the newest', async () => {
    const p = phone(USED);
    (await p.open('0.1.0')).close();
    assert.equal((await p.open('0.3.0')).get()?.title, 'Third');
  }],
  ['a quiet version gets no card', async () =>
    assert.equal((await phone(USED).open('0.1.0', [release('0.1.0', 'Quiet', { showModal: false })])).get(), null)],
  ['old news is not news', async () =>
    assert.equal((await phone(USED).open('0.1.0', [release('0.1.0', 'Old', { date: '2026-09-01' })])).get(), null)],
  ['left alone it goes after 14 days, counted from when it first showed', async () => {
    const p = phone(USED);
    (await p.open('0.2.0')).shown();
    p.clock.now = START + CARD_LASTS_MS - DAY;
    const later = await p.open('0.2.0');
    assert.equal(later.get()?.title, 'Second');
    later.shown();
    p.clock.now = START + CARD_LASTS_MS;
    assert.equal((await p.open('0.2.0')).get(), null);
  }],
  ['someone who came by an invite sees it the next time they open Waybi', async () => {
    const p = phone(USED);
    const store = await p.open('0.2.0');
    store.hold();
    store.opened();
    assert.equal(store.get(), null, 'the same arrival');
    // Joining, they pick a photo: the picker sends Waybi to the background and back, still the same visit.
    p.clock.now += 20_000;
    store.left();
    p.clock.now += 60_000;
    store.opened();
    assert.equal(store.get(), null, 'back from a photo picker');
    store.opened();
    assert.equal(store.get(), null, 'active again without leaving');
    store.left();
    p.clock.now += NEW_VISIT_MS;
    store.opened();
    assert.equal(store.get()?.title, 'Second');
  }],
  ['an invite tapped while Waybi waited in the background holds it, whichever comes first', async () => {
    for (const linkFirst of [true, false]) {
      const p = phone(USED);
      const store = await p.open('0.2.0');
      store.left();
      p.clock.now += DAY;
      if (linkFirst) store.hold();
      store.opened();
      if (!linkFirst) store.hold();
      assert.equal(store.get(), null, linkFirst ? 'link first' : 'link second');
    }
  }],
  ['closing before the phone has answered wins', async () => {
    const p = phone(USED);
    let answer;
    const wait = new Promise((resolve) => (answer = resolve));
    const store = p.start('0.2.0', LIST, { getItem: (key) => wait.then(() => (key === 'intro' ? 'true' : null)) });
    store.close();
    answer();
    await store.loaded;
    assert.equal(store.get(), null);
  }],
  ['a phone whose storage fails shows no card', async () =>
    assert.equal((await phone(USED).open('0.2.0', LIST, { getItem: async () => Promise.reject(new Error('no')) })).get(), null)],
  ['a broken record starts again', async () =>
    assert.equal((await phone({ ...USED, news: '{oops' }).open('0.2.0')).get()?.title, 'Second')],
  ['listeners hear a change once', async () => {
    const store = await phone(USED).open('0.2.0');
    let heard = 0;
    store.subscribe(() => (heard += 1));
    store.shown();
    store.close();
    store.close();
    assert.equal(heard, 1);
  }],
  ["Waybi's list is newest first, and this version is in it", () => {
    assert.ok(WHATS_NEW.some((entry) => entry.version === APP_VERSION), `no entry for ${APP_VERSION}`);
    for (let at = 1; at < WHATS_NEW.length; at += 1)
      assert.ok(isNewerVersion(WHATS_NEW[at - 1].version, WHATS_NEW[at].version), `${WHATS_NEW[at].version} is out of order`);
  }],
  ['from 0.1.5 on, every version says what others see of you', () => {
    const missing = WHATS_NEW.filter((entry) => !isNewerVersion('0.1.5', entry.version) && !entry.whoSeesYou?.trim());
    assert.deepEqual(missing.map((entry) => entry.version), []);
  }],
  ["the card's line is short enough for one or two lines at large text", () => {
    for (const entry of WHATS_NEW) assert.ok(entry.entries[0].title.length <= 32, `${entry.version}: "${entry.entries[0].title}"`);
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try {
    await run();
    console.log(`✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`✗ ${name}\n  ${error.message}`);
  }
}
if (failed > 0) process.exit(1);
console.log(`What's new: ${cases.length} checks passed`);
