import { afterBackLayersClose } from '@/hooks/useBackHistory';
import type { AskDoorTarget } from '@apps/runway/ask/types';
import {
  markAskReturn,
  type AskHost,
} from '@apps/runway/components/ask/askReturn';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

export function useAskDoor(host: AskHost) {
  const { openFromAsk } = useRunwayUrlState();

  return (target: AskDoorTarget) =>
    afterBackLayersClose(
      () => {
        markAskReturn(host);
        void openFromAsk(target);
      },
      { keepsPage: true },
    );
}
