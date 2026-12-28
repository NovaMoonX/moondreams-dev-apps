import assert from 'node:assert/strict';

import {
  ANSWER_WITHIN_MS,
  LOOK_GAP_MS,
  LOOK_MS,
  MAX_LOOK_ASKS_PER_HOUR,
  answerLook,
  askLook,
  askLookPush,
  endLooksNoLongerShared,
  endLooksOnBlock,
  endLooksOnHidden,
  lookEligibility,
  lookingPush,
  nextAskAtMs,
  outcomeFor,
  readLookRecord,
  readLookSetting,
  yesPush,
  type LookFacts,
  type LookRecord,
  type LookSetting,
  type LookStore,
} from '../../functions/src/apps/waybi/look.ts';
import { askDelivery } from '../../functions/src/apps/waybi/blocks.ts';
import type { MemberRecord } from '../../functions/src/apps/waybi/sharingGrants.ts';

// Look now (#1784) against an in-memory database on a fixed clock. Run: npm run check:waybi-look

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const NOW = Date.UTC(2026, 11, 23, 22);
const MIN = 60 * 1000;
const member = (
  level: MemberRecord['level'],
  extra: Partial<MemberRecord> = {},
): MemberRecord => ({
  joinedAt: 1,
  level,
  breakUntil: null,
  goLiveUntil: null,
  ...extra,
});

function memory(
  facts: Record<string, Partial<LookFacts>>,
  settings: Record<string, LookSetting> = {},
  blocked: string[] = [],
) {
  /** `owner/person` for each block. */
  const blocks = new Set(blocked);
  const looks = new Map<string, LookRecord>();
  const s: LookStore = {
    facts: async (o, v) => ({
      shared: [],
      directUntil: null,
      deletionPending: false,
      ...facts[`${o}/${v}`],
    }),
    setting: async (o, v) => settings[`${o}/${v}`] ?? 'ask',
    delivery: (from, to) =>
      askDelivery(
        { read: async (path) => (blocks.has(path.replace('waybi/blocks/', '')) ? { at: 1 } : null) },
        from,
        to,
      ),
    clearAlways: async (o, v) => {
      if (settings[`${o}/${v}`] === 'always') delete settings[`${o}/${v}`];
    },
    asksSince: async (o, since, viewer) =>
      [...looks.entries()].filter(
        ([k, r]) =>
          k.startsWith(`${o}/`) &&
          r.askedAt >= since &&
          (k === `${o}/${viewer}` || !blocks.has(k)),
      ).length,
    read: async (o, v) => looks.get(`${o}/${v}`) ?? null,
    claimAsk: async (o, v, next, now) => {
      if (nextAskAtMs(looks.get(`${o}/${v}`) ?? null, now) !== null)
        return false;
      looks.set(`${o}/${v}`, next);
      return true;
    },
    claimChange: async (o, v, ok, next) => {
      const r = looks.get(`${o}/${v}`) ?? null;
      if (r === null || !ok(r)) return null;
      const after = next(r);
      looks.set(`${o}/${v}`, after);
      return after;
    },
    pairsWith: async (uid) =>
      [...looks.keys()]
        .map((k) => k.split('/'))
        .filter(([o, v]) => o === uid || v === uid)
        .map(([owner, viewer]) => ({ owner, viewer })),
    clear: async (o, v, ok) => {
      if (!ok(looks.get(`${o}/${v}`) ?? null)) return false;
      looks.delete(`${o}/${v}`);
      return true;
    },
  };
  return { store: s, looks, blocks };
}

const onMap = { shared: [member('live')] };

await check('anyone in a circle with the person may ask, whatever level they share at (owner, Dec 23)', () => {
  assert.equal(LOOK_GAP_MS, 5 * 60 * 1000);
  assert.equal(
    lookEligibility(
      { shared: [member('live')], directUntil: null, deletionPending: false },
      NOW,
    ),
    'yes',
  );
  assert.equal(
    lookEligibility(
      { shared: [member('places')], directUntil: null, deletionPending: false },
      NOW,
    ),
    'yes',
  );
  assert.equal(
    lookEligibility(
      {
        shared: [member('nothing')],
        directUntil: null,
        deletionPending: false,
      },
      NOW,
    ),
    'yes',
  );
  assert.equal(
    lookEligibility(
      { shared: [], directUntil: null, deletionPending: false },
      NOW,
    ),
    'notShared',
  );
});

await check(
  'a break hides the person from a Look, and its end lets one through again',
  () => {
    const on = member('live', { breakUntil: NOW + MIN });
    assert.equal(
      lookEligibility(
        { shared: [on], directUntil: null, deletionPending: false },
        NOW,
      ),
      'notShared',
    );
    assert.equal(
      lookEligibility(
        { shared: [on], directUntil: null, deletionPending: false },
        NOW + MIN,
      ),
      'yes',
    );
    // On a break from one circle and On the map in another: the other circle still lets them ask.
    assert.equal(
      lookEligibility(
        {
          shared: [on, member('live')],
          directUntil: null,
          deletionPending: false,
        },
        NOW,
      ),
      'yes',
    );
  },
);

await check('someone already Live for you needs no Look', () => {
  const base = { directUntil: null, deletionPending: false };
  assert.equal(
    lookEligibility(
      { ...base, shared: [member('stream'), member('live')] },
      NOW,
    ),
    'alreadyLive',
  );
  assert.equal(
    lookEligibility(
      { ...base, shared: [member('places', { goLiveUntil: NOW + MIN })] },
      NOW,
    ),
    'alreadyLive',
  );
  assert.equal(
    lookEligibility(
      { ...base, shared: [member('live')], directUntil: NOW + MIN },
      NOW,
    ),
    'alreadyLive',
  );
  // An ended Go Live or share counts for nothing.
  assert.equal(
    lookEligibility(
      { ...base, shared: [member('live', { goLiveUntil: NOW })] },
      NOW,
    ),
    'yes',
  );
  assert.equal(
    lookEligibility(
      { ...base, shared: [member('live')], directUntil: NOW },
      NOW,
    ),
    'yes',
  );
  // A Go Live on a circle set to Watch only reaches nobody, so it isn't Live, and they can still be asked.
  assert.equal(
    lookEligibility(
      { ...base, shared: [member('nothing', { goLiveUntil: NOW + MIN })] },
      NOW,
    ),
    'yes',
  );
});

await check('a pending account deletion hides the person', () => {
  assert.equal(
    lookEligibility(
      { shared: [member('live')], directUntil: null, deletionPending: true },
      NOW,
    ),
    'notShared',
  );
});

await check('each choice turns an ask into its outcome', () => {
  assert.equal(outcomeFor('ask'), 'ask');
  assert.equal(outcomeFor('always'), 'allowed');
  assert.equal(outcomeFor('never'), 'declined');
  assert.equal(readLookSetting(undefined), 'ask');
  assert.equal(readLookSetting('sometimes'), 'ask');
  assert.equal(readLookSetting('always'), 'always');
});

await check(
  'Ask me records an open ask; nothing is shared until a yes',
  async () => {
    const db = memory({ 'kai/mom': onMap });
    const r = await askLook(db.store, 'mom', 'kai', NOW);
    assert.deepEqual(r, { ok: true, record: { askedAt: NOW, state: 'ask' }, rehearse: false });
  },
);

await check('Always allow starts a Look at once, for LOOK_MS', async () => {
  const db = memory({ 'kai/mom': onMap }, { 'kai/mom': 'always' });
  const r = await askLook(db.store, 'mom', 'kai', NOW);
  assert.deepEqual(r, {
    ok: true, record: {
      askedAt: NOW,
      state: 'allowed',
      untilMs: NOW + LOOK_MS,
      answeredAt: NOW,
    }, rehearse: false });
});

await check('Never: the ask is refused as turned off, nothing is written and nobody is notified', async () => {
  const db = memory({ 'kai/mom': onMap }, { 'kai/mom': 'never' });
  const r = await askLook(db.store, 'mom', 'kai', NOW);
  assert.deepEqual(r, { ok: false, reason: 'turnedOff' });
  assert.equal(db.looks.size, 0);
});

await check(
  'nobody asks to look at themselves, or at someone they share no circle with',
  async () => {
    const db = memory({
      'kai/sam': { shared: [] },
      'kai/mom': { shared: [member('stream')] },
    });
    assert.deepEqual(await askLook(db.store, 'kai', 'kai', NOW), {
      ok: false,
      reason: 'self',
    });
    assert.deepEqual(await askLook(db.store, 'sam', 'kai', NOW), {
      ok: false,
      reason: 'notShared',
    });
    assert.deepEqual(await askLook(db.store, 'mom', 'kai', NOW), {
      ok: false,
      reason: 'alreadyLive',
    });
    assert.equal(db.looks.size, 0);
  },
);

await check(
  'a yes starts a Look for LOOK_MS from the yes, only for the asker',
  async () => {
    const db = memory({ 'kai/mom': onMap, 'kai/sam': onMap });
    await askLook(db.store, 'mom', 'kai', NOW);
    const r = await answerLook(db.store, 'kai', 'mom', 'yes', NOW + MIN);
    assert.deepEqual(r, {
      ok: true, record: {
        askedAt: NOW,
        state: 'allowed',
        untilMs: NOW + MIN + LOOK_MS,
        answeredAt: NOW + MIN,
      }, rehearse: false });
    assert.equal(db.looks.get('kai/sam'), undefined);
  },
);

await check(
  'a no is recorded and can’t be turned into a yes after',
  async () => {
    const db = memory({ 'kai/mom': onMap });
    await askLook(db.store, 'mom', 'kai', NOW);
    assert.equal(
      (await answerLook(db.store, 'kai', 'mom', 'no', NOW + MIN)).ok,
      true,
    );
    assert.equal(db.looks.get('kai/mom')?.state, 'declined');
    assert.deepEqual(
      await answerLook(db.store, 'kai', 'mom', 'yes', NOW + MIN),
      { ok: false, reason: 'noAsk' },
    );
  },
);

await check('an ask left too long can’t be said yes to', async () => {
  const db = memory({ 'kai/mom': onMap });
  await askLook(db.store, 'mom', 'kai', NOW);
  assert.deepEqual(
    await answerLook(db.store, 'kai', 'mom', 'yes', NOW + ANSWER_WITHIN_MS + 1),
    {
      ok: false,
      reason: 'expired',
    },
  );
});

await check(
  'a break since the ask ends the right to a yes',
  async () => {
    const facts: Record<string, Partial<LookFacts>> = { 'kai/mom': onMap };
    const db = memory(facts);
    await askLook(db.store, 'mom', 'kai', NOW);
    facts['kai/mom'] = { shared: [member('live', { breakUntil: NOW + 60 * MIN })] };
    assert.deepEqual(
      await answerLook(db.store, 'kai', 'mom', 'yes', NOW + MIN),
      { ok: false, reason: 'notShared' },
    );
    // A no still goes through.
    assert.equal(
      (await answerLook(db.store, 'kai', 'mom', 'no', NOW + MIN)).ok,
      true,
    );
  },
);

await check(
  'Stop ends a running Look now, and only a running one',
  async () => {
    const db = memory({ 'kai/mom': onMap }, { 'kai/mom': 'always' });
    await askLook(db.store, 'mom', 'kai', NOW);
    const r = await answerLook(db.store, 'kai', 'mom', 'stop', NOW + MIN);
    assert.equal(r.ok && r.record.untilMs, NOW + MIN);
    assert.deepEqual(
      await answerLook(db.store, 'kai', 'mom', 'stop', NOW + MIN),
      { ok: false, reason: 'notLooking' },
    );
    assert.deepEqual(await answerLook(db.store, 'kai', 'mom', 'maybe', NOW), {
      ok: false,
      reason: 'badAnswer',
    });
  },
);

await check(
  'the same person waits LOOK_GAP_MS after a Look ends, a no or an unanswered ask',
  async () => {
    // A Look: the wait starts when it ends.
    const allowed = memory({ 'kai/mom': onMap }, { 'kai/mom': 'always' });
    await askLook(allowed.store, 'mom', 'kai', NOW);
    const end = NOW + LOOK_MS;
    assert.deepEqual(await askLook(allowed.store, 'mom', 'kai', end - 1), {
      ok: false,
      reason: 'tooSoon',
    });
    assert.deepEqual(
      await askLook(allowed.store, 'mom', 'kai', end + LOOK_GAP_MS - 1),
      { ok: false, reason: 'tooSoon' },
    );
    assert.equal(
      (await askLook(allowed.store, 'mom', 'kai', end + LOOK_GAP_MS)).ok,
      true,
    );
    // An open ask, then a no: the wait runs from the no.
    const asked = memory({ 'kai/mom': onMap });
    await askLook(asked.store, 'mom', 'kai', NOW);
    assert.deepEqual(await askLook(asked.store, 'mom', 'kai', NOW + MIN), {
      ok: false,
      reason: 'tooSoon',
    });
    await answerLook(asked.store, 'kai', 'mom', 'no', NOW + MIN);
    assert.deepEqual(
      await askLook(asked.store, 'mom', 'kai', NOW + MIN + LOOK_GAP_MS - 1),
      { ok: false, reason: 'tooSoon' },
    );
    assert.equal(
      (await askLook(asked.store, 'mom', 'kai', NOW + MIN + LOOK_GAP_MS)).ok,
      true,
    );
    // An ask nobody answers: the wait runs from when it could no longer be answered.
    const unanswered = memory({ 'kai/mom': onMap });
    await askLook(unanswered.store, 'mom', 'kai', NOW);
    assert.equal(
      nextAskAtMs(unanswered.looks.get('kai/mom') ?? null, NOW + MIN),
      NOW + ANSWER_WITHIN_MS + LOOK_GAP_MS,
    );
    // A Look stopped early: the wait runs from the stop.
    const stopped = memory({ 'kai/mom': onMap }, { 'kai/mom': 'always' });
    await askLook(stopped.store, 'mom', 'kai', NOW);
    await answerLook(stopped.store, 'kai', 'mom', 'stop', NOW + MIN);
    assert.equal(
      nextAskAtMs(stopped.looks.get('kai/mom') ?? null, NOW + MIN),
      NOW + MIN + LOOK_GAP_MS,
    );
  },
);

await check(
  `at most ${MAX_LOOK_ASKS_PER_HOUR} asks an hour reach one person; Always allow isn’t held back`,
  async () => {
    const people = Array.from(
      { length: MAX_LOOK_ASKS_PER_HOUR + 1 },
      (_, i) => `p${i}`,
    );
    const facts = Object.fromEntries(
      [...people, 'mom'].map((p) => [`kai/${p}`, onMap]),
    );
    const db = memory(facts, { 'kai/mom': 'always' });
    for (const p of people.slice(0, MAX_LOOK_ASKS_PER_HOUR))
      assert.equal((await askLook(db.store, p, 'kai', NOW)).ok, true);
    assert.deepEqual(
      await askLook(db.store, people.at(-1) as string, 'kai', NOW),
      { ok: false, reason: 'tooManyAsks' },
    );
    assert.equal((await askLook(db.store, 'mom', 'kai', NOW)).ok, true);
  },
);

await check(
  'a break or leaving ends a running Look and an open ask at once',
  async () => {
    // A break by the person being looked at.
    const facts: Record<string, Partial<LookFacts>> = {
      'kai/mom': onMap,
      'kai/sam': onMap,
    };
    const db = memory(facts, { 'kai/mom': 'always' });
    await askLook(db.store, 'mom', 'kai', NOW);
    await askLook(db.store, 'sam', 'kai', NOW);
    const onBreak = { shared: [member('live', { breakUntil: NOW + 60 * MIN })] };
    facts['kai/mom'] = onBreak;
    facts['kai/sam'] = onBreak;
    assert.equal(await endLooksNoLongerShared(db.store, 'kai', NOW + MIN), 2);
    assert.equal(db.looks.size, 0);
    // A move to Arrive & leave or Watch only leaves the Look running (any level can be asked, owner Dec 23); the
    // person stops it with Stop on the sign.
    const level: Record<string, Partial<LookFacts>> = { 'kai/mom': onMap };
    const lv = memory(level, { 'kai/mom': 'always' });
    await askLook(lv.store, 'mom', 'kai', NOW);
    level['kai/mom'] = { shared: [member('nothing')] };
    assert.equal(await endLooksNoLongerShared(lv.store, 'kai', NOW + MIN), 0);
    // The asker leaves, or the person removes them: no circle together is left. The change is the asker's.
    const left: Record<string, Partial<LookFacts>> = { 'kai/mom': onMap };
    const gone = memory(left, { 'kai/mom': 'always' });
    await askLook(gone.store, 'mom', 'kai', NOW);
    left['kai/mom'] = { shared: [] };
    assert.equal(await endLooksNoLongerShared(gone.store, 'mom', NOW + MIN), 1);
    assert.equal(gone.looks.size, 0);
  },
);

await check(
  'a change that leaves a circle together, or a Look already over, ends nothing',
  async () => {
    const facts: Record<string, Partial<LookFacts>> = { 'kai/mom': onMap };
    const db = memory(facts, { 'kai/mom': 'always' });
    await askLook(db.store, 'mom', 'kai', NOW);
    // A break in one circle while On the map in another.
    facts['kai/mom'] = {
      shared: [member('live', { breakUntil: NOW + 60 * MIN }), member('live')],
    };
    assert.equal(await endLooksNoLongerShared(db.store, 'kai', NOW + MIN), 0);
    // Now Live in a circle: the Look is no longer needed, but nothing more is shown, so it runs out by itself.
    facts['kai/mom'] = { shared: [member('stream')] };
    assert.equal(await endLooksNoLongerShared(db.store, 'kai', NOW + MIN), 0);
    // An ended Look keeps its record, so the wait before asking again still holds.
    facts['kai/mom'] = { shared: [member('places')] };
    assert.equal(
      await endLooksNoLongerShared(db.store, 'kai', NOW + LOOK_MS + 1),
      0,
    );
    assert.equal(db.looks.size, 1);
    // Someone else's change touches only their own Looks.
    const other = memory({ 'kai/mom': onMap }, { 'kai/mom': 'always' });
    await askLook(other.store, 'mom', 'kai', NOW);
    assert.equal(await endLooksNoLongerShared(other.store, 'sam', NOW + MIN), 0);
    assert.equal(other.looks.size, 1);
  },
);

await check(
  'a stored record reads back, and anything else reads as none',
  () => {
    assert.deepEqual(
      readLookRecord({ askedAt: 1, state: 'allowed', untilMs: 2 }),
      { askedAt: 1, state: 'allowed', untilMs: 2 },
    );
    assert.equal(readLookRecord({ askedAt: 1, state: 'peek' }), null);
    assert.equal(readLookRecord(null), null);
  },
);

await check(
  'the notifications say who, what and for how long, in plain words',
  () => {
    const ask = askLookPush('Robin Lee', 'robin');
    assert.equal(ask.title, 'Robin wants to see where you are right now');
    assert.equal(
      ask.body,
      'Tap to answer. If you say yes, only Robin sees you Live, for 5 min.',
    );
    assert.equal(ask.path, '/look/from/robin');
    const looking = lookingPush('Robin', 'robin', 'kai', NOW + LOOK_MS);
    assert.equal(looking.title, 'Robin is looking at where you are');
    assert.deepEqual(looking.data, {
      wake: 'look',
      owner: 'kai',
      untilMs: String(NOW + LOOK_MS),
    });
    assert.equal(yesPush('', 'kai').title, 'Someone said yes');
    assert.equal(yesPush('Kai', 'kai').path, '/look/kai');
    for (const p of [ask, looking, yesPush('Kai', 'kai')])
      assert.ok(
        !/\bnote\b/i.test(`${p.title} ${p.body}`),
        'a notification is never called a note',
      );
  },
);

const settle = async (setting: LookSetting, facts: Partial<LookFacts>, blocks: string[]) => {
  const world = memory({ 'kai/mia': facts }, { 'kai/mia': setting }, blocks);
  return { world, result: await askLook(world.store, 'mia', 'kai', NOW) };
};

await check("a block: an ask gets the answer a Hidden person's would, whatever they share, and reaches no phone", async () => {
  const hidden = await settle('ask', { shared: [member('nothing')] }, []);
  assert.deepEqual(hidden.result, { ok: true, record: { askedAt: NOW, state: 'ask' }, rehearse: false });
  const shares: Partial<LookFacts>[] = [
    { shared: [member('stream')] },
    { shared: [member('live', { goLiveUntil: NOW + MIN })] },
    { shared: [member('places', { breakUntil: NOW + MIN })] },
    { shared: [member('live')], directUntil: NOW + MIN },
  ];
  for (const facts of shares) {
    const { result, world } = await settle('ask', facts, ['kai/mia']);
    assert.deepEqual(result, { ...hidden.result, rehearse: true });
    assert.deepEqual([...world.looks], [...hidden.world.looks]);
  }
});

await check('a block: Always allow never lets them in, and a Never still reads as turned off', async () => {
  const always = await settle('always', onMap, ['kai/mia']);
  assert.ok(always.result.ok && always.result.record.state === 'ask' && always.result.rehearse);
  const never = await settle('never', onMap, ['kai/mia']);
  assert.deepEqual(never.result, { ok: false, reason: 'turnedOff' });
});

await check('a block: only the person who made it is told, asking or answering', async () => {
  const { result } = await settle('ask', onMap, ['mia/kai']);
  assert.deepEqual(result, { ok: false, reason: 'blocked' });
  // Mia asked, then Kai blocked her: Kai can't say yes by mistake. Then the other way: Mia blocked Kai after asking.
  const kais = memory({ 'kai/mia': onMap });
  await askLook(kais.store, 'mia', 'kai', NOW);
  kais.blocks.add('kai/mia');
  assert.deepEqual(await answerLook(kais.store, 'kai', 'mia', 'yes', NOW), { ok: false, reason: 'blocked' });
  const mias = memory({ 'kai/mia': onMap });
  await askLook(mias.store, 'mia', 'kai', NOW);
  mias.blocks.add('mia/kai');
  const yes = await answerLook(mias.store, 'kai', 'mia', 'yes', NOW);
  assert.ok(yes.ok && yes.rehearse);
});

await check('a block ends a running Look both ways, as Stop would, and takes back Always allow from the blocker only', async () => {
  const both = { 'kai/mia': onMap, 'mia/kai': onMap };
  const w = memory(both, { 'kai/mia': 'always', 'mia/kai': 'always' });
  await askLook(w.store, 'mia', 'kai', NOW);
  await askLook(w.store, 'kai', 'mia', NOW);
  w.blocks.add('kai/mia');
  assert.equal(await endLooksOnBlock(w.store, 'kai', 'mia', NOW + MIN), 2);
  for (const pair of ['kai/mia', 'mia/kai'])
    assert.deepEqual(w.looks.get(pair), { askedAt: NOW, state: 'allowed', answeredAt: NOW, untilMs: NOW + MIN });
  assert.equal(await w.store.setting('kai', 'mia'), 'ask');
  assert.equal(await w.store.setting('mia', 'kai'), 'always');
});

await check('picking Hidden ends a running Look by that circle at once, as Stop would; a new yes can start one later', async () => {
  const w = memory({ 'kai/mia': onMap, 'kai/leo': onMap });
  await askLook(w.store, 'mia', 'kai', NOW);
  assert.ok((await answerLook(w.store, 'kai', 'mia', 'yes', NOW)).ok);
  assert.equal(await endLooksOnHidden(w.store, 'kai', ['kai', 'mia'], NOW + MIN), 1);
  assert.equal(w.looks.get('kai/mia')?.untilMs, NOW + MIN, 'ended now, so the wait before asking again starts now');
  assert.equal(await endLooksOnHidden(w.store, 'kai', ['kai', 'leo'], NOW + MIN), 0, 'nobody else was looking');
  // Asking again within the wait is refused, so Always allow can't start it again by itself in the same minute.
  const again = await askLook(w.store, 'mia', 'kai', NOW + 2 * MIN);
  assert.equal(again.ok, false);
});

await check("a block: an open ask stays as it was, and their asks don't use up the person's limit for anyone else", async () => {
  const w = memory({ 'kai/mia': onMap, 'kai/leo': onMap });
  await askLook(w.store, 'mia', 'kai', NOW);
  const before = w.looks.get('kai/mia');
  w.blocks.add('kai/mia');
  assert.equal(await endLooksOnBlock(w.store, 'kai', 'mia', NOW + 1), 0);
  assert.deepEqual(w.looks.get('kai/mia'), before);
  assert.equal(await w.store.asksSince('kai', NOW - MIN, 'leo'), 0);
  assert.equal(await w.store.asksSince('kai', NOW - MIN, 'mia'), 1);
});

console.log(`waybi look checks passed (${passed})`);
