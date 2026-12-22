import { getDatabase, ref, remove, update } from '@react-native-firebase/database';

import type { SharingLevel } from './sharing';

// Changing what one circle sees of you, and taking a break from it (#1599). A member writes only their own record at
// `waybi/circles/{cid}/members/{uid}`; the sharing function updates every grant from it, and the rules re-check the
// level and the break on each read, so the change takes effect for that circle at once and for no other. End times
// come from `breakEnd` in ./breakTimes.

const memberRef = (cid: string, uid: string) => ref(getDatabase(), `waybi/circles/${cid}/members/${uid}`);

/** Sets what `cid` sees of the person. */
export async function setLevel(cid: string, uid: string, level: SharingLevel): Promise<void> {
  await update(memberRef(cid, uid), { level });
}

/** Takes a break from `cid` until `untilMs` (BREAK_TILL_BACK for "Till I'm back"); a new break replaces the old. */
export async function takeBreak(cid: string, uid: string, untilMs: number): Promise<void> {
  await update(memberRef(cid, uid), { breakUntil: untilMs });
}

/** Ends a break from `cid` now (**I'm back**). */
export async function endBreak(cid: string, uid: string): Promise<void> {
  await remove(ref(getDatabase(), `waybi/circles/${cid}/members/${uid}/breakUntil`));
}
