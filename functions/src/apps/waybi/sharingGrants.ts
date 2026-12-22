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
export type AccessGrant = {
  stream?: Grant;
  /** A circle with a running Go Live: Live until it ends, which the rules check at each read. */
  goLive?: Grant;
  spot?: Grant;
  places?: Grant;
};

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
  return withParts({
    stream: read(record.stream),
    goLive: read(record.goLive),
    spot: read(record.spot),
    places: read(record.places),
  });
}

function withParts(parts: AccessGrant): AccessGrant | null {
  const kept = Object.fromEntries(
    Object.entries(parts).filter(([, grant]) => grant !== undefined),
  ) as AccessGrant;
  return Object.keys(kept).length === 0 ? null : kept;
}

// The earliest start wins, since every circle grant is open-ended; the lowest id breaks a tie so reruns agree.
const pickBest = (candidates: Grant[]): Grant | undefined =>
  [...candidates].sort((a, b) =>
    a.from === b.from ? (a.via < b.via ? -1 : 1) : a.from - b.from,
  )[0];

/**
 * The best grant across every circle two people share: Live from any circle where the owner shares Live, a spot from
 * any where they share Live or On the map, places from any where they share anything, each starting when that
 * circle's break ends; and, apart, the circle with a running Go Live, which the rules honour only until it ends and
 * never during a break or on Nothing. Null when none does.
 *
 * The Go Live part is its own pointer so the open-ended ones never change when a Go Live starts or ends: a break or
 * an end time passing writes nothing, and each part stays right between writes.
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
  return withParts({
    stream: from(['stream']),
    goLive: goLiveGrant(shared, nowMs),
    spot: from(['stream', 'live']),
    places: from(['stream', 'live', 'places']),
  });
}

// One not on a break now beats one on a break, then the one that runs longest, then the lowest id.
function goLiveGrant(shared: SharedCircle[], nowMs: number): Grant | undefined {
  const onBreak = ({ owner }: SharedCircle) =>
    (owner.breakUntil ?? 0) > nowMs ? 1 : 0;
  const best = shared
    .filter(
      ({ owner }) =>
        owner.level !== 'nothing' &&
        owner.goLiveUntil !== null &&
        owner.goLiveUntil > nowMs,
    )
    .sort(
      (a, b) =>
        onBreak(a) - onBreak(b) ||
        (b.owner.goLiveUntil ?? 0) - (a.owner.goLiveUntil ?? 0) ||
        (a.cid < b.cid ? -1 : 1),
    )[0];
  return best ? { via: best.cid, from: 0 } : undefined;
}

const sameGrantPart = (a: Grant | undefined, b: Grant | undefined) =>
  a?.via === b?.via && a?.from === b?.from;

export function isSameGrant(a: AccessGrant | null, b: AccessGrant | null) {
  return (
    sameGrantPart(a?.stream, b?.stream) &&
    sameGrantPart(a?.goLive, b?.goLive) &&
    sameGrantPart(a?.spot, b?.spot) &&
    sameGrantPart(a?.places, b?.places)
  );
}
