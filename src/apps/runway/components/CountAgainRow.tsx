import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionRow from '@/components/ActionRow';
import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { NEEDS_HOME_WORDS, PAIR_WORDS } from '@apps/runway/constants';
import {
  returnPurchaseToWaiting,
  undoPlacement,
} from '@apps/runway/store/actions/purchaseActions';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { selectItemLooks } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import { describePurchaseReturned } from '@apps/runway/utils/purchaseText';

function CountAgainRow({
  purchase,
  onDone,
}: {
  purchase: OpenPurchase;
  onDone: () => void;
}) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const looks = useAppSelector(selectItemLooks);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameOf = (id: string) => looks.get(id)?.name ?? 'An envelope';

  const countAgain = async () => {
    if (!user || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      const uid = user.uid;
      const updatedAt = await returnPurchaseToWaiting(
        uid,
        await getRunwayEncryption(uid),
        purchase,
        describePurchaseReturned(purchase, nameOf),
        { ruleId: null, assignedBy: 'person' },
      );
      const counted: OpenPurchase = {
        ...purchase,
        needsHome: true,
        lines: [{ envelopeId: null, cents: purchase.amountCents, via: 'free' }],
        ruleId: null,
        assignedBy: 'person',
        updatedAt,
      };
      addToast({
        title: PAIR_WORDS.countedAgain,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: NEEDS_HOME_WORDS.undo,
          onClick: () =>
            void getRunwayEncryption(uid)
              .then((encryption) =>
                undoPlacement(uid, encryption, counted, purchase, nameOf),
              )
              .catch((undoError: unknown) =>
                addToast({
                  title: NEEDS_HOME_WORDS.undoFailed,
                  description: getErrorMessage(undoError, ''),
                  type: 'error',
                }),
              ),
        },
      });
      onDone();
    } catch (countError) {
      setError(getErrorMessage(countError, NEEDS_HOME_WORDS.failed));
      setIsBusy(false);
    }
  };

  return (
    <ActionRow
      isGrouped
      isRoomy
      icon={<ArrowLeftRight />}
      label={PAIR_WORDS.markedRow}
      subtitle={error ?? PAIR_WORDS.countAgain}
      isDisabled={isBusy}
      onClick={() => void countAgain()}
    />
  );
}

export default CountAgainRow;
