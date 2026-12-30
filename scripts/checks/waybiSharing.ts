import assert from 'node:assert/strict';

import {
  mendCircleViews,
  shownTo,
} from '../../functions/src/apps/waybi/circleViews.ts';
import {
  bestCircleGrant,
  isSameGrant,
  readAccessGrant,
  readMemberRecord,
  type MemberRecord,
} from '../../functions/src/apps/waybi/sharingGrants.ts';
import {
  MAX_CIRCLES_PER_PERSON,
  MAX_MEMBERS_PER_CIRCLE,
  SharingNotSettled,
  syncBlock,
  syncDirectShare,
  syncMember,
  type SharingLog,
  type SharingStore,
} from '../../functions/src/apps/waybi/sharingSync.ts';

// Waybi's sharing grants: the pure best-grant choice, and the trigger's sync run against an in-memory database.

let passed = 0;
async function check(title: string, run: () => void | Promise<void>) {
  try {
    await run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

type SharedCircleArg = Parameters<typeof bestCircleGrant>[0][number];

const member = (
  level: MemberRecord['level'],
  breakUntil: number | null = null,
  goLiveUntil: number | null = null,
): MemberRecord => ({ joinedAt: 1, level, breakUntil, goLiveUntil });

/** A tree of plain objects behind the store's two calls; `onWrite` lets a check change data mid-run. */
function memoryStore(
  tree: Record<string, unknown> = {},
  onWrite?: (path: string) => void,
) {
  const parts = (path: string) => path.split('/').filter(Boolean);
  const get = (path: string) =>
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
    // An emptied parent disappears, as it does in the Realtime Database.
    const above = keys.slice(0, -1).join('/');
    const node = get(above);
    if (
      above !== '' &&
      typeof node === 'object' &&
      node !== null &&
      Object.keys(node).length === 0
    )
      set(above, null);
  };
  const writes: string[] = [];
  const reads: string[] = [];
  const store: SharingStore = {
    read: async (path) => {
      reads.push(path);
      return structuredClone(get(path));
    },
    write: async (path, value) => {
      writes.push(path);
      set(path, value);
      onWrite?.(path);
    },
    // Runs at once against the real value, as the server's last attempt does; a cold-cache first try needs no model.
    transaction: async (path, update) => {
      const current = get(path);
      const next = update(structuredClone(current));
      if (next === undefined) return false;
      if (!(next === null && current === null)) {
        writes.push(path);
        set(path, next);
      }
      return true;
    },
  };
  return { store, get, set, writes, reads };
}

/** A log that keeps what it was told, to check a warning was given with ids and counts only. */
function memoryLog() {
  const warnings: { event: string; fields: Record<string, string | number> }[] =
    [];
  const log: SharingLog = {
    warn: (event, fields) => warnings.push({ event, fields }),
  };
  return { log, warnings };
}

const circle = (members: Record<string, MemberRecord>) => ({
  meta: { name: 'Home', createdBy: 'o', createdAt: 1 },
  members,
});

const seed = (circles: Record<string, Record<string, MemberRecord>>) => {
  const userCircles: Record<string, Record<string, true>> = {};
  Object.entries(circles).forEach(([cid, members]) =>
    Object.keys(members).forEach((uid) => {
      userCircles[uid] = { ...userCircles[uid], [cid]: true };
    }),
  );
  return {
    waybi: {
      circles: Object.fromEntries(
        Object.entries(circles).map(([cid, members]) => [cid, circle(members)]),
      ),
      userCircles,
    },
  };
};

await check('On the map in one circle grants the spot and places', () => {
  assert.deepEqual(bestCircleGrant([{ cid: 'c1', owner: member('live') }]), {
    spot: { via: 'c1', from: 0 },
    places: { via: 'c1', from: 0 },
  });
});

await check('Live in one circle grants Live, the spot and places', () => {
  assert.deepEqual(bestCircleGrant([{ cid: 'c1', owner: member('stream') }]), {
    stream: { via: 'c1', from: 0 },
    spot: { via: 'c1', from: 0 },
    places: { via: 'c1', from: 0 },
  });
});

await check(
  'Live comes only from a circle on Live, the spot from either',
  () => {
    assert.deepEqual(
      bestCircleGrant([
        { cid: 'a', owner: member('stream', 5_000) },
        { cid: 'b', owner: member('live') },
      ]),
      {
        stream: { via: 'a', from: 5_000 },
        spot: { via: 'b', from: 0 },
        places: { via: 'b', from: 0 },
      },
    );
  },
);

await check('A change only to Live is a different grant', () => {
  const onTheMap = bestCircleGrant([{ cid: 'c1', owner: member('live') }]);
  const live = bestCircleGrant([{ cid: 'c1', owner: member('stream') }]);
  assert.ok(!isSameGrant(onTheMap, live));
  assert.deepEqual(readAccessGrant(live), live);
});

await check('Go Live points apart from Live, on any level but Nothing', () => {
  const now = 1_000_000;
  const grant = (owner: MemberRecord) =>
    bestCircleGrant([{ cid: 'c1', owner }], now);
  assert.deepEqual(grant(member('places', null, now + 5_000)), {
    goLive: { via: 'c1', from: 0 },
    places: { via: 'c1', from: 0 },
  });
  assert.equal(grant(member('nothing', null, now + 5_000)), null);
  assert.equal(grant(member('live', null, now - 1))?.goLive, undefined);
  assert.deepEqual(grant(member('live', now + 9_000, now + 5_000))?.goLive, {
    via: 'c1',
    from: 0,
  });
});

await check('A Go Live never moves the open-ended Live grant', () => {
  const now = 1_000_000;
  const grant = bestCircleGrant(
    [
      { cid: 'a', owner: member('stream', now + 9_000) },
      { cid: 'b', owner: member('live', null, now + 5_000) },
    ],
    now,
  );
  assert.deepEqual(grant?.stream, { via: 'a', from: now + 9_000 });
  assert.deepEqual(grant?.goLive, { via: 'b', from: 0 });
});

await check('A Go Live not on a break wins, then the longest', () => {
  const now = 1_000_000;
  const pick = (circles: SharedCircleArg[]) =>
    bestCircleGrant(circles, now)?.goLive?.via;
  assert.equal(
    pick([
      { cid: 'a', owner: member('live', now + 1_000, now + 9_000) },
      { cid: 'b', owner: member('live', null, now + 5_000) },
    ]),
    'b',
  );
  assert.equal(
    pick([
      { cid: 'a', owner: member('live', null, now + 9_000) },
      { cid: 'b', owner: member('live', null, now + 5_000) },
    ]),
    'a',
  );
});

await check('A Go Live record is read with its end time', () => {
  assert.deepEqual(
    readMemberRecord({
      joinedAt: 1,
      level: 'live',
      goLive: { until: 7_000, startedAt: 1, note: 'Hike' },
    }),
    member('live', null, 7_000),
  );
});

await check('Places only grants places and no spot', () => {
  assert.deepEqual(bestCircleGrant([{ cid: 'c1', owner: member('places') }]), {
    places: { via: 'c1', from: 0 },
  });
});

await check('Nothing, or no shared circle, grants nothing', () => {
  assert.equal(
    bestCircleGrant([{ cid: 'c1', owner: member('nothing') }]),
    null,
  );
  assert.equal(bestCircleGrant([]), null);
});

await check('A break starts the grant when it ends', () => {
  assert.deepEqual(
    bestCircleGrant([{ cid: 'c1', owner: member('live', 5_000) }]),
    { spot: { via: 'c1', from: 5_000 }, places: { via: 'c1', from: 5_000 } },
  );
});

await check('A circle with no break beats one on a break', () => {
  const grant = bestCircleGrant([
    { cid: 'a', owner: member('live', 5_000) },
    { cid: 'b', owner: member('live') },
  ]);
  assert.deepEqual(grant?.spot, { via: 'b', from: 0 });
});

await check('Spot and places can come from different circles', () => {
  assert.deepEqual(
    bestCircleGrant([
      { cid: 'a', owner: member('live', 5_000) },
      { cid: 'b', owner: member('places') },
      { cid: 'c', owner: member('nothing') },
    ]),
    { spot: { via: 'a', from: 5_000 }, places: { via: 'b', from: 0 } },
  );
});

await check('A tie goes to the lowest circle id, whatever the order', () => {
  const one = bestCircleGrant([
    { cid: 'z', owner: member('live') },
    { cid: 'm', owner: member('live') },
  ]);
  const two = bestCircleGrant([
    { cid: 'm', owner: member('live') },
    { cid: 'z', owner: member('live') },
  ]);
  assert.equal(one?.spot?.via, 'm');
  assert.ok(isSameGrant(one, two));
});

await check('Stored records and grants are read defensively', () => {
  assert.equal(readMemberRecord({ joinedAt: 1, level: 'invisible' }), null);
  assert.equal(readMemberRecord({ level: 'live' }), null);
  assert.equal(readMemberRecord('live'), null);
  assert.deepEqual(
    readMemberRecord({ joinedAt: 1, level: 'live', breakUntil: 0 }),
    member('live'),
  );
  assert.equal(readAccessGrant({ spot: { via: 3 } }), null);
  assert.deepEqual(readAccessGrant({ spot: { via: 'c', from: 0 }, x: 1 }), {
    spot: { via: 'c', from: 0 },
  });
  assert.ok(isSameGrant(null, null));
  assert.ok(!isSameGrant(null, { places: { via: 'c', from: 0 } }));
});

await check(
  'A join writes grants both ways and a rerun writes nothing',
  async () => {
    const db = memoryStore(
      seed({ c1: { o: member('live'), v: member('live') } }),
    );
    assert.equal(await syncMember(db.store, 'c1', 'v'), 2);
    assert.deepEqual(db.get('waybi/access/o/v'), {
      spot: { via: 'c1', from: 0 },
      places: { via: 'c1', from: 0 },
    });
    assert.deepEqual(db.get('waybi/access/v/o'), db.get('waybi/access/o/v'));
    const before = db.writes.length;
    assert.equal(await syncMember(db.store, 'c1', 'v'), 0);
    assert.equal(db.writes.length, before);
  },
);

await check("A level change moves only the owner's side", async () => {
  const db = memoryStore(
    seed({ c1: { o: member('live'), v: member('live') } }),
  );
  await syncMember(db.store, 'c1', 'o');
  db.set('waybi/circles/c1/members/o', member('places'));
  await syncMember(db.store, 'c1', 'o');
  assert.deepEqual(db.get('waybi/access/o/v'), {
    places: { via: 'c1', from: 0 },
  });
  assert.equal(
    (db.get('waybi/access/v/o') as { spot: unknown }).spot !== undefined,
    true,
  );
  db.set('waybi/circles/c1/members/o', member('nothing'));
  await syncMember(db.store, 'c1', 'o');
  assert.equal(db.get('waybi/access/o/v'), null);
});

await check("A break is written as the grant's start", async () => {
  const db = memoryStore(
    seed({ c1: { o: member('live', 9_000), v: member('live') } }),
  );
  await syncMember(db.store, 'c1', 'o');
  assert.deepEqual(db.get('waybi/access/o/v'), {
    spot: { via: 'c1', from: 9_000 },
    places: { via: 'c1', from: 9_000 },
  });
});

await check(
  'Leaving removes the list entry and every grant the circle backed',
  async () => {
    const db = memoryStore(
      seed({ c1: { o: member('live'), v: member('live'), w: member('live') } }),
    );
    await syncMember(db.store, 'c1', 'v');
    await syncMember(db.store, 'c1', 'w');
    db.set('waybi/circles/c1/members/v', null);
    await syncMember(db.store, 'c1', 'v');
    assert.equal(db.get('waybi/userCircles/v/c1'), null);
    assert.equal(db.get('waybi/access/o/v'), null);
    assert.equal(db.get('waybi/access/v/o'), null);
    assert.equal(db.get('waybi/access/v/w'), null);
    assert.notEqual(db.get('waybi/access/o/w'), null);
  },
);

await check(
  'Leaving one of two shared circles keeps the grant through the other',
  async () => {
    const db = memoryStore(
      seed({
        a: { o: member('live'), v: member('live') },
        b: { o: member('places'), v: member('live') },
      }),
    );
    await syncMember(db.store, 'a', 'o');
    db.set('waybi/circles/a/members/o', null);
    await syncMember(db.store, 'a', 'o');
    assert.deepEqual(db.get('waybi/access/o/v'), {
      places: { via: 'b', from: 0 },
    });
  },
);

await check("Leaving takes the person's photo out of that circle, and keeps the others'", async () => {
  const db = memoryStore(
    seed({ c1: { o: member('live'), v: member('live') }, c2: { v: member('live') } }),
  );
  db.set('waybi/circlePhotos/c1/v', { jpeg: '/9j/v', updatedAt: 1 });
  db.set('waybi/circlePhotos/c1/o', { jpeg: '/9j/o', updatedAt: 1 });
  db.set('waybi/circlePhotos/c2/v', { jpeg: '/9j/v', updatedAt: 1 });
  db.set('waybi/circles/c1/members/v', null);
  await syncMember(db.store, 'c1', 'v');
  assert.equal(db.get('waybi/circlePhotos/c1/v'), null);
  assert.notEqual(db.get('waybi/circlePhotos/c1/o'), null);
  assert.notEqual(db.get('waybi/circlePhotos/c2/v'), null);
});

await check('A removed circle takes its photos with it', async () => {
  const db = memoryStore(seed({ c1: { o: member('live') } }));
  db.set('waybi/circlePhotos/c1/o', { jpeg: '/9j/o', updatedAt: 1 });
  db.set('waybi/circles/c1/members/o', null);
  await syncMember(db.store, 'c1', 'o');
  assert.equal(db.get('waybi/circlePhotos/c1'), null);
});

await check('A photo someone gave the circle leaves with them; any other picture stays', async () => {
  const db = memoryStore(
    seed({
      c1: { o: member('live'), v: member('live') },
      c2: { o: member('live'), v: member('live') },
      c3: { o: member('live'), v: member('live') },
    }),
  );
  db.set('waybi/circlePicture/c1', { jpeg: '/9j/v', by: 'v', updatedAt: 1 });
  db.set('waybi/circlePicture/c2', { jpeg: '/9j/o', by: 'o', updatedAt: 1 });
  db.set('waybi/circlePicture/c3', { pic: 'family', updatedAt: 1 });
  for (const cid of ['c1', 'c2', 'c3']) {
    db.set(`waybi/circles/${cid}/members/v`, null);
    await syncMember(db.store, cid, 'v');
  }
  assert.equal(db.get('waybi/circlePicture/c1'), null);
  assert.notEqual(db.get('waybi/circlePicture/c2'), null);
  assert.notEqual(db.get('waybi/circlePicture/c3'), null);
});

await check('A removed circle takes its picture with it', async () => {
  const db = memoryStore(seed({ c1: { o: member('live') } }));
  db.set('waybi/circlePicture/c1', { pic: 'family', updatedAt: 1 });
  db.set('waybi/circles/c1/members/o', null);
  await syncMember(db.store, 'c1', 'o');
  assert.equal(db.get('waybi/circlePicture/c1'), null);
});

await check('A circle nobody is left in is removed', async () => {
  const db = memoryStore(seed({ c1: { o: member('live') } }));
  db.set('waybi/circles/c1/members/o', null);
  await syncMember(db.store, 'c1', 'o');
  assert.equal(db.get('waybi/circles/c1'), null);
  assert.equal(db.get('waybi/userCircles/o'), null);
});

await check('A removed circle takes its invite code with it', async () => {
  const db = memoryStore(seed({ c1: { o: member('live') } }));
  db.set('waybi/invites/K7Q4MD', { cid: 'c1', usesLeft: 20 });
  db.set('waybi/invites/OTHER2', { cid: 'c2', usesLeft: 20 });
  db.set('waybi/circleInvites/c1', { code: 'K7Q4MD', expiresAt: 1 });
  db.set('waybi/circles/c1/members/o', null);
  await syncMember(db.store, 'c1', 'o');
  assert.equal(db.get('waybi/invites/K7Q4MD'), null);
  assert.equal(db.get('waybi/circleInvites/c1'), null);
  assert.notEqual(db.get('waybi/invites/OTHER2'), null);
});

await check(
  "A whole circle deleted at once still clears each member's grants",
  async () => {
    const db = memoryStore(
      seed({ c1: { o: member('live'), v: member('live') } }),
    );
    await syncMember(db.store, 'c1', 'o');
    db.set('waybi/circles/c1', null);
    await syncMember(db.store, 'c1', 'o');
    assert.equal(db.get('waybi/access/o/v'), null);
    await syncMember(db.store, 'c1', 'v');
    assert.equal(db.get('waybi/access/v/o'), null);
    assert.equal(db.get('waybi/userCircles'), null);
  },
);

await check(
  'A change that lands mid-run is picked up before the run ends',
  async () => {
    const tree = seed({
      a: { o: member('live'), v: member('live') },
      b: { o: member('live'), v: member('live') },
    });
    let changed = false;
    const db = memoryStore(tree, (path) => {
      if (changed || path !== 'waybi/access/o/v') return;
      changed = true;
      db.set('waybi/circles/a/members/o', member('nothing'));
    });
    await syncMember(db.store, 'a', 'o');
    assert.deepEqual(db.get('waybi/access/o/v'), {
      spot: { via: 'b', from: 0 },
      places: { via: 'b', from: 0 },
    });
  },
);

await check(
  'Two runs interleave and the older one writes last: the result still converges',
  async () => {
    // o shares Places only, then switches to Live (run A), then to Nothing (run B). A reads Live, B runs whole while
    // A is about to write, and A then writes its stale Live grant over B's removal.
    const db = memoryStore(
      seed({ c1: { o: member('places'), v: member('live') } }),
    );
    await syncMember(db.store, 'c1', 'o');
    db.set('waybi/circles/c1/members/o', member('live'));
    let interleaved = false;
    const runA: SharingStore = {
      ...db.store,
      write: async (path, value) => {
        if (!interleaved && path === 'waybi/access/o/v') {
          interleaved = true;
          db.set('waybi/circles/c1/members/o', member('nothing'));
          await syncMember(db.store, 'c1', 'o');
          assert.equal(db.get('waybi/access/o/v'), null);
        }
        await db.store.write(path, value);
      },
    };
    await syncMember(runA, 'c1', 'o');
    assert.ok(interleaved);
    const writesOfPair = db.writes.filter((p) => p === 'waybi/access/o/v');
    // Places (first sync), removed (B), stale Live (A), removed again (A's second pass).
    assert.equal(writesOfPair.length, 4);
    assert.equal(db.get('waybi/access/o/v'), null);
  },
);

await check(
  'A run whose inputs never stop moving logs and throws so the retry runs it',
  async () => {
    const db = memoryStore(
      seed({ c1: { o: member('live'), v: member('live') } }),
    );
    // Someone keeps changing o's level: every pass reads a level the one before didn't.
    let flip = false;
    const busy: SharingStore = {
      ...db.store,
      read: async (path) => {
        const value = await db.store.read(path);
        if (path === 'waybi/circles/c1') {
          flip = !flip;
          db.set(
            'waybi/circles/c1/members/o',
            member(flip ? 'places' : 'live'),
          );
        }
        return value;
      },
    };
    const { log, warnings } = memoryLog();
    await assert.rejects(
      syncMember(busy, 'c1', 'o', { log }),
      SharingNotSettled,
    );
    assert.deepEqual(warnings, [
      {
        event: 'waybi.sharing.notSettled',
        fields: { cid: 'c1', uid: 'o', rounds: 3 },
      },
    ]);
    // Once it is quiet, the retry settles, and a second retry has nothing left to write.
    await syncMember(db.store, 'c1', 'o');
    assert.equal(await syncMember(db.store, 'c1', 'o'), 0);
  },
);

await check(
  'A write in a circle reads each member list once a pass, not once a pair',
  async () => {
    const people = ['a', 'b', 'c', 'd', 'e', 'f'];
    const db = memoryStore(
      seed({
        c1: Object.fromEntries(people.map((p) => [p, member('live')])),
        c2: { a: member('places'), b: member('live') },
      }),
    );
    assert.equal(await syncMember(db.store, 'c1', 'a'), 10);
    const circleReads = db.reads.filter((p) => p.startsWith('waybi/circles/'));
    // Two passes (the work and the check), each reading c1 whole and c2's list once; then what each may see of the
    // others' choices in c1, which reads its list twice the same way.
    assert.deepEqual(circleReads.sort(), [
      'waybi/circles/c1',
      'waybi/circles/c1',
      'waybi/circles/c1/members',
      'waybi/circles/c1/members',
      'waybi/circles/c2/members',
      'waybi/circles/c2/members',
    ]);
  },
);

await check(
  'A removed circle leaves a tombstone and takes its places',
  async () => {
    const db = memoryStore(seed({ c1: { o: member('live') } }));
    db.set('waybi/circlePlaces/c1/p1', { name: 'School', createdBy: 'o' });
    db.set('waybi/circles/c1/members/o', null);
    await syncMember(db.store, 'c1', 'o');
    assert.equal(db.get('waybi/circles/c1'), null);
    assert.equal(db.get('waybi/circleTombstones/c1'), true);
    assert.equal(db.get('waybi/circlePlaces/c1'), null);
    const before = db.writes.length;
    await syncMember(db.store, 'c1', 'o');
    assert.equal(db.writes.length, before);
  },
);

await check(
  'Someone who joins while the empty circle is being removed keeps it',
  async () => {
    const db = memoryStore(seed({ c1: { o: member('live') } }), (path) => {
      // The invite lands between the run reading an empty list and its delete.
      if (path === 'waybi/circleTombstones/c1')
        db.set('waybi/circles/c1/members/n', member('live'));
    });
    db.set('waybi/circlePlaces/c1/p1', { name: 'School', createdBy: 'o' });
    db.set('waybi/circles/c1/members/o', null);
    await syncMember(db.store, 'c1', 'o');
    assert.deepEqual(db.get('waybi/circles/c1/members'), {
      n: member('live'),
    });
    assert.notEqual(db.get('waybi/circles/c1/meta'), null);
    assert.notEqual(db.get('waybi/circlePlaces/c1'), null);
  },
);

await check(
  `A join past ${MAX_CIRCLES_PER_PERSON} circles is undone and logged`,
  async () => {
    const circles = Object.fromEntries(
      Array.from({ length: MAX_CIRCLES_PER_PERSON }, (_, i) => [
        `c${String(i).padStart(2, '0')}`,
        { o: member('live') },
      ]),
    );
    const db = memoryStore(seed(circles));
    const { log, warnings } = memoryLog();
    // The 20th circle is fine.
    await syncMember(db.store, 'c19', 'o', { joined: true, log });
    assert.notEqual(db.get('waybi/circles/c19/members/o'), null);
    assert.deepEqual(warnings, []);
    // The 21st is not: the app made it (record and list entry), and the sync undoes the record.
    db.set('waybi/circles/c20', circle({ o: member('live') }));
    db.set('waybi/userCircles/o/c20', true);
    assert.equal(
      await syncMember(db.store, 'c20', 'o', { joined: true, log }),
      0,
    );
    assert.equal(db.get('waybi/circles/c20/members/o'), null);
    assert.deepEqual(warnings, [
      {
        event: 'waybi.sharing.joinPastCap',
        fields: { cid: 'c20', uid: 'o', circles: 21, members: 1 },
      },
    ]);
    // The removal's own run then clears the list entry and the empty circle.
    await syncMember(db.store, 'c20', 'o');
    assert.equal(db.get('waybi/userCircles/o/c20'), null);
    assert.equal(db.get('waybi/circles/c20'), null);
    assert.equal(db.get('waybi/circleTombstones/c20'), true);
  },
);

await check(
  `A join past ${MAX_MEMBERS_PER_CIRCLE} members is undone; an update is never refused`,
  async () => {
    const members = Object.fromEntries(
      Array.from({ length: MAX_MEMBERS_PER_CIRCLE + 1 }, (_, i) => [
        `m${String(i).padStart(2, '0')}`,
        member('live'),
      ]),
    );
    const db = memoryStore(seed({ c1: members }));
    const { log, warnings } = memoryLog();
    await syncMember(db.store, 'c1', 'm00', { log });
    assert.notEqual(db.get('waybi/circles/c1/members/m00'), null);
    await syncMember(db.store, 'c1', 'm50', { joined: true, log });
    assert.equal(db.get('waybi/circles/c1/members/m50'), null);
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].fields.members, MAX_MEMBERS_PER_CIRCLE + 1);
  },
);

await check(
  'A direct share is mirrored to the viewer and taken away with it',
  async () => {
    const db = memoryStore({
      waybi: { direct: { o: { v: { until: 5_000, createdAt: 1 } } } },
    });
    assert.equal(await syncDirectShare(db.store, 'o', 'v', 1_000), true);
    assert.deepEqual(db.get('waybi/directTo/v/o'), { until: 5_000 });
    assert.equal(await syncDirectShare(db.store, 'o', 'v', 1_000), false);
    db.set('waybi/direct/o/v/until', 9_000);
    await syncDirectShare(db.store, 'o', 'v', 1_000);
    assert.deepEqual(db.get('waybi/directTo/v/o'), { until: 9_000 });
    db.set('waybi/direct/o/v', null);
    await syncDirectShare(db.store, 'o', 'v', 1_000);
    assert.equal(db.get('waybi/directTo'), null);
  },
);

await check('A share ended mid-run is not brought back', async () => {
  const db = memoryStore(
    { waybi: { direct: { o: { v: { until: 5_000, createdAt: 1 } } } } },
    (path) => {
      if (path === 'waybi/directTo/v/o' && db.get('waybi/direct/o/v'))
        db.set('waybi/direct/o/v', null);
    },
  );
  await syncDirectShare(db.store, 'o', 'v', 1_000);
  assert.equal(db.get('waybi/directTo'), null);
});

await check(
  "Ended shares leave the viewer's list; running ones stay",
  async () => {
    const db = memoryStore({
      waybi: {
        direct: {
          o: { v: { until: 5_000, createdAt: 1 } },
          p: { v: { until: 900, createdAt: 1 } },
        },
        directTo: {
          v: { p: { until: 900 }, q: { until: 800 }, r: { until: 7_000 } },
        },
      },
    });
    await syncDirectShare(db.store, 'o', 'v', 1_000);
    assert.deepEqual(db.get('waybi/directTo/v'), {
      o: { until: 5_000 },
      r: { until: 7_000 },
    });
    // A share that has already ended when its trigger runs is not mirrored at all.
    await syncDirectShare(db.store, 'p', 'v', 1_000);
    assert.equal(db.get('waybi/directTo/v/p'), null);
  },
);

const familyOfThree = () =>
  memoryStore(
    seed({
      c1: { o: member('live'), v: member('stream'), w: member('live') },
      c2: { o: member('stream'), v: member('live') },
    }),
  );

await check(
  'A block ends what its maker shows them in every circle, and moves nothing on their side',
  async () => {
    const db = familyOfThree();
    await syncMember(db.store, 'c1', 'o');
    await syncMember(db.store, 'c1', 'v');
    const theirs = db.get('waybi/access/v');
    const third = db.get('waybi/access/o/w');
    assert.notEqual(db.get('waybi/access/o/v'), null);
    db.set('waybi/blocks/o/v', { at: 1 });
    assert.equal(await syncBlock(db.store, 'o', 'v'), 1);
    assert.equal(db.get('waybi/access/o/v'), null);
    assert.deepEqual(db.get('waybi/access/v'), theirs);
    assert.deepEqual(db.get('waybi/access/o/w'), third);
  },
);

await check(
  'A block holds whatever either of them changes next: a level, a break, a new circle',
  async () => {
    const db = familyOfThree();
    db.set('waybi/blocks/o/v', { at: 1 });
    for (const uid of ['o', 'v', 'w']) {
      await syncMember(db.store, 'c1', uid);
      assert.equal(db.get('waybi/access/o/v'), null, uid);
    }
    assert.notEqual(db.get('waybi/access/v/o'), null);
    db.set('waybi/circles/c3/members', {
      o: member('stream'),
      v: member('live'),
    });
    await syncMember(db.store, 'c3', 'v', { joined: true });
    assert.equal(db.get('waybi/access/o/v'), null);
  },
);

await check(
  'Unblocking brings the circle grant back as it would be without the block',
  async () => {
    const plain = familyOfThree();
    await syncMember(plain.store, 'c1', 'o');
    const db = familyOfThree();
    db.set('waybi/blocks/o/v', { at: 1 });
    await syncMember(db.store, 'c1', 'o');
    db.set('waybi/blocks/o/v', null);
    assert.equal(await syncBlock(db.store, 'o', 'v'), 1);
    assert.deepEqual(db.get('waybi/access/o/v'), plain.get('waybi/access/o/v'));
  },
);

await check(
  'A block made while a member sync runs still wins, whichever finishes last',
  async () => {
    const tree = seed({ c1: { o: member('live'), v: member('live') } });
    const state = { done: false };
    const db: ReturnType<typeof memoryStore> = memoryStore(tree, (path) => {
      if (path !== 'waybi/access/o/v' || state.done) return;
      state.done = true;
      db.set('waybi/blocks/o/v', { at: 1 });
    });
    await syncMember(db.store, 'c1', 'o');
    assert.equal(db.get('waybi/access/o/v'), null);
  },
);

// What each person may see of the others' choices (circleViews.ts).

const chosen = (level: string, more: object = {}) => ({ joinedAt: 1, level, name: 'Nia', ...more });
const inC1 = (members: Record<string, unknown>) =>
  memoryStore(seed({ c1: members as Record<string, MemberRecord> }));

await check('A block shows the same as Hidden in every field, whatever the person chose', () => {
  const hidden = shownTo(chosen('nothing'), false);
  assert.deepEqual(hidden, { joinedAt: 1, name: 'Nia', level: 'nothing' });
  const extras = { breakUntil: 9, goLive: { until: 9, startedAt: 1, note: 'On my way' } };
  for (const level of ['stream', 'live', 'places', 'nothing'])
    for (const more of [{}, extras])
      assert.deepEqual(shownTo(chosen(level, more), true), hidden);
  // Hidden with a break or a Go Live left on the record says nothing of either.
  assert.deepEqual(shownTo(chosen('nothing', extras), false), hidden);
  assert.deepEqual(shownTo(chosen('live', extras), false), {
    joinedAt: 1,
    name: 'Nia',
    level: 'live',
    breakUntil: 9,
    goLive: { until: 9, note: 'On my way' },
  });
  assert.equal(shownTo({ level: 'live' }, false), null);
});

await check('Everyone in a circle gets their own list, and a change reaches each of them', async () => {
  const db = inC1({ o: chosen('live'), v: chosen('places'), w: chosen('nothing') });
  for (const uid of ['o', 'v', 'w']) await syncMember(db.store, 'c1', uid);
  assert.deepEqual(db.get('waybi/circleViews/c1/v'), {
    v: { joinedAt: 1 },
    o: { joinedAt: 1, name: 'Nia', level: 'live' },
    w: { joinedAt: 1, name: 'Nia', level: 'nothing' },
  });
  db.set('waybi/circles/c1/members/o', chosen('nothing'));
  await syncMember(db.store, 'c1', 'o');
  for (const viewer of ['v', 'w'])
    assert.deepEqual(db.get(`waybi/circleViews/c1/${viewer}/o`), { joinedAt: 1, name: 'Nia', level: 'nothing' });
});

await check('Blocking someone turns their list to Hidden and nobody else\'s; unblocking brings it back', async () => {
  const db = inC1({ o: chosen('live'), v: chosen('live'), w: chosen('live') });
  for (const uid of ['o', 'v', 'w']) await syncMember(db.store, 'c1', uid);
  const before = structuredClone(db.get('waybi/circleViews/c1')) as Record<string, unknown>;
  db.set('waybi/blocks/o/v', { at: 1 });
  await syncBlock(db.store, 'o', 'v');
  assert.deepEqual(db.get('waybi/circleViews/c1/v/o'), { joinedAt: 1, name: 'Nia', level: 'nothing' });
  assert.deepEqual(db.get('waybi/circleViews/c1/o'), before.o);
  assert.deepEqual(db.get('waybi/circleViews/c1/w'), before.w);
  db.set('waybi/blocks/o/v', null);
  await syncBlock(db.store, 'o', 'v');
  assert.deepEqual(db.get('waybi/circleViews/c1'), before);
});

await check('Nothing is written to a blocked person\'s list when the one who blocked them changes a choice', async () => {
  const db = inC1({ o: chosen('live'), v: chosen('live') });
  db.set('waybi/blocks/o/v', { at: 1 });
  await syncMember(db.store, 'c1', 'o');
  for (const next of [chosen('stream'), chosen('nothing'), chosen('live', { breakUntil: 9 })]) {
    db.set('waybi/circles/c1/members/o', next);
    db.writes.length = 0;
    await syncMember(db.store, 'c1', 'o');
    assert.deepEqual(db.writes.filter((path) => path.startsWith('waybi/circleViews/')), []);
  }
});

await check('Leaving takes the person\'s list and their entry in everyone else\'s; the last one out takes all', async () => {
  const db = inC1({ o: chosen('live'), v: chosen('live') });
  await syncMember(db.store, 'c1', 'o');
  db.set('waybi/circles/c1/members/v', null);
  await syncMember(db.store, 'c1', 'v');
  assert.deepEqual(db.get('waybi/circleViews/c1'), { o: { o: { joinedAt: 1 } } });
  db.set('waybi/circles/c1/members/o', null);
  await syncMember(db.store, 'c1', 'o');
  assert.equal(db.get('waybi/circleViews'), null);
});

await check('A block made while the lists are written still wins', async () => {
  const state = { done: false };
  const db: ReturnType<typeof memoryStore> = memoryStore(
    seed({ c1: { o: member('live'), v: member('live') } }),
    (path) => {
      if (path !== 'waybi/circleViews/c1/v/o' || state.done) return;
      state.done = true;
      db.set('waybi/blocks/o/v', { at: 1 });
    },
  );
  await syncMember(db.store, 'c1', 'o');
  assert.equal(db.get('waybi/circleViews/c1/v/o/level'), 'nothing');
});

await check('The daily mend writes the lists of circles that have none, blocks included, and then finds nothing to do', async () => {
  const db = inC1({ o: chosen('live'), v: chosen('live') });
  db.set('waybi/blocks/o/v', { at: 1 });
  assert.deepEqual(await mendCircleViews(db.store), { circles: 1, written: 4, failed: 0 });
  assert.equal(db.get('waybi/circleViews/c1/v/o/level'), 'nothing');
  assert.equal(db.get('waybi/circleViews/c1/o/v/level'), 'live');
  assert.deepEqual(await mendCircleViews(db.store), { circles: 1, written: 0, failed: 0 });
});

await check('The daily mend deletes the list of someone who left, and the lists of a circle that is gone', async () => {
  const db = inC1({ o: chosen('live'), v: chosen('live') });
  await mendCircleViews(db.store);
  // A run that failed left these behind: v has gone from the circle, and c9 is no longer there.
  db.set('waybi/circles/c1/members/v', null);
  db.set('waybi/circleViews/c9/x', { x: { joinedAt: 1 }, y: { joinedAt: 1, name: 'Kai', level: 'live' } });
  assert.equal((await mendCircleViews(db.store)).failed, 0);
  assert.deepEqual(Object.keys(db.get('waybi/circleViews/c1') as object), ['o']);
  assert.deepEqual(Object.keys(db.get('waybi/circleViews/c1/o') as object), ['o']);
  assert.ok(!db.get('waybi/circleViews/c9/x'));
  assert.equal((await mendCircleViews(db.store)).written, 0);
});

console.log(`waybi sharing checks passed (${passed})`);
