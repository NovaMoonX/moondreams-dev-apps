import { getDatabase, onValue, ref, serverTimestamp, update } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

import { type Blocks, blockWrites, readBlocks } from '@/blocks/blockModel';
import { confirmedWithin, forgetInvite, OfflineError, whenConnected } from '@/data/circles';
import { CallableError, callFunction } from '@/lib/firebase/callable';

// Who the signed-in person blocked (`waybi/blocks/{uid}`, which only they can read), and the acts behind the sheet in
// src/blocks/PersonSheet.tsx. The database rules shut a blocked person out of the blocker's spot at once; the sharing
// sync then takes away the grant, and this phone hides them from its own side (src/app/(tabs)/map.tsx).

type Read = { uid: string | null; blocks: Blocks | null; error: Error | null };
const UNREAD: Read = { uid: null, blocks: null, error: null };

/** Everyone the person blocked, as it changes; `blocks` is null until read. */
export function useMyBlocks(uid: string | null): { blocks: Blocks | null; error: Error | null } {
  const [read, setRead] = useState<Read>(UNREAD);
  useEffect(() => {
    if (!uid) return undefined;
    return onValue(
      ref(getDatabase(), `waybi/blocks/${uid}`),
      (snapshot) => setRead({ uid, blocks: readBlocks(snapshot.val()), error: null }),
      (error: Error) => setRead({ uid, blocks: null, error }),
    );
  }, [uid]);
  return read.uid === uid ? { blocks: read.blocks, error: read.error } : { blocks: null, error: null };
}

/**
 * A block that was sent but not confirmed. This phone already shows it, and the database sends it again once there's a
 * signal, but only while Waybi stays open, so the person is told it isn't in place yet.
 */
export class NotConfirmedError extends Error {}
export const NOT_CONFIRMED_LINE = "This isn't sent yet. Keep Waybi open until you're back online.";

/** One update, refused offline: a block that lands much later than the tap would leave them seen meanwhile. */
async function send(writes: Record<string, unknown>, what: string) {
  await whenConnected();
  await confirmedWithin(update(ref(getDatabase(), 'waybi'), writes), what).catch((error: unknown) => {
    throw error instanceof OfflineError ? new NotConfirmedError(error.message) : error;
  });
}

/** Blocks someone and ends what's shared just with them, together. */
export const blockPerson = (me: string, them: string, name: string | null) =>
  send(blockWrites(me, them, name, serverTimestamp()), 'Blocking them');

export const unblockPerson = (me: string, them: string) => send({ [`blocks/${me}/${them}`]: null }, 'Unblocking them');

/** Takes someone out of a circle the signed-in person made. The server checks who made it, and ends its invite code. */
export async function removeFromCircle(cid: string, uid: string) {
  await callFunction<{ ok: true }>('removeWaybiMember', { cid, uid }).catch((error: unknown) => {
    // Already out, by a first try whose answer was lost or by leaving: what was asked for is so.
    if (!(error instanceof CallableError && error.details?.reason === 'not-in-circle')) throw error;
  });
  forgetInvite(cid);
}
