import assert from 'node:assert/strict';

import {
  HISTORY_ASK_GAP_MS,
  MAX_HISTORY_ASKS_PER_DAY,
  answerDayAsk,
  askForDay,
  dayAskPush,
  dayYesPush,
  type DayChoice,
  type HistoryAskRecord,
  type HistoryAskStore,
} from '../../functions/src/apps/waybi/historyAsk.ts';
import { askDelivery } from '../../functions/src/apps/waybi/blocks.ts';

// Asking to see someone's day (owner, Dec 25) against an in-memory database on a fixed clock.
// Run: npm run check:waybi-history-ask

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const NOW = Date.UTC(2026, 11, 25, 15);
const DAY = 24 * 60 * 60 * 1000;

function memory(
  circles: Record<string, string[]>,
  opts: { never?: string[]; reaches?: string[]; start?: DayChoice; blocks?: string[] } = {},
) {
  /** `owner/person` for each block. */
  const blocks = new Set(opts.blocks ?? []);
  const asks = new Map<string, HistoryAskRecord>();
  const yes = new Map<string, DayChoice>();
  let start: DayChoice | null = opts.start ?? null;
  const store: HistoryAskStore = {
    circlesOf: async (uid) => circles[uid] ?? [],
    turnedOff: async (o, a) => (opts.never ?? []).includes(`${o}/${a}`),
    dayReaches: async (o, a) => (opts.reaches ?? []).includes(`${o}/${a}`),
    delivery: (from, to) =>
      askDelivery(
        { read: async (path) => (blocks.has(path.replace('waybi/blocks/', '')) ? { at: 1 } : null) },
        from,
        to,
      ),
    asksSince: async (o, since, asker) =>
      [...asks.entries()].filter(
        ([k, r]) =>
          k.startsWith(`${o}/`) &&
          r.askedAt >= since &&
          (k === `${o}/${asker}` || !blocks.has(k)),
      ).length,
    readAsk: async (o, a) => asks.get(`${o}/${a}`) ?? null,
    claimAsk: async (o, a, now) => {
      const was = asks.get(`${o}/${a}`);
      if (was && now - was.askedAt < HISTORY_ASK_GAP_MS) return false;
      asks.set(`${o}/${a}`, { askedAt: now });
      return true;
    },
    claimAnswer: async (o, a, answer, now) => {
      const was = asks.get(`${o}/${a}`);
      if (!was || was.answer) return false;
      asks.set(`${o}/${a}`, { ...was, answer, answeredAt: now });
      return true;
    },
    todayFor: async () => '2026-12-25',
    writeYes: async (o, v, choice) => {
      yes.set(`${o}/${v}`, choice);
    },
    writeStartIfNone: async (_o, choice) => {
      start = start ?? choice;
    },
  };
  return {
    store,
    blocks,
    asks,
    yes,
    get start() {
      return start;
    },
  };
}

// Kai and Maya share Book club; Sam shares nothing with Kai.
const CIRCLES = { kai: ['family', 'book'], maya: ['book'], sam: ['work'] };

await check('someone in a shared circle can ask, once per 7 days', async () => {
  const db = memory(CIRCLES);
  assert.deepEqual(await askForDay(db.store, 'maya', 'kai', NOW), { ok: true, rehearse: false });
  assert.deepEqual(await askForDay(db.store, 'maya', 'kai', NOW + DAY), {
    ok: false,
    reason: 'tooSoon',
  });
  assert.deepEqual(
    await askForDay(db.store, 'maya', 'kai', NOW + HISTORY_ASK_GAP_MS),
    { ok: true, rehearse: false },
  );
});

await check(
  'nobody outside a shared circle, nor oneself, can ask',
  async () => {
    const db = memory(CIRCLES);
    assert.equal((await askForDay(db.store, 'sam', 'kai', NOW)).ok, false);
    assert.deepEqual(await askForDay(db.store, 'kai', 'kai', NOW), {
      ok: false,
      reason: 'self',
    });
  },
);

await check('Never for Looks stops asks to see a day too', async () => {
  const db = memory(CIRCLES, { never: ['kai/maya'] });
  assert.deepEqual(await askForDay(db.store, 'maya', 'kai', NOW), {
    ok: false,
    reason: 'turnedOff',
  });
  assert.equal(db.asks.size, 0);
});

await check('no ask when the day already reaches the asker', async () => {
  const db = memory(CIRCLES, { reaches: ['kai/maya'] });
  assert.deepEqual(await askForDay(db.store, 'maya', 'kai', NOW), {
    ok: false,
    reason: 'alreadyShared',
  });
});

await check(
  `at most ${MAX_HISTORY_ASKS_PER_DAY} asks reach one person a day`,
  async () => {
    const many = {
      kai: ['big'],
      a: ['big'],
      b: ['big'],
      c: ['big'],
      d: ['big'],
    };
    const db = memory(many);
    for (const asker of ['a', 'b', 'c'])
      assert.equal((await askForDay(db.store, asker, 'kai', NOW)).ok, true);
    assert.deepEqual(await askForDay(db.store, 'd', 'kai', NOW), {
      ok: false,
      reason: 'tooManyAsks',
    });
    assert.equal(
      (await askForDay(db.store, 'd', 'kai', NOW + DAY + 1)).ok,
      true,
    );
  },
);

await check(
  'yes shares with the asker alone, from today on, and is the first yes if there was none',
  async () => {
    const db = memory(CIRCLES);
    await askForDay(db.store, 'maya', 'kai', NOW);
    const r = await answerDayAsk(db.store, 'kai', 'maya', 'yes', NOW + 1000);
    assert.deepEqual(r, { ok: true, day: '2026-12-25', tellAsker: true, rehearse: false });
    assert.deepEqual(db.yes.get('kai/maya'), {
      day: '2026-12-25',
      at: NOW + 1000,
    });
    assert.deepEqual(db.start, { day: '2026-12-25', at: NOW + 1000 });
  },
);

await check('an earlier first yes keeps its day', async () => {
  const db = memory(CIRCLES, { start: { day: '2026-12-10', at: 1 } });
  await askForDay(db.store, 'maya', 'kai', NOW);
  await answerDayAsk(db.store, 'kai', 'maya', 'yes', NOW);
  assert.deepEqual(db.start, { day: '2026-12-10', at: 1 });
});

await check('Not now tells the asker nothing and shares nothing', async () => {
  const db = memory(CIRCLES);
  await askForDay(db.store, 'maya', 'kai', NOW);
  const r = await answerDayAsk(db.store, 'kai', 'maya', 'notNow', NOW);
  assert.deepEqual(r, { ok: true, tellAsker: false, rehearse: false });
  assert.equal(db.yes.size, 0);
  assert.equal(db.start, null);
  // Maya still can't ask again until the 7 days are up.
  assert.equal((await askForDay(db.store, 'maya', 'kai', NOW + DAY)).ok, false);
});

await check(
  'an answer needs an open ask, once, within the 7 days',
  async () => {
    const db = memory(CIRCLES);
    assert.deepEqual(await answerDayAsk(db.store, 'kai', 'maya', 'yes', NOW), {
      ok: false,
      reason: 'noAsk',
    });
    await askForDay(db.store, 'maya', 'kai', NOW);
    assert.deepEqual(
      await answerDayAsk(db.store, 'kai', 'maya', 'maybe', NOW),
      {
        ok: false,
        reason: 'badAnswer',
      },
    );
    assert.equal(
      (
        await answerDayAsk(
          db.store,
          'kai',
          'maya',
          'yes',
          NOW + HISTORY_ASK_GAP_MS + 1,
        )
      ).ok,
      false,
    );
    const fresh = memory(CIRCLES);
    await askForDay(fresh.store, 'maya', 'kai', NOW);
    await answerDayAsk(fresh.store, 'kai', 'maya', 'notNow', NOW);
    assert.deepEqual(
      await answerDayAsk(fresh.store, 'kai', 'maya', 'yes', NOW),
      {
        ok: false,
        reason: 'answered',
      },
    );
  },
);

await check(
  'a yes after the asker left every shared circle is refused',
  async () => {
    const circles = { ...CIRCLES };
    const db = memory(circles);
    await askForDay(db.store, 'maya', 'kai', NOW);
    circles.maya = [];
    assert.deepEqual(await answerDayAsk(db.store, 'kai', 'maya', 'yes', NOW), {
      ok: false,
      reason: 'notConnected',
    });
    assert.equal(db.yes.size, 0);
  },
);

await check(
  'the notifications say who asked and what a yes shares, in plain words',
  () => {
    const ask = dayAskPush('Maya Lopez', 'maya');
    assert.equal(ask.title, 'Maya asked to see your day');
    assert.equal(
      ask.body,
      'Tap to choose. Only Maya would see it, from today on.',
    );
    assert.equal(ask.path, '/day-ask/maya');
    const yes = dayYesPush('Kai', 'kai');
    assert.equal(yes.title, 'Kai is sharing their day with you');
    assert.equal(yes.path, '/person/kai');
    for (const push of [ask, yes])
      assert.ok(!/\bnote\b/i.test(`${push.title} ${push.body}`));
  },
);

await check("a block: an ask gets the answer a Hidden person's would, and reaches no phone", async () => {
  const hidden = memory(CIRCLES);
  const plain = await askForDay(hidden.store, 'maya', 'kai', NOW);
  // The day still reaching her for a moment after the block doesn't change the answer.
  const db = memory(CIRCLES, { blocks: ['kai/maya'], reaches: ['kai/maya'] });
  const asked = await askForDay(db.store, 'maya', 'kai', NOW);
  assert.deepEqual(asked, { ...plain, rehearse: true });
  assert.deepEqual([...db.asks], [...hidden.asks]);
  assert.deepEqual(await askForDay(db.store, 'maya', 'kai', NOW + DAY), { ok: false, reason: 'tooSoon' });
});

await check('a block: only the person who made it is told, asking or answering', async () => {
  const mine = memory(CIRCLES, { blocks: ['maya/kai'] });
  assert.deepEqual(await askForDay(mine.store, 'maya', 'kai', NOW), { ok: false, reason: 'blocked' });
  assert.equal(mine.asks.size, 0);
  // Maya asked, then Kai blocked her: a yes by mistake shares nothing.
  const kais = memory(CIRCLES);
  await askForDay(kais.store, 'maya', 'kai', NOW);
  kais.blocks.add('kai/maya');
  assert.deepEqual(await answerDayAsk(kais.store, 'kai', 'maya', 'yes', NOW), { ok: false, reason: 'blocked' });
  assert.equal(kais.yes.size, 0);
  // Maya asked, then blocked Kai: Kai answers as ever, and she isn't notified.
  const mayas = memory(CIRCLES);
  await askForDay(mayas.store, 'maya', 'kai', NOW);
  mayas.blocks.add('maya/kai');
  const yes = await answerDayAsk(mayas.store, 'kai', 'maya', 'yes', NOW);
  assert.ok(yes.ok && yes.rehearse);
});

await check("a block: their asks don't use up the person's daily limit for anyone else", async () => {
  const db = memory(CIRCLES, { blocks: ['kai/maya'] });
  await askForDay(db.store, 'maya', 'kai', NOW);
  assert.equal(await db.store.asksSince('kai', NOW - DAY, 'sam'), 0);
  assert.equal(await db.store.asksSince('kai', NOW - DAY, 'maya'), 1);
});

console.log(`waybi history ask checks passed (${passed})`);
