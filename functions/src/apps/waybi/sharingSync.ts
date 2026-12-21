import {
  bestCircleGrant,
  isSameGrant,
  readAccessGrant,
  readMemberRecord,
  type AccessGrant,
  type SharedCircle,
} from './sharingGrants.js';

/** The few Realtime Database calls the sync needs, so it runs the same against the Admin SDK and a test's map. */
export type SharingStore = {
  read: (path: string) => Promise<unknown>;
  /** Writes `value` at `path`, or removes it when `value` is null. */
  write: (path: string, value: unknown) => Promise<void>;
};

const SETTLE_ROUNDS = 3;

const keysOf = (value: unknown) =>
  typeof value === 'object' && value !== null ? Object.keys(value) : [];

async function readShared(
  store: SharingStore,
  owner: string,
  viewer: string,
): Promise<SharedCircle[]> {
  const indexes = await Promise.all([
    store.read(`waybi/userCircles/${owner}`),
    store.read(`waybi/userCircles/${viewer}`),
  ]);
  const cids = [...new Set(indexes.flatMap(keysOf))].sort();
  const circles = await Promise.all(
    cids.map(async (cid) => {
      const [ownerRecord, viewerRecord] = await Promise.all([
        store.read(`waybi/circles/${cid}/members/${owner}`),
        store.read(`waybi/circles/${cid}/members/${viewer}`),
      ]);
      const record = readMemberRecord(ownerRecord);
      return record && readMemberRecord(viewerRecord)
        ? { cid, owner: record }
        : null;
    }),
  );
  return circles.filter((circle) => circle !== null);
}

/**
 * Makes `waybi/access/{owner}/{viewer}` match the circles the two share now, and reports whether it wrote. It reads
 * its inputs again after writing and starts over when they moved, so two triggers racing on one pair end agreeing.
 */
export async function settlePair(
  store: SharingStore,
  owner: string,
  viewer: string,
): Promise<boolean> {
  const path = `waybi/access/${owner}/${viewer}`;
  const settle = async (round: number, wrote: boolean): Promise<boolean> => {
    const shared = await readShared(store, owner, viewer);
    const grant: AccessGrant | null = bestCircleGrant(shared);
    const stored = readAccessGrant(await store.read(path));
    const needsWrite = !isSameGrant(stored, grant);
    if (needsWrite) await store.write(path, grant);
    const again = await readShared(store, owner, viewer);
    const moved = JSON.stringify(again) !== JSON.stringify(shared);
    return moved && round < SETTLE_ROUNDS
      ? settle(round + 1, wrote || needsWrite)
      : wrote || needsWrite;
  };
  return settle(1, false);
}

/**
 * After a member record changes (joined, left, removed, new level or break): keeps the person's circle list and the
 * grants between them and everyone they share a circle with right in both directions, and removes a circle nobody is
 * left in. Returns how many grants it wrote.
 */
export async function syncMember(
  store: SharingStore,
  cid: string,
  uid: string,
): Promise<number> {
  const isMember =
    readMemberRecord(
      await store.read(`waybi/circles/${cid}/members/${uid}`),
    ) !== null;
  const indexPath = `waybi/userCircles/${uid}/${cid}`;
  if (((await store.read(indexPath)) === true) !== isMember)
    await store.write(indexPath, isMember ? true : null);
  const members = keysOf(await store.read(`waybi/circles/${cid}/members`));
  if (members.length === 0) await store.write(`waybi/circles/${cid}`, null);
  // Once someone is out, the circle may be gone with its list, so everyone they still grant to is checked too.
  const granted = isMember
    ? []
    : keysOf(await store.read(`waybi/access/${uid}`));
  const others = [...new Set([...members, ...granted])].filter(
    (other) => other !== uid,
  );
  const writes = await Promise.all(
    others.flatMap((other) => [
      settlePair(store, uid, other),
      settlePair(store, other, uid),
    ]),
  );
  return writes.filter(Boolean).length;
}

/** Mirrors a direct share into the viewer's own list (`waybi/directTo/{viewer}/{owner}`), so they can find it. */
export async function syncDirectShare(
  store: SharingStore,
  owner: string,
  viewer: string,
): Promise<boolean> {
  const share = await store.read(`waybi/direct/${owner}/${viewer}`);
  const until =
    typeof share === 'object' &&
    share !== null &&
    typeof (share as Record<string, unknown>).until === 'number'
      ? ((share as Record<string, unknown>).until as number)
      : null;
  const path = `waybi/directTo/${viewer}/${owner}`;
  const stored = await store.read(path);
  const storedUntil =
    typeof stored === 'object' && stored !== null
      ? (stored as Record<string, unknown>).until
      : null;
  if (storedUntil === until) return false;
  await store.write(path, until === null ? null : { until });
  return true;
}
