import { getAuth } from '@react-native-firebase/auth';
import { getDatabase, onValue, ref } from '@react-native-firebase/database';

import { watchCircleAs } from './circleView';

// Who sees whom: circles with a level per member, direct shares with an end time, and the grants the server derives
// from them. The database rules decide every read; these readers only mirror the shapes.

/**
 * A member's choice for one circle. `stream` is shown as Live (their dot as it moves), `live` as On the map (the
 * name it had before Live existed), `places` as Arrive & leave and `nothing` as Nothing.
 */
export type SharingLevel = 'stream' | 'live' | 'places' | 'nothing';

export const SHARING_LEVELS: readonly SharingLevel[] = [
  'stream',
  'live',
  'places',
  'nothing',
];

/** Whether a level lets the circle see the member's spot: Live and On the map both do. */
export const sharesSpot = (level: SharingLevel) =>
  level === 'stream' || level === 'live';

/** The longest a direct share can run from when it is written (the rules refuse more). */
export const MAX_DIRECT_SHARE_MS = 7 * 24 * 60 * 60 * 1000;

/** The most circles one person can be in, and people one circle can hold; the server undoes a join past either. */
export const MAX_CIRCLES_PER_PERSON = 20;
export const MAX_MEMBERS_PER_CIRCLE = 50;

/** `waybi/circles/{cid}/meta`. */
export type CircleMeta = { name: string; createdBy: string; createdAt: number };

/** `waybi/circles/{cid}/members/{uid}`: a member edits only their own `level`, `breakUntil` and `name`. */
export type CircleMember = {
  uid: string;
  /** The name the circle sees, from the person's sign-in; null when their account has none. */
  name: string | null;
  joinedAt: number;
  level: SharingLevel;
  /** A timed break from this circle: nothing reaches it until then. */
  breakUntil: number | null;
  /** Go Live for a while with this circle: Live until `until`, whatever the level, unless it is Nothing. */
  goLive: GoLive | null;
};

/** A Go Live: when it ends, and the optional note people see on the pin and card (80 characters at most). */
export type GoLive = { until: number; note: string | null };

/** The longest a Go Live can run from when it starts (the rules refuse more). */
export const MAX_GO_LIVE_MS = 24 * 60 * 60 * 1000;

/** The longest note a Go Live or a one-to-one share can carry (the rules refuse more); with no note, leave `note` out. */
export const MAX_GO_LIVE_NOTE_LENGTH = 80;

/**
 * `waybi/direct/{owner}/{viewer}`, or the viewer's copy at `waybi/directTo/{viewer}/{owner}`. A Go Live with one person
 * keeps its note on the owner's record, which both may read; the viewer's copy holds only the end time, so its `note` is null.
 */
export type DirectShare = {
  otherUid: string;
  until: number;
  note: string | null;
};

/** One kind of grant from a circle: the circle, and when it starts (a break's end, else 0). */
export type Grant = { via: string; from: number };

/** `waybi/access/{owner}/{viewer}`: what a circle lets the viewer see of the owner, written only by the server. */
export type AccessGrant = {
  viewerUid: string;
  /** Live: the owner's `waybi/stream` record, updated every few seconds while they move. */
  stream: Grant | null;
  spot: Grant | null;
  places: Grant | null;
  /**
   * Live through a circle's Go Live: written with `from: 0`, it counts only while that circle's Go Live runs and no
   * break is on there (`whoSeesMe` in src/data/shareTimes.ts checks both, as the rules do).
   */
  goLive: Grant | null;
};

type Unsubscribe = () => void;

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

const isLevel = (value: unknown): value is SharingLevel =>
  SHARING_LEVELS.includes(value as SharingLevel);

function readMember(uid: string, value: unknown): CircleMember | null {
  const record = asRecord(value);
  if (typeof record.joinedAt !== 'number' || !isLevel(record.level))
    return null;
  const breakUntil =
    typeof record.breakUntil === 'number' ? record.breakUntil : null;
  const name = typeof record.name === 'string' ? record.name : null;
  return {
    uid,
    name,
    joinedAt: record.joinedAt,
    level: record.level,
    breakUntil,
    goLive: readGoLive(record.goLive),
  };
}

const readNote = (value: unknown) =>
  typeof value === 'string' && value.length > 0 ? value : null;

function readGoLive(value: unknown): GoLive | null {
  const { until, note } = asRecord(value);
  return typeof until === 'number' ? { until, note: readNote(note) } : null;
}

function readGrant(value: unknown): Grant | null {
  const { via, from } = asRecord(value);
  return typeof via === 'string' && typeof from === 'number'
    ? { via, from }
    : null;
}

function readShares(value: unknown): DirectShare[] {
  return Object.entries(asRecord(value)).flatMap(([otherUid, share]) => {
    const { until, note } = asRecord(share);
    return typeof until === 'number'
      ? [{ otherUid, until, note: readNote(note) }]
      : [];
  });
}

/** The shares in a `waybi/directTo/{viewer}` value that are still running at `nowMs`; an ended one grants nothing. */
export function readActiveShares(value: unknown, nowMs: number): DirectShare[] {
  return readShares(value).filter(({ until }) => until > nowMs);
}

function watch<T>(
  path: string,
  read: (value: unknown) => T,
  onChange: (value: T) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onValue(
    ref(getDatabase(), path),
    (snapshot) => onChange(read(snapshot.val())),
    onError,
  );
}

/** The ids of the circles the signed-in person is in (their own `waybi/userCircles/{uid}`). */
export const watchMyCircleIds = (
  uid: string,
  onChange: (cids: string[]) => void,
  onError: (error: Error) => void,
) =>
  watch(
    `waybi/userCircles/${uid}`,
    (value) => Object.keys(asRecord(value)),
    onChange,
    onError,
  );

/** A circle's name; readable by its members only. */
export const watchCircleMeta = (
  cid: string,
  onChange: (meta: CircleMeta | null) => void,
  onError: (error: Error) => void,
) =>
  watch(
    `waybi/circles/${cid}/meta`,
    (value) => {
      const { name, createdBy, createdAt } = asRecord(value);
      return typeof name === 'string' &&
        typeof createdBy === 'string' &&
        typeof createdAt === 'number'
        ? { name, createdBy, createdAt }
        : null;
    },
    onChange,
    onError,
  );

/**
 * A circle's members with what each one shows the signed-in person: their level, break and Go Live. Read by its members
 * only, from the list the server writes for each of them, where a block reads as Hidden (./circleView.ts).
 */
export const watchCircleMembers = (
  cid: string,
  onChange: (members: CircleMember[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  const uid = getAuth().currentUser?.uid;
  if (!uid) return () => undefined;
  return watchCircleAs(
    (path, onValueAt, onErrorAt) =>
      watch(path, (value) => value, onValueAt, onErrorAt),
    { cid, uid, readMember },
    onChange,
    onError,
  );
};

/** The signed-in person's own record in one circle (level and break), or null once they aren't a member. */
export const watchMyMembership = (
  cid: string,
  uid: string,
  onChange: (member: CircleMember | null) => void,
  onError: (error: Error) => void,
) =>
  watch(
    `waybi/circles/${cid}/members/${uid}`,
    (value) => readMember(uid, value),
    onChange,
    onError,
  );

/** The direct shares the signed-in person has made, each with the viewer and its end time. */
export const watchMyDirectShares = (
  uid: string,
  onChange: (shares: DirectShare[]) => void,
  onError: (error: Error) => void,
) => watch(`waybi/direct/${uid}`, readShares, onChange, onError);

/**
 * The direct shares made to the signed-in person that are still running, each with its owner and end time (kept by
 * the server, which also clears ended ones). A share that ends while nothing changes sends no new value, so a screen
 * that shows one also times its end.
 */
export const watchSharesWithMe = (
  uid: string,
  onChange: (shares: DirectShare[]) => void,
  onError: (error: Error) => void,
  now: () => number = Date.now,
) =>
  watch(
    `waybi/directTo/${uid}`,
    (value) => readActiveShares(value, now()),
    onChange,
    onError,
  );

/**
 * Everyone a circle lets see the signed-in person, and what: "who can see me", Go Live part included. Direct shares
 * are listed apart.
 */
export const watchWhoSeesMe = (
  uid: string,
  onChange: (grants: AccessGrant[]) => void,
  onError: (error: Error) => void,
) =>
  watch(
    `waybi/access/${uid}`,
    (value) =>
      Object.entries(asRecord(value)).map(([viewerUid, grant]) => ({
        viewerUid,
        stream: readGrant(asRecord(grant).stream),
        spot: readGrant(asRecord(grant).spot),
        places: readGrant(asRecord(grant).places),
        goLive: readGrant(asRecord(grant).goLive),
      })),
    onChange,
    onError,
  );
