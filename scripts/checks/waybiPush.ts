import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  appPath,
  cleanPush,
  QUIET_CHANNEL,
  readDevices,
  sendWaybiPush,
  type PushStore,
  type SendResult,
} from '../../functions/src/apps/waybi/waybiPush.ts';

// Waybi's push delivery (#1606) against an in-memory database and a fake FCM. Run: npm run check:waybi-push

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

function memory(rows: Record<string, Record<string, unknown>>) {
  const removed: string[] = [];
  const store: PushStore = {
    devices: async (uid) => rows[uid] ?? null,
    removeDevice: async (uid, id) => {
      removed.push(`${uid}/${id}`);
      delete rows[uid]?.[id];
    },
  };
  return { store, removed };
}

const phone = (token: string, platform = 'android') => ({
  token,
  platform,
  updatedAt: 1,
});

await check(
  'every phone of every account gets it once, even when an account is listed twice',
  async () => {
    const { store } = memory({
      mom: { a1111111: phone('t1'), b2222222: phone('t2', 'ios') },
      kai: { c3333333: phone('t3') },
    });
    const asked: string[][] = [];
    const r = await sendWaybiPush(
      store,
      async (tokens) => {
        asked.push(tokens);
        return tokens.map(() => ({ success: true }));
      },
      ['mom', 'kai', 'mom'],
      { title: 'Kai is home', body: 'Arrived at Home at 6:02 PM' },
    );
    assert.deepEqual(asked, [['t1', 't2', 't3']]);
    assert.deepEqual(r, { sent: 3, failed: 0, removed: 0 });
  },
);

await check(
  'a phone FCM says is gone is taken off; a busy FCM leaves it',
  async () => {
    const { store, removed } = memory({
      mom: {
        a1111111: phone('dead'),
        b2222222: phone('busy'),
        c3333333: phone('ok'),
      },
    });
    const answers: Record<string, SendResult> = {
      dead: {
        success: false,
        errorCode: 'messaging/registration-token-not-registered',
      },
      busy: { success: false, errorCode: 'messaging/server-unavailable' },
      ok: { success: true },
    };
    const r = await sendWaybiPush(
      store,
      async (tokens) => tokens.map((t) => answers[t]),
      ['mom'],
      { title: 'x', body: 'y' },
    );
    assert.deepEqual(removed, ['mom/a1111111']);
    assert.deepEqual(r, { sent: 1, failed: 2, removed: 1 });
  },
);

await check('rows that are not usable tokens are skipped', () => {
  assert.deepEqual(
    readDevices('u', {
      a: { token: '', platform: 'ios' },
      b: { token: 't', platform: 'web' },
      c: null,
      d: phone('t'),
    }).map((d) => d.installId),
    ['d'],
  );
  assert.deepEqual(readDevices('u', null), []);
});

await check('nobody to send to sends nothing', async () => {
  const { store } = memory({});
  let called = false;
  const r = await sendWaybiPush(
    store,
    async () => {
      called = true;
      return [];
    },
    ['nobody'],
    { title: 'x', body: 'y' },
  );
  assert.equal(called, false);
  assert.deepEqual(r, { sent: 0, failed: 0, removed: 0 });
});

await check('a tap only ever opens a screen in the app', () => {
  assert.equal(appPath('/person/abc'), '/person/abc');
  assert.equal(appPath('https://evil.example'), null);
  assert.equal(appPath('//evil.example'), null);
  assert.equal(appPath(5), null);
});

await check(
  'long words are cut, and a web address is dropped from the tap',
  async () => {
    const { store } = memory({ mom: { a1111111: phone('t1') } });
    let seen: { title: string; body: string; path?: string } | null = null;
    await sendWaybiPush(
      store,
      async (tokens, p) => {
        seen = p;
        return tokens.map(() => ({ success: true }));
      },
      ['mom'],
      {
        title: 'T'.repeat(200),
        body: 'B'.repeat(500),
        path: 'https://evil.example',
      },
    );
    assert.equal(seen!.title.length, 80);
    assert.equal(seen!.body.length, 240);
    assert.equal(seen!.path, undefined);
  },
);

await check('more than 500 phones go in batches of 500', async () => {
  const many: Record<string, unknown> = {};
  for (let i = 0; i < 1200; i += 1)
    many[`install-${String(i).padStart(4, '0')}`] = phone(`t${i}`);
  const { store } = memory({ big: many as Record<string, unknown> });
  const sizes: number[] = [];
  await sendWaybiPush(
    store,
    async (tokens) => {
      sizes.push(tokens.length);
      return tokens.map(() => ({ success: true }));
    },
    ['big'],
    { title: 'x', body: 'y' },
  );
  assert.deepEqual(sizes, [500, 500, 200]);
});

await check(
  'an Android tag (one notification that replaces the last, Dec 29) is kept when clean and dropped otherwise',
  () => {
    assert.equal(cleanPush({ title: 'x', body: 'y', tag: 'waybi-quiet' }).tag, 'waybi-quiet');
    assert.equal(cleanPush({ title: 'x', body: 'y', tag: 'no spaces here' }).tag, undefined);
    assert.equal('tag' in cleanPush({ title: 'x', body: 'y' }), false);
  },
);

await check(
  'every push has a lifetime, and a key APNs would refuse is dropped',
  () => {
    assert.equal(cleanPush({ title: 'x', body: 'y' }).ttlSeconds, 3600);
    assert.equal(
      cleanPush({ title: 'x', body: 'y', ttlSeconds: 10 ** 9 }).ttlSeconds,
      28 * 24 * 3600,
    );
    assert.equal(
      cleanPush({ title: 'x', body: 'y', ttlSeconds: -5 }).ttlSeconds,
      0,
    );
    assert.equal(
      cleanPush({ title: 'x', body: 'y', collapseKey: 'visit:kai:home' })
        .collapseKey,
      'visit:kai:home',
    );
    assert.equal(
      cleanPush({ title: 'x', body: 'y', collapseKey: 'café' }).collapseKey,
      undefined,
    );
    assert.equal(
      cleanPush({ title: 'x', body: 'y', collapseKey: 'k'.repeat(65) })
        .collapseKey,
      undefined,
    );
  },
);

await check('a quiet push stays quiet, and any other never is', () => {
  assert.equal(cleanPush({ title: 'x', body: 'y', quiet: true }).quiet, true);
  assert.equal('quiet' in cleanPush({ title: 'x', body: 'y' }), false);
  // The channel's name is in two places: the server names it, the Android app makes it.
  const kotlin = readFileSync(
    'native/waybi/modules/waybi-tracking/android/src/main/java/dev/moondreams/waybi/tracking/android/WaybiTrackingModule.kt',
    'utf8',
  );
  assert.ok(kotlin.includes(`"${QUIET_CHANNEL}"`));
});

console.log(`waybi push checks passed (${passed})`);
