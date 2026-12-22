import { useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { LINK_WORDS } from '@apps/runway/constants';
import { syncLinks } from '@apps/runway/store/actions/linkActions';

/** Asks the bank for what is new on one link and says what came back. */
export function useRefreshLink(linkId: string | null) {
  const { addToast } = useToast();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const results = await syncLinks({ fresh: true });
      const mine = results.find((entry) => entry.linkId === linkId);
      addToast(
        mine?.state === 'needsAttention'
          ? { title: LINK_WORDS.needsAttention, type: 'warning' }
          : mine?.state === 'failed'
            ? { title: LINK_WORDS.refreshFailed, type: 'error' }
            : mine?.state === 'ok'
              ? {
                  title:
                    mine.created > 0
                      ? LINK_WORDS.newInNeedsHome(mine.created)
                      : LINK_WORDS.refreshed,
                  type: 'success',
                }
              : { title: LINK_WORDS.refreshNothing, type: 'info' },
      );
    } catch {
      addToast({ title: LINK_WORDS.refreshFailed, type: 'error' });
    }
    setIsRefreshing(false);
  };

  return { isRefreshing, refresh };
}
