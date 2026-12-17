import { useRef, useState } from 'react';

import { Check, Lock } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import CodeChip from '@/components/CodeChip';
import ModalFooterActions from '@/components/ModalFooterActions';
import RevealChip from '@/components/RevealChip';
import SectionDivider from '@/components/SectionDivider';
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
import BankBadge from '@apps/runway/components/BankBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  BILL_SET_ASIDE_WORDS,
  MAX_PURCHASE_CENTS,
  MOVE_WORDS,
  SET_HELD_WORDS,
} from '@apps/runway/constants';
import { getKeptInAccountId } from '@apps/runway/engine/accounts';
import { deriveBalances } from '@apps/runway/engine/balances';
import { getHolderMoveCode } from '@apps/runway/engine/holderMoves';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  moveLeftover,
  newTransferMoveId,
} from '@apps/runway/store/actions/transferActions';
import { selectAccountShares } from '@apps/runway/store/selectors/accountShareSelectors';
import { selectBalanceInputs } from '@apps/runway/store/selectors/balanceSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectEnvelopes,
  selectGoals,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents, MoveRoute, OpenMove } from '@apps/runway/types';
import { toAccountChoice } from '@apps/runway/utils/accountText';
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
  /** The account its money is kept in, so a source or destination in another account is a transfer between the two; null when none is known. */
  accountId: string | null;
  today: number;
  onBack: () => void;
}

interface Option {
  key: string;
  title: string;
  body: string;
  isLocked: boolean;
}

/** A source or destination in another account than the item's own. */
interface OtherPlace {
  accountId: string;
  /** Null is that account's Free to Spend. */
  itemId: string | null;
  /** What it can give now. */
  spareCents: Cents | null;
  /** How it reads in a summary or an Undo. */
  name: string;
}

interface OtherGroup {
  accountId: string;
  options: (Option & { place: OtherPlace })[];
}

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
  accountId,
  today,
  onBack,
}: SetHeldViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden, toggle: showAmounts } = useValuesHidden();
  const undoMove = useUndoTransfer();
  const liveInputs = useAppSelector(selectBalanceInputs);
  const isLink = useAppSelector(selectLevel) === 'link';
  const accounts = useAppSelector(selectAccounts);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const shares = useAppSelector(selectAccountShares);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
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
  const [saved, setSaved] = useState<{ code: string; body: string } | null>(
    null,
  );
  const [picked, setPicked] = useState<{
    choice: string;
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
  const money = formatCents(cents);
  const before = deriveBalances(inputs);
  const ownOptions: Option[] = [
    ...(account === null
      ? []
      : [
          isRaising
            ? {
                key: 'account',
                title: SET_HELD_WORDS.accountIn.title(account.name),
                body: accountIn?.body ?? '',
                isLocked: accountIn?.isLocked ?? true,
              }
            : {
                key: 'account',
                title: SET_HELD_WORDS.accountOut.title(account.name),
                body: SET_HELD_WORDS.accountOut.body(money, account.isCounted),
                isLocked: false,
              },
        ]),
    ...(isLink
      ? []
      : [
          {
            key: 'outside',
            ...(isBill && isRaising
              ? BILL_SET_ASIDE_WORDS.outsideIn
              : isRaising
                ? SET_HELD_WORDS.outsideIn
                : SET_HELD_WORDS.outsideOut),
            isLocked: false,
          },
        ]),
    ...(!isFreeShown
      ? []
      : [
          {
            key: 'free',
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
  const describeOther = (
    spareCents: Cents | null,
    words: typeof SET_HELD_WORDS.otherFree | typeof SET_HELD_WORDS.otherItem,
    amount: (spare: string) => string,
  ) => {
    if (!isRaising) return { body: words.to(money), isLocked: false };
    if (isHidden) return { body: words.hidden, isLocked: true };
    if (spareCents === null) return { body: words.unknown, isLocked: true };
    if (spareCents <= 0) return { body: words.none, isLocked: true };
    if (spareCents < cents)
      return { body: words.short(formatCents(spareCents)), isLocked: true };
    return { body: amount(formatCents(spareCents)), isLocked: false };
  };
  const places = [
    ...envelopes.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
    })),
    ...goals
      .filter(({ version }) => version.payload.state !== 'paused')
      .map(({ item, version }) => ({
        id: item.id,
        name: version.payload.name,
      })),
  ].filter((place) => place.id !== itemId);
  const groups: OtherGroup[] =
    accountId === null
      ? []
      : accounts
          .filter((other) => other.id !== accountId)
          .map((other) => {
            const share = shares.accounts.find(
              (entry) => entry.accountId === other.id,
            );
            const freeOptions =
              share === undefined
                ? []
                : [
                    {
                      key: `free:${other.id}`,
                      title: SET_HELD_WORDS.otherFree.title,
                      ...describeOther(
                        share.freeCents,
                        SET_HELD_WORDS.otherFree,
                        (free) => SET_HELD_WORDS.otherFree.from(money, free),
                      ),
                      place: {
                        accountId: other.id,
                        itemId: null,
                        name: SET_HELD_WORDS.freeInAccount(other.name),
                        spareCents: share.freeCents,
                      },
                    },
                  ];
            const itemOptions = places
              .filter(
                (place) =>
                  getKeptInAccountId(place.id, accounts, mainAccountId) ===
                  other.id,
              )
              .filter(
                (place) =>
                  !isRaising ||
                  isHidden ||
                  (before.assignedByItem[place.id] ?? 0) > 0,
              )
              .map((place) => {
                const spareCents = Math.max(
                  0,
                  before.assignedByItem[place.id] ?? 0,
                );
                return {
                  key: `item:${place.id}`,
                  title: place.name,
                  ...describeOther(
                    spareCents,
                    SET_HELD_WORDS.otherItem,
                    (held) => SET_HELD_WORDS.otherItem.from(money, held),
                  ),
                  place: {
                    accountId: other.id,
                    itemId: place.id,
                    name: place.name,
                    spareCents,
                  },
                };
              });
            return {
              accountId: other.id,
              options: [...freeOptions, ...itemOptions],
            };
          })
          .filter((group) => group.options.length > 0);
  const options: Option[] = [
    ...ownOptions,
    ...groups.flatMap((group) => group.options),
  ];
  const source =
    picked?.isRaising === isRaising &&
    options.some((option) => option.key === picked.choice)
      ? picked.choice
      : null;
  const place =
    groups
      .flatMap((group) => group.options)
      .find((option) => option.key === source)?.place ?? null;
  const fromId = isRaising ? (place?.itemId ?? null) : itemId;
  const toId = isRaising ? itemId : (place?.itemId ?? null);
  const route: MoveRoute | null =
    place === null || accountId === null
      ? null
      : isRaising
        ? { fromAccountId: place.accountId, toAccountId: accountId }
        : { fromAccountId: accountId, toAccountId: place.accountId };
  const isOutside =
    place === null &&
    (source === 'outside' || (source === 'account' && !account?.isCounted));
  const getSourceQuestion = () => {
    if (isBill)
      return isRaising
        ? BILL_SET_ASIDE_WORDS.sourceQuestion
        : BILL_SET_ASIDE_WORDS.sourceBack;
    return isRaising ? SET_HELD_WORDS.sourceIn : SET_HELD_WORDS.sourceOut;
  };
  const isSourceLocked =
    options.find((option) => option.key === source)?.isLocked ?? false;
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

  const getFreeName = () => {
    if (place !== null) return place.name;
    return source === 'account' && account !== null
      ? account.name
      : MOVE_WORDS.freeToSpend;
  };
  const getAccountName = (id: string) =>
    accounts.find((entry) => entry.id === id)?.name ?? '';

  const save = async () => {
    if (isSavingRef.current || !user || blocker !== null) return;
    if (!navigator.onLine) {
      setError(MOVE_WORDS.offline);
      return;
    }
    const free = getFreeName();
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
        route,
        leftCents: isRaising ? (place?.spareCents ?? heldCents) : heldCents,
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
              route,
              undoText,
            }),
        },
      });
      if (route === null) onBack();
      else
        setSaved({
          code: getHolderMoveCode(moveId, route),
          body: SET_HELD_WORDS.savedBody(
            money,
            getAccountName(route.fromAccountId),
            getAccountName(route.toAccountId),
          ),
        });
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

  const renderOption = (option: Option) => {
    const isChosen = source === option.key && !option.isLocked;
    return (
      <Button
        key={option.key}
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
            setPicked({ choice: option.key, isRaising });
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
  };

  if (saved !== null) {
    return (
      <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
        <ActionTitle>{SET_HELD_WORDS.savedTitle}</ActionTitle>
        <p className='text-muted-foreground text-sm'>
          <MaskedText>{saved.body}</MaskedText>
        </p>
        <p className='text-foreground text-[15px] font-medium'>
          {SET_HELD_WORDS.savedMemo(saved.code)}
        </p>
        <div>
          <CodeChip code={saved.code} label={SET_HELD_WORDS.copyCode} isLarge />
        </div>
        <ModalFooterActions
          rightActions={
            <Button type='button' onClick={onBack}>
              {SET_HELD_WORDS.done}
            </Button>
          }
        />
      </div>
    );
  }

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
                ...ownOptions.filter((option) => option.key === 'free'),
                ...ownOptions.filter((option) => option.key !== 'free'),
              ]
            : ownOptions
          ).map(renderOption)}
        </div>
      )}
      {amountBlocker === null && groups.length > 0 && (
        <SectionDivider label={SET_HELD_WORDS.otherAccounts} />
      )}
      {amountBlocker === null &&
        groups.map((group) => {
          const other = accounts.find((entry) => entry.id === group.accountId);
          if (other === undefined) return null;
          const choice = toAccountChoice(other);
          return (
            <div
              key={group.accountId}
              role='group'
              aria-label={other.name}
              className='flex flex-col gap-2'
            >
              <div className='flex items-center gap-3'>
                <BankBadge name={other.institution} linkId={other.linkId} />
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-[15px] leading-5 font-medium'>
                    {choice.name}
                  </span>
                  {choice.line !== null && (
                    <span className='text-muted-foreground block truncate text-[13px] leading-[1.125rem]'>
                      {choice.line}
                    </span>
                  )}
                </span>
              </div>
              <div className='flex flex-col gap-2'>
                {group.options.map(renderOption)}
              </div>
            </div>
          );
        })}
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
