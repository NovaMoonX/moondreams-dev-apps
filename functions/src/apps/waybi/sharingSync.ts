import { blockPath, grantUnlessBlocked } from './blocks.js';
import {
  bestCircleGrant,
  isSameGrant,
  readAccessGrant,
  readHistoryOff,
  readMemberRecord,
  type AccessGrant,
  type MemberRecord,
} from './sharingGrants.js';

/** The few Realtime Database calls the sync needs, so it runs the same against the Admin SDK and a test's map. */
export type SharingStore = {
  read: (path: string) => Promise<unknown>;
  /** Writes `value` at `path`, or removes it when `value` is null. */
  write: (path: string, value: unknown) => Promise<void>;
  /**
   * A Realtime Database transaction on `path`: `update` gets the value there and returns the new one (null removes
   * it) or `undefined` to abort. It may be called more than once, first with a cached guess (often null), so it must
   * be pure, and it never aborts on null: returning a value sends the guess to the server, which runs `update` again
   * with the real value when they differ. Resolves to whether it committed.
   */
  transaction: (
    path: string,
    update: (current: unknown) => unknown,
  ) => Promise<boolean>;
};

/** Where the sync reports what needs a look: ids and counts only, never a place. */
export type SharingLog = {
  warn: (event: string, fields: Record<string, string | number>) => void;
};

/** The most circles one person can be in; a join past it is undone by the sync. */
export const MAX_CIRCLES_PER_PERSON = 20;
/** The most people one circle can hold; a join past it is undone by the sync. */
export const MAX_MEMBERS_PER_CIRCLE = 50;

const SETTLE_ROUNDS = 3;

const keysOf = (value: unknown) =>
  typeof value === 'object' && value !== null ? Object.keys(value) : [];

const childOf = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;

const tombstonePath = (cid: string) => `waybi/circleTombstones/${cid}`;

/** What one pass of the sync reads: the circle written, the person, and every other circle the person is in. */
type View = {
  isMember: boolean;
  indexed: boolean;
  circleExists: boolean;
  tombstoned: boolean;
  /** Everyone left in the circle that was written. */
  cidMembers: string[];
  /** Each circle the person is in (the written one included), with its member records. */
  rosters: Map<string, Map<string, MemberRecord>>;
  /** Everyone the person's grants name, which a person who left must still settle with. */
  granted: string[];
  /** Blocks between the person and the others, as `owner/person` (blocks.ts). */
  blocked: Set<string>;
  /** Each owner's day history switches (`waybi/historyOff/{owner}`), for the person and everyone they settle with. */
  historyOff: Map<string, unknown>;
  truncated: boolean;
};

const historyOffPath = (owner: string) => `waybi/historyOff/${owner}`;

/**
 * An owner's day history choices as one value for `readHistoryOff`: the switches (`waybi/historyOff`), when they first
 * said yes to sharing their day (`waybi/historyStart`) and the people they said yes to one by one (`waybi/historyYes`).
 */
async function readHistoryChoices(store: SharingStore, owner: string) {
  const [off, start, yes] = await Promise.all([
    store.read(historyOffPath(owner)),
    store.read(`waybi/historyStart/${owner}`),
    store.read(`waybi/historyYes/${owner}`),
  ]);
  const parts =
    typeof off === 'object' && off !== null
      ? (off as Record<string, unknown>)
      : {};
  return { ...parts, start, yes };
}

/** The day history choices of each of `owners`, read once a pass. */
async function readHistoryOffs(store: SharingStore, owners: string[]) {
  const values = await Promise.all(
    owners.map((owner) => readHistoryChoices(store, owner)),
  );
  return new Map(owners.map((owner, i) => [owner, values[i]]));
}

const readRoster = (members: unknown) =>
  new Map(
    keysOf(members).flatMap((member) => {
      const record = readMemberRecord(childOf(members, member));
      return record ? [[member, record] as const] : [];
    }),
  );

// Each member list is read once a pass; the written circle's also gives the person's own record.
async function readView(
  store: SharingStore,
  cid: string,
  uid: string,
): Promise<View> {
  const [circle, indexed, index, tombstone, grants] = await Promise.all([
    store.read(`waybi/circles/${cid}`),
    store.read(`waybi/userCircles/${uid}/${cid}`),
    store.read(`waybi/userCircles/${uid}`),
    store.read(tombstonePath(cid)),
    store.read(`waybi/access/${uid}`),
  ]);
  const members = childOf(circle, 'members');
  const roster = readRoster(members);
  const others = keysOf(index)
    .filter((other) => other !== cid)
    .sort();
  const kept = others.slice(0, MAX_CIRCLES_PER_PERSON);
  const lists = await Promise.all(
    kept.map((other) => store.read(`waybi/circles/${other}/members`)),
  );
  const rosters = new Map([[cid, roster]]);
  kept.forEach((other, i) => rosters.set(other, readRoster(lists[i])));
  const cidMembers = keysOf(members);
  const granted = keysOf(grants);
  const people = [...new Set([...cidMembers, ...granted])].filter(
    (other) => other !== uid,
  );
  const [mine, theirs] = await Promise.all([
    store.read(`waybi/blocks/${uid}`),
    Promise.all(people.map((other) => store.read(blockPath(other, uid)))),
  ]);
  return {
    isMember: roster.has(uid),
    indexed: indexed === true,
    circleExists: circle !== null && circle !== undefined,
    tombstoned: tombstone === true,
    cidMembers,
    rosters,
    granted,
    blocked: new Set([
      ...keysOf(mine).map((other) => `${uid}/${other}`),
      ...people.flatMap((other, i) =>
        (theirs[i] ?? null) === null ? [] : [`${other}/${uid}`],
      ),
    ]),
    historyOff: await readHistoryOffs(store, [
      ...new Set([uid, ...cidMembers, ...granted]),
    ]),
    truncated: others.length > kept.length,
  };
}

/**
 * The grant `owner`'s shared circles give `viewer`, with the owner's day history switches for that viewer; none when
 * `owner` blocked them. Every grant is made here, so no sync can hand one back past a block.
 */
function grantBetween(
  rosters: Map<string, Map<string, MemberRecord>>,
  owner: string,
  viewer: string,
  nowMs: number,
  historyOff: Map<string, unknown>,
  isBlocked: boolean,
): AccessGrant | null {
  const grant = bestCircleGrant(
    [...rosters].flatMap(([cid, roster]) => {
      const record = roster.get(owner);
      return record && roster.has(viewer) ? [{ cid, owner: record }] : [];
    }),
    nowMs,
    readHistoryOff(historyOff.get(owner) ?? null, viewer),
  );
  return grantUnlessBlocked(grant, isBlocked);
}

/** Every pair this run settles, as `owner/viewer`, with the grant its circles back now (null for none). */
function grantsFor(
  view: View,
  uid: string,
  nowMs: number,
): Map<string, AccessGrant | null> {
  const others = new Set([
    ...view.cidMembers,
    ...(view.isMember ? [] : view.granted),
  ]);
  others.delete(uid);
  const grantFrom = (owner: string, viewer: string) =>
    grantBetween(
      view.rosters,
      owner,
      viewer,
      nowMs,
      view.historyOff,
      view.blocked.has(`${owner}/${viewer}`),
    );
  const wanted = new Map<string, AccessGrant | null>();
  [...others].sort().forEach((other) => {
    wanted.set(`${uid}/${other}`, grantFrom(uid, other));
    wanted.set(`${other}/${uid}`, grantFrom(other, uid));
  });
  return wanted;
}

// A pair one pass settles and the other doesn't counts as no grant, so a grant this run just removed (and so no
// longer lists) doesn't read as a change.
function sameGrants(
  a: Map<string, AccessGrant | null>,
  b: Map<string, AccessGrant | null>,
) {
  return [...new Set([...a.keys(), ...b.keys()])].every((pair) =>
    isSameGrant(a.get(pair) ?? null, b.get(pair) ?? null),
  );
}

/** Writes the grants that differ from what is stored now, and returns how many it wrote. */
async function writeChanged(
  store: SharingStore,
  wanted: Map<string, AccessGrant | null>,
): Promise<number> {
  const pairs = [...wanted.keys()];
  const stored = await Promise.all(
    pairs.map((pair) => store.read(`waybi/access/${pair}`)),
  );
  const changed = pairs.filter(
    (pair, i) =>
      !isSameGrant(readAccessGrant(stored[i]), wanted.get(pair) ?? null),
  );
  await Promise.all(
    changed.map((pair) =>
      store.write(`waybi/access/${pair}`, wanted.get(pair) ?? null),
    ),
  );
  return changed.length;
}

/**
 * Removes a circle nobody is left in, with its invite code and any places left in it. The tombstone goes first, so no
 * client can make a circle under the id again (the create rule refuses one), and the delete is a transaction that gives
 * up when anyone is in the circle by then.
 */
async function removeEmptyCircle(
  store: SharingStore,
  cid: string,
  tombstoned: boolean,
) {
  if (!tombstoned) await store.write(tombstonePath(cid), true);
  const removed = await store.transaction(`waybi/circles/${cid}`, (current) =>
    keysOf(childOf(current, 'members')).length === 0 ? null : undefined,
  );
  // Places left with the circle go with it: nobody can read them any more, and they hold where people live.
  if (removed) await store.transaction(`waybi/circlePlaces/${cid}`, () => null);
  if (removed) await store.write(`waybi/circlePhotos/${cid}`, null);
  if (removed) await store.write(`waybi/circlePicture/${cid}`, null);
  if (removed) await removeCircleInvites(store, cid);
}

/** Removes a circle's invite code and its entry, so a code never outlives its circle. */
export async function removeCircleInvites(store: SharingStore, cid: string) {
  const entry = await store.read(`waybi/circleInvites/${cid}`);
  if (entry === null) return;
  const code = childOf(entry, 'code');
  if (typeof code === 'string')
    await store.write(`waybi/invites/${code}`, null);
  await store.write(`waybi/circleInvites/${cid}`, null);
}

/**
 * A join that takes the person past `MAX_CIRCLES_PER_PERSON` or the circle past `MAX_MEMBERS_PER_CIRCLE` is undone.
 * The transaction removes only the record that was read (same `joinedAt`), and the removal's own run settles the rest.
 */
async function refuseJoinPastCaps(
  store: SharingStore,
  cid: string,
  uid: string,
  log: SharingLog,
): Promise<boolean> {
  const path = `waybi/circles/${cid}/members/${uid}`;
  const [members, index] = await Promise.all([
    store.read(`waybi/circles/${cid}/members`),
    store.read(`waybi/userCircles/${uid}`),
  ]);
  const record = readMemberRecord(childOf(members, uid));
  if (!record) return false;
  const circles = keysOf(index).filter((other) => other !== cid).length + 1;
  const memberCount = keysOf(members).length;
  if (
    circles <= MAX_CIRCLES_PER_PERSON &&
    memberCount <= MAX_MEMBERS_PER_CIRCLE
  )
    return false;
  await store.transaction(path, (current) =>
    current === null || readMemberRecord(current)?.joinedAt === record.joinedAt
      ? null
      : undefined,
  );
  log.warn('waybi.sharing.joinPastCap', {
    cid,
    uid,
    circles,
    members: memberCount,
  });
  return true;
}

/** Thrown when a run's inputs kept moving for every pass; the next write to them runs the sync again. */
export class SharingNotSettled extends Error {
  constructor() {
    super('waybi sharing did not settle');
    this.name = 'SharingNotSettled';
  }
}

const quietLog: SharingLog = { warn: () => {} };

/**
 * After a member record changes (joined, left, removed, new level or break): keeps the person's circle list and the
 * grants between them and everyone they share the circle with right in both directions, and removes a circle nobody
 * is left in. Each pass reads the person's circles once, works every pair's grant out in memory, writes only the
 * grants that changed, and reads again: when the result moved it runs another pass, and after `SETTLE_ROUNDS` it logs
 * and throws, leaving it to the next write to run again. Every pass works from what is stored, so a rerun is
 * safe. `joined` (the record is new) also checks the caps. Returns how many grants it wrote.
 */
export async function syncMember(
  store: SharingStore,
  cid: string,
  uid: string,
  {
    joined = false,
    log = quietLog,
  }: { joined?: boolean; log?: SharingLog } = {},
): Promise<number> {
  if (joined && (await refuseJoinPastCaps(store, cid, uid, log))) return 0;
  // One clock for the whole run, so a Go Live ending between passes never reads as a change.
  const nowMs = Date.now();
  const settle = async (
    view: View,
    round: number,
    written: number,
  ): Promise<number> => {
    if (view.indexed !== view.isMember)
      await store.write(
        `waybi/userCircles/${uid}/${cid}`,
        view.isMember ? true : null,
      );
    // Their photo's copy in a circle they left goes with them: only the circle's members could see it.
    if (
      !view.isMember &&
      (await store.read(`waybi/circlePhotos/${cid}/${uid}`)) !== null
    )
      await store.write(`waybi/circlePhotos/${cid}/${uid}`, null);
    // So does a photo they gave the circle itself; it goes back to its ready-made picture. A ready-made pick stays.
    if (
      !view.isMember &&
      (await store.read(`waybi/circlePicture/${cid}/by`)) === uid
    )
      await store.transaction(`waybi/circlePicture/${cid}`, (current) =>
        current === null || childOf(current, 'by') === uid ? null : undefined,
      );
    if (view.cidMembers.length === 0 && (view.circleExists || !view.tombstoned))
      await removeEmptyCircle(store, cid, view.tombstoned);
    const wanted = grantsFor(view, uid, nowMs);
    const total = written + (await writeChanged(store, wanted));
    const next = await readView(store, cid, uid);
    const settled =
      next.isMember === view.isMember &&
      next.indexed === next.isMember &&
      (next.cidMembers.length > 0 || !next.circleExists) &&
      sameGrants(wanted, grantsFor(next, uid, nowMs));
    if (settled) {
      if (next.truncated)
        log.warn('waybi.sharing.circleListTruncated', {
          uid,
          kept: MAX_CIRCLES_PER_PERSON,
        });
      return total;
    }
    if (round >= SETTLE_ROUNDS) {
      log.warn('waybi.sharing.notSettled', { cid, uid, rounds: round });
      throw new SharingNotSettled();
    }
    return settle(next, round + 1, total);
  };
  return settle(await readView(store, cid, uid), 1, 0);
}

/**
 * After `owner` blocks or unblocks `viewer`: puts right the one grant a block changes, what `owner` shows `viewer`.
 * What `viewer` shows `owner` is left as it is, so nothing on their side moves (blocks.ts). Reads again after writing,
 * as `syncMember` does. Returns how many times it wrote.
 */
export async function syncBlock(
  store: SharingStore,
  owner: string,
  viewer: string,
  log: SharingLog = quietLog,
): Promise<number> {
  const nowMs = Date.now();
  const wanted = async () => {
    const [index, block, choices] = await Promise.all([
      store.read(`waybi/userCircles/${owner}`),
      store.read(blockPath(owner, viewer)),
      readHistoryChoices(store, owner),
    ]);
    const cids = keysOf(index).sort().slice(0, MAX_CIRCLES_PER_PERSON);
    const lists = await Promise.all(
      cids.map(async (cid) => {
        const [mine, theirs] = await Promise.all(
          [owner, viewer].map((uid) =>
            store.read(`waybi/circles/${cid}/members/${uid}`),
          ),
        );
        return [
          cid,
          readRoster({ [owner]: mine, [viewer]: theirs }),
        ] as const;
      }),
    );
    // With their day history choices, so an unblock gives back the day too, not only the spot.
    return grantBetween(
      new Map(lists),
      owner,
      viewer,
      nowMs,
      new Map([[owner, choices]]),
      (block ?? null) !== null,
    );
  };
  const settle = async (round: number, written: number): Promise<number> => {
    const grant = await wanted();
    const total =
      written +
      (await writeChanged(store, new Map([[`${owner}/${viewer}`, grant]])));
    if (isSameGrant(grant, await wanted())) return total;
    if (round >= SETTLE_ROUNDS) {
      log.warn('waybi.sharing.notSettled', { owner, viewer, rounds: round });
      throw new SharingNotSettled();
    }
    return settle(round + 1, total);
  };
  return settle(1, 0);
}

/**
 * After the owner turns day history off or back on for a person or a circle (`waybi/historyOff/{owner}`), first says
 * yes to sharing their day (`waybi/historyStart`) or says yes to one person (`waybi/historyYes`): rewrites
 * the owner's grant to everyone they share a circle with, so the `history` part points at a circle that still grants
 * the day (or is gone). The rules re-check the switches at read time, so until this runs a switch can only refuse a
 * read, never widen one. Only the owner's side moves; settles like `syncMember`. Returns how many grants it wrote.
 */
export async function syncHistoryOff(
  store: SharingStore,
  owner: string,
  log: SharingLog = quietLog,
): Promise<number> {
  const nowMs = Date.now();
  const read = async () => {
    const [index, grants, historyOff, blocks] = await Promise.all([
      store.read(`waybi/userCircles/${owner}`),
      store.read(`waybi/access/${owner}`),
      readHistoryChoices(store, owner),
      store.read(`waybi/blocks/${owner}`),
    ]);
    const cids = keysOf(index).sort().slice(0, MAX_CIRCLES_PER_PERSON);
    const lists = await Promise.all(
      cids.map((cid) => store.read(`waybi/circles/${cid}/members`)),
    );
    const rosters = new Map(cids.map((cid, i) => [cid, readRoster(lists[i])]));
    const viewers = new Set([
      ...[...rosters.values()].flatMap((roster) => [...roster.keys()]),
      ...keysOf(grants),
    ]);
    viewers.delete(owner);
    const offs = new Map([[owner, historyOff]]);
    const blocked = new Set(keysOf(blocks));
    return new Map(
      [...viewers]
        .sort()
        .map((viewer) => [
          `${owner}/${viewer}`,
          grantBetween(
            rosters,
            owner,
            viewer,
            nowMs,
            offs,
            blocked.has(viewer),
          ),
        ]),
    );
  };
  const settle = async (
    wanted: Map<string, AccessGrant | null>,
    round: number,
    written: number,
  ): Promise<number> => {
    const total = written + (await writeChanged(store, wanted));
    const next = await read();
    if (sameGrants(wanted, next)) return total;
    if (round >= SETTLE_ROUNDS) {
      log.warn('waybi.sharing.notSettled', { owner, rounds: round });
      throw new SharingNotSettled();
    }
    return settle(next, round + 1, total);
  };
  return settle(await read(), 1, 0);
}

const untilOf = (value: unknown) => {
  const until = childOf(value, 'until');
  return typeof until === 'number' ? until : null;
};

/**
 * Mirrors a direct share that hasn't ended into the viewer's own list (`waybi/directTo/{viewer}/{owner}`), so they
 * can find it, reading the share again after writing so one ended mid-run is not brought back. Also removes the
 * viewer's entries whose end time has passed, each in a transaction that gives up if the entry was renewed meanwhile.
 * Returns whether it wrote.
 */
export async function syncDirectShare(
  store: SharingStore,
  owner: string,
  viewer: string,
  now: number,
  log: SharingLog = quietLog,
): Promise<boolean> {
  const sharePath = `waybi/direct/${owner}/${viewer}`;
  const path = `waybi/directTo/${viewer}/${owner}`;
  const liveUntil = (value: unknown) => {
    const until = untilOf(value);
    return until !== null && until > now ? until : null;
  };
  const mirror = async (round: number, wrote: boolean): Promise<boolean> => {
    const until = liveUntil(await store.read(sharePath));
    const needsWrite = untilOf(await store.read(path)) !== until;
    if (needsWrite) await store.write(path, until === null ? null : { until });
    if (liveUntil(await store.read(sharePath)) === until)
      return wrote || needsWrite;
    if (round >= SETTLE_ROUNDS) {
      log.warn('waybi.sharing.notSettled', { owner, viewer, rounds: round });
      throw new SharingNotSettled();
    }
    return mirror(round + 1, wrote || needsWrite);
  };
  const wrote = await mirror(1, false);
  const list = await store.read(`waybi/directTo/${viewer}`);
  const ended = keysOf(list).filter((other) => {
    const until = untilOf(childOf(list, other));
    return until !== null && until <= now;
  });
  await Promise.all(
    ended.map((other) =>
      store.transaction(`waybi/directTo/${viewer}/${other}`, (current) => {
        const until = untilOf(current);
        return until === null || until <= now ? null : undefined;
      }),
    ),
  );
  return wrote || ended.length > 0;
}
