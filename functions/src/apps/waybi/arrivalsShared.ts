import { readMemberRecord, type MemberRecord } from './sharingGrants.js';
import type { SharingLog, SharingStore } from './sharingSync.js';

// Whether a circle may be notified when someone arrives at or leaves its places (owner, Dec 28). Waybi asks each person
// once, and their answer (`waybi/settings/{uid}/arrivals`) is read only by them and the server. The circle learns one
// thing, on or off, from `waybi/arrivalsOn/{cid}/{uid}`: true, or nothing there. A no, a question closed and a
// question never seen all look the same, so nobody can tell which it was (owner: "Yes to 1", Dec 28).

/**
 * On at Arrive & leave, which already says "They're notified when you get to or leave places you share"; on at Live
 * and On the map only with a yes; off while the circle sees nothing. A break isn't part of it: the circle sees the
 * break itself, and nobody is notified during one (visitAlerts.ts).
 */
export const sharesArrivals = (level: unknown, answer: unknown): boolean =>
  level === 'places' ||
  ((level === 'stream' || level === 'live') && answer === true);

export const arrivalsAnswerPath = (uid: string) =>
  `waybi/settings/${uid}/arrivals`;
const onPath = (cid: string, uid: string) => `waybi/arrivalsOn/${cid}/${uid}`;
const placeNowPath = (cid: string, uid: string) =>
  `waybi/placeNow/${cid}/${uid}`;

/** How many times one run writes before it gives up on the level and the answer settling. */
export const ARRIVALS_ROUNDS = 5;

type Store = Pick<SharingStore, 'read' | 'write'>;

/**
 * Writes what one circle learns, from the level and the answer as they are now, never as the event that started the
 * run saw them: read, write, read again, and once more if either changed meanwhile, so whichever run ends last leaves
 * the newest (the way of liveWanted.ts). Leaving the circle removes it.
 */
export async function syncArrivals(
  store: Store,
  cid: string,
  uid: string,
  log: SharingLog,
): Promise<boolean> {
  const isOn = async () => {
    const [member, answer] = await Promise.all([
      store.read(`waybi/circles/${cid}/members/${uid}`),
      store.read(arrivalsAnswerPath(uid)),
    ]);
    const record: MemberRecord | null = readMemberRecord(member);
    return record !== null && sharesArrivals(record.level, answer);
  };
  for (let round = 0; round < ARRIVALS_ROUNDS; round++) {
    const on = await isOn();
    // Written only when it changes, so a break or a Go Live never touches what the circle reads.
    if (((await store.read(onPath(cid, uid))) === true) !== on) {
      await store.write(onPath(cid, uid), on ? true : null);
      // Turned off: "Here for 2 hr" goes at once too, not when they next leave the place (placeNow.ts).
      if (!on) await store.write(placeNowPath(cid, uid), null);
    }
    if ((await isOn()) === on) return true;
  }
  log.warn('waybi.arrivals.unsettled', { cid, uid, rounds: ARRIVALS_ROUNDS });
  return false;
}

/** After the person answers, or changes their answer: every circle they're in. */
export async function syncArrivalsEverywhere(
  store: Store,
  uid: string,
  log: SharingLog,
): Promise<void> {
  const circles = await store.read(`waybi/userCircles/${uid}`);
  const cids =
    typeof circles === 'object' && circles !== null ? Object.keys(circles) : [];
  await Promise.all(cids.map((cid) => syncArrivals(store, cid, uid, log)));
}
