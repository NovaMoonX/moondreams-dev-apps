import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  HISTORY_ASK_GAP_MS,
  MAX_HISTORY_ASKS_PER_DAY,
  answerDayAsk,
  askForDay,
  dayAskPush,
  dayYesPush,
  ENDED_ASK_KEPT_MS,
  HISTORY_ANSWER_WITHIN_MS,
  askIsDone,
  forgetYesesNoLongerShared,
  pruneDayAsks,
  type DayAskRetentionStore,
  type DayChoice,
  type HistoryAskRecord,
  type HistoryAskStore,
} from '../../functions/src/apps/waybi/historyAsk.ts';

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
  opts: { never?: string[]; reaches?: string[]; start?: DayChoice } = {},
) {
  const asks = new Map<string, HistoryAskRecord>();
  const yes = new Map<string, DayChoice>();
  let start: DayChoice | null = opts.start ?? null;
  const store: HistoryAskStore = {
    circlesOf: async (uid) => circles[uid] ?? [],
    turnedOff: async (o, a) => (opts.never ?? []).includes(`${o}/${a}`),
    dayReaches: async (o, a) => (opts.reaches ?? []).includes(`${o}/${a}`),
    asksSince: async (o, since) =>
      [...asks.entries()].filter(
        ([k, r]) => k.startsWith(`${o}/`) && r.askedAt >= since,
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
  assert.deepEqual(await askForDay(db.store, 'maya', 'kai', NOW), { ok: true });
  assert.deepEqual(await askForDay(db.store, 'maya', 'kai', NOW + DAY), {
    ok: false,
    reason: 'tooSoon',
  });
  assert.deepEqual(
    await askForDay(db.store, 'maya', 'kai', NOW + HISTORY_ASK_GAP_MS),
    { ok: true },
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
    assert.deepEqual(r, { ok: true, day: '2026-12-25', tellAsker: true });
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
  assert.deepEqual(r, { ok: true, tellAsker: false });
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

// The rules: the asker reads only when they asked, never the answer, so a Not now can't be told from no answer, even
// by reading the database (owner, Dec 29). The emulator run (rtdbRules.py) checks the same reads live.
await check('the asker can read only when they asked, never the answer', () => {
  const rules = JSON.parse(readFileSync('database.rules.json', 'utf8'));
  const asks = rules.rules.waybi.historyAsks.$owner;
  assert.equal(asks['.read'], 'auth != null && auth.uid === $owner');
  assert.equal(
    asks.$asker['.read'],
    undefined,
    'the asker reads the whole ask',
  );
  assert.equal(
    asks.$asker.askedAt['.read'],
    'auth != null && auth.uid === $asker',
  );
  assert.deepEqual(Object.keys(asks.$asker), ['askedAt']);
  assert.equal(asks['.write'], undefined);
});

// The daily job and leaving a circle, against an in-memory database.
function retention(
  asks: Record<string, Record<string, unknown>>,
  yeses: Record<string, Record<string, DayChoice>>,
  circles: Record<string, string[]>,
  opts: { onRemove?: (owner: string, asker: string) => void } = {},
) {
  const store: DayAskRetentionStore = {
    askOwners: async () => Object.keys(asks),
    asksTo: async (o) => ({ ...(asks[o] ?? {}) }),
    removeAskIf: async (o, a, done) => {
      opts.onRemove?.(o, a);
      const now = asks[o]?.[a] ?? null;
      if (now === null || !done(now)) return false;
      delete asks[o][a];
      return true;
    },
    yesOwners: async () => Object.keys(yeses),
    yesesOf: async (o) => Object.keys(yeses[o] ?? {}),
    membersOf: async (cid) =>
      Object.keys(circles).filter((u) => circles[u].includes(cid)),
    shareACircle: async (a, b) =>
      (circles[a] ?? []).some((cid) => (circles[b] ?? []).includes(cid)),
    removeYeses: async (a, b) => {
      delete yeses[a]?.[b];
      delete yeses[b]?.[a];
    },
  };
  return store;
}

const yesOn = { day: '2026-12-01', at: NOW - 30 * DAY };

await check(
  'an ended ask goes within 30 days of ending, an open or recent one stays',
  async () => {
    const answeredLongAgo = {
      askedAt: NOW - 40 * DAY,
      answer: 'notNow',
      answeredAt: NOW - ENDED_ASK_KEPT_MS,
    };
    const answeredLately = {
      askedAt: NOW - 40 * DAY,
      answer: 'yes',
      answeredAt: NOW - ENDED_ASK_KEPT_MS + 1,
    };
    const unansweredLongAgo = {
      askedAt: NOW - HISTORY_ANSWER_WITHIN_MS - ENDED_ASK_KEPT_MS,
    };
    const open = { askedAt: NOW - DAY };
    assert.equal(askIsDone(answeredLongAgo, NOW), true);
    assert.equal(askIsDone(answeredLately, NOW), false);
    assert.equal(askIsDone(unansweredLongAgo, NOW), true);
    assert.equal(askIsDone(open, NOW), false);
    assert.equal(
      askIsDone({ junk: true }, NOW),
      true,
      'a record that is no ask goes',
    );
    // Never later than 30 days after it ended, with the job running daily.
    assert.ok(ENDED_ASK_KEPT_MS + DAY <= 30 * DAY);
    const asks = {
      kai: {
        maya: answeredLongAgo,
        sam: answeredLately,
        ana: unansweredLongAgo,
        bo: open,
      },
    };
    const r = await pruneDayAsks(retention(asks, {}, {}), NOW);
    assert.deepEqual(r, { asks: 2, yeses: 0, stopped: false });
    assert.deepEqual(Object.keys(asks.kai).sort(), ['bo', 'sam']);
  },
);

await check('a new ask written while the job runs is never lost', async () => {
  const asks: Record<string, Record<string, unknown>> = {
    kai: { maya: { askedAt: NOW - 60 * DAY } },
  };
  // Maya asks again between the job's read and its delete: the delete sees the new ask and leaves it.
  const store = retention(
    asks,
    {},
    {},
    {
      onRemove: (o, a) => {
        asks[o][a] = { askedAt: NOW };
      },
    },
  );
  const r = await pruneDayAsks(store, NOW);
  assert.equal(r.asks, 0);
  assert.deepEqual(asks.kai.maya, { askedAt: NOW });
});

await check(
  'the daily job removes a yes between people who share no circle now',
  async () => {
    const yeses = { kai: { maya: yesOn, sam: yesOn } };
    const r = await pruneDayAsks(
      retention({}, yeses, { kai: ['book'], maya: ['book'], sam: ['work'] }),
      NOW,
    );
    assert.deepEqual(r, { asks: 0, yeses: 1, stopped: false });
    assert.deepEqual(Object.keys(yeses.kai), ['maya']);
  },
);

await check('the daily job stops at its deadline and says so', async () => {
  const asks = { kai: { maya: { askedAt: 1 } }, lee: { maya: { askedAt: 1 } } };
  let t = 0;
  const r = await pruneDayAsks(retention(asks, {}, {}), NOW, {
    deadlineMs: 1,
    clock: () => t++,
  });
  assert.equal(r.stopped, true);
  assert.equal(r.asks, 1);
});

await check(
  'leaving the last shared circle removes the yes both ways; coming back means asking again',
  async () => {
    const yeses = { kai: { maya: yesOn, ana: yesOn }, maya: { kai: yesOn } };
    // Maya just left Book club; Ana is still in Family with Kai.
    const circles: Record<string, string[]> = {
      kai: ['book', 'family'],
      maya: [],
      ana: ['family', 'book'],
    };
    const cleared = await forgetYesesNoLongerShared(
      retention({}, yeses, circles),
      'maya',
      'book',
    );
    // Every pair that no longer shares a circle is cleared (Kai and Ana both), whether or not a yes was there.
    assert.equal(cleared, 2);
    assert.equal(yeses.kai.maya, undefined);
    assert.equal(yeses.maya.kai, undefined);
    assert.notEqual(yeses.kai.ana, undefined);
    // Back in Book club: no yes, so the day reaches Maya only once Kai says yes again.
    circles.maya = ['book'];
    const db = memory({ kai: ['book'], maya: ['book'] }, { start: yesOn });
    assert.deepEqual(await askForDay(db.store, 'maya', 'kai', NOW), {
      ok: true,
    });
  },
);

await check('a break keeps the yes: still in the circle together', async () => {
  const yeses = { kai: { maya: yesOn } };
  const cleared = await forgetYesesNoLongerShared(
    retention({}, yeses, { kai: ['book'], maya: ['book'] }),
    'kai',
    'book',
  );
  assert.equal(cleared, 0);
  assert.notEqual(yeses.kai.maya, undefined);
});

console.log(`waybi history ask checks passed (${passed})`);
