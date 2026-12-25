import { get, getDatabase, ref } from '@react-native-firebase/database';
import { useEffect } from 'react';

import { LEVEL_CHOICES } from '@/data/circles';
import { watchWaitingChoices } from '@/data/pendingChoices';
import { useShowError } from '@/debug/DebugDetails';

/**
 * While signed in: sends level changes and breaks still waiting from before as soon as there's a signal (#1832). One
 * the server refuses ends with a clear message saying what the circle still sees, never an endless "Not sent yet".
 */
export function useWaitingChoices(uid: string | null) {
  const showError = useShowError();
  useEffect(() => {
    if (uid === null) return;
    return watchWaitingChoices(uid, (pick, stillThere, error) => {
      void get(ref(getDatabase(), `waybi/circles/${pick.cid}/meta/name`))
        .then((snapshot) => (snapshot.val() as string | null) ?? 'your circle')
        .catch(() => 'your circle')
        .then((name) => {
          const chip = LEVEL_CHOICES.find((choice) => choice.level === stillThere.level)?.chip ?? stillThere.level;
          showError(
            pick.field === 'level'
              ? `Couldn't send your change to ${name}. They still see you as ${chip}.`
              : `Couldn't send your break to ${name}. They still see you as before.`,
            error,
          );
        });
    });
  }, [uid, showError]);
}
