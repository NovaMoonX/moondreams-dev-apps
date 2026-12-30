import assert from 'node:assert/strict';

import {
  INVITE_LIFETIME_MS,
  INVITE_USES,
  InviteRefusal,
  issueInvite,
  lookUpInvite,
  MAX_MISSES_PER_HOUR,
  normalizeCode,
  redeemInvite,
  type InviteStore,
  type RefusalReason,
  nameForOthers,
} from '../../functions/src/apps/waybi/invites.ts';
import { removeFromCircle } from '../../functions/src/apps/waybi/removeMember.ts';

// Waybi's circle invites: issuing a code, looking it up and joining with it, against an in-memory database.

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

/**
 * Plain objects behind the store. Every call yields first, so calls made at once interleave as they do on the server;
 * a transaction is first tried on a cold-cache guess of null and gives up if that guess aborts, as the SDK does, then
 * runs on the stored value in one step. `reads` lists every path read, for counting what reached the codes.
 */
function memoryStore(tree: Record<string, unknown> = {}) {
  const parts = (path: string) => path.split('/').filter(Boolean);
  const get = (path: string): unknown =>
    parts(path).reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[key]
          : undefined,
      tree,
    ) ?? null;
  const set = (path: string, value: unknown) => {
    const keys = parts(path);
    const parent = keys
      .slice(0, -1)
      .reduce<Record<string, unknown>>((node, key) => {
        if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
        return node[key] as Record<string, unknown>;
      }, tree);
    const last = keys[keys.length - 1];
    if (value === null) delete parent[last];
    else parent[last] = structuredClone(value);
  };
  const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
  const reads: string[] = [];
  const updates: string[][] = [];
  const store: InviteStore = {
    read: async (path) => {
      await turn();
      reads.push(path);
      return structuredClone(get(path));
    },
    write: async (path, value) => {
      await turn();
      set(path, value);
    },
    transaction: async (path, update) => {
      await turn();
      const guess = update(null);
      if (guess === undefined) return false;
      const current = get(path);
      const next = current === null ? guess : update(structuredClone(current));
      if (next === undefined) return false;
      set(path, next);
      return true;
    },
    update: async (values) => {
      await turn();
      updates.push(Object.keys(values));
      Object.entries(values).forEach(([path, value]) => set(path, value));
    },
  };
  return { store, get, set, reads, updates };
}

const NOW = 1_800_000_000_000;
const CID = 'circle-family-1';
const member = (level = 'live', extra: Record<string, unknown> = {}) => ({
  joinedAt: 1,
  level,
  ...extra,
});

function seeded() {
  return memoryStore({
    waybi: {
      circles: {
        [CID]: {
          meta: { name: 'Family', createdBy: 'mom', createdAt: 1 },
          members: { mom: member('live', { name: 'Mom' }), dad: member() },
        },
      },
    },
  });
}

const codes = (...list: string[]) => {
  const queue = [...list];
  return () => queue.shift() ?? 'ZZZZZZ';
};

async function refused(reason: RefusalReason, run: () => Promise<unknown>) {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof InviteRefusal, String(error));
    assert.equal(error.reason, reason);
    return true;
  });
}

await check('a typed code ignores case, spaces and the dash', async () => {
  assert.equal(normalizeCode('k7q-4md'), 'K7Q4MD');
  assert.equal(normalizeCode(' K7Q 4MD '), 'K7Q4MD');
  assert.equal(normalizeCode('K7Q4M0'), null); // 0 is never in a code
  assert.equal(normalizeCode('K7Q4M'), null);
  assert.equal(normalizeCode(42), null);
});

await check(
  'a member gets a code; asking again gives the same one',
  async () => {
    const db = seeded();
    const first = await issueInvite(
      { store: db.store, uid: 'mom', now: NOW, name: 'Mom' },
      CID,
      codes('K7Q4MD'),
    );
    assert.deepEqual(first, {
      code: 'K7Q4MD',
      expiresAt: NOW + INVITE_LIFETIME_MS,
    });
    const again = await issueInvite(
      { store: db.store, uid: 'dad', now: NOW + 1000, name: 'Dad' },
      CID,
      codes('AAAAAA'),
    );
    assert.equal(again.code, 'K7Q4MD');
    assert.equal(
      (db.get('waybi/invites/K7Q4MD') as { inviterName: string }).inviterName,
      'Mom',
    );
  },
);

await check(
  'a code taken by another circle is skipped for a free one',
  async () => {
    const db = seeded();
    db.set('waybi/invites/TAKEN2', { cid: 'other', usesLeft: 1 });
    const { code } = await issueInvite(
      { store: db.store, uid: 'mom', now: NOW, name: null },
      CID,
      codes('TAKEN2', 'FREE23'),
    );
    assert.equal(code, 'FREE23');
    assert.equal(
      (db.get('waybi/invites/TAKEN2') as { cid: string }).cid,
      'other',
    );
  },
);

await check(
  'a code near its end is replaced, and the old one stops working',
  async () => {
    const db = seeded();
    const ctx = { store: db.store, uid: 'mom', now: NOW, name: null };
    await issueInvite(ctx, CID, codes('PREV22'));
    const later = { ...ctx, now: NOW + INVITE_LIFETIME_MS - 1000 };
    const { code } = await issueInvite(later, CID, codes('NEWW22'));
    assert.equal(code, 'NEWW22');
    assert.equal(db.get('waybi/invites/PREV22'), null);
  },
);

await check("only a member can get a circle's code", async () => {
  const db = seeded();
  await refused('not-a-member', () =>
    issueInvite(
      { store: db.store, uid: 'stranger', now: NOW, name: null },
      CID,
      codes('K7Q4MD'),
    ),
  );
  await refused('gone', () =>
    issueInvite(
      { store: db.store, uid: 'mom', now: NOW, name: null },
      '../x',
      codes('K7Q4MD'),
    ),
  );
});

await check(
  'a look-up names the circle, who invited and how many are in it, and joins nobody',
  async () => {
    const db = seeded();
    await issueInvite(
      { store: db.store, uid: 'mom', now: NOW, name: null },
      CID,
      codes('K7Q4MD'),
    );
    const { look } = await lookUpInvite(
      { store: db.store, uid: 'kid', now: NOW, name: null },
      'k7q-4md',
    );
    assert.deepEqual(look, {
      cid: CID,
      name: 'Family',
      inviterName: 'Mom',
      memberCount: 2,
      alreadyIn: false,
    });
    assert.equal(db.get(`waybi/circles/${CID}/members/kid`), null);
  },
);

await check(
  'joining adds the person at Arrive & leave, with their name, and uses the code once',
  async () => {
    const db = seeded();
    await issueInvite(
      { store: db.store, uid: 'mom', now: NOW, name: null },
      CID,
      codes('K7Q4MD'),
    );
    const look = await redeemInvite(
      { store: db.store, uid: 'kid', now: NOW, name: 'Kit' },
      'K7Q4MD',
    );
    assert.equal(look.memberCount, 3);
    assert.deepEqual(db.get(`waybi/circles/${CID}/members/kid`), {
      joinedAt: NOW,
      level: 'places',
      name: 'Kit',
    });
    assert.equal(db.get(`waybi/userCircles/kid/${CID}`), true);
    // The record and the list entry land in one update, never one without the other.
    assert.deepEqual(db.updates, [
      [`waybi/circles/${CID}/members/kid`, `waybi/userCircles/kid/${CID}`],
    ]);
    assert.equal(
      (db.get('waybi/invites/K7Q4MD') as { usesLeft: number }).usesLeft,
      INVITE_USES - 1,
    );
  },
);

await check(
  'joining again changes nothing and uses no more of the code',
  async () => {
    const db = seeded();
    await issueInvite(
      { store: db.store, uid: 'mom', now: NOW, name: null },
      CID,
      codes('K7Q4MD'),
    );
    const ctx = { store: db.store, uid: 'kid', now: NOW, name: null };
    await redeemInvite(ctx, 'K7Q4MD');
    const second = await redeemInvite(ctx, 'K7Q4MD');
    assert.equal(second.alreadyIn, true);
    assert.equal(
      (db.get('waybi/invites/K7Q4MD') as { usesLeft: number }).usesLeft,
      INVITE_USES - 1,
    );
  },
);

await check(
  'an ended, used-up or orphaned code is refused with its reason',
  async () => {
    const db = seeded();
    const base = {
      cid: CID,
      createdBy: 'mom',
      inviterName: null,
      createdAt: NOW,
    };
    db.set('waybi/invites/ENDED2', {
      ...base,
      expiresAt: NOW - 1,
      usesLeft: 5,
    });
    db.set('waybi/invites/USEDUP', {
      ...base,
      expiresAt: NOW + 1000,
      usesLeft: 0,
    });
    db.set('waybi/invites/GXNE22', {
      ...base,
      cid: 'removed-circle',
      expiresAt: NOW + 1000,
      usesLeft: 5,
    });
    const ctx = { store: db.store, uid: 'kid', now: NOW, name: null };
    await refused('expired', () => redeemInvite(ctx, 'ENDED2'));
    await refused('used-up', () => redeemInvite(ctx, 'USEDUP'));
    await refused('gone', () => redeemInvite(ctx, 'GXNE22'));
    await refused('bad-code', () => redeemInvite(ctx, 'nope'));
    assert.equal(db.get(`waybi/circles/${CID}/members/kid`), null);
  },
);

await check('the last use goes to one person only', async () => {
  const db = seeded();
  db.set('waybi/invites/FYNAX2', {
    cid: CID,
    createdBy: 'mom',
    inviterName: null,
    createdAt: NOW,
    expiresAt: NOW + 1000,
    usesLeft: 1,
  });
  await redeemInvite(
    { store: db.store, uid: 'a', now: NOW, name: null },
    'FYNAX2',
  );
  await refused('used-up', () =>
    redeemInvite({ store: db.store, uid: 'b', now: NOW, name: null }, 'FYNAX2'),
  );
  assert.equal(db.get(`waybi/circles/${CID}/members/b`), null);
});

await check(
  'guessing codes stops after ten misses in an hour, and starts again after',
  async () => {
    const db = seeded();
    const ctx = { store: db.store, uid: 'guesser', now: NOW, name: null };
    for (let miss = 0; miss < MAX_MISSES_PER_HOUR; miss += 1)
      await refused('unknown', () => lookUpInvite(ctx, 'ABCDEF'));
    await refused('too-many-tries', () => lookUpInvite(ctx, 'ABCDEF'));
    await refused('unknown', () =>
      lookUpInvite({ ...ctx, now: NOW + 60 * 60 * 1000 }, 'ABCDEF'),
    );
  },
);

await check(
  'a full circle and a person in too many circles are refused before the code is used',
  async () => {
    const db = seeded();
    await issueInvite(
      { store: db.store, uid: 'mom', now: NOW, name: null },
      CID,
      codes('K7Q4MD'),
    );
    db.set(
      'waybi/userCircles/busy',
      Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`c${i}`, true])),
    );
    await refused('too-many-circles', () =>
      redeemInvite(
        { store: db.store, uid: 'busy', now: NOW, name: null },
        'K7Q4MD',
      ),
    );
    db.set(
      `waybi/circles/${CID}/members`,
      Object.fromEntries(
        Array.from({ length: 50 }, (_, i) => [`m${i}`, member()]),
      ),
    );
    await refused('circle-full', () =>
      redeemInvite(
        { store: db.store, uid: 'kid', now: NOW, name: null },
        'K7Q4MD',
      ),
    );
    assert.equal(
      (db.get('waybi/invites/K7Q4MD') as { usesLeft: number }).usesLeft,
      INVITE_USES,
    );
  },
);

await check(
  'a right code takes no try, so looking one up and joining never adds up to the limit',
  async () => {
    const db = seeded();
    await issueInvite(
      { store: db.store, uid: 'mom', now: NOW, name: null },
      CID,
      codes('K7Q4MD'),
    );
    const ctx = { store: db.store, uid: 'kid', now: NOW, name: null };
    for (let miss = 0; miss < MAX_MISSES_PER_HOUR - 1; miss += 1)
      await refused('unknown', () => lookUpInvite(ctx, 'ABCDEF'));
    await lookUpInvite(ctx, 'K7Q4MD');
    await lookUpInvite(ctx, 'K7Q4MD');
    await redeemInvite(ctx, 'K7Q4MD');
    assert.equal(
      (db.get('waybi/inviteMisses/kid') as { count: number }).count,
      MAX_MISSES_PER_HOUR - 1,
    );
  },
);

await check(
  `thirty guesses sent at once: at most ${MAX_MISSES_PER_HOUR} reach the codes`,
  async () => {
    const db = seeded();
    const ctx = { store: db.store, uid: 'guesser', now: NOW, name: null };
    const guesses = Array.from(
      { length: 30 },
      (_, i) =>
        `ABC${'DEFGHJKMNPQRSTUVWXYZ23456789'[i % 28]}${i < 28 ? 'X' : 'Y'}Z`,
    );
    const outcomes = await Promise.allSettled(
      guesses.map((guess) => lookUpInvite(ctx, guess)),
    );
    const reached = db.reads.filter((path) =>
      path.startsWith('waybi/invites/'),
    );
    assert.ok(
      reached.length <= MAX_MISSES_PER_HOUR,
      `${reached.length} guesses reached the codes`,
    );
    const reasons = outcomes.map((outcome) =>
      outcome.status === 'rejected' && outcome.reason instanceof InviteRefusal
        ? outcome.reason.reason
        : 'other',
    );
    assert.equal(
      reasons.filter((r) => r === 'unknown').length,
      MAX_MISSES_PER_HOUR,
    );
    assert.equal(
      reasons.filter((r) => r === 'too-many-tries').length,
      30 - MAX_MISSES_PER_HOUR,
    );
  },
);

await check(
  'two members asking at once share one code, and no spare code is left behind',
  async () => {
    const db = seeded();
    const [mom, dad] = await Promise.all([
      issueInvite(
        { store: db.store, uid: 'mom', now: NOW, name: null },
        CID,
        codes('MOMM22'),
      ),
      issueInvite(
        { store: db.store, uid: 'dad', now: NOW, name: null },
        CID,
        codes('DADD22'),
      ),
    ]);
    assert.equal(mom.code, dad.code);
    assert.deepEqual(Object.keys(db.get('waybi/invites') as object), [
      mom.code,
    ]);
    assert.equal(
      (db.get(`waybi/circleInvites/${CID}`) as { code: string }).code,
      mom.code,
    );
  },
);

await check(
  'a circle removed while its code is made keeps no code',
  async () => {
    const db = seeded();
    const ctx = { store: db.store, uid: 'mom', now: NOW, name: null };
    const issuing = issueInvite(ctx, CID, () => {
      db.set(`waybi/circles/${CID}`, null);
      return 'K7Q4MD';
    });
    await refused('gone', () => issuing);
    assert.equal(db.get('waybi/invites/K7Q4MD'), null);
    assert.equal(db.get(`waybi/circleInvites/${CID}`), null);
  },
);

await check(
  'someone taken out of the circle while their code is made gets no code',
  async () => {
    const db = seeded();
    const ctx = { store: db.store, uid: 'mom', now: NOW, name: null };
    const issuing = issueInvite(ctx, CID, () => {
      db.set(`waybi/circles/${CID}/members/mom`, null);
      return 'K7Q4MD';
    });
    await refused('not-a-member', () => issuing);
    assert.equal(db.get('waybi/invites/K7Q4MD'), null);
    assert.equal(db.get(`waybi/circleInvites/${CID}`), null);
  },
);

await check(
  'whenever a removal lands beside their ask for a code, no code of theirs works after it',
  async () => {
    const outcomes = new Set<string>();
    for (let wait = 0; wait <= 24; wait += 1) {
      const db = seeded();
      db.set(`waybi/circles/${CID}/meta/createdBy`, 'maker');
      db.set(`waybi/circles/${CID}/members/maker`, member());
      const removing = (async () => {
        for (let i = 0; i < wait; i += 1)
          await new Promise<void>((resolve) => setImmediate(resolve));
        return removeFromCircle(db.store, {
          caller: 'maker',
          cid: CID,
          uid: 'mom',
        });
      })();
      const asked = await issueInvite(
        { store: db.store, uid: 'mom', now: NOW, name: null },
        CID,
        codes('K7Q4MD'),
      ).then(
        () => 'given',
        (error: unknown) => (error as InviteRefusal).reason,
      );
      assert.deepEqual(await removing, { ok: true });
      outcomes.add(asked);
      const when = `after ${wait} turns (${asked})`;
      assert.equal(db.get('waybi/invites/K7Q4MD'), null, when);
      assert.equal(db.get(`waybi/circleInvites/${CID}`), null, when);
    }
    // Both orders were met: a code given and then ended by the removal, and an ask turned away.
    assert.deepEqual([...outcomes].sort(), ['given', 'not-a-member']);
  },
);

assert.equal(nameForOthers('Sam Rivera'), 'Sam Rivera');
assert.equal(nameForOthers('Sam Waybiblockedtestword'), null);
assert.equal(nameForOthers('sam@example.com'), null);

console.log(`waybi invite checks passed (${passed})`);
