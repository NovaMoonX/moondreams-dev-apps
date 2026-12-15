import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { ROUTE_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  addMoneyRoute,
  removeMoneyRoute,
} from '@apps/runway/store/actions/planActions';
import {
  selectAccounts,
  selectOpenRoutes,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { MoneyRoute } from '@apps/runway/types';
import { getAccountMoveName } from '@apps/runway/utils/accountText';

/** The person's routes between open accounts and the writes that change them; each saves at once and toasts with an Undo that puts it back, once. */
export function useMoneyRoutes() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const accounts = useAppSelector(selectAccounts);
  const routes = useAppSelector(selectOpenRoutes);

  const nameOf = (accountId: string) => {
    const account = accounts.find((entry) => entry.id === accountId);
    return account ? getAccountMoveName(account, accounts) : '';
  };

  const toastFailure = (error: unknown) => {
    console.error('Money route write failed', error);
    addToast({
      title: ROUTE_WORDS.failed,
      description: getErrorMessage(error, ''),
      type: 'error',
    });
  };

  const write = async (
    route: MoneyRoute,
    change: 'add' | 'remove',
  ): Promise<boolean> => {
    if (!user) return false;
    const act = async (kind: 'add' | 'remove') =>
      (kind === 'add' ? addMoneyRoute : removeMoneyRoute)(
        user.uid,
        await getRunwayEncryption(user.uid),
        route.fromAccountId,
        route.toAccountId,
      );
    try {
      await act(change);
    } catch (error) {
      toastFailure(error);
      return false;
    }
    const from = nameOf(route.fromAccountId);
    const to = nameOf(route.toAccountId);
    const state = { hasRun: false };
    addToast({
      title:
        change === 'add'
          ? ROUTE_WORDS.added(from, to)
          : ROUTE_WORDS.removed(from, to),
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: ROUTE_WORDS.undo,
        onClick: () => {
          if (state.hasRun) return;
          state.hasRun = true;
          act(change === 'add' ? 'remove' : 'add')
            .then(() =>
              addToast({
                title:
                  change === 'add' ? ROUTE_WORDS.undoneAdd : ROUTE_WORDS.undone,
                type: 'success',
              }),
            )
            .catch(toastFailure);
        },
      },
    });
    return true;
  };

  return {
    accounts,
    routes,
    nameOf,
    addRoute: (fromAccountId: string, toAccountId: string) =>
      write({ fromAccountId, toAccountId }, 'add'),
    removeRoute: (route: MoneyRoute) => write(route, 'remove'),
  };
}
