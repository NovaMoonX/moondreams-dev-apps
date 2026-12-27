import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { useEffect } from 'react';

import { reportFallback } from '@lib/fallbacks/fallbacks';
import {
  subscribeLateWriteFailures,
  subscribeSilentWrites,
} from '@lib/firebase/queuedWrite';

/** Tells the person what became of a save whose screen closed before the server answered. */
export function useQueuedWriteNotices() {
  const { addToast } = useToast();
  useEffect(() => {
    const stopSilent = subscribeSilentWrites(() =>
      addToast({
        title: 'Saves when you’re back online',
        description: 'Your change is kept on this device until then.',
        type: 'info',
      }),
    );
    const stopLate = subscribeLateWriteFailures((error) => {
      addToast({
        title: 'A change didn’t save',
        description:
          'The server turned it down, so it’s been taken back. Check it and try again.',
        type: 'error',
      });
      reportFallback({
        key: 'late-write-refused',
        feature: 'Saving',
        wanted: 'the change saved',
        used: 'what was saved before it',
        reason: 'A write was refused after its screen closed',
        cause: { stage: 'late write', detail: String(error) },
      });
    });
    return () => {
      stopSilent();
      stopLate();
    };
  }, [addToast]);
}
