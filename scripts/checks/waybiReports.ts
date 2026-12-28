import assert from 'node:assert/strict';

import {
  answerReport,
  claimNews,
  claimOwnerNews,
  clearOldReports,
  copyToPerson,
  deleteReportsOf,
  MAX_MESSAGES,
  MAX_PICTURE_LENGTH,
  MAX_REPORTS_A_DAY,
  MAX_WORDS,
  PICTURE_KEPT_MS,
  picturePath,
  type ReportRefusalReason,
  ReportRefusal,
  type ReportStore,
  SEND_LEASE_MS,
  sendReport,
  WORDS_KEPT_MS,
} from '../../functions/src/apps/waybi/problemReports.ts';

// Waybi's problem reports on the server: keeping one, never keeping it twice, writing back, news that goes once, and
// everything leaving on time, against an in-memory database and picture store.

let passed = 0;
async function check(title: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

type Tree = Record<string, unknown>;

/** The database drops nulls and empty nodes when it stores a value, and refuses keys with these characters in them. */
function asStored(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const kept = Object.entries(value).flatMap(([key, child]) => {
    assert.doesNotMatch(
      key,
      /[.#$/[\]]/,
      `the database refuses the key ${key}`,
    );
    assert.notEqual(
      child,
      undefined,
      `the database refuses undefined (${key})`,
    );
    const stored = asStored(child);
    return stored === null ? [] : [[key, stored]];
  });
  return kept.length === 0 ? null : Object.fromEntries(kept);
}

/** The real query gives a limited number of reports at a time. */
const QUERY_CAP = 3;

/**
 * Every call yields first, so calls made at once interleave. As in the SDK, a transaction is tried on a guess of null
 * first, and an update at or under its path ends it with an error.
 */
function memoryStore() {
  const tree: Tree = {};
  const pictures = new Map<string, string>();
  const failing = new Set<string>();
  /** Whose sign-in a deletion took. */
  const signedOutForGood = new Set<string>();
  const running: { path: string; isEnded: boolean }[] = [];
  const hooks: { afterSave?: () => Promise<void> } = {};
  const parts = (path: string) => path.split('/').filter(Boolean);
  const get = (path: string): unknown =>
    asStored(
      parts(path).reduce<unknown>(
        (node, key) =>
          typeof node === 'object' && node !== null
            ? (node as Tree)[key]
            : undefined,
        tree,
      ) ?? null,
    );
  const set = (path: string, value: unknown) => {
    const keys = parts(path);
    const parent = keys.slice(0, -1).reduce<Tree>((node, key) => {
      if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
      return node[key] as Tree;
    }, tree);
    const stored = asStored(value);
    if (stored === null) delete parent[keys[keys.length - 1]];
    else parent[keys[keys.length - 1]] = structuredClone(stored);
  };
  const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
  const all = () =>
    Object.entries({
      ...((get('waybi/problemReports') ?? {}) as Record<string, Tree>),
      ...((get('waybi/personReports') ?? {}) as Record<string, Tree>),
    });
  const store: ReportStore = {
    read: async (path) => {
      await turn();
      return structuredClone(get(path));
    },
    update: async (values) => {
      await turn();
      if (failing.has('update')) throw new Error('database is down');
      Object.entries(values).forEach(([path, value]) => {
        running
          .filter((job) => `${path}/`.startsWith(`${job.path}/`))
          .forEach((job) => {
            job.isEnded = true;
          });
        set(path, value);
      });
    },
    transaction: async (path, change) => {
      await turn();
      const guess = change(null);
      if (guess === undefined) return false;
      const job = { path, isEnded: false };
      running.push(job);
      await turn();
      running.splice(running.indexOf(job), 1);
      if (job.isEnded) throw new Error('set');
      const current = get(path);
      const next = current === null ? guess : change(structuredClone(current));
      if (next === undefined) return false;
      set(path, next);
      return true;
    },
    savePicture: async (path, base64) => {
      await turn();
      if (failing.has('save')) throw new Error('storage is down');
      pictures.set(path, base64);
      await hooks.afterSave?.();
    },
    deletePicture: async (path) => {
      await turn();
      if (failing.has('delete')) throw new Error('storage is down');
      pictures.delete(path);
    },
    readPicture: async (path) => pictures.get(path) ?? null,
    reportsWhere: async (field, upTo) => {
      await turn();
      return all()
        .filter(
          ([, report]) =>
            typeof report[field] === 'number' &&
            (report[field] as number) <= upTo,
        )
        .slice(0, QUERY_CAP)
        .map(([number]) => number);
    },
    reportsOf: async (uid) => {
      await turn();
      return all()
        .filter(([, report]) => report.uid === uid)
        .map(([number]) => number);
    },
    hasSignIn: async (uid) => {
      await turn();
      return !signedOutForGood.has(uid);
    },
    reportsAbout: async (uid) => {
      await turn();
      return all()
        .filter(
          ([, report]) => (report.about as Tree | undefined)?.uid === uid,
        )
        .map(([number]) => number);
    },
  };
  return { store, get, set, pictures, failing, hooks, signedOutForGood };
}

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;
const PICTURE = '/9j/4AAQSkZJRgABAQ==';
const KEY = 'report-key-1';
const sam = (store: ReportStore, now = NOW) => ({
  store,
  uid: 'sam',
  name: 'Sam',
  now,
});
const words = (extra: Tree = {}) => ({
  key: KEY,
  words: 'The map opened zoomed out.',
  ...extra,
});

async function refused(
  reason: ReportRefusalReason,
  run: () => Promise<unknown>,
) {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ReportRefusal, String(error));
    assert.equal(error.reason, reason);
    return true;
  });
}

/** What the lane does when it answers or closes a report: written straight to the report by the server. */
const say = (
  db: ReturnType<typeof memoryStore>,
  status: string,
  text: string,
  at = NOW + 1000,
) => {
  db.set('waybi/problemReports/WB-1/messages/from-waybi-1', {
    from: 'waybi',
    at,
    text,
  });
  db.set('waybi/problemReports/WB-1/status', status);
};

await check(
  "a report is kept for the server, with a smaller copy in the person's own list",
  async () => {
    const db = memoryStore();
    assert.deepEqual(
      await sendReport(sam(db.store), words({ picture: PICTURE })),
      { number: 'WB-1', isRepeat: false },
    );
    const kept = db.get('waybi/problemReports/WB-1') as Tree;
    assert.equal(kept.uid, 'sam');
    assert.equal(kept.status, 'new');
    assert.equal(kept.hasPicture, true);
    assert.equal(kept.pictureDueAt, NOW + PICTURE_KEPT_MS);
    assert.equal(kept.deleteAt, NOW + WORDS_KEPT_MS);
    assert.equal(db.pictures.get(picturePath('WB-1')), PICTURE);
    assert.deepEqual(db.get('waybi/myReports/sam/WB-1'), {
      words: 'The map opened zoomed out.',
      sentAt: NOW,
      status: 'new',
      changedAt: NOW,
    });
  },
);

await check(
  'only the details on the list are kept, whatever a changed app sends',
  async () => {
    const db = memoryStore();
    await sendReport(
      sam(db.store),
      words({
        details: {
          appVersion: '0.1.7',
          platform: 'android',
          screen: '/circles/abc',
          phone: "Kai's iPhone",
          lat: 40.1,
          circle: 'Family',
          errorCode: 'Kai is at Home',
        },
        log: {
          counters: { 'kept.moving': 4, 'at 40.1 -75.2': 1 },
          countersSinceMs: NOW,
          battery: [{ atMs: NOW, levelPct: 80, isCharging: true, lat: 1 }],
          points: [{ lat: 1 }],
        },
        circle: 'Family',
      }),
    );
    const text = JSON.stringify(db.get('waybi/problemReports/WB-1'));
    assert.doesNotMatch(text, /lat\\?"|Family|Kai|circles|40\.1|points/);
    assert.match(text, /0\.1\.7/);
    const log = JSON.parse(
      (db.get('waybi/problemReports/WB-1') as { log: string }).log,
    );
    assert.deepEqual(log.counters, { 'kept.moving': 4 });
    assert.equal(log.battery[0].isCharging, true);
  },
);

await check(
  'sending again with the same key answers with the same number and keeps one',
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words());
    assert.deepEqual(await sendReport(sam(db.store, NOW + DAY), words()), {
      number: 'WB-1',
      isRepeat: true,
    });
    assert.deepEqual(Object.keys(db.get('waybi/problemReports') as Tree), [
      'WB-1',
    ]);
  },
);

await check(
  "five sends at once with one key keep one report, whatever each server's clock says",
  async () => {
    const db = memoryStore();
    const results = await Promise.allSettled(
      [0, -2, 3, -40, 5].map((ahead) =>
        sendReport(sam(db.store, NOW + ahead), words()),
      ),
    );
    assert.equal(
      results.filter(({ status }) => status === 'fulfilled').length,
      1,
    );
    assert.deepEqual(Object.keys(db.get('waybi/problemReports') as Tree), [
      'WB-1',
    ]);
  },
);

const stopAfterPicture = async () => {
  throw new Error('the server stopped');
};

await check(
  'a send that stops after its picture still loses that picture on time',
  async () => {
    const db = memoryStore();
    db.hooks.afterSave = stopAfterPicture;
    await assert.rejects(
      () => sendReport(sam(db.store), words({ picture: PICTURE })),
      /stopped/,
    );
    assert.equal(db.pictures.size, 1);
    await clearOldReports(db.store, NOW + PICTURE_KEPT_MS);
    assert.equal(db.pictures.size, 0);
    await clearOldReports(db.store, NOW + WORDS_KEPT_MS);
    assert.equal(db.get('waybi/problemReports'), null);
  },
);

await check(
  'a send that stops after its picture and is sent again without one keeps no picture',
  async () => {
    const db = memoryStore();
    db.hooks.afterSave = stopAfterPicture;
    await assert.rejects(
      () => sendReport(sam(db.store), words({ picture: PICTURE })),
      /stopped/,
    );
    await sendReport(sam(db.store, NOW + SEND_LEASE_MS), words());
    assert.equal(db.pictures.size, 0);
    assert.equal(
      (db.get('waybi/problemReports/WB-1') as Tree).words,
      'The map opened zoomed out.',
    );
  },
);

await check(
  'an account deleted while a report is on its way keeps nothing of it',
  async () => {
    const db = memoryStore();
    db.hooks.afterSave = async () => {
      db.set('waybi/deletions/sam', {
        requestedAt: 1,
        deleteAt: 2,
        startedAt: 3,
      });
      await deleteReportsOf(db.store, 'sam');
      ['myReports', 'reportSends', 'deletions'].forEach((node) =>
        db.set(`waybi/${node}/sam`, null),
      );
    };
    await refused('deleting', () =>
      sendReport(sam(db.store), words({ picture: PICTURE })),
    );
    assert.equal(db.pictures.size, 0);
    assert.doesNotMatch(JSON.stringify(db.get('waybi')), /sam|Sam|zoomed/);
  },
);

await check(
  'a send that stopped part way is finished later under the same number',
  async () => {
    const db = memoryStore();
    db.failing.add('save');
    await assert.rejects(
      () => sendReport(sam(db.store), words({ picture: PICTURE })),
      /storage/,
    );
    assert.equal(db.get('waybi/myReports'), null);
    db.failing.clear();
    await refused('still-sending', () =>
      sendReport(sam(db.store, NOW + 1000), words({ picture: PICTURE })),
    );
    const later = await sendReport(
      sam(db.store, NOW + SEND_LEASE_MS),
      words({ picture: PICTURE }),
    );
    assert.deepEqual(later, { number: 'WB-1', isRepeat: false });
  },
);

await check('people reporting at once each get their own number', async () => {
  const db = memoryStore();
  const sent = await Promise.all(
    ['a', 'b', 'c', 'd'].map((uid) =>
      sendReport({ store: db.store, uid, name: null, now: NOW }, words()),
    ),
  );
  assert.equal(new Set(sent.map(({ number }) => number)).size, 4);
});

await check(
  `a person's report past ${MAX_REPORTS_A_DAY} in a day waits for tomorrow, sent at once or not`,
  async () => {
    const db = memoryStore();
    const results = await Promise.allSettled(
      Array.from({ length: MAX_REPORTS_A_DAY + 10 }, (_, i) =>
        sendReport(sam(db.store), words({ key: `report-key-${i}` })),
      ),
    );
    assert.equal(
      results.filter(({ status }) => status === 'fulfilled').length,
      MAX_REPORTS_A_DAY,
    );
    await refused('too-many', () =>
      sendReport(sam(db.store), words({ key: 'one-more-key' })),
    );
    await sendReport(sam(db.store, NOW + DAY), words({ key: 'one-more-key' }));
  },
);

await check(
  "nothing to say, too much to say, and a picture that isn't one are refused before anything is kept",
  async () => {
    const db = memoryStore();
    await refused('bad-report', () =>
      sendReport(sam(db.store), words({ words: '   ' })),
    );
    await refused('too-long', () =>
      sendReport(sam(db.store), words({ words: 'x'.repeat(MAX_WORDS + 1) })),
    );
    await refused('bad-report', () =>
      sendReport(sam(db.store), words({ picture: '<svg onload=1>' })),
    );
    await refused('bad-report', () =>
      sendReport(
        sam(db.store),
        words({ picture: `/9j/${'A'.repeat(MAX_PICTURE_LENGTH)}` }),
      ),
    );
    await refused('bad-report', () =>
      sendReport(sam(db.store), words({ key: '../sam' })),
    );
    await refused('bad-report', () => sendReport(sam(db.store), null));
    assert.equal(db.get('waybi'), null);
  },
);

await check('an account being deleted keeps no new report', async () => {
  const db = memoryStore();
  db.set('waybi/deletions/sam', { requestedAt: 1, deleteAt: 2, startedAt: 3 });
  await refused('deleting', () => sendReport(sam(db.store), words()));
});

await check(
  'the person writes back, once, and the report is looked at again',
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words());
    say(db, 'question', 'Had you just switched circles?');
    const reply = {
      number: 'WB-1',
      key: 'answer-key-1',
      words: 'Yes, to Family.',
    };
    assert.deepEqual(await answerReport(sam(db.store, NOW + 5000), reply), {
      status: 'new',
    });
    await answerReport(sam(db.store, NOW + 9000), reply);
    const mine = db.get('waybi/myReports/sam/WB-1') as {
      messages: Tree;
      status: string;
    };
    assert.equal(mine.status, 'new');
    assert.equal(Object.keys(mine.messages).length, 2);
    const kept = db.get('waybi/problemReports/WB-1') as Tree;
    assert.equal(
      kept.deleteAt,
      NOW + WORDS_KEPT_MS,
      'writing back must not lose when the report goes',
    );
  },
);

await check(
  'a report being fixed stays so when the person adds something',
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words());
    db.set('waybi/problemReports/WB-1/status', 'fixing');
    assert.deepEqual(
      await answerReport(sam(db.store), {
        number: 'WB-1',
        key: 'answer-key-1',
        words: 'Also today.',
      }),
      { status: 'fixing' },
    );
  },
);

await check(
  "nobody writes under someone else's report, or learns that it exists",
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words());
    const kai = { store: db.store, uid: 'kai', now: NOW };
    await refused('not-yours', () =>
      answerReport(kai, { number: 'WB-1', key: 'answer-key-1', words: 'hi' }),
    );
    await refused('not-yours', () =>
      answerReport(kai, { number: 'WB-2', key: 'answer-key-1', words: 'hi' }),
    );
    await refused('not-yours', () =>
      answerReport(kai, {
        number: 'WB-1/uid',
        key: 'answer-key-1',
        words: 'hi',
      }),
    );
    assert.equal(db.get('waybi/myReports/kai'), null);
  },
);

await check(
  `a report takes at most ${MAX_MESSAGES} messages, sent at once or not`,
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words());
    const reply = (i: number) =>
      answerReport(sam(db.store), {
        number: 'WB-1',
        key: `answer-key-${i}`,
        words: 'hi',
      });
    await Promise.allSettled(
      Array.from({ length: MAX_MESSAGES + 20 }, (_, i) => reply(i)),
    );
    const { messages } = db.get('waybi/problemReports/WB-1') as {
      messages: Tree;
    };
    assert.equal(Object.keys(messages).length, MAX_MESSAGES);
    await refused('too-many', () => reply(900));
    assert.deepEqual(
      await reply(0),
      { status: 'new' },
      'one already there is not refused',
    );
  },
);

await check(
  'news goes once, for a question, a fix and an answer, and never quotes anything',
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words());
    assert.equal(
      await claimNews(db.store, 'WB-1'),
      null,
      'a new report is no news',
    );
    db.set('waybi/problemReports/WB-1/status', 'fixing');
    assert.equal(
      await claimNews(db.store, 'WB-1'),
      null,
      'being fixed is seen in the list, not notified',
    );
    say(db, 'question', 'Had you just switched circles?');
    const claims = await Promise.all(
      [1, 2, 3].map(() => claimNews(db.store, 'WB-1')),
    );
    const news = claims.filter((claim) => claim !== null);
    assert.equal(news.length, 1);
    assert.equal(news[0].uid, 'sam');
    assert.equal(news[0].path, '/reports/WB-1');
    assert.doesNotMatch(JSON.stringify(news[0]), /circles|zoomed/);
    say(db, 'question', 'And which one?', NOW + 2000);
    assert.ok(
      await claimNews(db.store, 'WB-1'),
      'a second question is news again',
    );
    db.set('waybi/problemReports/WB-1/fixedIn', '0.1.8');
    db.set('waybi/problemReports/WB-1/status', 'fixed');
    assert.match((await claimNews(db.store, 'WB-1'))!.title, /fixed/);
    assert.equal(await claimNews(db.store, 'WB-1'), null);
    await answerReport(sam(db.store, NOW + 9000), {
      number: 'WB-1',
      key: 'answer-key-1',
      words: 'Still there.',
    });
    assert.equal(await claimNews(db.store, 'WB-1'), null);
    db.set('waybi/problemReports/WB-1/status', 'fixed');
    assert.ok(
      await claimNews(db.store, 'WB-1'),
      'fixed again after the person wrote back is news again',
    );
    assert.equal(
      await claimNews(db.store, 'WB-7'),
      null,
      'a report that is gone is no news',
    );
    assert.equal(db.get('waybi/problemReports/WB-7'), null);
  },
);

await check(
  "the person's copy follows the report, and goes with it",
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words());
    say(db, 'same', 'We are keeping it this way.');
    await copyToPerson(db.store, 'WB-1', 'sam');
    assert.equal((db.get('waybi/myReports/sam/WB-1') as Tree).status, 'same');
    assert.equal(
      (db.get('waybi/myReports/sam/WB-1') as Tree).details,
      undefined,
    );
    db.set('waybi/problemReports/WB-1', null);
    await copyToPerson(db.store, 'WB-1', 'sam');
    assert.equal(db.get('waybi/myReports/sam/WB-1'), null);
  },
);

await check(
  'a picture goes at 30 days and the rest at a year, and no sooner',
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words({ picture: PICTURE }));
    assert.deepEqual(
      await clearOldReports(db.store, NOW + PICTURE_KEPT_MS - 1),
      { reports: 0, pictures: 0, failed: 0 },
    );
    assert.equal(db.pictures.size, 1);
    assert.deepEqual(await clearOldReports(db.store, NOW + PICTURE_KEPT_MS), {
      reports: 0,
      pictures: 1,
      failed: 0,
    });
    assert.equal(db.pictures.size, 0);
    assert.equal(
      (db.get('waybi/problemReports/WB-1') as Tree).hasPicture,
      false,
    );
    assert.deepEqual(
      await clearOldReports(db.store, NOW + PICTURE_KEPT_MS + DAY),
      { reports: 0, pictures: 0, failed: 0 },
    );
    assert.deepEqual(await clearOldReports(db.store, NOW + WORDS_KEPT_MS), {
      reports: 1,
      pictures: 0,
      failed: 0,
    });
    assert.equal(db.get('waybi/problemReports'), null);
    assert.equal(db.get('waybi/myReports/sam/WB-1'), null);
  },
);

await check(
  'a picture that could not be removed is tried again the next day',
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words({ picture: PICTURE }));
    db.failing.add('delete');
    assert.ok(
      (await clearOldReports(db.store, NOW + WORDS_KEPT_MS)).failed > 0,
    );
    assert.ok(
      db.get('waybi/problemReports/WB-1'),
      'the report stays while its picture does, so the next run finds both',
    );
    db.failing.clear();
    assert.equal(
      (await clearOldReports(db.store, NOW + WORDS_KEPT_MS + DAY)).reports,
      1,
    );
    assert.equal(db.pictures.size, 0);
  },
);

await check(
  'more old reports than one query gives all go the same day',
  async () => {
    const db = memoryStore();
    await Promise.all(
      Array.from({ length: QUERY_CAP * 3 }, (_, i) =>
        sendReport(
          { store: db.store, uid: `person-${i}`, name: null, now: NOW },
          words({ picture: PICTURE }),
        ),
      ),
    );
    assert.equal(
      (await clearOldReports(db.store, NOW + PICTURE_KEPT_MS)).pictures,
      QUERY_CAP * 3,
    );
    assert.equal(
      (await clearOldReports(db.store, NOW + WORDS_KEPT_MS)).reports,
      QUERY_CAP * 3,
    );
  },
);

await check(
  "deleting an account takes every report and picture of theirs, and nobody else's",
  async () => {
    const db = memoryStore();
    await sendReport(sam(db.store), words({ picture: PICTURE }));
    await sendReport(sam(db.store), words({ key: 'report-key-2' }));
    await sendReport(
      { store: db.store, uid: 'kai', name: 'Kai', now: NOW },
      words({ picture: PICTURE }),
    );
    db.failing.add('delete');
    await assert.rejects(() => deleteReportsOf(db.store, 'sam'));
    db.failing.clear();
    await deleteReportsOf(db.store, 'sam');
    assert.deepEqual(Object.keys(db.get('waybi/problemReports') as Tree), [
      'WB-3',
    ]);
    assert.deepEqual([...db.pictures.keys()], [picturePath('WB-3')]);
    assert.doesNotMatch(
      JSON.stringify(db.get('waybi/problemReports')),
      /sam|Sam/,
    );
  },
);

/** Sam and Alex in one circle, with Kai's circle beside it that Alex isn't in. */
function withAlex() {
  const db = memoryStore();
  const member = (name: string) => ({ joinedAt: 1, level: 'live', name });
  db.set('waybi/userCircles/sam', { family: true, friends: true });
  db.set('waybi/circles/family/members', {
    sam: member('Sam'),
    alex: member('Alex'),
  });
  db.set('waybi/circles/friends/members', {
    sam: member('Sam'),
    kai: member('Kai'),
  });
  db.set('waybi/circlePhotos/family/alex', { jpeg: PICTURE, updatedAt: 1 });
  return db;
}
const aboutAlex = (extra: Tree = {}) => ({
  key: KEY,
  about: { uid: 'alex', name: 'Someone else', reason: 'scared' },
  ...extra,
});

await check(
  'a report about a person needs no words, and holds their name and picture as the server sees them',
  async () => {
    const db = withAlex();
    await sendReport(
      sam(db.store),
      aboutAlex({
        picture: '/9j/ANOTHER',
        details: { appVersion: '0.1.8', screen: 'Map' },
        log: { counters: { 'kept.moving': 4 } },
        lat: 40.1,
      }),
    );
    const kept = db.get('waybi/personReports/WP-1') as Tree;
    assert.deepEqual(kept.about, {
      uid: 'alex',
      name: 'Alex',
      reason: 'scared',
    });
    assert.equal(db.pictures.get(picturePath('WP-1')), PICTURE);
    assert.equal(kept.pictureDueAt, NOW + PICTURE_KEPT_MS);
    assert.equal(kept.deleteAt, NOW + WORDS_KEPT_MS);
    assert.deepEqual(
      [kept.words, kept.details, kept.log],
      ['', undefined, undefined],
      'nothing about the phone',
    );
    assert.doesNotMatch(JSON.stringify(kept), /family|Kai|40\.1|Someone/);
  },
);

await check(
  'the two kinds are kept apart, each with its own numbers, and one key never makes both',
  async () => {
    const db = withAlex();
    const numbers = [
      await sendReport(sam(db.store), words({ key: 'another-key' })),
      await sendReport(sam(db.store), aboutAlex()),
      await sendReport(sam(db.store), aboutAlex({ key: 'a-third-key' })),
    ].map(({ number }) => number);
    assert.deepEqual(numbers, ['WB-1', 'WP-1', 'WP-2']);
    assert.deepEqual(Object.keys(db.get('waybi/problemReports') as Tree), [
      'WB-1',
    ]);
    assert.deepEqual(Object.keys(db.get('waybi/personReports') as Tree), [
      'WP-1',
      'WP-2',
    ]);
    assert.match(picturePath('WP-1'), /personReports/);
    db.set('waybi/reportSends/sam/sent/half-a-send', {
      at: NOW - SEND_LEASE_MS - 1,
      number: 'WB-7',
    });
    await refused('bad-report', () =>
      sendReport(sam(db.store), aboutAlex({ key: 'half-a-send' })),
    );
  },
);

await check(
  "the person's own copy says what was wrong and never who",
  async () => {
    const db = withAlex();
    await sendReport(sam(db.store), aboutAlex({ words: 'All day long.' }));
    assert.deepEqual(db.get('waybi/myReports/sam/WP-1'), {
      words: 'All day long.',
      reason: 'scared',
      sentAt: NOW,
      status: 'new',
      changedAt: NOW,
    });
    await answerReport(sam(db.store, NOW + 5), {
      number: 'WP-1',
      key: 'answer-key-1',
      words: 'Again today.',
    });
    assert.doesNotMatch(
      JSON.stringify(db.get('waybi/myReports')),
      /Alex|alex/,
    );
  },
);

await check(
  'someone who left the circle can still be reported, by the name the app knew',
  async () => {
    const db = withAlex();
    db.set('waybi/circles/family/members/alex', null);
    db.set('waybi/devices/alex', { phone: { token: 't' } });
    await sendReport(
      sam(db.store),
      aboutAlex({ about: { uid: 'alex', name: 'Alex', reason: 'other' } }),
    );
    const kept = db.get('waybi/personReports/WP-1') as Tree;
    assert.equal((kept.about as Tree).name, 'Alex');
    assert.equal(kept.hasPicture, false);
    assert.equal(db.pictures.size, 0);
  },
);

await check(
  'a report about nobody, oneself or for no known reason is refused',
  async () => {
    const db = withAlex();
    const before = JSON.stringify(db.get('waybi'));
    for (const about of [
      {},
      'alex',
      { uid: 'sam', reason: 'other' },
      { uid: 'a/b', reason: 'other' },
      { uid: 'alex', reason: 'toString' },
      { uid: 'alex' },
    ])
      await refused('bad-report', () =>
        sendReport(sam(db.store), aboutAlex({ about })),
      );
    assert.equal(JSON.stringify(db.get('waybi')), before);
  },
);

await check(
  "every report about a person goes with that person's account, and none is kept after",
  async () => {
    const db = withAlex();
    await sendReport(sam(db.store), aboutAlex());
    await sendReport(sam(db.store), words({ key: 'another-key' }));
    await deleteReportsOf(db.store, 'alex');
    assert.equal(db.get('waybi/personReports'), null);
    assert.deepEqual(Object.keys(db.get('waybi/problemReports') as Tree), [
      'WB-1',
    ]);
    assert.deepEqual(Object.keys(db.get('waybi/myReports/sam') as Tree), [
      'WB-1',
    ]);
    assert.equal(db.pictures.size, 0);
    db.set('waybi/deletions/alex', {
      requestedAt: 1,
      deleteAt: 2,
      startedAt: 3,
    });
    await refused('person-gone', () =>
      sendReport(sam(db.store), aboutAlex({ key: 'a-third-key' })),
    );
  },
);

await check(
  'a report that waited on the phone until the deletion was over is refused, or kept with no name where the sign-in stays',
  async () => {
    const db = withAlex();
    db.set('waybi/circles/family/members/alex', null);
    db.set('waybi/circlePhotos/family/alex', null);
    const waited = aboutAlex({
      about: { uid: 'alex', name: 'Alex', reason: 'scared' },
    });
    db.signedOutForGood.add('alex');
    await refused('person-gone', () => sendReport(sam(db.store), waited));
    assert.equal(db.get('waybi/personReports'), null);
    db.signedOutForGood.clear();
    await sendReport(sam(db.store), waited);
    assert.doesNotMatch(JSON.stringify(db.get('waybi')), /Alex/);
  },
);

await check(
  'an account deleted while a report about it is on its way leaves nothing of it',
  async () => {
    const db = withAlex();
    db.hooks.afterSave = async () => {
      db.set('waybi/deletions/alex', {
        requestedAt: 1,
        deleteAt: 2,
        startedAt: 3,
      });
      await deleteReportsOf(db.store, 'alex');
    };
    await refused('person-gone', () => sendReport(sam(db.store), aboutAlex()));
    assert.equal(db.pictures.size, 0);
    assert.equal(db.get('waybi/personReports'), null);
    assert.equal(db.get('waybi/myReports'), null);
  },
);

await check(
  'the owner is told of a report about a person once, and not of a problem',
  async () => {
    const db = withAlex();
    await sendReport(sam(db.store), aboutAlex());
    await sendReport(sam(db.store), words({ key: 'another-key' }));
    const told = await Promise.all(
      ['WP-1', 'WP-1', 'WB-1', 'WP-9'].map((number) =>
        claimOwnerNews(db.store, number),
      ),
    );
    assert.deepEqual(told.filter(Boolean).length, 1);
    assert.equal(await claimOwnerNews(db.store, 'WB-1'), false);
    assert.equal(
      (db.get('waybi/personReports/WP-1') as Tree).deleteAt,
      NOW + WORDS_KEPT_MS,
    );
  },
);

console.log(`Waybi problem reports: ${passed} checks passed.`);
