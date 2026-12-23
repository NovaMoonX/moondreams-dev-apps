import { useState } from 'react';
import { ArrowLeftRight, CreditCard, Undo2 } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import SensitiveValue from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import SheetHead from '@apps/runway/components/SheetHead';
import { PAIR_WORDS } from '@apps/runway/constants';
import { useUnpairAccounts } from '@apps/runway/hooks/useBankMatch';
import { usePairNames } from '@apps/runway/hooks/usePairNames';
import type { AccountPairEntry } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';

/** A move's mark: the card it pays (a card payment) or the account it leaves, as that bank's logo; an icon when neither is known. */
export function MoveMark({
  purchases,
  isCardPayment,
}: {
  purchases: readonly OpenPurchase[];
  isCardPayment: boolean;
}) {
  const cards = useAppSelector((state) => state.runway.cards);
  const accounts = useAppSelector((state) => state.runway.accounts);
  const card = isCardPayment
    ? cards.find((entry) =>
        purchases.some((purchase) => purchase.paidByCardId === entry.id),
      )
    : undefined;
  const account = accounts.find((entry) => entry.id === purchases[0].accountId);
  if (card) return <BankBadge name={card.issuer} linkId={card.linkId} />;
  if (account)
    return <BankBadge name={account.institution} linkId={account.linkId} />;
  return (
    <span
      className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
      aria-hidden='true'
    >
      {isCardPayment ? (
        <CreditCard className='h-4 w-4' />
      ) : (
        <ArrowLeftRight className='h-4 w-4' />
      )}
    </span>
  );
}

/** One end of a pair, with the bank's own words for it, which appear nowhere else. */
function PairSide({
  label,
  purchase,
  figure,
}: {
  label: string;
  purchase: OpenPurchase;
  figure: string;
}) {
  const bankText = purchase.bankName?.trim() || purchase.merchant?.trim();
  return (
    <li className='flex min-h-14 items-center gap-3 px-3 py-2'>
      <MoveMark purchases={[purchase]} isCardPayment={false} />
      <span className='min-w-0 flex-1'>
        <span className='block text-sm font-medium break-words'>{label}</span>
        {bankText && (
          <span className='text-muted-foreground block text-[13px] break-words'>
            {bankText}
          </span>
        )}
      </span>
      <span className='shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums'>
        <SensitiveValue>{figure}</SensitiveValue>
      </span>
    </li>
  );
}

/** A matched move between two of the person's accounts: the amount, the day, both sides, and taking the match apart. */
function PairSheet({
  pair,
  onClose,
}: {
  pair: AccountPairEntry;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const namesOf = usePairNames();
  const unpairPair = useUnpairAccounts();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<{ text: string; raw: string } | null>(
    null,
  );
  const { title, from, to } = namesOf(pair);

  const unpair = async () => {
    if (!user || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await unpairPair(user.uid, pair);
      onClose();
    } catch (unpairError) {
      setError({
        text: getErrorMessage(unpairError, PAIR_WORDS.unpairFailed),
        raw: String(unpairError),
      });
      setIsBusy(false);
    }
  };

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={title}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-4 pb-4'>
        <SheetHead
          label={PAIR_WORDS.moveLabel}
          figure={formatCents(pair.out.amountCents)}
          fact={`${formatDateOrdinalUTC(pair.out.date)} · ${PAIR_WORDS.pairedTitle}`}
        />
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          <PairSide
            label={PAIR_WORDS.leftFrom(from)}
            purchase={pair.out}
            figure={`-${formatCents(pair.out.amountCents)}`}
          />
          <PairSide
            label={PAIR_WORDS.arrivedIn(to)}
            purchase={pair.into}
            figure={formatCents(Math.abs(pair.into.amountCents))}
          />
        </ul>
        <ActionGroup isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            icon={<Undo2 />}
            label={PAIR_WORDS.unpair}
            subtitle={error?.text ?? PAIR_WORDS.unpairSub}
            isDisabled={isBusy}
            onClick={() => void unpair()}
          />
        </ActionGroup>
        {error !== null && <DebugDetails message={error.raw} />}
      </div>
    </FormSheet>
  );
}

export default PairSheet;
