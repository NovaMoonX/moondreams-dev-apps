import type { InviteStore } from './invites.js';
import { readMemberRecord } from './sharingGrants.js';

// Taking someone out of a circle. Only the person who made the circle can, while they're still in it. Pure, with a
// store. Nothing calls this yet: it waits for the owner's yes to the design.
//
// The rules check membership at every read, so the update below ends both sides' reads by itself, listeners already
// open included; the sharing sync only tidies the grants after it.

/** `not-allowed` covers a circle that isn't there too, so nobody learns which circles exist by trying ids. */
export type RemovalRefusal = 'not-allowed' | 'yourself' | 'not-in-circle';
export type RemovalResult = { ok: true } | { ok: false; reason: RemovalRefusal };

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

const ID = /^[A-Za-z0-9_-]{1,128}$/;

/** Whether `caller` made this circle and is still in it. `circle` is `waybi/circles/{cid}` as stored. */
export function mayRemoveFrom(circle: unknown, caller: string): boolean {
  const { meta, members } = asRecord(circle);
  return (
    asRecord(meta).createdBy === caller &&
    Object.hasOwn(asRecord(members), caller) &&
    readMemberRecord(asRecord(members)[caller]) !== null
  );
}

/**
 * What would outlast them: the circle's code, so it can't bring them back, and every place they added, which may be
 * their home. `forgetEntry` also clears which code is the circle's. The first pass keeps that, since a newer code may
 * replace the one read here before the update lands, and the second pass finds it there.
 */
async function leftBehind(
  store: InviteStore,
  cid: string,
  uid: string,
  { forgetEntry }: { forgetEntry: boolean },
) {
  const [entry, places, own] = await Promise.all([
    store.read(`waybi/circleInvites/${cid}`),
    store.read(`waybi/circlePlaces/${cid}`),
    store.read(`waybi/userPlaces/${uid}`),
  ]);
  const { code } = asRecord(entry);
  const theirs = Object.entries(asRecord(places))
    .filter(([, place]) => asRecord(place).createdBy === uid)
    .map(([pid]) => `waybi/circlePlaces/${cid}/${pid}`);
  const marked = Object.entries(asRecord(own))
    .filter(([, place]) => Object.hasOwn(asRecord(asRecord(place).circles), cid))
    .map(([pid]) => `waybi/userPlaces/${uid}/${pid}/circles/${cid}`);
  const paths = [
    ...(forgetEntry && entry != null ? [`waybi/circleInvites/${cid}`] : []),
    ...(typeof code === 'string' ? [`waybi/invites/${code}`] : []),
    ...theirs,
    ...marked,
  ];
  return Object.fromEntries(paths.map((path) => [path, null]));
}

/**
 * Removes `uid` from the circle in one update: their record, their own list, their photo there, their quiet switches,
 * their places there and the invite code. Then looks once more, for a place or a code that landed between the read and
 * the update; after it, the rules let them add no place.
 */
export async function removeFromCircle(
  store: InviteStore,
  { caller, cid, uid }: { caller: string; cid: unknown; uid: unknown },
): Promise<RemovalResult> {
  if (typeof cid !== 'string' || !ID.test(cid))
    return { ok: false, reason: 'not-allowed' };
  const circle = await store.read(`waybi/circles/${cid}`);
  if (!mayRemoveFrom(circle, caller))
    return { ok: false, reason: 'not-allowed' };
  if (uid === caller) return { ok: false, reason: 'yourself' };
  if (
    typeof uid !== 'string' ||
    !ID.test(uid) ||
    !Object.hasOwn(asRecord(asRecord(circle).members), uid)
  )
    return { ok: false, reason: 'not-in-circle' };
  await store.update({
    ...(await leftBehind(store, cid, uid, { forgetEntry: false })),
    [`waybi/circles/${cid}/members/${uid}`]: null,
    [`waybi/userCircles/${uid}/${cid}`]: null,
    [`waybi/circlePhotos/${cid}/${uid}`]: null,
    [`waybi/placeQuiet/${uid}/${cid}`]: null,
  });
  const late = await leftBehind(store, cid, uid, { forgetEntry: true });
  if (Object.keys(late).length > 0) await store.update(late);
  return { ok: true };
}
