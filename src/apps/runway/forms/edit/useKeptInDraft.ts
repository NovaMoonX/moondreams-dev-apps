import { useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import { getHolderById } from '@apps/runway/engine/accounts';
import { useHoldsUndo } from '@apps/runway/hooks/useHoldsUndo';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setAccountHolds } from '@apps/runway/store/actions/accountActions';
import { selectAccounts } from '@apps/runway/store/selectors/runwaySelectors';

export interface KeptInDraft {
  accounts: ReturnType<typeof selectAccounts>;
  holderId: string | null;
  isDirty: boolean;
  picked: { accountId: string | null } | null;
  pick: (accountId: string | null) => void;
  save: () => Promise<void>;
}

/** Where an item's money is kept, held with the form's other unsaved answers and written when the form saves. */
export function useKeptInDraft(
  itemId: string,
  name: string,
  restored: KeptInDraft['picked'] = null,
): KeptInDraft {
  const { user } = useAuth();
  const accounts = useAppSelector(selectAccounts);
  const { addToast } = useToast();
  const toastHoldsSaved = useHoldsUndo();
  const [picked, setPicked] = useState(restored);
  const savedId = getHolderById(accounts)[itemId] ?? null;
  const holderId = picked === null ? savedId : picked.accountId;
  const isDirty = holderId !== savedId;

  const save = async () => {
    const chosen = accounts.find((account) => account.id === holderId) ?? null;
    const target =
      chosen ?? accounts.find((account) => account.id === savedId) ?? null;
    if (!isDirty || !user || !target) return;
    try {
      const written = await setAccountHolds(
        user.uid,
        await getRunwayEncryption(user.uid),
        target.id,
        (current) =>
          chosen
            ? Array.from(new Set([...current, itemId]))
            : current.filter((id) => id !== itemId),
        accounts,
        (id) => (id === itemId ? name : ''),
      );
      toastHoldsSaved(ACCOUNT_WORDS.holdsSaved(target.name), written);
    } catch (saveError) {
      addToast({
        title: getErrorMessage(saveError, ACCOUNT_WORDS.failed),
        type: 'error',
      });
    }
  };

  return {
    accounts,
    holderId,
    isDirty,
    picked,
    pick: (accountId) => setPicked({ accountId }),
    save,
  };
}
