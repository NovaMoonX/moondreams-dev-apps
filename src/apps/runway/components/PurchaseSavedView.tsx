import { Plus } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { SPEND_WORDS } from '@apps/runway/constants';
import {
  selectBalances,
  selectSpokenFree,
} from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectItemLooks,
  selectSpendPurchases,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly, PurchaseLine } from '@apps/runway/types';
import { describeEnvelopeFigure } from '@apps/runway/utils/purchaseText';

interface PurchaseSavedViewProps {
  purchaseId: string;
  date: DateOnly;
  lines: readonly PurchaseLine[];
  /** The save is not confirmed yet, so starting another would lose what was typed if it fails. */
  isPending: boolean;
  /** Done was tapped while pending; the sheet closes once the save is confirmed. */
  isLeaving: boolean;
  onAnother: () => void;
  onDone: () => void;
}

/** What a just-added purchase left behind, and the way to add the next one. */
function PurchaseSavedView({
  purchaseId,
  date,
  lines,
  isPending,
  isLeaving,
  onAnother,
  onDone,
}: PurchaseSavedViewProps) {
  const balances = useAppSelector(selectBalances);
  const looks = useAppSelector(selectItemLooks);
  const freeCents = useAppSelector(selectSpokenFree);
  const purchasesFrom = useAppSelector((state) => state.runway.purchasesFrom);
  // A day before the loaded window never arrives in it, so no figure here could count it.
  const isOutsideWindow = purchasesFrom !== null && date < purchasesFrom;
  // Until the purchase is in the store the figures are the ones from before it.
  const isArrived = useAppSelector(selectSpendPurchases).some(
    (purchase) => purchase.id === purchaseId,
  );
  const ids = [...new Set(lines.map((line) => line.envelopeId))];
  const sentences = ids.flatMap((id) => {
    if (id === null) {
      return freeCents === null
        ? []
        : [SPEND_WORDS.savedFree(formatCents(freeCents))];
    }
    const cents = balances.assignedByItem[id] ?? 0;
    const { value, word } = describeEnvelopeFigure('track', cents);
    const name = looks.get(id)?.name ?? 'An envelope';
    return [
      word === 'over'
        ? SPEND_WORDS.savedOver(name, formatCents(-cents))
        : SPEND_WORDS.savedLeft(name, value),
    ];
  });
  const renderFigures = () => {
    if (isOutsideWindow) return <p>{SPEND_WORDS.savedOnly}</p>;
    if (!isArrived) return <p>{SPEND_WORDS.savedWorking}</p>;
    return sentences.map((sentence) => (
      <p key={sentence} className='break-words'>
        <MaskedText>{sentence}</MaskedText>
      </p>
    ));
  };
  const firstId = ids.find((id) => id !== null) ?? null;
  const first = firstId === null ? undefined : looks.get(firstId);

  return (
    <div className='space-y-4'>
      <div className='flex flex-col items-center gap-3 text-center'>
        {first && <ItemBadge name={first.name} emoji={first.emoji} />}
        <div role='status' className='text-muted-foreground text-sm'>
          {renderFigures()}
        </div>
      </div>
      <ModalFooterActions
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            className='gap-2'
            disabled={isPending}
            onClick={onAnother}
          >
            <Plus className='h-4 w-4 shrink-0' aria-hidden='true' />
            {SPEND_WORDS.addAnother}
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isLeaving}
            disabled={isLeaving}
            onClick={onDone}
          >
            {SPEND_WORDS.savedDone}
          </Button>
        }
      />
    </div>
  );
}

export default PurchaseSavedView;
