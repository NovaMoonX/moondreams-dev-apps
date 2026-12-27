import assert from 'node:assert/strict';

import {
  ANSWER_LIVE_MS,
  ANSWER_WITHIN_MS,
  ASK_GAP_MS,
  MAX_ASKS_PER_HOUR,
  answer,
  ask,
  askPush,
  replyFor,
  type CheckInRecord,
  type CheckInStore,
} from '../../functions/src/apps/waybi/checkIn.ts';

// Ask to check in (#1679) against an in-memory database on a fixed clock. Run: npm run check:waybi-check-in

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const NOW = Date.UTC(2026, 11, 22, 23);

function memory(
  circles: Record<string, string[]>,
  direct: Record<string, number> = {},
) {
  const asks = new Map<string, CheckInRecord>();
  const shares = new Map<string, number>(Object.entries(direct));
  const writes: string[] = [];
  const s: CheckInStore = {
    circlesOf: async (uid) => circles[uid] ?? [],
    sharesWith: async (o, v, now) => (shares.get(`${o}/${v}`) ?? 0) > now,
    asksSince: async (o, since) =>
      [...asks.entries()].filter(
        ([k, r]) => k.startsWith(`${o}/`) && r.askedAt >= since,
      ).length,
    readAsk: async (o, a) => asks.get(`${o}/${a}`) ?? null,
    claimAsk: async (o, a, now) => {
      const r = asks.get(`${o}/${a}`);
      if (r && now - r.askedAt < ASK_GAP_MS) return false;
      asks.set(`${o}/${a}`, { askedAt: now });
      return true;
    },
    claimAnswer: async (o, a, choice, now) => {
      const r = asks.get(`${o}/${a}`);
      if (!r || r.answer) return false;
      asks.set(`${o}/${a}`, { ...r, answer: choice, answeredAt: now });
      return true;
    },
    directUntil: async (o, v) => shares.get(`${o}/${v}`) ?? null,
    writeDirect: async (o, v, until) => {
      writes.push(`${o}/${v}`);
      shares.set(`${o}/${v}`, until);
    },
  };
  return { store: s, asks, shares, writes };
}

const family = () =>
  memory({
    mom: ['fam'],
    kai: ['fam', 'school'],
    sam: ['school'],
    stranger: ['other'],
  });

await check(
  'someone in a circle with you can ask; a stranger and you yourself cannot',
  async () => {
    const db = family();
    assert.deepEqual(await ask(db.store, 'mom', 'kai', NOW), { ok: true });
    assert.deepEqual(await ask(db.store, 'stranger', 'kai', NOW), {
      ok: false,
      reason: 'notConnected',
    });
    assert.deepEqual(await ask(db.store, 'kai', 'kai', NOW), {
      ok: false,
      reason: 'self',
    });
  },
);

await check('a running one-to-one share is enough to ask', async () => {
  const db = memory({ mom: [], kai: [] }, { 'kai/mom': NOW + 60_000 });
  assert.deepEqual(await ask(db.store, 'mom', 'kai', NOW), { ok: true });
  const ended = memory({ mom: [], kai: [] }, { 'kai/mom': NOW - 1 });
  assert.deepEqual(await ask(ended.store, 'mom', 'kai', NOW), {
    ok: false,
    reason: 'notConnected',
  });
});

await check('one ask per person per 10 minutes', async () => {
  const db = family();
  await ask(db.store, 'mom', 'kai', NOW);
  assert.deepEqual(await ask(db.store, 'mom', 'kai', NOW + ASK_GAP_MS - 1), {
    ok: false,
    reason: 'tooSoon',
  });
  assert.deepEqual(await ask(db.store, 'sam', 'kai', NOW + 1), { ok: true });
  assert.deepEqual(await ask(db.store, 'mom', 'kai', NOW + ASK_GAP_MS), {
    ok: true,
  });
});

await check(
  'asking changes nothing they share until they tap, also on a break or at Nothing',
  async () => {
    const db = family();
    await ask(db.store, 'mom', 'kai', NOW);
    assert.deepEqual(db.writes, []);
    assert.equal(db.shares.size, 0);
  },
);

await check(
  'Go Live for 1 hour is their tap: a one-to-one share for an hour, and the asker hears',
  async () => {
    const db = family();
    await ask(db.store, 'mom', 'kai', NOW);
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'live', NOW + 1000), {
      ok: true,
      liveUntil: NOW + 1000 + ANSWER_LIVE_MS,
      tellAsker: true,
    });
    assert.equal(db.shares.get('kai/mom'), NOW + 1000 + ANSWER_LIVE_MS);
  },
);

await check(
  'Go Live never shortens a share that already runs longer',
  async () => {
    const db = memory(
      { mom: ['fam'], kai: ['fam'] },
      { 'kai/mom': NOW + 5 * ANSWER_LIVE_MS },
    );
    await ask(db.store, 'mom', 'kai', NOW);
    const r = await answer(db.store, 'kai', 'mom', 'live', NOW);
    assert.ok(r.ok && r.liveUntil === NOW + 5 * ANSWER_LIVE_MS);
  },
);

await check(
  "I'm OK tells the asker and shares nothing; Not now tells nobody",
  async () => {
    const db = family();
    await ask(db.store, 'mom', 'kai', NOW);
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'ok', NOW), {
      ok: true,
      tellAsker: true,
    });
    await ask(db.store, 'sam', 'kai', NOW);
    assert.deepEqual(await answer(db.store, 'kai', 'sam', 'notNow', NOW), {
      ok: true,
      tellAsker: false,
    });
    assert.deepEqual(db.writes, []);
  },
);

await check(
  'an ask is answered once, within a day, and only an ask that was made',
  async () => {
    const db = family();
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'ok', NOW), {
      ok: false,
      reason: 'noAsk',
    });
    await ask(db.store, 'mom', 'kai', NOW);
    await answer(db.store, 'kai', 'mom', 'ok', NOW);
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'live', NOW), {
      ok: false,
      reason: 'answered',
    });
    await ask(db.store, 'sam', 'kai', NOW);
    assert.deepEqual(
      await answer(db.store, 'kai', 'sam', 'ok', NOW + ANSWER_WITHIN_MS + 1),
      {
        ok: false,
        reason: 'expired',
      },
    );
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'sure', NOW), {
      ok: false,
      reason: 'badAnswer',
    });
  },
);

await check(
  "someone who left the circle since asking can't be given Live by the answer",
  async () => {
    const db = family();
    await ask(db.store, 'sam', 'kai', NOW);
    const left = memory({ sam: [], kai: ['fam'] });
    left.asks.set('kai/sam', { askedAt: NOW });
    assert.deepEqual(await answer(left.store, 'kai', 'sam', 'live', NOW), {
      ok: false,
      reason: 'notConnected',
    });
  },
);

await check(
  'the words: first names only, a tap opens the answer, never shown late',
  () => {
    const p = askPush('Mom Smith', 'mom');
    assert.equal(p.title, 'Mom is asking how you are');
    assert.equal(p.path, '/check-in/mom');
    assert.equal(p.ttlSeconds, 3600);
    assert.equal(askPush('', 'mom').title, 'Someone is asking how you are');
    assert.equal(
      replyFor('ok')!('Kai Lee', 'kai').title,
      'Kai says they’re OK',
    );
    assert.equal(
      replyFor('live')!('Kai', 'kai').title,
      'Kai is Live for you',
    );
    assert.equal(replyFor('notNow'), null);
  },
);

await check(
  'a share the asker runs to someone gives them no right to ask',
  async () => {
    const db = memory(
      { stranger: [], kai: [] },
      { 'stranger/kai': NOW + 6 * 24 * 3600_000 },
    );
    assert.deepEqual(await ask(db.store, 'stranger', 'kai', NOW), {
      ok: false,
      reason: 'notConnected',
    });
  },
);

await check(
  'at most 3 asks an hour reach one person, from everyone together',
  async () => {
    const circle = Object.fromEntries(
      ['kai', 'a', 'b', 'c', 'd'].map((u) => [u, ['fam']]),
    );
    const db = memory(circle);
    for (const u of ['a', 'b', 'c'])
      assert.deepEqual(await ask(db.store, u, 'kai', NOW), { ok: true });
    assert.equal(MAX_ASKS_PER_HOUR, 3);
    assert.deepEqual(await ask(db.store, 'd', 'kai', NOW + 1), {
      ok: false,
      reason: 'tooManyAsks',
    });
    assert.deepEqual(await ask(db.store, 'd', 'kai', NOW + 60 * 60_000 + 1), {
      ok: true,
    });
  },
);

console.log(`waybi check-in checks passed (${passed})`);
