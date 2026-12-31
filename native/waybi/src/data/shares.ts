import { get, getDatabase, ref, remove, serverTimestamp, set } from '@react-native-firebase/database';

import { MAX_GO_LIVE_NOTE_LENGTH } from './sharing';

// Starting and stopping a one-to-one share (#1598): the owner's own `waybi/direct/{owner}/{viewer}`, which the rules
// cap at 7 days and read straight away, so stopping takes access away at once (`syncWaybiDirectShare` clears the
// viewer's copy). End times come from `shareEnd` in ./shareTimes.

/**
 * Shares the spot with `viewerUid` until `untilMs`. Starting again replaces the end time and the note. A note over the
 * limit is refused, not cut, so the screen says so and nothing is sent half-written (a cut can split an emoji).
 */
export async function startShare(ownerUid: string, viewerUid: string, untilMs: number, note?: string): Promise<void> {
  const trimmed = note?.trim();
  if (trimmed && trimmed.length > MAX_GO_LIVE_NOTE_LENGTH) {
    throw new Error(`The note is ${trimmed.length} characters; a share's note is at most ${MAX_GO_LIVE_NOTE_LENGTH}.`);
  }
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

/** A one-to-one share still running, with the viewer's name as a shared circle has it. */
export type RunningShare = { viewerUid: string; name: string; until: number };

/**
 * The person's own one-to-one shares still running at `nowMs`, each with the viewer's name from the first of `cids`
 * that has them (any circle they share works, since only circle members can be picked). For "I only want to see my
 * people", which asks whether to end these too.
 */
export async function readRunningShares(ownerUid: string, cids: string[], nowMs: number): Promise<RunningShare[]> {
  const value = (await get(ref(getDatabase(), `waybi/direct/${ownerUid}`))).val() as Record<string, { until?: unknown }> | null;
  const running = Object.entries(value ?? {}).flatMap(([viewerUid, share]) =>
    typeof share?.until === 'number' && share.until > nowMs ? [{ viewerUid, until: share.until }] : [],
  );
  return Promise.all(
    running.map(async ({ viewerUid, until }) => {
      for (const cid of cids) {
        const name = await get(ref(getDatabase(), `waybi/circles/${cid}/members/${viewerUid}/name`))
          .then((snapshot) => snapshot.val() as unknown)
          .catch(() => null);
        if (typeof name === 'string' && name.length > 0) return { viewerUid, name, until };
      }
      return { viewerUid, name: 'Someone you shared with', until };
    }),
  );
}
