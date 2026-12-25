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
  /**
   * The owner's day history (`waybi/historyShared/{owner}`): any level but Nothing, from a circle the owner hasn't
   * turned day history off for, and never when they turned it off for this viewer. Apart from `places` because the
   * switches can rule out the circle `places` points at while another circle still grants the day.
   */
  history?: Grant;
};

/**
 * `waybi/historyOff/{owner}` as it bears on one viewer: whether the owner turned day history off for them, and the
 * circles the owner turned it off for. The rules re-check both at read time; the sync reads them to point the
 * `history` part at a circle that still grants the day.
 */
export type HistoryOff = {
  viewer: boolean;
  circles: ReadonlySet<string>;
  /**
   * Whether the owner has said yes to sharing their day at all (`waybi/historyStart/{owner}`). Day sharing stays off
   * until they do, and days before it stay private (owner, Dec 25).
   */
  started: boolean;
  /**
   * Whether the owner said yes to this one viewer's ask (`waybi/historyYes/{owner}/{viewer}`): the day reaches them
   * through any circle they share, even one the owner turned day history off for (owner, Dec 25).
   */
  yes: boolean;
};

export const NO_HISTORY_OFF: HistoryOff = {
  viewer: false,
  circles: new Set(),
  started: true,
  yes: false,
};

/** A stored `{ day: 'YYYY-MM-DD', at }`, as `waybi/historyStart` and `waybi/historyYes` keep a yes. */
export const isDayChoice = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false;
  const { day, at } = value as Record<string, unknown>;
  return (
    typeof day === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    typeof at === 'number'
  );
};

/**
 * The owner's stored day history choices, read for one viewer: `people` and `circles` from `waybi/historyOff`, `start`
 * from `waybi/historyStart` and `yes` from `waybi/historyYes` (see `readHistoryChoices` in sharingSync.ts); anything
 * that isn't `true` is no switch.
 */
export function readHistoryOff(value: unknown, viewer: string): HistoryOff {
  const part = (key: string): Record<string, unknown> => {
    const node =
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[key]
        : null;
    return typeof node === 'object' && node !== null
      ? (node as Record<string, unknown>)
      : {};
  };
  const circles = part('circles');
  const yes = part('yes')[viewer];
  return {
    viewer: part('people')[viewer] === true,
    circles: new Set(
      Object.keys(circles).filter((cid) => circles[cid] === true),
    ),
    started: isDayChoice(
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>).start
        : null,
    ),
    yes: isDayChoice(yes),
  };
}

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
    history: read(record.history),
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
 * never during a break or on Nothing; and the day history, as places but only from circles `historyOff` leaves on
 * (none when it is off for the viewer). Null when none does.
 *
 * The Go Live part is its own pointer so the open-ended ones never change when a Go Live starts or ends: a break or
 * an end time passing writes nothing, and each part stays right between writes.
 */
export function bestCircleGrant(
  shared: SharedCircle[],
  nowMs: number = Date.now(),
  historyOff: HistoryOff = NO_HISTORY_OFF,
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
    history:
      historyOff.viewer || !historyOff.started
        ? undefined
        : pickBest(
            shared
              .filter(
                ({ cid, owner }) =>
                  // Arrive & leave sees only stops at places it shares (owner, Dec 25), which needs a copy
                  // per circle that isn't built yet; until then it gets no day, never the whole day.
                  (owner.level === 'stream' || owner.level === 'live') &&
                  (historyOff.yes || !historyOff.circles.has(cid)),
              )
              .map(toGrant),
          ),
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
    sameGrantPart(a?.places, b?.places) &&
    sameGrantPart(a?.history, b?.history)
  );
}
