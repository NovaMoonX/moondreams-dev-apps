import { useState, type ReactNode } from 'react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ArrowLeftRight } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import BackHeading from '@/components/BackHeading';

import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import ItemRow from '@apps/runway/components/ItemRow';
import LeaveOutRow from '@apps/runway/components/LeaveOutRow';
import PurchaseMark from '@apps/runway/components/PurchaseMark';
import { NEEDS_HOME_WORDS, PAIR_WORDS } from '@apps/runway/constants';
import { findAccountPairs, isOwnMoveKind } from '@apps/runway/engine/matching';
import { usePairAccountsWithUndo } from '@apps/runway/hooks/useBankMatch';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  selectAllCards,
  selectLostPairs,
  selectPendingHolds,
  selectRouteMemories,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase, PurchasePairKind } from '@apps/runway/types';
import { getCardNamer, getPairSideName } from '@apps/runway/engine/pairing';

interface PairOfferProps {
  purchase: OpenPurchase;
  onDone: () => void;
  onStart?: () => void;
  onUndone?: () => void;
  /** What to ask instead (the envelope or the pay), shown at once when nothing is offered and otherwise behind the button that says it is not a move or card payment; as a function it is handed the quiet way back to the move question. */
  children: ReactNode | ((moveDoor: ReactNode) => ReactNode);
  /** Shown under the offer while it is the question. */
  after?: ReactNode;
}

/** The purchases a waiting one may be the other side of as a move between the person's own accounts: tapping one pairs them, and neither counts as spending or income. While any are offered it is the only question; the usual one waits behind a quiet row. */
function PairOffer({
  purchase,
  onDone,
  onStart,
  onUndone,
  children,
  after,
}: PairOfferProps) {
  const { user } = useAuth();
  const waitingList = useAppSelector((state) => state.runway.needsHome);
  const lost = useAppSelector(selectLostPairs);
  const routes = useAppSelector(selectRouteMemories);
  const accounts = useAppSelector((state) => state.runway.accounts);
  const cards = useAppSelector(selectAllCards);
  const pairAccounts = usePairAccountsWithUndo();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isElse, setIsElse] = useState(false);
  const [isMoveAsked, setIsMoveAsked] = useState(false);
  const holds = useAppSelector(selectPendingHolds);
  const mask = useMaskedText();

  const waiting = [
    ...waitingList,
    ...lost
      .filter((entry) => !waitingList.some((other) => other.id === entry.id))
      .map((entry) => ({
        ...entry,
        needsHome: true,
        pairedWithId: null,
        pairKind: null,
      })),
  ];
  const self = waiting.find((entry) => entry.id === purchase.id);
  const cardNameOf = getCardNamer(cards);
  const isOut = purchase.amountCents > 0;
  const selfSideName = self ? getPairSideName(self, accounts, cardNameOf) : '';
  const offered = (
    findAccountPairs(waiting, true, routes).offers.get(purchase.id) ?? []
  )
    .flatMap(({ otherId, kind }) => {
      const other = waiting.find((entry) => entry.id === otherId);
      return other ? [{ other, kind }] : [];
    })
    .map(({ other, kind }) => {
      const otherName = getPairSideName(other, accounts, cardNameOf);
      const name =
        kind !== 'cardPayment'
          ? isOut
            ? PAIR_WORDS.rowName(selfSideName, otherName)
            : PAIR_WORDS.rowName(otherName, selfSideName)
          : isOut
            ? PAIR_WORDS.cardPaymentTo(otherName)
            : PAIR_WORDS.cardPaymentFrom(otherName);
      return { other, kind, name };
    });

  const pick = async (other: OpenPurchase, kind: PurchasePairKind) => {
    if (!user || !self || busyId !== null) return;
    onStart?.();
    setBusyId(other.id);
    setError(null);
    try {
      await pairAccounts(
        user.uid,
        [
          isOut
            ? { out: self, into: other, kind }
            : { out: other, into: self, kind },
        ],
        'person',
        true,
      );
      onDone();
    } catch (pickError) {
      setError(getErrorMessage(pickError, NEEDS_HOME_WORDS.failed));
      setBusyId(null);
    }
  };

  const heldIn =
    waiting.find((entry) => holds.get(entry.id)?.id === purchase.id) ?? null;
  const hasOtherSide = self !== undefined && (offered.length > 0 || !!heldIn);
  const isHeldMove =
    heldIn !== null && (isOwnMoveKind(purchase) || isOwnMoveKind(heldIn));
  // A deposit neither side's bank calls a move waits behind the quiet way in.
  const isUnasked =
    offered.length === 0 && heldIn !== null && !isHeldMove && !isMoveAsked;
  const moveDoor =
    purchase.source === 'link' &&
    isOut &&
    (purchase.paidByCardId ?? null) === null ? (
      <Button
        type='button'
        variant='tertiary'
        className='h-auto min-h-10 w-full gap-2 whitespace-normal'
        onClick={() => {
          setIsElse(false);
          setIsMoveAsked(true);
        }}
      >
        <ArrowLeftRight className='h-4 w-4 shrink-0' aria-hidden='true' />
        {PAIR_WORDS.moveDoor}
      </Button>
    ) : null;

  if (isMoveAsked && !hasOtherSide) {
    return (
      <div className='space-y-3'>
        <BackHeading
          title={PAIR_WORDS.moveTitle}
          onBack={() => setIsMoveAsked(false)}
        />
        {self && (
          <p className='text-muted-foreground text-sm'>
            {after ? PAIR_WORDS.moveWaitsSkip : PAIR_WORDS.moveWaits}
          </p>
        )}
        <ActionGroup isRoomy>
          <LeaveOutRow
            purchase={purchase}
            onStart={onStart}
            onUndone={onUndone}
            onDone={onDone}
          />
        </ActionGroup>
        {after}
      </div>
    );
  }
  if (!hasOtherSide || isElse || isUnasked) {
    return (
      <>{typeof children === 'function' ? children(moveDoor) : children}</>
    );
  }
  if (offered.length === 0 && heldIn) {
    return (
      <div className='space-y-2'>
        <p className='text-sm font-medium'>{PAIR_WORDS.heldTitle}</p>
        <p className='text-muted-foreground text-sm'>
          {mask(
            PAIR_WORDS.heldIn(
              formatCents(purchase.amountCents),
              getPairSideName(heldIn, accounts, cardNameOf),
              formatDateOrdinalUTC(heldIn.date),
              selfSideName,
            ),
          )}
        </p>
        <Button
          type='button'
          variant='secondary'
          className='w-full'
          onClick={() => {
            setIsMoveAsked(false);
            setIsElse(true);
          }}
        >
          {PAIR_WORDS.unpair}
        </Button>
        {after}
      </div>
    );
  }
  const isCardOffer = offered.every(({ kind }) => kind === 'cardPayment');
  const otherNames = Array.from(
    new Set(
      offered.map(({ other }) => getPairSideName(other, accounts, cardNameOf)),
    ),
  );
  const otherName = otherNames.length === 1 ? otherNames[0] : null;
  const title = !isCardOffer
    ? PAIR_WORDS.whichTitle
    : isOut
      ? PAIR_WORDS.cardWhichTitle(otherName, selfSideName)
      : PAIR_WORDS.cardWhichTitle(selfSideName, otherName);
  return (
    <div className='space-y-2'>
      <p className='text-sm font-medium'>{title}</p>
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {offered.map(({ other, kind, name }) => {
          const detail = `${(isOut ? PAIR_WORDS.arrivedOn : PAIR_WORDS.leftOn)(formatDateOrdinalUTC(other.date))} · ${PAIR_WORDS.pairVerb}`;
          return (
            <ItemRow
              key={other.id}
              name={name}
              leading={
                <PurchaseMark
                  logo={other.merchantLogo ?? null}
                  domain={other.merchantDomain ?? null}
                  name={name}
                  emoji={null}
                />
              }
              detail={detail}
              figure={formatCents(Math.abs(other.amountCents))}
              ariaLabel={`${name}, ${detail}`}
              isAction
              onOpen={() => void pick(other, kind)}
            />
          );
        })}
      </ul>
      {error && (
        <p className='text-destructive text-sm' role='alert'>
          {error}
        </p>
      )}
      <Button
        type='button'
        variant='secondary'
        className='w-full'
        onClick={() => setIsElse(true)}
      >
        {isCardOffer ? PAIR_WORDS.notCardPayment : PAIR_WORDS.unpair}
      </Button>
      {after}
    </div>
  );
}

export default PairOffer;
