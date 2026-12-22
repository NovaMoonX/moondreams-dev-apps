import { get, getDatabase, onValue, ref, remove, set } from '@react-native-firebase/database';

import type { DayEntry } from './dayHistory';

// Who sees a person's day (owner, Dec 22): everyone they share a circle with, unless they share Nothing there; never
// through a circle they are on a break from; and not anyone, or any circle, they turned day history off for. Others
// read a copy where every break is time not known (`waybi/historyShared/{uid}/days/{YYYY-MM-DD}`); the person reads
// their own day whole (`waybi/history`). The database rules decide every read; these helpers only mirror the shapes.
// The switches are the person's own `waybi/historyOff/{uid}`: `people/{viewerUid}` and `circles/{cid}`, only `true`,
// and removing one turns day history back on.

type Unsubscribe = () => void;

/** The person's own switches: who and which circles they turned day history off for. */
export type HistoryOff = { people: string[]; circles: string[] };

/** A day as the server keeps it: the entries, the zone it was cut in, and when it was worked out ("here now" is then). */
export type SharedDay = { zone: string; entries: DayEntry[]; computedAt: number };

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

const switchedOn = (value: unknown) =>
  Object.entries(asRecord(value))
    .filter(([, on]) => on === true)
    .map(([id]) => id)
    .sort();

/** A stored `waybi/historyOff/{uid}`; anything that isn't `true` is no switch. */
export function readHistoryOff(value: unknown): HistoryOff {
  const record = asRecord(value);
  return { people: switchedOn(record.people), circles: switchedOn(record.circles) };
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[A-Za-z0-9_-]{1,128}$/;

/** A stored day, with what the database drops put back (an open stop's `toMs`, an empty list); null if it isn't one. */
export function readSharedDay(value: unknown): SharedDay | null {
  const day = asRecord(value);
  if (typeof day.zone !== 'string' || typeof day.computedAt !== 'number') return null;
  const entries = Object.values(asRecord(day.entries)).flatMap((raw): DayEntry[] => {
    const e = asRecord(raw);
    if (typeof e.fromMs !== 'number') return [];
    if (e.kind === 'stop' && typeof e.lat === 'number' && typeof e.lon === 'number')
      return [
        { kind: 'stop', lat: e.lat, lon: e.lon, fromMs: e.fromMs, toMs: typeof e.toMs === 'number' ? e.toMs : null },
      ];
    if (typeof e.toMs !== 'number') return [];
    if (e.kind === 'trip')
      return [
        {
          kind: 'trip',
          fromMs: e.fromMs,
          toMs: e.toMs,
          distanceM: typeof e.distanceM === 'number' ? e.distanceM : 0,
          ongoing: e.ongoing === true,
        },
      ];
    return e.kind === 'unknown' ? [{ kind: 'unknown', fromMs: e.fromMs, toMs: e.toMs }] : [];
  });
  return { zone: day.zone, entries, computedAt: day.computedAt };
}

const offPath = (uid: string) => `waybi/historyOff/${uid}`;

/** The signed-in person's own switches, as they change. */
export const watchHistoryOff = (uid: string, onChange: (off: HistoryOff) => void, onError: (error: Error) => void) =>
  onValue(ref(getDatabase(), offPath(uid)), (snapshot) => onChange(readHistoryOff(snapshot.val())), onError);

function checkId(id: string, what: string) {
  if (!ID.test(id)) throw new Error(`Day history switch: ${what} id "${id}" is not one Waybi writes`);
}

/** Turns day history off (`off: true`) or back on for one person; nobody reads it while the switch is on. */
export async function setHistoryOffForPerson(uid: string, viewerUid: string, off: boolean): Promise<void> {
  checkId(viewerUid, 'person');
  if (viewerUid === uid) throw new Error('Day history switch: a person cannot turn their own day off for themselves');
  const at = ref(getDatabase(), `${offPath(uid)}/people/${viewerUid}`);
  await (off ? set(at, true) : remove(at));
}

/** Turns day history off (`off: true`) or back on for one circle; its members read it only through another circle. */
export async function setHistoryOffForCircle(uid: string, cid: string, off: boolean): Promise<void> {
  checkId(cid, 'circle');
  const at = ref(getDatabase(), `${offPath(uid)}/circles/${cid}`);
  await (off ? set(at, true) : remove(at));
}

/** Turns day history back on for everyone and every circle. */
export const clearHistoryOff = (uid: string) => remove(ref(getDatabase(), offPath(uid)));

/**
 * Another person's day as they let you see it, with their breaks as time not known; null when there is no day yet.
 * A refused read (no circle grants it, Nothing, a break, a switch) rejects with the database's permission error.
 */
export async function readTheirDay(ownerUid: string, key: string): Promise<SharedDay | null> {
  if (!DAY_KEY.test(key)) throw new Error(`Day history: "${key}" is not a YYYY-MM-DD day`);
  const snapshot = await get(ref(getDatabase(), `waybi/historyShared/${ownerUid}/days/${key}`));
  return readSharedDay(snapshot.val());
}

/** The same day, kept current as the server works it out again. */
export const watchTheirDay = (
  ownerUid: string,
  key: string,
  onChange: (day: SharedDay | null) => void,
  onError: (error: Error) => void,
): Unsubscribe =>
  onValue(
    ref(getDatabase(), `waybi/historyShared/${ownerUid}/days/${key}`),
    (snapshot) => onChange(readSharedDay(snapshot.val())),
    onError,
  );
