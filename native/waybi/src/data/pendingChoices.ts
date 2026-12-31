import AsyncStorage from '@react-native-async-storage/async-storage';
import { get, getDatabase, onValue, ref, serverTimestamp, update } from '@react-native-firebase/database';
import { useSyncExternalStore } from 'react';

import { holdTrackingUploads } from '../../modules/waybi-tracking';
import { isRefusal } from './patientWatch';
import {
  addPending,
  decide,
  holdsUploads,
  type Pending,
  type PendingSet,
  removeIfSame,
  type ServerMember,
  stillOnServer,
  stretchFor,
} from './pendingModel';

// Level changes and breaks made with no signal, kept on the phone until the server has them (#1832; rules in
// ./pendingModel). The database alone keeps them only in memory, so a change made offline was lost if Waybi closed
// first, while the screen showed it as saved. Each pick is saved here first, then written; once the server confirms,
// it comes off. On the next start with a signal, whatever is left goes up, unless it's out of date by then.
//
// While a pick that shows a circle less is waiting, the phone's own uploads wait too (holdTrackingUploads), so a spot
// taken after the person chose Hidden or a break never reaches the server before their choice does.

type Level = Exclude<ServerMember, null>['level'];
/** A waiting pick the rules refused, with what the circle still has. */
export type Refused = (pick: Pending, stillThere: Exclude<ServerMember, null>, error: unknown) => void;

const storageKey = (uid: string) => `waybi.pendingChoices.${uid}`;

let owner: string | null = null;
let current: PendingSet = {};
const listeners = new Set<() => void>();

async function load(uid: string): Promise<PendingSet> {
  if (owner === uid) return current;
  const saved = await AsyncStorage.getItem(storageKey(uid)).catch(() => null);
  owner = uid;
  current = saved ? (JSON.parse(saved) as PendingSet) : {};
  listeners.forEach((listener) => listener());
  return current;
}

async function save(uid: string, next: PendingSet) {
  if (owner !== uid) return;
  current = next;
  listeners.forEach((listener) => listener());
  const now = Date.now();
  // The phone's tracking gets a copy, so it can send them itself once there's a signal, even with Waybi closed.
  holdTrackingUploads(Object.values(next).some((p) => holdsUploads(p, now)), uid, Object.values(next));
  await (Object.keys(next).length === 0
    ? AsyncStorage.removeItem(storageKey(uid))
    : AsyncStorage.setItem(storageKey(uid), JSON.stringify(next)));
}

const memberPath = (cid: string, uid: string) => `waybi/circles/${cid}/members/${uid}`;
const stretchPath = (cid: string, uid: string) => `waybi/historyPicks/${uid}/${cid}`;

/** The offline stretch for this circle as the server takes it, or nothing when there's none (Nova's yes, Dec 31). */
function stretchWrite(all: PendingSet, cid: string, uid: string): Record<string, unknown> {
  const stretch = stretchFor(all, cid, Date.now());
  return stretch ? { [stretchPath(cid, uid)]: { ...stretch, sentAt: serverTimestamp() } } : {};
}

/**
 * In the phone checks' log (dev builds, which the CI build is): each waiting pick handed to the database, what the
 * server said, and what the start-up resend decided, so a pick that never sends says where it stopped (#2019's level
 * flow, Dec 29 at 00:51 UTC: "Not sent yet" stayed for 90 seconds after the signal came back).
 */
function pendingLog(what: string, pick: Pending, extra = '') {
  if (!__DEV__) return;
  const made = new Date(pick.atMs).toISOString();
  console.info(`[Pending] ${what} ${pick.cid} ${pick.field}=${String(pick.value)} made ${made}${extra}`);
}

/**
 * Saves the pick on the phone, writes it, and takes it off once the server has it. Rejects only when the rules
 * refused it; then the pick is gone, and the screen shows what the server still holds.
 */
export async function sendChoice(uid: string, pick: Pending): Promise<void> {
  await save(uid, addPending(await load(uid), pick));
  pendingLog('handed to the database', pick);
  try {
    // One write: the pick and its offline stretch land together, or neither does.
    await update(ref(getDatabase()), {
      [`${memberPath(pick.cid, uid)}/${pick.field}`]: pick.value,
      ...stretchWrite(current, pick.cid, uid),
    });
  } catch (error) {
    pendingLog(isRefusal(error) ? 'refused by the server' : 'failed', pick, ` (${String(error)})`);
    if (isRefusal(error)) await save(uid, removeIfSame(current, pick));
    throw error;
  }
  pendingLog('confirmed by the server', pick);
  await save(uid, removeIfSame(current, pick));
}

/** Sends what's still waiting from before, once there's a signal. Refused picks are reported and dropped. */
async function sendWaiting(uid: string, onRefused: Refused) {
  const waiting = Object.values(await load(uid)).sort((a, b) => a.atMs - b.atMs);
  for (const pick of waiting) {
    let server: ServerMember;
    try {
      const snapshot = await get(ref(getDatabase(), memberPath(pick.cid, uid)));
      const value = snapshot.val() as { level?: Level; breakUntil?: number } | null;
      server = value ? { level: value.level ?? 'places', breakUntil: value.breakUntil ?? null } : null;
    } catch (error) {
      // Refused to read: they are no longer in the circle. Any other failure waits for the next try.
      if (isRefusal(error)) await save(uid, removeIfSame(current, pick));
      continue;
    }
    const decision = decide(pick, server, Date.now());
    pendingLog(`resend: ${decision}`, pick, ` (server has ${JSON.stringify(server)}, now ${new Date().toISOString()})`);
    if (decision === 'drop') {
      // Dropped picks that cancelled out still carry their stretch: it goes up first, and only then do the spots.
      const stretch = server ? stretchWrite(current, pick.cid, uid) : {};
      if (Object.keys(stretch).length > 0) {
        try {
          await update(ref(getDatabase()), stretch);
          pendingLog('stretch sent', pick);
        } catch (error) {
          pendingLog('stretch failed', pick, ` (${String(error)})`);
          if (!isRefusal(error)) continue;
        }
      }
      await save(uid, removeIfSame(current, pick));
      continue;
    }
    await sendChoice(uid, pick).catch((error: unknown) => {
      if (isRefusal(error) && server) onRefused(pick, server, error);
    });
  }
  // Nothing waiting: make sure no hold from an earlier run is left on the phone's uploads.
  if (Object.keys(current).length === 0) holdTrackingUploads(false);
}

/** While signed in: sends the waiting picks each time the database connects. */
export function watchWaitingChoices(uid: string, onRefused: Refused): () => void {
  void load(uid).then((all) => {
    if (Object.keys(all).length === 0) holdTrackingUploads(false);
  });
  return onValue(ref(getDatabase(), '.info/connected'), (snapshot) => {
    // In the phone checks' log, so a check that finds Waybi out of touch shows when it dropped.
    if (__DEV__) console.info(`Waybi's database: ${snapshot.val() === true ? 'connected' : 'not connected'}`);
    if (snapshot.val() === true) void sendWaiting(uid, onRefused);
  });
}

/** Forgets every waiting pick: signing out, or asking for the account to be deleted. */
export async function clearWaitingChoices(uid: string) {
  if (owner !== uid) await load(uid);
  await save(uid, {});
}

/** Forgets the waiting picks for a circle the person has left. */
export async function dropWaitingChoices(uid: string, cid: string) {
  const all = await load(uid);
  await save(uid, Object.fromEntries(Object.entries(all).filter(([, pick]) => pick.cid !== cid)));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** When the oldest pick for this circle that hasn't reached the server was made, or null when none is waiting. */
export function useWaitingSince(uid: string, cid: string): number | null {
  return useSyncExternalStore(subscribe, () => {
    if (owner !== uid) return null;
    const times = Object.values(current)
      .filter((pick) => pick.cid === cid)
      .map((pick) => pick.atMs);
    return times.length > 0 ? Math.min(...times) : null;
  });
}


/**
 * The level picked for this circle that hasn't reached the server yet, or null when none is waiting. The screen shows
 * it in place of the server's, so a pick made with no signal stays picked (seen Dec 24: the old level stayed ticked
 * under "Not sent yet", which reads as if the tap didn't take).
 */
export function useWaitingLevel(uid: string, cid: string): Level | null {
  return useSyncExternalStore(subscribe, () => {
    if (owner !== uid) return null;
    const pick = current[`${cid}:level`];
    return pick?.field === 'level' ? pick.value : null;
  });
}

/**
 * The break picked for this circle that hasn't reached the server yet: its end time, or null for a break ended with
 * no signal. Undefined when no break change is waiting.
 */
export function useWaitingBreak(uid: string, cid: string): number | null | undefined {
  return useSyncExternalStore(subscribe, () => {
    if (owner !== uid) return undefined;
    const pick = current[`${cid}:breakUntil`];
    return pick?.field === 'breakUntil' ? pick.value : undefined;
  });
}

/**
 * What the circle still has by the server's record while picks for it wait: the database's copy on the phone already
 * shows the waiting pick, so the "Not sent yet" line reads this instead. `local` is that copy.
 */
export function useStillOnServer(
  uid: string,
  cid: string,
  local: { level: Level; breakUntil?: number | null } | null,
): { level: Level; breakUntil: number | null } | null {
  const level = useSyncExternalStore(subscribe, () => (owner === uid ? current[`${cid}:level`] : undefined));
  const brk = useSyncExternalStore(subscribe, () => (owner === uid ? current[`${cid}:breakUntil`] : undefined));
  if (!local) return null;
  const waiting: PendingSet = {};
  if (level) waiting[`${cid}:level`] = level;
  if (brk) waiting[`${cid}:breakUntil`] = brk;
  return stillOnServer(waiting, cid, local);
}

/** Every pick still waiting for the signed-in person, by circle and field (empty for anyone else). */
const NONE: PendingSet = {};
export function useWaitingSet(uid: string): PendingSet {
  return useSyncExternalStore(subscribe, () => (owner === uid ? current : NONE));
}
