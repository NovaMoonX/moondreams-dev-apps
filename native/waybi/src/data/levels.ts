import { sendChoice } from './pendingChoices';
import type { SharingLevel } from './sharing';

// Changing what one circle sees of you, and taking a break from it (#1599). A member writes only their own record at
// `waybi/circles/{cid}/members/{uid}`; the sharing function updates every grant from it, and the rules re-check the
// level and the break on each read, so the change takes effect for that circle at once and for no other. End times
// come from `breakEnd` in ./breakTimes. Each change is kept on the phone until the server has it (./pendingChoices),
// so one made with no signal isn't lost if Waybi closes first; `was` is what the circle had before.

/** Sets what `cid` sees of the person. */
export async function setLevel(cid: string, uid: string, level: SharingLevel, was: SharingLevel): Promise<void> {
  await sendChoice(uid, { cid, field: 'level', value: level, was, atMs: Date.now() });
}

/** Takes a break from `cid` until `untilMs` (BREAK_TILL_BACK for "Till I'm back"); a new break replaces the old. */
export async function takeBreak(cid: string, uid: string, untilMs: number, was: number | null): Promise<void> {
  await sendChoice(uid, { cid, field: 'breakUntil', value: untilMs, was, atMs: Date.now() });
}

/** Ends a break from `cid` now (**I'm back**). */
export async function endBreak(cid: string, uid: string, was: number | null): Promise<void> {
  await sendChoice(uid, { cid, field: 'breakUntil', value: null, was, atMs: Date.now() });
}
