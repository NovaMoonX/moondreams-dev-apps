import { useState } from 'react';
import { X } from 'lucide-react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import ItemRow from '@apps/runway/components/ItemRow';
import PurchaseMark from '@apps/runway/components/PurchaseMark';
import { NEEDS_HOME_WORDS } from '@apps/runway/constants';
import { useMergeWithUndo } from '@apps/runway/hooks/useBankMatch';
import { useSameAsOffered } from '@apps/runway/hooks/useSameAsOffered';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { markNotSamePurchase } from '@apps/runway/store/actions/purchaseActions';
import { selectItemLooks } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import { getPurchaseTitle } from '@apps/runway/utils/purchaseText';

interface SameAsChoicesProps {
  purchase: OpenPurchase;
  offered: readonly OpenPurchase[];
  title: string;
  toRow: (entry: OpenPurchase) => { name: string; detail: string };
  onDone: () => void;
  onStart?: () => void;
  onDeclined?: () => void;
}

/** The purchases a bank charge may be, when none is clearly it: tapping one makes them one purchase (with an Undo), and "None of these" stops offering them. */
export function SameAsChoices({
  purchase,
  offered,
  title,
  toRow,
  onDone,
  onStart,
  onDeclined,
}: SameAsChoicesProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const merge = useMergeWithUndo();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (typed: OpenPurchase) => {
    if (!user || busyId !== null) return;
    onStart?.();
    setBusyId(typed.id);
    setError(null);
    try {
      await merge(user.uid, [{ bank: purchase, typed }], true);
      onDone();
    } catch (pickError) {
      setError(getErrorMessage(pickError, NEEDS_HOME_WORDS.failed));
      setBusyId(null);
    }
  };

  const decline = async () => {
    if (!user || busyId !== null) return;
    onStart?.();
    setBusyId('none');
    setError(null);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await Promise.all(
        offered.map((typed) =>
          markNotSamePurchase(user.uid, encryption, typed, [purchase.id]),
        ),
      );
      addToast({ title: NEEDS_HOME_WORDS.notSameDone, type: 'success' });
      onDeclined?.();
    } catch (declineError) {
      setError(getErrorMessage(declineError, NEEDS_HOME_WORDS.failed));
    }
    setBusyId(null);
  };

  if (offered.length === 0) return null;
  return (
    <div className='space-y-2'>
      <p className='text-sm font-medium'>{title}</p>
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {offered.map((typed) => {
          const { name, detail } = toRow(typed);
          return (
            <ItemRow
              key={typed.id}
              name={name}
              leading={
                <PurchaseMark
                  logo={purchase.merchantLogo ?? null}
                  domain={purchase.merchantDomain ?? null}
                  name={name}
                  emoji={null}
                />
              }
              detail={detail}
              figure={formatCents(typed.amountCents)}
              ariaLabel={`${name}, ${detail}`}
              isAction
              onOpen={() => void pick(typed)}
            />
          );
        })}
        <ItemRow
          leading={
            <span
              className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
              aria-hidden='true'
            >
              <X className='h-5 w-5' />
            </span>
          }
          name={NEEDS_HOME_WORDS.notSame}
          detail={NEEDS_HOME_WORDS.notSameSub}
          isPrivate={false}
          ariaLabel={`${NEEDS_HOME_WORDS.notSame}, ${NEEDS_HOME_WORDS.notSameSub}`}
          isAction
          onOpen={() => void decline()}
        />
      </ul>
      {error && (
        <p className='text-destructive text-sm' role='alert'>
          {error}
        </p>
      )}
    </div>
  );
}

interface SameAsOfferProps {
  purchase: OpenPurchase;
  onDone: () => void;
  onStart?: () => void;
  onDeclined?: () => void;
  isLikelyOnly?: boolean;
}

/** The purchases typed by hand that a waiting bank charge (or a history one the person placed) may be. */
function SameAsOffer({
  purchase,
  onDone,
  onStart,
  onDeclined,
  isLikelyOnly = false,
}: SameAsOfferProps) {
  const offered = useSameAsOffered(purchase, isLikelyOnly);
  const looks = useAppSelector(selectItemLooks);

  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';
  const toRow = (typed: OpenPurchase) => {
    const difference = purchase.amountCents - typed.amountCents;
    return {
      name: getPurchaseTitle(typed, nameOf),
      detail: `${NEEDS_HOME_WORDS.sameVerb} · ${formatDateOrdinalUTC(typed.date)} · ${NEEDS_HOME_WORDS.sameRow(
        difference === 0
          ? null
          : `${formatCents(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'}`,
      )}`,
    };
  };

  return (
    <SameAsChoices
      purchase={purchase}
      offered={offered}
      title={NEEDS_HOME_WORDS.sameTitle}
      toRow={toRow}
      onDone={onDone}
      onStart={onStart}
      onDeclined={onDeclined}
    />
  );
}

export default SameAsOffer;
