import { useRef, useState } from 'react';

import { Check, Lock } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import ModalFooterActions from '@/components/ModalFooterActions';
import RevealChip from '@/components/RevealChip';
import { useAuth } from '@/hooks/useAuth';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  BILL_SET_ASIDE_WORDS,
  MAX_PURCHASE_CENTS,
  MOVE_WORDS,
  SET_HELD_WORDS,
} from '@apps/runway/constants';
import { deriveBalances } from '@apps/runway/engine/balances';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  moveLeftover,
  newTransferMoveId,
} from '@apps/runway/store/actions/transferActions';
import { selectBalanceInputs } from '@apps/runway/store/selectors/balanceSelectors';
import type { Cents, OpenMove } from '@apps/runway/types';
import { describeEnvelopeFigure } from '@apps/runway/utils/purchaseText';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { UNDO_WINDOW_MS } from '@/lib/undo';

interface SetHeldViewProps {
  itemId: string;
  kind: 'envelope' | 'goal' | 'bill';
  name: string;
  /** What the envelope or goal holds now; for a bill, what is set aside for its next payment. */
  heldCents: Cents;
  /** A bill's next payment that Free to Spend covers, said above the field. */
  coverNote?: string | null;
  /** What a bill's payment has set aside and what is left, said above the field. */
  progressNote?: string | null;
  /** A bill's next payment, so a figure above it is said. */
  paymentCents?: Cents | null;
  /** The account that holds it, with what in it is not set aside (null when its balance is not known). */
  account: {
    name: string;
    isCounted: boolean;
    spareCents: Cents | null;
  } | null;
  today: number;
  onBack: () => void;
}

type Source = 'account' | 'outside' | 'free';

const describeAccountIn = (
  spareCents: Cents | null,
  cents: Cents,
  isCounted: boolean,
  isHidden: boolean,
) => {
  if (isHidden)
    return { body: SET_HELD_WORDS.accountIn.hidden, isLocked: true };
  if (spareCents === null)
    return { body: SET_HELD_WORDS.accountIn.unknown, isLocked: true };
  if (spareCents <= 0)
    return { body: SET_HELD_WORDS.accountIn.none, isLocked: true };
  if (spareCents < cents)
    return {
      body: SET_HELD_WORDS.accountIn.short(formatCents(spareCents)),
      isLocked: true,
    };
  return {
    body: SET_HELD_WORDS.accountIn.body(
      formatCents(cents),
      formatCents(spareCents),
      isCounted,
    ),
    isLocked: false,
  };
};

/** What an envelope or goal holds now, or what is set aside for a bill's next payment: the person sets the total, raising or lowering it. */
function SetHeldView({
  itemId,
  kind,
  name,
  heldCents: liveHeldCents,
  coverNote = null,
  progressNote = null,
  paymentCents = null,
  account: liveAccount,
  today,
  onBack,
}: SetHeldViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden, toggle: showAmounts } = useValuesHidden();
  const undoMove = useUndoTransfer();
  const liveInputs = useAppSelector(selectBalanceInputs);
  // The save shows its result in the store at once; the form keeps the figures it asked about until the save ends.
  const [frozen, setFrozen] = useState<{
    heldCents: Cents;
    account: typeof liveAccount;
    inputs: typeof liveInputs;
  } | null>(null);
  const heldCents = frozen?.heldCents ?? liveHeldCents;
  const account = frozen === null ? liveAccount : frozen.account;
  const inputs = frozen?.inputs ?? liveInputs;
  const [moveId] = useState(newTransferMoveId);
  const isBill = kind === 'bill';
  const [amount, setAmount] = useState(() =>
    isHidden || heldCents < 0 ? '' : centsToInputValue(heldCents),
  );
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<{
    choice: Source;
    isRaising: boolean;
  } | null>(null);

  const parsed = parseMoneyToCents(amount);
  const target =
    parsed !== null && parsed >= 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const difference = target === null ? 0 : target - heldCents;
  const cents = Math.abs(difference);
  const isRaising = difference > 0;
  const accountIn =
    account === null
      ? null
      : describeAccountIn(
          account.spareCents,
          cents,
          account.isCounted,
          isHidden,
        );
  // A counted account's own spare cash is the same money as Free to Spend, so Free to Spend is offered only once the account can't cover it.
  const isFreeShown =
    !account?.isCounted || (isRaising && accountIn?.isLocked === true);
  const source =
    picked?.isRaising === isRaising &&
    (picked.choice !== 'account' || account !== null) &&
    (picked.choice !== 'free' || isFreeShown)
      ? picked.choice
      : null;
  const fromId = isRaising ? null : itemId;
  const toId = isRaising ? itemId : null;
  const isOutside =
    source === 'outside' || (source === 'account' && !account?.isCounted);
  const money = formatCents(cents);
  const options: {
    choice: Source;
    title: string;
    body: string;
    isLocked: boolean;
  }[] = [
    ...(account === null
      ? []
      : [
          isRaising
            ? {
                choice: 'account' as const,
                title: SET_HELD_WORDS.accountIn.title(account.name),
                body: accountIn?.body ?? '',
                isLocked: accountIn?.isLocked ?? true,
              }
            : {
                choice: 'account' as const,
                title: SET_HELD_WORDS.accountOut.title(account.name),
                body: SET_HELD_WORDS.accountOut.body(money, account.isCounted),
                isLocked: false,
              },
        ]),
    {
      choice: 'outside' as const,
      ...(isBill && isRaising
        ? BILL_SET_ASIDE_WORDS.outsideIn
        : isRaising
          ? SET_HELD_WORDS.outsideIn
          : SET_HELD_WORDS.outsideOut),
      isLocked: false,
    },
    ...(!isFreeShown
      ? []
      : [
          {
            choice: 'free' as const,
            title: isRaising
              ? SET_HELD_WORDS.freeOut.title
              : SET_HELD_WORDS.freeIn.title,
            body: (isRaising
              ? SET_HELD_WORDS.freeOut
              : SET_HELD_WORDS.freeIn
            ).body(money),
            isLocked: false,
          },
        ]),
  ];
  const getSourceQuestion = () => {
    if (isBill)
      return isRaising
        ? BILL_SET_ASIDE_WORDS.sourceQuestion
        : BILL_SET_ASIDE_WORDS.sourceBack;
    return isRaising ? SET_HELD_WORDS.sourceIn : SET_HELD_WORDS.sourceOut;
  };
  const isSourceLocked =
    options.find((option) => option.choice === source)?.isLocked ?? false;
  const getAmountBlocker = () => {
    if (target === null)
      return isBill
        ? BILL_SET_ASIDE_WORDS.needsAmount
        : SET_HELD_WORDS.needsAmount;
    if (difference !== 0) return null;
    return isBill ? BILL_SET_ASIDE_WORDS.unchanged : SET_HELD_WORDS.unchanged;
  };
  const amountBlocker = getAmountBlocker();
  const blocker =
    amountBlocker ??
    (source === null || isSourceLocked
      ? isRaising
        ? SET_HELD_WORDS.needsSourceRaise
        : SET_HELD_WORDS.needsSourceLower
      : null);

  const before = deriveBalances(inputs);
  const after =
    blocker === null
      ? deriveBalances({
          ...inputs,
          moves: [
            ...inputs.moves,
            {
              id: moveId,
              kind: 'transfer',
              date: today,
              refId: itemId,
              reversesMoveId: null,
              createdAt: today,
              payload: { fromId, toId, cents, note: null, isOutside },
            } satisfies OpenMove,
          ],
        })
      : before;
  const figure = (value: Cents) =>
    kind !== 'envelope'
      ? formatCents(value)
      : describeEnvelopeFigure('track', value).value;
  const change = (from: Cents, to: Cents) => `${figure(from)} → ${figure(to)}`;
  const rows =
    blocker !== null || target === null
      ? []
      : [
          isBill
            ? {
                name: BILL_SET_ASIDE_WORDS.setAside(name),
                text: change(heldCents, target),
              }
            : { name, text: change(heldCents, target) },
          ...(before.hasMoney &&
          after.moneyOnHandCents !== before.moneyOnHandCents
            ? [
                {
                  name: SET_HELD_WORDS.moneyOnHand,
                  text: change(before.moneyOnHandCents, after.moneyOnHandCents),
                },
              ]
            : []),
          ...(before.hasMoney &&
          after.freeToSpendCents !== before.freeToSpendCents
            ? [
                {
                  name: MOVE_WORDS.freeToSpendNow,
                  text: change(before.freeToSpendCents, after.freeToSpendCents),
                },
              ]
            : []),
        ];

  const save = async () => {
    if (isSavingRef.current || !user || blocker !== null) return;
    if (!navigator.onLine) {
      setError(MOVE_WORDS.offline);
      return;
    }
    const free =
      source === 'account' && account !== null
        ? account.name
        : MOVE_WORDS.freeToSpend;
    const isNamed = source !== 'outside';
    const fromName = isRaising ? free : name;
    const toName = isRaising ? name : free;
    const undoText = isNamed
      ? MOVE_WORDS.undone(money, fromName, toName)
      : isRaising
        ? SET_HELD_WORDS.undoneOutsideIn(money, name)
        : SET_HELD_WORDS.undoneOutsideOut(money, name);
    const summary = isNamed
      ? MOVE_WORDS.summary(money, fromName, toName)
      : isRaising
        ? SET_HELD_WORDS.summaryOutsideIn(money, name)
        : SET_HELD_WORDS.summaryOutsideOut(money, name);
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    setFrozen({ heldCents, account, inputs });
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const date = await moveLeftover(user.uid, encryption, {
        moveId,
        fromId,
        toId,
        cents,
        isOutside,
        route: null,
        leftCents: heldCents,
        note: null,
        summary,
        undoText,
      });
      addToast({
        title:
          isBill && !isHidden
            ? (isRaising
                ? BILL_SET_ASIDE_WORDS.moved
                : BILL_SET_ASIDE_WORDS.movedBack)(money, name)
            : SET_HELD_WORDS.moved(name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: MOVE_WORDS.undo,
          onClick: () =>
            void undoMove({
              moveId,
              bill: null,
              cost: null,
              date,
              fromId,
              toId,
              cents,
              note: null,
              isOutside,
              undoText,
            }),
        },
      });
      onBack();
    } catch (saveError) {
      setError(
        isOfflineFailure(saveError)
          ? MOVE_WORDS.offline
          : getErrorMessage(saveError, MOVE_WORDS.failed),
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
      setFrozen(null);
    }
  };

  return (
    <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
      <BackLink onBack={onBack} />
      <ActionTitle>
        {isBill ? BILL_SET_ASIDE_WORDS.title(name) : SET_HELD_WORDS.title(name)}
      </ActionTitle>
      {progressNote !== null && (
        <p className='text-muted-foreground text-sm'>
          <MaskedText>{progressNote}</MaskedText>
        </p>
      )}
      {coverNote !== null && (
        <p className='text-muted-foreground text-sm'>
          <MaskedText>{coverNote}</MaskedText>
        </p>
      )}
      <AmountHero
        label={isBill ? BILL_SET_ASIDE_WORDS.amount : SET_HELD_WORDS.amount}
        value={amount}
        onChange={setAmount}
        disabled={isSaving}
      />
      {isBill &&
        !isHidden &&
        paymentCents !== null &&
        target !== null &&
        target > paymentCents && (
          <p className='text-muted-foreground text-center text-sm'>
            {BILL_SET_ASIDE_WORDS.overPayment(
              formatCents(target - paymentCents),
            )}
          </p>
        )}
      {!isBill && heldCents < 0 && target !== 0 && (
        <div className='flex justify-center'>
          <RevealChip
            onClick={() => {
              setAmount(centsToInputValue(0));
              setPicked({ choice: 'free', isRaising: true });
            }}
          >
            {SET_HELD_WORDS.toZero}
          </RevealChip>
        </div>
      )}
      {amountBlocker === null && (
        <p className='text-foreground text-[15px] font-medium'>
          {getSourceQuestion()}
        </p>
      )}
      {amountBlocker === null && (
        <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
          {(isBill
            ? [
                ...options.filter((option) => option.choice === 'free'),
                ...options.filter((option) => option.choice !== 'free'),
              ]
            : options
          ).map((option) => {
            const isChosen = source === option.choice && !option.isLocked;
            return (
              <Button
                key={option.choice}
                type='button'
                variant='tertiary'
                aria-pressed={option.isLocked ? undefined : isChosen}
                aria-label={
                  option.isLocked
                    ? `${option.title}${isHidden ? '' : ', not available'}. ${option.body}`
                    : undefined
                }
                disabled={isSaving}
                className={join(
                  'text-foreground! border-border h-auto w-full flex-col items-start justify-start gap-0 rounded-2xl border px-4! py-3! text-left font-normal whitespace-normal',
                  isChosen &&
                    'bg-accent! shadow-[inset_0_0_0_1.5px_var(--color-primary)]',
                  option.isLocked && 'border-dashed',
                )}
                onClick={() => {
                  if (!option.isLocked) {
                    setPicked({ choice: option.choice, isRaising });
                  } else if (isHidden) {
                    showAmounts();
                  }
                }}
              >
                <span className='flex w-full items-start justify-between gap-2'>
                  <span
                    className={join(
                      'text-[15px] leading-[1.125rem] font-medium',
                      option.isLocked && 'text-muted-foreground',
                    )}
                  >
                    {option.title}
                  </span>
                  {option.isLocked ? (
                    <span
                      aria-hidden='true'
                      className='text-muted-foreground grid size-5 shrink-0 place-items-center'
                    >
                      <Lock className='size-4' />
                    </span>
                  ) : (
                    <span
                      aria-hidden='true'
                      className={join(
                        'grid size-5 shrink-0 place-items-center rounded-full border',
                        isChosen
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border',
                      )}
                    >
                      {isChosen && <Check className='size-3.5' />}
                    </span>
                  )}
                </span>
                <span className='text-muted-foreground mt-1 block text-[13px] leading-[1.125rem]'>
                  <MaskedText>{option.body}</MaskedText>
                </span>
              </Button>
            );
          })}
        </div>
      )}
      {rows.length > 0 && (
        <ul
          aria-label='What changes'
          className='border-border divide-border bg-card divide-y rounded-2xl border'
        >
          {rows.map((row) => (
            <li key={row.name} className='px-3 py-2 text-sm'>
              <p className='flex items-baseline justify-between gap-3'>
                <span className='min-w-0 break-words'>{row.name}</span>
                <span className='font-medium whitespace-nowrap tabular-nums'>
                  <MaskedText>{row.text}</MaskedText>
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
      <ModalFooterActions
        note={error ?? blocker}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={onBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || blocker !== null}
            onClick={() => void save()}
          >
            {isBill ? BILL_SET_ASIDE_WORDS.action : SET_HELD_WORDS.action}
          </Button>
        }
      />
    </div>
  );
}

export default SetHeldView;
