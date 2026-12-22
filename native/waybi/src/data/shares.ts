import { getDatabase, ref, remove, serverTimestamp, set } from '@react-native-firebase/database';

import { MAX_GO_LIVE_NOTE_LENGTH } from './sharing';

// Starting and stopping a one-to-one share (#1598): the owner's own `waybi/direct/{owner}/{viewer}`, which the rules
// cap at 7 days and read straight away, so stopping takes access away at once (`syncWaybiDirectShare` clears the
// viewer's copy). End times come from `shareEnd` in ./shareTimes.

/** Shares the spot with `viewerUid` until `untilMs`. Starting again replaces the end time and the note. */
export async function startShare(ownerUid: string, viewerUid: string, untilMs: number, note?: string): Promise<void> {
  const trimmed = note?.trim().slice(0, MAX_GO_LIVE_NOTE_LENGTH);
  await set(ref(getDatabase(), `waybi/direct/${ownerUid}/${viewerUid}`), {
    until: untilMs,
    createdAt: serverTimestamp(),
    ...(trimmed ? { note: trimmed } : {}),
  });
}

/** Stops sharing with `viewerUid` now. */
export async function stopShare(ownerUid: string, viewerUid: string): Promise<void> {
  await remove(ref(getDatabase(), `waybi/direct/${ownerUid}/${viewerUid}`));
}
