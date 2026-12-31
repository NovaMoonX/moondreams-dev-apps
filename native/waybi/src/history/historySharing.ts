import { getDatabase, onValue, ref, remove, set } from '@react-native-firebase/database';


// Who sees a person's day (plan.md, the owner's yes on Dec 31): the circles and people they said yes to, each through
// their own copy cut to what they could see at the time (the server's historyShare.ts, docs/waybi/day-history.md);
// never anyone, or any circle, they turned it off for. The person reads their own day whole (`waybi/history`).
// The switches are the person's own `waybi/historyOff/{uid}`: `people/{viewerUid}` and `circles/{cid}`, only `true`,
// and removing one turns day history back on.

/** The person's own switches: who and which circles they turned day history off for. */
export type HistoryOff = { people: string[]; circles: string[] };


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

const ID = /^[A-Za-z0-9_-]{1,128}$/;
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
