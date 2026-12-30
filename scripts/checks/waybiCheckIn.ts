import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { askDelivery } from '../../functions/src/apps/waybi/blocks.ts';
import {
  ANSWER_LIVE_MS,
  ANSWER_WITHIN_MS,
  ASK_GAP_MS,
  ASK_HISTORY_MS,
  CHECK_IN_KEEP_MS,
  MAX_ASKS_PER_HOUR,
  answer,
  isStaleCheckIn,
  pruneCheckIns,
  ask,
  askPush,
  askTimes,
  deliveryOf,
  replyFor,
  withAsk,
  type CheckInCleanupStore,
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
  /** `owner/person` for each block. */
  blocks: string[] = [],
) {
  const asks = new Map<string, CheckInRecord>();
  const shares = new Map<string, number>(Object.entries(direct));
  const writes: string[] = [];
  const s: CheckInStore = {
    circlesOf: async (uid) => circles[uid] ?? [],
    sharesWith: async (o, v, now) => (shares.get(`${o}/${v}`) ?? 0) > now,
    asksSince: async (o, since, asker) =>
      [...asks.entries()]
        .filter(([k]) => k.startsWith(`${o}/`) && (k === `${o}/${asker}` || !blocks.includes(k)))
        .reduce((n, [, r]) => n + askTimes(r, since).length, 0),
    delivery: (from, to) =>
      askDelivery(
        {
          read: async (path) =>
            blocks.includes(path.replace('waybi/blocks/', ''))
              ? { at: 1 }
              : null,
        },
        from,
        to,
      ),
    readAsk: async (o, a) => asks.get(`${o}/${a}`) ?? null,
    claimAsk: async (o, a, now) => {
      const next = withAsk(asks.get(`${o}/${a}`) ?? null, now);
      if (next) asks.set(`${o}/${a}`, next);
      return next;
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
    assert.ok((await ask(db.store, 'mom', 'kai', NOW)).ok);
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
  assert.ok((await ask(db.store, 'mom', 'kai', NOW)).ok);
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
  assert.ok((await ask(db.store, 'sam', 'kai', NOW + 1)).ok);
  assert.ok((await ask(db.store, 'mom', 'kai', NOW + ASK_GAP_MS)).ok);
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
      rehearse: false,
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
      rehearse: false,
    });
    await ask(db.store, 'sam', 'kai', NOW);
    assert.deepEqual(await answer(db.store, 'kai', 'sam', 'notNow', NOW), {
      ok: true,
      tellAsker: false,
      rehearse: false,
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
    assert.equal(replyFor('live')!('Kai', 'kai').title, 'Kai is Live for you');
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
      assert.ok((await ask(db.store, u, 'kai', NOW)).ok);
    assert.equal(MAX_ASKS_PER_HOUR, 3);
    assert.deepEqual(await ask(db.store, 'd', 'kai', NOW + 1), {
      ok: false,
      reason: 'tooManyAsks',
    });
    assert.ok((await ask(db.store, 'd', 'kai', NOW + 60 * 60_000 + 1)).ok);
  },
);

await check(
  'an ask answers when it was asked and how many times this asker asked in the last day',
  async () => {
    const db = family();
    assert.deepEqual(await ask(db.store, 'mom', 'kai', NOW), {
      ok: true,
      askedAt: NOW,
      recentAsks: 1,
      rehearse: false,
    });
    const later = NOW + 3 * 60 * 60_000;
    assert.deepEqual(await ask(db.store, 'mom', 'kai', later), {
      ok: true,
      askedAt: later,
      recentAsks: 2,
      rehearse: false,
    });
    // The asked person reads the same record: two asks from Mom today, the times kept.
    assert.deepEqual(askTimes(db.asks.get('kai/mom'), later - ASK_HISTORY_MS), [
      NOW,
      later,
    ]);
    // A refused ask writes nothing and counts nothing.
    assert.deepEqual(await ask(db.store, 'mom', 'kai', later + 1), {
      ok: false,
      reason: 'tooSoon',
    });
    assert.equal(Object.keys(db.asks.get('kai/mom')!.asks!).length, 2);
  },
);

await check(
  'an ask from someone they blocked reads as sent, is only rehearsed, and is limited the same',
  async () => {
    const db = memory({ mom: ['fam'], kai: ['fam'] }, {}, ['kai/mom']);
    assert.deepEqual(await ask(db.store, 'mom', 'kai', NOW), {
      ok: true,
      askedAt: NOW,
      recentAsks: 1,
      rehearse: true,
    });
    assert.deepEqual(await ask(db.store, 'mom', 'kai', NOW + 1), {
      ok: false,
      reason: 'tooSoon',
    });
  },
);

await check(
  'ask times older than a day are pruned on the next ask, and the last answer goes with a new ask',
  () => {
    const old = {
      askedAt: NOW - ASK_HISTORY_MS + 60_000,
      answer: 'ok' as const,
      answeredAt: NOW - ASK_HISTORY_MS + 90_000,
      asks: {
        [String(NOW - 2 * ASK_HISTORY_MS)]: true as const,
        [String(NOW - ASK_HISTORY_MS - 1)]: true as const,
        [String(NOW - ASK_HISTORY_MS + 60_000)]: true as const,
        junk: true as const,
      },
    };
    assert.deepEqual(withAsk(old, NOW), {
      askedAt: NOW,
      asks: {
        [String(NOW - ASK_HISTORY_MS + 60_000)]: true,
        [String(NOW)]: true,
      },
    });
    assert.equal(withAsk({ askedAt: NOW - ASK_GAP_MS + 1 }, NOW), null);
    // A record written before ask times were kept still counts its one ask.
    assert.deepEqual(withAsk({ askedAt: NOW - ASK_GAP_MS }, NOW), {
      askedAt: NOW,
      asks: { [String(NOW - ASK_GAP_MS)]: true, [String(NOW)]: true },
    });
    assert.deepEqual(askTimes(null, 0), []);
    assert.deepEqual(askTimes({ askedAt: 'x', asks: 'y' }, 0), []);
  },
);

await check(
  'the person who made the block can neither ask nor answer them',
  async () => {
    const db = memory({ mom: ['fam'], kai: ['fam'] }, {}, ['kai/mom']);
    db.asks.set('kai/mom', { askedAt: NOW });
    const refusal = { ok: false, reason: 'blocked' };
    assert.deepEqual(await ask(db.store, 'kai', 'mom', NOW), refusal);
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'live', NOW), refusal);
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'ok', NOW), refusal);
    assert.deepEqual(db.writes, []);
    // No answer is ever written on a record a blocked asker could read (the rules also shut them out of it).
    assert.deepEqual(db.asks.get('kai/mom'), { askedAt: NOW });
  },
);

await check(
  'someone answering a person who has since blocked them sees nothing odd, and no phone is reached',
  async () => {
    const db = memory({ mom: ['fam'], kai: ['fam'] }, {}, ['mom/kai']);
    db.asks.set('kai/mom', { askedAt: NOW });
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'ok', NOW), {
      ok: true,
      tellAsker: true,
      rehearse: true,
    });
  },
);

await check(
  'every ask counts toward the 3 an hour, also several from one asker',
  async () => {
    const db = family();
    assert.ok((await ask(db.store, 'mom', 'kai', NOW)).ok);
    assert.ok((await ask(db.store, 'mom', 'kai', NOW + ASK_GAP_MS)).ok);
    assert.ok((await ask(db.store, 'mom', 'kai', NOW + 2 * ASK_GAP_MS)).ok);
    assert.deepEqual(await ask(db.store, 'sam', 'kai', NOW + 2 * ASK_GAP_MS), {
      ok: false,
      reason: 'tooManyAsks',
    });
  },
);

await check(
  "asks nobody was notified of never use up the others' three an hour",
  async () => {
    const people = ['kai', 'a', 'b', 'c', 'd'];
    const db = memory(
      Object.fromEntries(people.map((u) => [u, ['fam']])),
      {},
      ['kai/a', 'kai/b'],
    );
    await ask(db.store, 'a', 'kai', NOW);
    await ask(db.store, 'b', 'kai', NOW);
    await ask(db.store, 'c', 'kai', NOW);
    assert.deepEqual(await ask(db.store, 'd', 'kai', NOW), {
      ok: true,
      askedAt: NOW,
      recentAsks: 1,
      rehearse: false,
    });
  },
);

await check(
  'the asker hears whether a phone got it: sent, no phone that can get one, or failed',
  () => {
    assert.equal(deliveryOf({ sent: 1, failed: 1, removed: 0 }), 'sent');
    assert.equal(deliveryOf({ sent: 0, failed: 0, removed: 0 }), 'noPhone');
    // Every token was gone and removed: nothing left that could get it.
    assert.equal(deliveryOf({ sent: 0, failed: 2, removed: 2 }), 'noPhone');
    assert.equal(deliveryOf({ sent: 0, failed: 2, removed: 1 }), 'failed');
    assert.equal(deliveryOf(null), 'failed');
  },
);

await check(
  'Not now still tells the asker nothing, and the record keeps only what the asked person tapped',
  async () => {
    const db = family();
    await ask(db.store, 'mom', 'kai', NOW);
    const r = await answer(db.store, 'kai', 'mom', 'notNow', NOW + 1);
    assert.deepEqual(r, { ok: true, tellAsker: false, rehearse: false });
    assert.equal(replyFor('notNow'), null);
    // The record the asker reads is just as it was before the tap: no answer, the ask times kept.
    assert.deepEqual(db.asks.get('kai/mom'), {
      askedAt: NOW,
      asks: { [String(NOW)]: true },
    });
    // They can still say they're OK later that day.
    assert.deepEqual(await answer(db.store, 'kai', 'mom', 'ok', NOW + 2), {
      ok: true,
      tellAsker: true,
      rehearse: false,
    });
    assert.equal(db.asks.get('kai/mom')!.answer, 'ok');
    // A new ask clears the old answer, so the asker's view never carries a stale one.
    const next = await ask(db.store, 'mom', 'kai', NOW + ASK_GAP_MS);
    assert.ok(next.ok && next.recentAsks === 2);
    assert.equal(db.asks.get('kai/mom')!.answer, undefined);
  },
);

// The daily clean-up (owner, Dec 29): a record goes once its last ask is more than a day old, answer and all.
await check('a record is stale only a day after its last ask', () => {
  assert.equal(CHECK_IN_KEEP_MS, 24 * 60 * 60 * 1000);
  assert.equal(isStaleCheckIn({ askedAt: NOW }, NOW + CHECK_IN_KEEP_MS), false);
  assert.equal(isStaleCheckIn({ askedAt: NOW }, NOW + CHECK_IN_KEEP_MS + 1), true);
  assert.equal(
    isStaleCheckIn({ askedAt: NOW, answer: 'ok', answeredAt: NOW + 5 }, NOW + CHECK_IN_KEEP_MS + 1),
    true,
  );
  // The newest ask time decides, also one kept only under `asks`.
  assert.equal(
    isStaleCheckIn({ askedAt: NOW - 3 * CHECK_IN_KEEP_MS, asks: { [String(NOW)]: true } }, NOW + 1000),
    false,
  );
  assert.equal(isStaleCheckIn(null, NOW), true);
  assert.equal(isStaleCheckIn({ answer: 'ok' }, NOW), true);
});

function cleanupMemory(records: Record<string, Record<string, unknown>>, onRemove?: (key: string) => void) {
  const store: CheckInCleanupStore = {
    owners: async () => Object.keys(records),
    recordsOf: async (owner) => ({ ...(records[owner] ?? {}) }),
    removeIfStale: async (owner, asker, now) => {
      onRemove?.(`${owner}/${asker}`);
      // As the transaction does: checked again on what is there now.
      if (!isStaleCheckIn(records[owner]?.[asker] ?? null, now)) return false;
      delete records[owner][asker];
      return true;
    },
  };
  return store;
}

await check('the clean-up removes old records, answers included, and keeps the rest', async () => {
  const later = NOW + CHECK_IN_KEEP_MS + 1;
  const records: Record<string, Record<string, unknown>> = {
    kai: { mom: { askedAt: NOW, answer: 'live', answeredAt: NOW + 1 }, sam: { askedAt: later - 1000 } },
    mom: { kai: { askedAt: NOW - 1 } },
  };
  const r = await pruneCheckIns(cleanupMemory(records), later);
  assert.deepEqual(r, { owners: 2, removed: 2, kept: 1, stoppedAt: null });
  assert.deepEqual(records, { kai: { sam: { askedAt: later - 1000 } }, mom: {} });
});

await check('a new ask made while the clean-up runs is never lost', async () => {
  const later = NOW + CHECK_IN_KEEP_MS + 1;
  const records: Record<string, Record<string, unknown>> = { kai: { mom: { askedAt: NOW } } };
  // Mom asks again between the read and the removal.
  const store = cleanupMemory(records, (key) => {
    if (key === 'kai/mom') records.kai.mom = withAsk(records.kai.mom, later)!;
  });
  const r = await pruneCheckIns(store, later);
  assert.equal(r.removed, 0);
  assert.equal((records.kai.mom as CheckInRecord).askedAt, later);
});

await check('the clean-up starts nobody new once out of time, and says where it stopped', async () => {
  let t = 0;
  const records = { a: { x: { askedAt: NOW } }, b: { y: { askedAt: NOW } } };
  const r = await pruneCheckIns(cleanupMemory(records), NOW + 2 * CHECK_IN_KEEP_MS, 1, () => t++);
  assert.deepEqual(r, { owners: 1, removed: 1, kept: 0, stoppedAt: 'b' });
});

await check('a daily job runs the clean-up, and each removal is checked again in a transaction', () => {
  const dir = new URL('../../functions/src/apps/waybi/', import.meta.url);
  const daily = readFileSync(new URL('pruneVisits.ts', dir), 'utf8');
  assert.match(daily, /onSchedule\(/);
  assert.match(daily, /pruneCheckIns\(\s*checkInCleanupStore\(/, 'pruneWaybiVisits no longer runs the check-in clean-up');
  const cleanup = readFileSync(new URL('checkInCleanup.ts', dir), 'utf8');
  assert.match(cleanup, /\.transaction\(\s*\(now: unknown\) =>\s*now === null \|\| isStaleCheckIn\(now, nowMs\) \? null : undefined/);
});

console.log(`waybi check-in checks passed (${passed})`);
