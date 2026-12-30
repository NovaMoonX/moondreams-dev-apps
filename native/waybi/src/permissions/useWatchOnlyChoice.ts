import { useActionModal } from '@moondreams/native-ui';
import { useCallback } from 'react';

import { clockAt } from '@/data/clock';
import { readRunningShares, stopShare } from '@/data/shares';
import { stopSharesQuestion } from '@/permissions/stopSharesQuestion';
import { chooseWatchOnly } from '@/permissions/watchOnly';

// "I only want to see my people" hides the person from every circle, but a one-to-one share they started is their own
// separate choice, so it isn't ended without asking (owner's lane order, Dec 30). When one is running, the person is
// asked right then whether to stop it too; either way, their circles see them as Hidden. Nothing new is saved: stopping
// is the same as Stop on the Sharing tab.

/** Picks "only watching", first asking whether to stop any one-to-one share still running. */
export function useWatchOnlyChoice(uid: string | null, cids: string[] | null): () => Promise<void> {
  const { confirm } = useActionModal();
  return useCallback(async () => {
    const nowMs = Date.now();
    // A share that can't be read is left running, as it would have been before this ask existed.
    const running = uid ? await readRunningShares(uid, cids ?? [], nowMs).catch(() => []) : [];
    const question = stopSharesQuestion(running.map((share) => ({ name: share.name, untilText: clockAt(share.until, nowMs) })));
    const stop = question
      ? await confirm({ ...question, confirmText: 'Stop sharing', cancelText: 'Keep sharing' })
      : false;
    await chooseWatchOnly(uid, cids);
    if (stop && uid) await Promise.all(running.map((share) => stopShare(uid, share.viewerUid)));
  }, [uid, cids, confirm]);
}
