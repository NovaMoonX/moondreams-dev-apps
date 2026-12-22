/**
 * A member's choice for one circle. `stream` is shown as Live (their dot as it moves, plus the spot and places);
 * `live` is shown as On the map (the spot every few minutes, plus places), the name it had before Live existed;
 * `places` is Arrive & leave; `nothing` shares nothing.
 */
export type SharingLevel = 'stream' | 'live' | 'places' | 'nothing';

export const SHARING_LEVELS: readonly SharingLevel[] = [
  'stream',
  'live',
  'places',
  'nothing',
];

/** `waybi/circles/{cid}/members/{uid}`. */
export type MemberRecord = {
  joinedAt: number;
  level: SharingLevel;
  breakUntil: number | null;
  /** When a Go Live with this circle ends: Live for a while, whatever the level, unless it is Nothing. */
  goLiveUntil: number | null;
};

/** One kind of grant: the circle it comes from, and when it starts (a break's end, else 0). */
export type Grant = { via: string; from: number };

/** `waybi/access/{owner}/{viewer}`: what a circle lets the viewer see of the owner. Direct shares are not in it. */
export type AccessGrant = { stream?: Grant; spot?: Grant; places?: Grant };

/** A circle both people are in, with the owner's own record there. */
export type SharedCircle = { cid: string; owner: MemberRecord };

const isLevel = (value: unknown): value is SharingLevel =>
  SHARING_LEVELS.includes(value as SharingLevel);

/** A stored member record, or null when it is missing or not one. */
export function readMemberRecord(value: unknown): MemberRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.joinedAt !== 'number' || !isLevel(record.level))
    return null;
  const breakUntil =
    typeof record.breakUntil === 'number' && record.breakUntil > 0
      ? record.breakUntil
      : null;
  const goLive = record.goLive;
  const until =
    typeof goLive === 'object' && goLive !== null
      ? (goLive as Record<string, unknown>).until
      : null;
  const goLiveUntil = typeof until === 'number' && until > 0 ? until : null;
  return {
    joinedAt: record.joinedAt,
    level: record.level,
    breakUntil,
    goLiveUntil,
  };
}

/** A stored grant, or null; anything it can't read is dropped so a recompute replaces it. */
export function readAccessGrant(value: unknown): AccessGrant | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const read = (part: unknown): Grant | undefined => {
    if (typeof part !== 'object' || part === null) return undefined;
    const { via, from } = part as Record<string, unknown>;
    return typeof via === 'string' && typeof from === 'number'
      ? { via, from }
      : undefined;
  };
  return withParts(read(record.stream), read(record.spot), read(record.places));
}

function withParts(
  stream: Grant | undefined,
  spot: Grant | undefined,
  places: Grant | undefined,
): AccessGrant | null {
  if (!stream && !spot && !places) return null;
  return {
    ...(stream ? { stream } : {}),
    ...(spot ? { spot } : {}),
    ...(places ? { places } : {}),
  };
}

// The earliest start wins, since every circle grant is open-ended; the lowest id breaks a tie so reruns agree.
const pickBest = (candidates: Grant[]): Grant | undefined =>
  [...candidates].sort((a, b) =>
    a.from === b.from ? (a.via < b.via ? -1 : 1) : a.from - b.from,
  )[0];

/**
 * The best grant across every circle two people share: Live from any circle where the owner shares Live or is in a
 * running Go Live (never one set to Nothing), a spot from any where they share Live or On the map, places from any
 * where they share anything, each starting when that circle's break ends. Null when none does.
 *
 * Live prefers a circle that is on Live with no break running, since it never ends; then the Go Live that runs
 * longest, which stops when it ends; then a circle on Live whose break ends first. The rules re-check whichever is
 * picked, so a stale pick only refuses, and the phone clears a finished Go Live, which runs this again.
 */
export function bestCircleGrant(
  shared: SharedCircle[],
  nowMs: number = Date.now(),
): AccessGrant | null {
  const toGrant = ({ cid, owner }: SharedCircle): Grant => ({
    via: cid,
    from: owner.breakUntil ?? 0,
  });
  const from = (levels: SharingLevel[]) =>
    pickBest(
      shared.filter(({ owner }) => levels.includes(owner.level)).map(toGrant),
    );
  return withParts(
    liveGrant(shared, nowMs, toGrant),
    from(['stream', 'live']),
    from(['stream', 'live', 'places']),
  );
}

function liveGrant(
  shared: SharedCircle[],
  nowMs: number,
  toGrant: (circle: SharedCircle) => Grant,
): Grant | undefined {
  const onLive = shared.filter(({ owner }) => owner.level === 'stream');
  const runningNow = pickBest(
    onLive.map(toGrant).filter((grant) => grant.from <= nowMs),
  );
  if (runningNow) return runningNow;
  const goLive = shared
    .filter(
      ({ owner }) =>
        owner.level !== 'nothing' &&
        owner.goLiveUntil !== null &&
        owner.goLiveUntil > nowMs &&
        (owner.breakUntil ?? 0) <= nowMs,
    )
    .sort((a, b) =>
      a.owner.goLiveUntil === b.owner.goLiveUntil
        ? a.cid < b.cid
          ? -1
          : 1
        : (b.owner.goLiveUntil ?? 0) - (a.owner.goLiveUntil ?? 0),
    )[0];
  if (goLive) return { via: goLive.cid, from: 0 };
  return pickBest(onLive.map(toGrant));
}

const sameGrantPart = (a: Grant | undefined, b: Grant | undefined) =>
  a?.via === b?.via && a?.from === b?.from;

export function isSameGrant(a: AccessGrant | null, b: AccessGrant | null) {
  return (
    sameGrantPart(a?.stream, b?.stream) &&
    sameGrantPart(a?.spot, b?.spot) &&
    sameGrantPart(a?.places, b?.places)
  );
}
