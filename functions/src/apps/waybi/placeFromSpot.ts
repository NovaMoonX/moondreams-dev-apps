import { hasBlockedWord } from '../../vendor/waybiWords/words.js';
import { hasBlocked } from './blocks.js';
import { readMemberRecord } from './sharingGrants.js';
import type { WaybiPush } from './waybiPush.js';

// Adding a place from where someone else is now (Nova, Dec 29: "Yes, we should notify them"). The place is an ordinary
// one: the adder's, in one circle, and only they can remove it. It goes through the server so the person is always
// told: written from the phone, a place could be saved with nobody notified. Nothing else is saved, not even whose spot
// it came from. Pure, with a store, so scripts/checks/waybiPlaceFromSpot.ts runs it; `addWaybiPlaceFromSpot`
// (placeFromSpotCallable.ts) is the callable.

/** The same limits as the database rules on `userPlaces` and `circlePlaces`; the check compares them. */
export const LIMITS = {
  name: 40,
  address: 200,
  addedByName: 60,
  minRadiusM: 60,
  maxRadiusM: 500,
} as const;
/** The same as the app's (`src/places/placeModel.ts`); the check compares them too. */
export const MAX_PLACES_PER_CIRCLE = 25;
export const MAX_OWN_PLACES = 50;
/** How far outside the place they may be: the pin can be moved to the door, and a phone's spot is a little off. */
export const NEARBY_M = 300;

export type NewPlace = {
  name: string;
  kind: string;
  lat: number;
  lng: number;
  radiusM: number;
  address?: string;
};

export type SpotPlaceStore = {
  read(path: string): Promise<unknown>;
  update(values: Record<string, unknown>): Promise<void>;
  /** Writes `value` at `path` only if nothing is there; true for the one call that did. */
  create(path: string, value: unknown): Promise<boolean>;
};

/**
 * `not-seen` is every way the adder can't see them there: Hidden, a break, Arrive & leave, a block either way, not in
 * the circle, an account being deleted. One answer for all of them, so none can be told from another.
 */
export type SpotPlaceRefusal =
  | 'bad-place'
  | 'not-allowed-name'
  | 'not-seen'
  | 'not-there'
  | 'circle-full'
  | 'too-many';

export type SpotPlaceResult =
  | {
      ok: true;
      /** False when an earlier try had already saved it: then they were already notified. */
      isNew: boolean;
      circleName: string;
      placeName: string;
    }
  | { ok: false; reason: SpotPlaceRefusal };

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const isNumber = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && value >= low && value <= high;
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const ID = /^[A-Za-z0-9_-]{8,64}$/;

export function readNewPlace(value: unknown): NewPlace | null {
  const v = asRecord(value);
  const name = typeof v.name === 'string' ? v.name.trim() : '';
  const address = typeof v.address === 'string' ? v.address.trim() : '';
  if (name.length < 1 || name.length > LIMITS.name) return null;
  if (typeof v.kind !== 'string' || !/^[a-z]{1,16}$/.test(v.kind)) return null;
  if (!isNumber(v.lat, -90, 90) || !isNumber(v.lng, -180, 180)) return null;
  if (!isNumber(v.radiusM, LIMITS.minRadiusM, LIMITS.maxRadiusM)) return null;
  return {
    name,
    kind: v.kind,
    lat: v.lat,
    lng: v.lng,
    radiusM: v.radiusM,
    ...(address ? { address: address.slice(0, LIMITS.address) } : {}),
  };
}

const EARTH_RADIUS_M = 6_371_000;
const rad = (degrees: number) => (degrees * Math.PI) / 180;
export function metersApart(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Which of a person's records this circle may read now, or null when it sees no spot (`memberShows` in the app). */
function spotPaths(member: unknown, owner: string, nowMs: number) {
  const record = readMemberRecord(member);
  if (!record || record.level === 'nothing') return null;
  if (record.breakUntil !== null && record.breakUntil > nowMs) return null;
  const goingLive = record.goLiveUntil !== null && record.goLiveUntil > nowMs;
  const live = `waybi/stream/${owner}`;
  const latest = `waybi/live/${owner}`;
  if (record.level === 'places') return goingLive ? [live] : null;
  return record.level === 'stream' || goingLive ? [live, latest] : [latest];
}

async function newestSpot(store: SpotPlaceStore, paths: string[]) {
  const spots = (await Promise.all(paths.map((path) => store.read(path))))
    .map(asRecord)
    .flatMap(({ lat, lon, atMs }) =>
      typeof lat === 'number' &&
      typeof lon === 'number' &&
      typeof atMs === 'number'
        ? [{ lat, lng: lon, atMs }]
        : [],
    );
  return spots.sort((a, b) => b.atMs - a.atMs)[0] ?? null;
}

/**
 * Saves `adder`'s place in `cid`, from where `owner` is now. A try that is sent again after its answer was lost carries
 * the same `pid`, finds the place there and answers `isNew: false`, so one add notifies once.
 */
export async function addPlaceFromSpot(
  store: SpotPlaceStore,
  adder: { uid: string; name: string | null },
  input: { cid: unknown; pid: unknown; uid: unknown; place: unknown },
  nowMs: number,
): Promise<SpotPlaceResult> {
  const { cid, pid, uid: owner } = input;
  const sent = readNewPlace(input.place);
  const refuse = (reason: SpotPlaceRefusal) => ({ ok: false, reason }) as const;
  if (typeof cid !== 'string' || !ID.test(cid)) return refuse('bad-place');
  if (typeof pid !== 'string' || !ID.test(pid)) return refuse('bad-place');
  if (typeof owner !== 'string' || !UID.test(owner)) return refuse('bad-place');
  if (!sent || owner === adder.uid) return refuse('bad-place');
  if (hasBlockedWord(sent.name)) return refuse('not-allowed-name');

  const circle = asRecord(await store.read(`waybi/circles/${cid}`));
  const members = asRecord(circle.members);
  if (!Object.hasOwn(members, adder.uid)) return refuse('not-seen');
  const circleName = String(asRecord(circle.meta).name ?? '');
  const copyPath = `waybi/circlePlaces/${cid}/${pid}`;
  const done = (isNew: boolean, placeName: string) =>
    ({ ok: true, isNew, circleName, placeName }) as const;

  const there = asRecord(await store.read(copyPath));
  if (there.createdBy === adder.uid) return done(false, String(there.name));
  if (there.createdBy !== undefined) return refuse('bad-place');

  // One of the adder's own places, going into one more circle, keeps its own name, spot and size: what they saved is what
  // counts, not what was sent.
  const mine = asRecord(await store.read(`waybi/userPlaces/${adder.uid}`));
  const saved = Object.hasOwn(mine, pid) ? readNewPlace(mine[pid]) : null;
  const place = saved ?? sent;

  const paths = Object.hasOwn(members, owner)
    ? spotPaths(members[owner], owner, nowMs)
    : null;
  const [byOwner, byAdder, leaving] = await Promise.all([
    hasBlocked(store, owner, adder.uid),
    hasBlocked(store, adder.uid, owner),
    store.read(`waybi/deletions/${owner}`),
  ]);
  if (!paths || byOwner || byAdder || (leaving ?? null) !== null)
    return refuse('not-seen');
  const spot = await newestSpot(store, paths);
  if (!spot || metersApart(spot, place) > place.radiusM + NEARBY_M)
    return refuse('not-there');

  const inCircle = asRecord(await store.read(`waybi/circlePlaces/${cid}`));
  if (Object.keys(inCircle).length >= MAX_PLACES_PER_CIRCLE)
    return refuse('circle-full');
  if (!saved && Object.keys(mine).length >= MAX_OWN_PLACES)
    return refuse('too-many');

  // The adder's own copy first: if this stops half way, a second try finishes it. The circle's copy is what decides who
  // was first, so two tries at once still notify once.
  const stamps = { createdAt: nowMs, updatedAt: nowMs };
  const ownPath = `waybi/userPlaces/${adder.uid}/${pid}`;
  await store.update(
    saved
      ? { [`${ownPath}/circles/${cid}`]: true, [`${ownPath}/updatedAt`]: nowMs }
      : { [ownPath]: { ...place, ...stamps, circles: { [cid]: true } } },
  );
  const isNew = await store.create(copyPath, {
    ...place,
    ...stamps,
    createdBy: adder.uid,
    addedByName: (adder.name ?? 'Someone').slice(0, LIMITS.addedByName),
    updatedBy: adder.uid,
  });
  return done(isNew, place.name);
}

/**
 * What they're notified with: the place, the circle and who added it. Never the address or the spot, since it can show
 * on a locked phone. A tap opens the place, with **People can hear when I'm here** on it. Another place from the same
 * person takes this one's spot on the phone instead of piling up.
 */
export function placeAddedPush(
  adder: { uid: string; name: string | null },
  pid: string,
  placeName: string,
  circleName: string,
): WaybiPush {
  const who = adder.name?.trim() || 'Someone';
  return {
    title: `${placeName} is a place in ${circleName || 'your circle'} now`,
    body: `${who} added it from your spot on the map. Tap to choose if people hear when you're there.`,
    path: `/places/added/${adder.uid}/${pid}`,
    collapseKey: `place-added-${adder.uid.slice(0, 40)}`,
    ttlSeconds: 24 * 60 * 60,
  };
}
