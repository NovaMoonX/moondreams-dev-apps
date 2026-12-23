import { afterBackLayersClose } from '@/hooks/useBackHistory';
import type { AskDoorTarget } from '@apps/runway/ask/types';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

export function useAskDoor() {
  const { openView, openMoreEntry, showTab, leaveViewForTab } =
    useRunwayUrlState();

  const go = (target: AskDoorTarget) => {
    if ('tab' in target) return void showTab(target.tab);
    if ('section' in target) {
      return void leaveViewForTab('plan', target.section);
    }
    if ('more' in target) return void openMoreEntry(target.more);
    void openView(target.view === 'needsHome' ? 'needsHome' : 'freeToSpend');
  };

  return (target: AskDoorTarget) => afterBackLayersClose(() => go(target));
}
