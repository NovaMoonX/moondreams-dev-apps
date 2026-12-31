import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  type AccountPort,
  cancelDeletion,
  type DeletionLog,
  type DeletionStore,
  DELETION_DELAY_MS,
  deleteDueAccounts,
  FORMER_MEMBER,
  NODES_NOT_KEYED_BY_PERSON,
  PERSON_DOCUMENT_COLLECTIONS,
  PERSON_KEYS_UNDER_OTHERS,
  PERSON_NODES,
  PERSON_NODES_HANDLED_APART,
  requestDeletion,
} from '../../functions/src/apps/waybi/accountDeletion.ts';
import { syncMember } from '../../functions/src/apps/waybi/sharingSync.ts';
import {
  CANCEL_GRACE_MS,
  deletionRan,
  isAccountGoneCode,
  isAlreadySignedOutCode,
  oneAtATime,
  isRecheckDue,
  RECHECK_EVERY_MS,
} from '../../native/waybi/src/account/accountGone.ts';
import {
  missing,
  personCollectionsInFirestoreRules,
  personNodesInDatabaseRules,
  waybiNodesInCode,
} from './waybiPersonNodes.ts';
import { execFileSync } from 'node:child_process';

// Waybi's account deletion: the request and cancel callables' logic and the hourly sweep, run against an in-memory
// database and a pretend sign-in service.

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

const DAY = 24 * 60 * 60 * 1000;

/** A tree of plain objects behind the store's calls, with the due query the scheduler makes. */
function memoryStore(tree: Record<string, unknown> = {}) {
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
  const store: DeletionStore = {
    read: async (path) => structuredClone(get(path)),
    write: async (path, value) => set(path, value),
    transaction: async (path, update) => {
      const current = get(path);
      const next = update(structuredClone(current));
      if (next === undefined) return false;
      if (!(next === null && current === null)) set(path, next);
      return true;
    },
    dueUids: async (now, limit) =>
      Object.entries(
        (get('waybi/deletions') ?? {}) as Record<string, { deleteAt: number }>,
      )
        .filter(([, record]) => record.deleteAt <= now)
        .sort(([, a], [, b]) => a.deleteAt - b.deleteAt)
        .slice(0, limit)
        .map(([uid]) => uid),
  };
  return { store, get };
}

/** A sign-in service that records what was asked of it; `fail` makes the next deletes throw. */
function memoryAccount(siteUsers: string[] = []) {
  const deleted: string[] = [];
  const phonesRemoved: string[] = [];
  const documentsDeleted: string[] = [];
  const reportsDeleted: string[] = [];
  const state = { fail: 0 };
  const account: AccountPort = {
    usesOtherApps: async (uid) => siteUsers.includes(uid),
    deleteUser: async (uid) => {
      if (state.fail > 0) {
        state.fail -= 1;
        throw Object.assign(new Error('auth is down'), {
          code: 'auth/internal-error',
        });
      }
      deleted.push(uid);
    },
    removePhone: async (uid) => {
      phonesRemoved.push(uid);
    },
    deleteDocument: async (path) => {
      documentsDeleted.push(path);
    },
    deleteReports: async (uid) => {
      reportsDeleted.push(uid);
    },
  };
  return {
    account,
    deleted,
    phonesRemoved,
    documentsDeleted,
    reportsDeleted,
    state,
  };
}

function memoryLog() {
  const lines: {
    level: string;
    event: string;
    fields: Record<string, string | number>;
  }[] = [];
  const log: DeletionLog = {
    info: (event, fields) => lines.push({ level: 'info', event, fields }),
    warn: (event, fields) => lines.push({ level: 'warn', event, fields }),
    error: (event, fields) => lines.push({ level: 'error', event, fields }),
  };
  return { log, lines };
}

const member = (level: 'live' | 'places' | 'nothing') => ({
  joinedAt: 1,
  level,
});
const spot = { lat: 40.7, lon: -74, accuracyM: 12, atMs: 1, updatedAt: 1 };
const placeBy = (createdBy: string, updatedBy: string) => ({
  name: 'School',
  kind: 'school',
  lat: 40.7,
  lng: -74,
  radiusM: 150,
  createdBy,
  addedByName: createdBy === 'gone' ? 'Gone' : 'A',
  createdAt: 1,
  updatedAt: 1,
  updatedBy,
});

/**
 * `gone` asks to delete their account. They are alone in `solo`, with `a` and `b` in `family`, share directly with
 * `a` and are shared with by `b`; `a` and `b` also share directly with each other, which must stay.
 */
async function seedWorld() {
  const db = memoryStore({
    waybi: {
      circles: {
        solo: {
          meta: { name: 'Just me', createdBy: 'gone', createdAt: 1 },
          members: { gone: member('live') },
        },
        family: {
          meta: { name: 'Family', createdBy: 'a', createdAt: 1 },
          members: {
            gone: member('live'),
            a: member('live'),
            b: member('places'),
          },
        },
      },
      userCircles: {
        gone: { solo: true, family: true },
        a: { family: true },
        b: { family: true },
      },
      live: { gone: spot, a: spot },
      points: { gone: { '1700000000000': { ...spot, reason: 'MOVING' } } },
      direct: {
        gone: { a: { until: 50 * DAY, createdAt: 1 } },
        b: {
          gone: { until: 50 * DAY, createdAt: 1 },
          a: { until: 50 * DAY, createdAt: 1 },
        },
      },
      directTo: {
        a: { gone: { until: 50 * DAY }, b: { until: 50 * DAY } },
        gone: { b: { until: 50 * DAY } },
      },
      inviteMisses: { gone: { count: 2 } },
      // A place they added to family (they changed it last), and one a added that they changed last.
      circlePlaces: {
        family: {
          gonePlace1: placeBy('gone', 'gone'),
          aPlace1234: placeBy('a', 'gone'),
        },
      },
      // Each member's photo copy in family; theirs goes when they leave, a's stays.
      circlePhotos: {
        family: {
          gone: { jpeg: '/9j/gone', updatedAt: 1 },
          a: { jpeg: '/9j/a', updatedAt: 1 },
        },
      },
      // Arrivals are on for them and a in family: theirs goes with them (no trigger runs here), a's stays.
      arrivalsOn: { family: { gone: true, a: true } },
      // The photo family shows is one they gave it, so it goes with them.
      circlePicture: {
        family: { jpeg: '/9j/gonesPhoto', by: 'gone', updatedAt: 1 },
      },
      // Family's current code is one they made, so it holds their id and name; a's code for another circle stays.
      circleInvites: {
        family: { code: 'GONE2345', expiresAt: 50 * DAY },
        other: { code: 'AAAA2345', expiresAt: 50 * DAY },
      },
      invites: {
        GONE2345: {
          cid: 'family',
          createdBy: 'gone',
          inviterName: 'Gone',
          createdAt: 1,
          expiresAt: 50 * DAY,
          usesLeft: 5,
        },
        AAAA2345: {
          cid: 'other',
          createdBy: 'a',
          inviterName: 'A',
          createdAt: 1,
          expiresAt: 50 * DAY,
          usesLeft: 5,
        },
      },
      // Their id under others': an alert a asked for about them and one about b, their ask to a and b's ask to a,
      // and a's day history switches naming them and b.
      alertsFor: {
        gone: { a: { kept: true } },
        a: {
          gone: { place1234: { arrive: true, leave: true, updatedAt: 1 } },
          b: { place1234: { arrive: true, leave: false, updatedAt: 1 } },
        },
        // Someone they no longer share anything with (left the circle first): still cleared.
        left: { gone: { place1234: { arrive: true, leave: true, updatedAt: 1 } } },
      },
      checkIns: {
        gone: { a: { kept: true } },
        a: { gone: { askedAt: 1 }, b: { askedAt: 1 } },
        left: { gone: { askedAt: 1 } },
      },
      historyOff: {
        gone: { people: { a: true } },
        a: { people: { gone: true, b: true } },
        left: { people: { gone: true } },
      },
      // They blocked a; a blocked them and sam; and someone they share no circle with any more blocked them.
      blocks: {
        gone: { a: { at: 1, name: 'A' } },
        a: { gone: { at: 1, name: 'Them' }, sam: { at: 1 } },
        old: { gone: { at: 1, name: 'Them' } },
      },
      // One record in every other per-person node, so a node dropped from the list is caught here too.
      ...Object.fromEntries(
        PERSON_NODES.filter(
          (node) =>
            ![
              'live',
              'points',
              'userCircles',
              'inviteMisses',
              'alertsFor',
              'checkIns',
              'historyOff',
              'blocks',
            ].includes(node),
        ).map((node) => [node, { gone: { kept: true }, a: { kept: true } }]),
      ),
    },
  });
  await syncMember(db.store, 'family', 'gone');
  await syncMember(db.store, 'family', 'a');
  await syncMember(db.store, 'solo', 'gone');
  return db;
}

await check(
  'Asking sets the date on the server clock and clears the latest spot',
  async () => {
    const db = await seedWorld();
    const record = await requestDeletion(db.store, 'gone', 1_000);
    assert.deepEqual(record, {
      requestedAt: 1_000,
      deleteAt: 1_000 + DELETION_DELAY_MS,
      startedAt: null,
      places: 'take',
    });
    assert.ok(DELETION_DELAY_MS < 14 * DAY);
    assert.ok(DELETION_DELAY_MS > 13 * DAY);
    assert.equal(db.get('waybi/live/gone'), null);
    assert.notEqual(db.get('waybi/live/a'), null);
    // Nothing else goes until the date: circles, shares and day history stay for a cancel.
    assert.notEqual(db.get('waybi/circles/family/members/gone'), null);
    assert.notEqual(db.get('waybi/points/gone'), null);
  },
);

await check('Asking again keeps the first date', async () => {
  const db = await seedWorld();
  await requestDeletion(db.store, 'gone', 1_000);
  const again = await requestDeletion(db.store, 'gone', 5 * DAY);
  assert.equal(again.requestedAt, 1_000);
  assert.equal(again.deleteAt, 1_000 + DELETION_DELAY_MS);
});

await check(
  'Their places in their circles go by their answer: taken, or kept without their id or name',
  async () => {
    // Taken (also what an app that didn't ask sends): their place leaves family; a's place stays, marked as a's.
    const taken = await seedWorld();
    await requestDeletion(taken.store, 'gone', 1_000);
    await deleteDueAccounts(
      taken.store,
      memoryAccount().account,
      1_000 + DELETION_DELAY_MS,
      memoryLog().log,
    );
    assert.equal(taken.get('waybi/circlePlaces/family/gonePlace1'), null);
    assert.equal(
      taken.get('waybi/circlePlaces/family/aPlace1234/updatedBy'),
      'a',
    );
    // Kept: it stays for a and b, shown as added by someone who left, so anyone still there can change it.
    const kept = await seedWorld();
    await requestDeletion(kept.store, 'gone', 1_000, 'take');
    await requestDeletion(kept.store, 'gone', 2_000, 'leave');
    assert.equal(
      (kept.get('waybi/deletions/gone') as { places: string }).places,
      'leave',
    );
    await deleteDueAccounts(
      kept.store,
      memoryAccount().account,
      1_000 + DELETION_DELAY_MS,
      memoryLog().log,
    );
    const place = kept.get('waybi/circlePlaces/family/gonePlace1') as Record<
      string,
      unknown
    >;
    assert.equal(place.name, 'School');
    assert.equal(place.createdBy, FORMER_MEMBER);
    assert.equal(place.updatedBy, FORMER_MEMBER);
    assert.equal(place.addedByName, 'someone who left');
    assert.equal(
      kept.get('waybi/circlePlaces/family/aPlace1234/updatedBy'),
      'a',
    );
    assert.ok(!JSON.stringify(kept.get('waybi')).includes('"Gone"'));
  },
);

await check('An answer after the sweep started changes nothing', async () => {
  const db = await seedWorld();
  await requestDeletion(db.store, 'gone', 1_000, 'take');
  await db.store.write('waybi/deletions/gone/startedAt', 2_000);
  const record = await requestDeletion(db.store, 'gone', 3_000, 'leave');
  assert.equal(record.places, 'take');
});

await check(
  'Cancelling removes the request; cancelling with none is fine',
  async () => {
    const db = await seedWorld();
    await requestDeletion(db.store, 'gone', 1_000);
    assert.equal(await cancelDeletion(db.store, 'gone'), 'cancelled');
    assert.equal(db.get('waybi/deletions/gone'), null);
    assert.equal(await cancelDeletion(db.store, 'gone'), 'none');
  },
);

await check('The sweep leaves a request whose date has not come', async () => {
  const db = await seedWorld();
  const { account, deleted } = memoryAccount();
  const { log } = memoryLog();
  await requestDeletion(db.store, 'gone', 1_000);
  const counts = await deleteDueAccounts(
    db.store,
    account,
    1_000 + DELETION_DELAY_MS - 1,
    log,
  );
  assert.deepEqual(counts, { due: 0, deleted: 0, failed: 0 });
  assert.deepEqual(deleted, []);
  assert.notEqual(db.get('waybi/circles/family/members/gone'), null);
});

await check(
  'A due account loses everything, and the people it shared with keep each other',
  async () => {
    const db = await seedWorld();
    const {
      account,
      deleted,
      phonesRemoved,
      documentsDeleted,
      reportsDeleted,
    } = memoryAccount();
    const { log, lines } = memoryLog();
    await requestDeletion(db.store, 'gone', 1_000);
    const counts = await deleteDueAccounts(
      db.store,
      account,
      1_000 + DELETION_DELAY_MS,
      log,
    );
    assert.deepEqual(counts, { due: 1, deleted: 1, failed: 0 });
    assert.deepEqual(deleted, ['gone']);
    assert.deepEqual(phonesRemoved, []);
    // Every path under their own id; the others' records in the same nodes stay.
    [...PERSON_NODES, ...PERSON_NODES_HANDLED_APART].forEach((root) =>
      assert.equal(db.get(`waybi/${root}/gone`), null, root),
    );
    PERSON_NODES.filter(
      (node) => !['points', 'inviteMisses'].includes(node),
    ).forEach((root) => assert.notEqual(db.get(`waybi/${root}/a`), null, root));
    // Their Waybi documents in Firestore go too; the site's users/{uid} is never touched.
    assert.deepEqual(reportsDeleted, ['gone'], 'their problem reports go too');
    assert.deepEqual(documentsDeleted.sort(), [
      'apps/waybi/accessRequests/gone',
      'apps/waybi/usage/gone',
    ]);
    // Their circle with nobody left is removed the way leaving removes it, and its id retired.
    assert.equal(db.get('waybi/circles/solo'), null);
    assert.equal(db.get('waybi/circleTombstones/solo'), true);
    // The shared circle stays for the others, without them.
    assert.deepEqual(
      Object.keys(db.get('waybi/circles/family/members') as object).sort(),
      ['a', 'b'],
    );
    assert.equal(db.get('waybi/access/a/gone'), null);
    assert.equal(db.get('waybi/access/b/gone'), null);
    assert.notEqual(db.get('waybi/access/a/b'), null);
    // Shares both ways and their mirrors are gone; the others' share stays.
    assert.equal(db.get('waybi/directTo/a/gone'), null);
    assert.equal(db.get('waybi/direct/b/gone'), null);
    assert.notEqual(db.get('waybi/direct/b/a'), null);
    // The invite code they made for family is gone with its entry, so the next member to invite gets a new one;
    // a's code stays.
    assert.equal(db.get('waybi/invites/GONE2345'), null);
    assert.equal(db.get('waybi/circleInvites/family'), null);
    assert.notEqual(db.get('waybi/invites/AAAA2345'), null);
    assert.notEqual(db.get('waybi/circleInvites/other'), null);
    // Their photo copy in the shared circle goes with them; a's stays.
    assert.equal(db.get('waybi/circlePhotos/family/gone'), null);
    assert.notEqual(db.get('waybi/circlePhotos/family/a'), null);
    // What family reads about their arrivals goes too, by the sweep itself.
    assert.equal(db.get('waybi/arrivalsOn/family/gone'), null);
    assert.equal(db.get('waybi/arrivalsOn/family/a'), true);
    assert.equal(db.get('waybi/circlePicture/family'), null);
    // Their id under the others' alerts, check-in asks and day history switches is gone; the rest stays.
    PERSON_KEYS_UNDER_OTHERS.forEach((path) => {
      assert.equal(db.get(path('a', 'gone')), null, path('a', 'gone'));
      // Also under someone they no longer shared anything with.
      assert.equal(db.get(path('left', 'gone')), null, path('left', 'gone'));
    });
    assert.notEqual(db.get('waybi/alertsFor/a/b'), null);
    assert.notEqual(db.get('waybi/checkIns/a/b'), null);
    assert.equal(db.get('waybi/historyOff/a/people/b'), true);
    assert.deepEqual(db.get('waybi/blocks'), { a: { sam: { at: 1 } } });
    // Nothing anywhere in the database still names them, as a key or a value.
    const naming: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (node === 'gone') naming.push(path);
      if (typeof node !== 'object' || node === null) return;
      Object.entries(node).forEach(([key, child]) => {
        if (key === 'gone') naming.push(`${path}/${key}`);
        walk(child, `${path}/${key}`);
      });
    };
    walk(db.get('waybi'), 'waybi');
    assert.deepEqual(naming, [], 'still names the deleted person');
    assert.notEqual(db.get('waybi/directTo/a/b'), null);
    // The log names four characters of the uid and counts, never a place.
    const done = lines.find((line) => line.event === 'waybi.deletion.deleted');
    assert.deepEqual(done?.fields, {
      uid: 'gone',
      circles: 2,
      shares: 2,
      kept: 'none',
    });
    assert.ok(
      lines.every((line) => !JSON.stringify(line.fields).includes('40.7')),
    );
  },
);

await check(
  "Someone who uses the site's other apps keeps the sign-in, without the phone number",
  async () => {
    const db = await seedWorld();
    const { account, deleted, phonesRemoved } = memoryAccount(['gone']);
    const { log } = memoryLog();
    await requestDeletion(db.store, 'gone', 1_000);
    await deleteDueAccounts(db.store, account, 1_000 + DELETION_DELAY_MS, log);
    assert.deepEqual(deleted, []);
    assert.deepEqual(phonesRemoved, ['gone']);
    // The same sign-in can come back, so who blocked them still has, without their name.
    assert.deepEqual(db.get('waybi/blocks'), {
      a: { gone: { at: 1 }, sam: { at: 1 } },
      old: { gone: { at: 1 } },
    });
    assert.equal(db.get('waybi/circles/family/members/gone'), null);
    assert.equal(db.get('waybi/deletions/gone'), null);
  },
);

await check(
  'A request cancelled before the sweep deletes nothing',
  async () => {
    const db = await seedWorld();
    const { account, deleted } = memoryAccount();
    const { log } = memoryLog();
    await requestDeletion(db.store, 'gone', 1_000);
    await cancelDeletion(db.store, 'gone');
    const counts = await deleteDueAccounts(
      db.store,
      account,
      1_000 + DELETION_DELAY_MS + DAY,
      log,
    );
    assert.equal(counts.deleted, 0);
    assert.deepEqual(deleted, []);
    assert.notEqual(db.get('waybi/circles/family/members/gone'), null);
  },
);

await check(
  'A sweep that fails part way is logged, refuses a cancel, and the next one finishes',
  async () => {
    const db = await seedWorld();
    const { account, deleted, state } = memoryAccount();
    const { log, lines } = memoryLog();
    await requestDeletion(db.store, 'gone', 1_000);
    await requestDeletion(db.store, 'a', 2_000);
    state.fail = 1;
    const due = 2_000 + DELETION_DELAY_MS;
    const first = await deleteDueAccounts(db.store, account, due, log);
    // One failure doesn't stop the next account.
    assert.deepEqual(first, { due: 2, deleted: 1, failed: 1 });
    assert.deepEqual(deleted, ['a']);
    const failed = lines.find((line) => line.event === 'waybi.deletion.failed');
    assert.deepEqual(failed?.fields, {
      uid: 'gone',
      name: 'Error',
      code: 'auth/internal-error',
    });
    assert.equal(typeof db.get('waybi/deletions/gone/startedAt'), 'number');
    assert.equal(await cancelDeletion(db.store, 'gone'), 'started');
    assert.notEqual(db.get('waybi/deletions/gone'), null);
    const second = await deleteDueAccounts(db.store, account, due + 1, log);
    assert.deepEqual(second, { due: 1, deleted: 1, failed: 0 });
    assert.deepEqual(deleted, ['a', 'gone']);
    assert.equal(db.get('waybi/deletions'), null);
    // With both gone, the family circle holds only b.
    assert.deepEqual(
      Object.keys(db.get('waybi/circles/family/members') as object),
      ['b'],
    );
  },
);

await check(
  'A malformed request deletes nothing and is cleared, so it never jams the sweep',
  async () => {
    const db = memoryStore({
      waybi: { deletions: { odd: { deleteAt: 1 } } },
    });
    const { account, deleted } = memoryAccount();
    const { log } = memoryLog();
    const counts = await deleteDueAccounts(db.store, account, 10, log);
    assert.deepEqual(counts, { due: 1, deleted: 0, failed: 0 });
    assert.deepEqual(deleted, []);
    assert.equal(db.get('waybi/deletions/odd'), null);
  },
);

// The phone's side (native/waybi/src/account/accountGone.ts): an open app finds out its account was deleted, rather
// than showing Home as signed in for up to an hour (Mac check of #1660).
await check(
  'the phone signs out when a reload says the account is gone or turned off, and only then',
  () => {
    assert.equal(isAccountGoneCode('auth/user-not-found'), true);
    assert.equal(isAccountGoneCode('auth/user-disabled'), true);
    assert.equal(isAccountGoneCode('auth/network-request-failed'), false);
    assert.equal(isAccountGoneCode('auth/user-token-expired'), false);
    assert.equal(isAccountGoneCode(undefined), false);
  },
);

await check(
  'the phone asks on start and on a return, at most once a minute',
  () => {
    const now = 10 * DAY;
    assert.equal(isRecheckDue(null, now), true);
    assert.equal(isRecheckDue(now - RECHECK_EVERY_MS + 1, now), false);
    assert.equal(isRecheckDue(now - RECHECK_EVERY_MS, now), true);
  },
);

await check(
  'a request the sweep took signs the phone out; a cancelled one does not',
  () => {
    const now = 20 * DAY;
    const due = { deleteAt: now - 1000, startedAt: null };
    const started = { deleteAt: now - 1000, startedAt: now - 500 };
    const waiting = { deleteAt: now + DAY, startedAt: null };
    assert.equal(deletionRan(due, null, now, null), true, 'gone after its day');
    assert.equal(
      deletionRan(started, null, now, now - 10),
      true,
      'gone once started, even right after a cancel tap',
    );
    assert.equal(
      deletionRan(waiting, null, now, null),
      false,
      'gone before its day is a cancel',
    );
    assert.equal(
      deletionRan(due, null, now, now - 10),
      false,
      'gone just after a cancel tap here is that cancel',
    );
    assert.equal(
      deletionRan(due, null, now, now - CANCEL_GRACE_MS - 1),
      true,
      'an old cancel tap is not this one',
    );
    assert.equal(deletionRan(due, due, now, null), false, 'still there');
    assert.equal(deletionRan(null, null, now, null), false, 'never seen one');
  },
);

// Every per-person node in the rules is on the deletion job's lists, so a lane adding one can't forget it.
const listedNodes = [...PERSON_NODES, ...PERSON_NODES_HANDLED_APART];
const fixture = (name: string) =>
  readFileSync(
    new URL(`./fixtures/waybiDeletion/${name}`, import.meta.url),
    'utf8',
  );

await check(
  'every waybi/<node>/$uid in database.rules.json is deleted with the account',
  () => {
    const rules = JSON.parse(
      readFileSync(
        new URL('../../database.rules.json', import.meta.url),
        'utf8',
      ),
    );
    const unlisted = missing(personNodesInDatabaseRules(rules), listedNodes);
    assert.deepEqual(
      unlisted,
      [],
      `add ${unlisted.join(', ')} to PERSON_NODES in functions/src/apps/waybi/accountDeletion.ts`,
    );
  },
);

await check(
  "every waybi/<node> the app or functions name is deleted with the account or listed as not a person's",
  () => {
    const files = execFileSync(
      'git',
      ['ls-files', 'functions/src', 'native/waybi/src'],
      { encoding: 'utf8', cwd: new URL('../..', import.meta.url) },
    )
      .split('\n')
      .filter((file) => /\.(ts|tsx)$/.test(file));
    const named = new Set(
      files.flatMap((file) =>
        waybiNodesInCode(
          readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'),
        ),
      ),
    );
    const unlisted = missing([...named].sort(), [
      ...listedNodes,
      ...NODES_NOT_KEYED_BY_PERSON,
    ]);
    assert.deepEqual(
      unlisted,
      [],
      `add ${unlisted.join(', ')} to PERSON_NODES (or NODES_NOT_KEYED_BY_PERSON) in functions/src/apps/waybi/accountDeletion.ts`,
    );
  },
);

await check('the code scan finds a node the rules keep Admin-only', () => {
  assert.deepEqual(
    waybiNodesInCode(
      'root.child(`waybi/breaks/${uid}`); ref: "/waybi/alertsFor/{viewer}"',
    ),
    ['alertsFor', 'breaks'],
  );
});

await check(
  'every /apps/waybi/<collection>/{uid} in firestore.rules is deleted with the account',
  () => {
    const rules = readFileSync(
      new URL('../../firestore.rules', import.meta.url),
      'utf8',
    );
    const unlisted = missing(
      personCollectionsInFirestoreRules(rules),
      PERSON_DOCUMENT_COLLECTIONS,
    );
    assert.deepEqual(
      unlisted,
      [],
      `add ${unlisted.join(', ')} to PERSON_DOCUMENT_COLLECTIONS in functions/src/apps/waybi/accountDeletion.ts`,
    );
  },
);

await check(
  'the rules scan catches a new per-person node the lists miss',
  () => {
    const rules = JSON.parse(fixture('database.rules.with-new-node.json'));
    assert.deepEqual(personNodesInDatabaseRules(rules), [
      'deletions',
      'live',
      'notesForLater',
    ]);
    assert.deepEqual(missing(personNodesInDatabaseRules(rules), listedNodes), [
      'notesForLater',
    ]);
    const firestore = fixture('firestore.rules.with-new-collection');
    assert.deepEqual(
      missing(
        personCollectionsInFirestoreRules(firestore),
        PERSON_DOCUMENT_COLLECTIONS,
      ),
      ['savedSearches'],
    );
  },
);

await check(
  'two checks that both find the account gone on a cold start sign out once, with no false error',
  async () => {
    let started = 0;
    let signedIn = true;
    const signOut = oneAtATime(async () => {
      started += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (!signedIn)
        throw Object.assign(new Error('no user'), {
          code: 'auth/no-current-user',
        });
      signedIn = false;
    });
    await Promise.all([signOut(), signOut()]);
    assert.equal(started, 1);
    // A later one after the first finished: nobody is signed in, which is not a failure to show.
    const late = await signOut().then(
      () => null,
      (error: { code?: string }) => error.code,
    );
    assert.equal(isAlreadySignedOutCode(late ?? undefined), true);
    assert.equal(isAlreadySignedOutCode('auth/network-request-failed'), false);
  },
);

await check(
  'deleting an account removes the power saving marks: the spot (saverAtMs) and the phone rows (powerSaveAt)',
  () => {
    // Both live inside nodes deleted whole: `waybi/live/{uid}` and `waybi/devices/{uid}` (Dec 29).
    assert.ok(PERSON_NODES.includes('live'));
    assert.ok(PERSON_NODES.includes('devices'));
  },
);

console.log(`waybi deletion checks passed (${passed})`);
