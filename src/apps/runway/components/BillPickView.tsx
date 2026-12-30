import { useState } from 'react';

import BackLink from '@/components/BackLink';
import CantFindItButton from '@/components/CantFindItButton';
import SearchInput from '@/components/SearchInput';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import ItemRow from '@apps/runway/components/ItemRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  AUTO_PAY_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { useBillChoices, usePickCharge } from '@apps/runway/hooks/useAutoPay';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectItemLooks } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import { formatRange } from '@apps/runway/utils/rangeText';

interface BillPickViewProps {
  purchase: OpenPurchase;
  onBack: () => void;
  /** Called once the charge is matched to the bill picked. */
  onDone: () => void;
  onMakeNew: () => void;
}

/** The bill payments a charge could have paid, to pick the one it did; the pick teaches Runway the charge for next time. */
function BillPickView({
  purchase,
  onBack,
  onDone,
  onMakeNew,
}: BillPickViewProps) {
  const choices = useBillChoices(purchase);
  const looks = useAppSelector(selectItemLooks);
  const isLink = useAppSelector(selectLevel) === 'link';
  const pickCharge = usePickCharge();
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const needle = query.trim().toLowerCase();
  const shown =
    needle === ''
      ? choices
      : choices.filter((choice) =>
          choice.billName.toLowerCase().includes(needle),
        );

  const pick = async (choice: (typeof choices)[number]) => {
    if (busyId !== null) return;
    setBusyId(choice.billId);
    const isWritten = await pickCharge(
      purchase,
      choice.billId,
      choice.billName,
      choice.payment.dueOn,
    );
    if (isWritten) onDone();
    else setBusyId(null);
  };

  return (
    <div className='flex flex-col gap-4'>
      <BackLink onBack={onBack} />
      <div className='space-y-1'>
        <ActionTitle>{AUTO_PAY_WORDS.billPickTitle}</ActionTitle>
        <p className='text-foreground text-sm'>
          <MaskedText>
            {AUTO_PAY_WORDS.billPickCharge(
              purchase.merchant ?? AUTO_PAY_WORDS.noMerchant,
              formatCents(purchase.amountCents),
              formatDateOrdinalUTC(purchase.date),
            )}
          </MaskedText>
        </p>
        {isLink && (
          <p className='text-muted-foreground text-sm'>
            {AUTO_PAY_WORDS.billPickSub}
          </p>
        )}
      </div>
      {choices.length >= RUNWAY_SEARCH_THRESHOLD && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={AUTO_PAY_WORDS.billPickSearch}
        />
      )}
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {shown.map((choice) => (
          <ItemRow
            key={choice.billId}
            logoItemId={choice.billId}
            name={choice.billName}
            emoji={looks.get(choice.billId)?.emoji ?? null}
            detail={AUTO_PAY_WORDS.billPickRow(
              formatDateOrdinalUTC(choice.payment.dueOn),
              formatRange({
                lowCents: choice.payment.lowCents,
                highCents: choice.payment.highCents,
              }),
            )}
            isFaded={busyId === choice.billId}
            isAction
            onOpen={() => void pick(choice)}
            ariaLabel={`${choice.billName}. Pick this bill`}
          />
        ))}
      </ul>
      <CantFindItButton
        isCompact
        onClick={onMakeNew}
        isDisabled={busyId !== null}
      >
        {AUTO_PAY_WORDS.billPickNew}
      </CantFindItButton>
    </div>
  );
}

export default BillPickView;
