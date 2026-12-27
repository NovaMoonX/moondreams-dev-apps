import assert from 'node:assert/strict';

import {
  askDelivery,
  blockPath,
  blockWrites,
  grantUnlessBlocked,
  hasBlocked,
  mayHearAbout,
} from '../../functions/src/apps/waybi/blocks.ts';
import type { InviteStore } from '../../functions/src/apps/waybi/invites.ts';
import {
  mayRemoveFrom,
  removeFromCircle,
} from '../../functions/src/apps/waybi/removeMember.ts';

// Blocking someone, and taking someone out of a circle, against an in-memory database. Run: npm run check:waybi-blocks

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

type Tree = Record<string, unknown>;

/** `onUpdate` runs before the first update lands, for what another phone writes in between. */
function memory(tree: Tree, onUpdate?: (set: (path: string, value: unknown) => void) => void) {
  const reads: string[] = [];
  const updates: Record<string, unknown>[] = [];
  const get = (path: string) =>
    path.split('/').reduce<unknown>((node, key) => (node as Tree | undefined)?.[key], tree) ?? null;
  const set = (path: string, value: unknown) => {
    const keys = path.split('/');
    const last = keys.pop() as string;
    const parent = keys.reduce<Tree>((node, key) => (node[key] ??= {}) as Tree, tree);
    if (value === null) delete parent[last];
    else parent[last] = value;
  };
  const store: InviteStore = {
    read: async (path) => {
      reads.push(path);
      return structuredClone(get(path));
    },
    write: async (path, value) => set(path, value),
    transaction: async () => {
      throw new Error('not used here');
    },
    update: async (values) => {
      if (updates.length === 0) onUpdate?.(set);
      updates.push(values);
      Object.entries(values).forEach(([path, value]) => set(path, value));
    },
  };
  return { store, get, reads, updates };
}

const NOW = Date.UTC(2026, 11, 27, 20);
const blocked = (...pairs: string[]) =>
  memory(
    pairs.reduce<Tree>((tree, pair) => {
      const [owner, person] = pair.split('>');
      const blocks = ((tree.waybi ??= {}) as Tree).blocks as Tree | undefined;
      (tree.waybi as Tree).blocks = { ...blocks, [owner]: { ...(blocks?.[owner] as Tree), [person]: { at: NOW } } };
      return tree;
    }, {}),
  );

await check('a block counts one way: who made it, not who it names', async () => {
  const { store } = blocked('nia>alex');
  assert.equal(await hasBlocked(store, 'nia', 'alex'), true);
  assert.equal(await hasBlocked(store, 'alex', 'nia'), false);
  assert.equal(await hasBlocked(store, 'nia', 'kai'), false);
});

await check('any record there counts, as the rules read it', async () => {
  const { store } = memory({ waybi: { blocks: { nia: { alex: true } } } });
  assert.equal(await hasBlocked(store, 'nia', 'alex'), true);
});

await check('a failed read is never taken as "not blocked"', async () => {
  const store = { read: () => Promise.reject(new Error('offline')) };
  await assert.rejects(hasBlocked(store, 'nia', 'alex'));
  await assert.rejects(mayHearAbout(store, 'nia', ['alex']));
  await assert.rejects(askDelivery(store, 'alex', 'nia'));
});

await check("a block takes away what the owner shows, and leaves the other person's own grant as it was", () => {
  const grant = { spot: { via: 'fam', from: 0 } };
  assert.equal(grantUnlessBlocked(grant, true), null);
  assert.equal(grantUnlessBlocked(grant, false), grant);
});

await check('nobody on either side of a block is notified about the other; the rest of the circle is', async () => {
  const { store } = blocked('nia>alex', 'mom>nia');
  assert.deepEqual(await mayHearAbout(store, 'nia', ['alex', 'kai', 'mom']), ['kai']);
  assert.deepEqual(await mayHearAbout(store, 'alex', ['nia', 'kai']), ['kai']);
});

await check('an ask from someone blocked is rehearsed, never refused; only the one who blocked is refused', async () => {
  const { store } = blocked('nia>alex');
  assert.equal(await askDelivery(store, 'alex', 'nia'), 'rehearse');
  assert.equal(await askDelivery(store, 'nia', 'alex'), 'refuse');
  assert.equal(await askDelivery(store, 'kai', 'nia'), 'send');
});

await check('two people who blocked each other: each is refused as the one who blocked', async () => {
  const { store } = blocked('nia>alex', 'alex>nia');
  assert.equal(await askDelivery(store, 'alex', 'nia'), 'refuse');
  assert.equal(await askDelivery(store, 'nia', 'alex'), 'refuse');
});

await check('a block costs the same reads as no block, so the wait says nothing', async () => {
  const counts = await Promise.all(
    [blocked('nia>alex'), blocked()].map(async ({ store, reads }) => {
      await askDelivery(store, 'alex', 'nia');
      await mayHearAbout(store, 'nia', ['alex']);
      return [...reads].sort();
    }),
  );
  assert.deepEqual(counts[0], counts[1]);
});

await check('blocking is one update, and touches nothing the other person can see but the share that ends', () => {
  const writes = blockWrites('nia', 'alex', NOW);
  assert.deepEqual(writes, { [blockPath('nia', 'alex')]: { at: NOW }, 'waybi/direct/nia/alex': null });
});

const member = (level = 'live') => ({ joinedAt: 1, level });
const family = (): Tree => ({
  waybi: {
    circles: {
      fam: { meta: { name: 'Family', createdBy: 'nia', createdAt: 1 }, members: { nia: member(), alex: member(), kai: member() } },
      left: { meta: { name: 'Old', createdBy: 'nia', createdAt: 1 }, members: { alex: member(), kai: member() } },
    },
    userCircles: { alex: { fam: true, left: true }, nia: { fam: true }, kai: { fam: true, left: true } },
    circlePhotos: { fam: { alex: { jpeg: 'x' }, kai: { jpeg: 'y' } } },
    placeQuiet: { alex: { fam: { p2: true }, left: { p9: true } } },
    circlePlaces: { fam: { p1: { name: 'Alex home', createdBy: 'alex' }, p2: { name: 'School', createdBy: 'kai' } } },
    userPlaces: { alex: { p1: { name: 'Alex home', circles: { fam: true, left: true } } } },
    circleInvites: { fam: { code: 'K7Q4MD', expiresAt: NOW } },
    invites: { K7Q4MD: { cid: 'fam' }, OTHER2: { cid: 'left' } },
  },
});
const waybi = (get: (path: string) => unknown, path: string) => get(`waybi/${path}`);

await check('only the person who made the circle, and is still in it, may remove someone', () => {
  const { fam, left } = (family().waybi as Tree).circles as Record<string, unknown>;
  assert.equal(mayRemoveFrom(fam, 'nia'), true);
  assert.equal(mayRemoveFrom(fam, 'kai'), false);
  assert.equal(mayRemoveFrom(left, 'nia'), false, 'made it, then left');
  assert.equal(mayRemoveFrom(null, 'nia'), false);
  assert.equal(mayRemoveFrom({ members: { constructor: member() } }, 'nia'), false);
});

await check('everyone else gets one answer, whether the circle is there or not, and nothing changes', async () => {
  for (const [caller, cid] of [['kai', 'fam'], ['stranger', 'fam'], ['nia', 'left'], ['nia', 'nowhere'], ['nia', 'fam/members'], ['nia', 7]] as const) {
    const { store, updates } = memory(family());
    assert.deepEqual(await removeFromCircle(store, { caller, cid, uid: 'alex' }), { ok: false, reason: 'not-allowed' });
    assert.equal(updates.length, 0);
  }
});

await check('the maker removes neither themselves nor someone who is not there', async () => {
  const { store, updates } = memory(family());
  assert.deepEqual(await removeFromCircle(store, { caller: 'nia', cid: 'fam', uid: 'nia' }), { ok: false, reason: 'yourself' });
  for (const uid of ['mom', 'alex/level', '__proto__', 'toString', null])
    assert.deepEqual(await removeFromCircle(store, { caller: 'nia', cid: 'fam', uid }), { ok: false, reason: 'not-in-circle' });
  assert.equal(updates.length, 0);
});

await check('removing someone takes everything of theirs there in the one update that ends their membership', async () => {
  const { store, get, updates } = memory(family());
  assert.deepEqual(await removeFromCircle(store, { caller: 'nia', cid: 'fam', uid: 'alex' }), { ok: true });
  // Everything the person could still use is in the first update; the second only forgets which code was the circle's.
  assert.deepEqual(updates.slice(1), [{ 'waybi/circleInvites/fam': null, 'waybi/invites/K7Q4MD': null }]);
  for (const path of ['circles/fam/members/alex', 'userCircles/alex/fam', 'circlePhotos/fam/alex', 'placeQuiet/alex/fam',
    'circlePlaces/fam/p1', 'userPlaces/alex/p1/circles/fam', 'circleInvites/fam', 'invites/K7Q4MD'])
    assert.equal(waybi(get, path), null, path);
});

await check('what is not theirs, or not in this circle, stays', async () => {
  const { store, get } = memory(family());
  await removeFromCircle(store, { caller: 'nia', cid: 'fam', uid: 'alex' });
  assert.deepEqual(Object.keys(waybi(get, 'circles/fam/members') as Tree), ['nia', 'kai']);
  for (const path of ['circlePlaces/fam/p2', 'userPlaces/alex/p1/name', 'userPlaces/alex/p1/circles/left',
    'userCircles/alex/left', 'placeQuiet/alex/left', 'circlePhotos/fam/kai', 'invites/OTHER2', 'circles/left/members/alex'])
    assert.notEqual(waybi(get, path), null, path);
});

await check('a place or a new code that lands just before the update goes too', async () => {
  const { store, get } = memory(family(), (set) => {
    set('waybi/circlePlaces/fam/p3', { name: 'Late', createdBy: 'alex' });
    set('waybi/invites/K7Q4MD', null);
    set('waybi/circleInvites/fam', { code: 'NEWCDE' });
    set('waybi/invites/NEWCDE', { cid: 'fam', createdBy: 'alex' });
  });
  await removeFromCircle(store, { caller: 'nia', cid: 'fam', uid: 'alex' });
  for (const path of ['circlePlaces/fam/p3', 'circleInvites/fam', 'invites/NEWCDE']) assert.equal(waybi(get, path), null, path);
});

console.log(`\n${passed} checks passed`);
