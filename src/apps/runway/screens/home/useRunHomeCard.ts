import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { HOME_CARD_WORDS } from '@apps/runway/constants';
import { useReconnectLink } from '@apps/runway/hooks/useReconnectLink';
import type { HomeCardAction } from '@apps/runway/utils/homeCards';
import { requestPaydayWalk } from '@apps/runway/utils/paydaySteps';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

const PLAN_SECTION_BY_DRAFT = {
  bill: 'bills',
  envelope: 'envelopes',
  goal: 'goals',
  income: 'income',
  card: 'cards',
} as const;

interface RunHomeCardOptions {
  close: (id: string) => Promise<void>;
  onOpenAsk: () => void;
  onOpenDoneForYou: () => void;
  onOpenSheet: (action: HomeCardAction) => void;
}

export function useRunHomeCard({
  close,
  onOpenAsk,
  onOpenDoneForYou,
  onOpenSheet,
}: RunHomeCardOptions) {
  const { addToast } = useToast();
  const networkStatus = useNetworkStatus();
  const { reconnect, busyId } = useReconnectLink();
  const { isHidden, toggle } = useValuesHidden();
  const {
    openDay,
    openView,
    openFixes,
    openMoreEntry,
    showTab,
    showOnPlan,
    showAddOnTab,
  } = useRunwayUrlState();

  const run = (action: HomeCardAction) => {
    const { door } = action;
    if (action.reveals && isHidden) toggle();
    if (action.door === 'day') return void openDay(action.dayKey);
    if (action.door === 'payday') {
      requestPaydayWalk(action.dayKey);
      return void openDay(action.dayKey);
    }
    if (action.door === 'bill') {
      return void showOnPlan('bills', { itemId: action.itemId });
    }
    if (action.door === 'reconnect') {
      if (networkStatus === 'offline') {
        return void addToast({ title: HOME_CARD_WORDS.offline, type: 'info' });
      }
      return void reconnect(action.linkId, action.bank, {
        isQuietWhenBack: true,
      }).then((isBack) => {
        if (isBack)
          addToast({
            title: HOME_CARD_WORDS.reconnected(action.bank),
            type: 'success',
          });
      });
    }
    if (door === 'needsHome') return void openView('needsHome');
    if (door === 'rules') return void openView('rules');
    if (door === 'fixes') return void openFixes();
    if (door === 'findRoom') return void openView('findRoom');
    if (door === 'freeToSpend') return void openView('freeToSpend');
    if (action.door === 'horizonShort') {
      return void showOnPlan('horizon', { itemId: action.itemId });
    }
    if (door === 'spend') return void showTab('spend');
    if (door === 'ask') return onOpenAsk();
    if (door === 'doneForYou') return onOpenDoneForYou();
    if (door === 'priorities') return void openMoreEntry('priorities');
    if (door === 'settings') {
      if (networkStatus !== 'offline') void close('settingsMoved');
      return void openMoreEntry('settings');
    }
    if (action.door === 'draft' && action.kind !== 'purchase') {
      const { kind } = action;
      if (kind === 'expense' || kind === 'expectedIncome') {
        return void showAddOnTab(kind, 'days');
      }
      return void showAddOnTab(kind, 'plan', PLAN_SECTION_BY_DRAFT[kind]);
    }
    onOpenSheet(action);
  };

  return { run, busyId };
}
