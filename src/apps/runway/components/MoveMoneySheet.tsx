import { useRef, useState } from 'react';
import { useStore } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AmountHero from '@/components/AmountHero';
import ClearOfFooter from '@/components/ClearOfFooter';
import CodeChip from '@/components/CodeChip';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import SummaryRow from '@/components/SummaryRow';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useBackStep } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents, parseMoneyToCents } from '@/utils/moneyUtils';
import AvailableChip from '@apps/runway/components/AvailableChip';
import BankBadge from '@apps/runway/components/BankBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PlaceList, { type Place } from '@apps/runway/components/MovePlaceList';
import MoveSavedView from '@apps/runway/components/MoveSavedView';
import {
  MAX_PURCHASE_CENTS,
  LATE_BILL_WORDS,
  MOVE_MONEY_WORDS,
  MOVE_WORDS,
} from '@apps/runway/constants';
import {
  getKeptInAccountId,
  hasBankBalance,
} from '@apps/runway/engine/accounts';
import { deriveBalances } from '@apps/runway/engine/balances';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  getAccountMoveRoute,
  getHolderMoveCode,
} from '@apps/runway/engine/holderMoves';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  moveLeftover,
  newTransferMoveId,
} from '@apps/runway/store/actions/transferActions';
import { selectAccountSharesWaiting } from '@apps/runway/store/selectors/waitingMoveSelectors';
import { selectBalanceInputs } from '@apps/runway/store/selectors/balanceSelectors';
import {
  stateWithMoves,
  withMove,
} from '@apps/runway/store/selectors/lateBillSelectors';
import { selectBillFillFacts } from '@apps/runway/store/selectors/billFillSelectors';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import {
  describeLateRows,
  describeLateToast,
  type LateBillSplit,
  getLateBillSplit,
  getLateDueOns,
  getNextUnpaidDueOn,
} from '@apps/runway/utils/lateBill';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectAccounts,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents, OpenMove, OpenAccount } from '@apps/runway/types';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import {
  describeShort,
  previewFreeMove,
  type FreeMovePreview,
} from '@apps/runway/utils/savedPreview';

const freeKey = (accountId: string) => `free:${accountId}`;

type Page = 'amount' | 'from' | 'to' | 'check';

const STEP_OF: Record<Page, number> = { amount: 1, from: 1, to: 2, check: 3 };
const STEP_COUNT = 3;

interface MoveMoneySheetProps {
  fromAccountId?: string | null;
  toAccountId?: string | null;
  startCents?: number | null;
  onSeeToMove?: () => void;
  onClose: () => void;
}

function MoveMoneySheet({
  fromAccountId = null,
  toAccountId = null,
  startCents = null,
  onSeeToMove,
  onClose,
}: MoveMoneySheetProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const level = useAppSelector(selectLevel);
  const undoMove = useUndoTransfer();
  const emojiOf = useLiveEmojiResolver();
  const today = todayAsUtcDate(useNow(60_000));
  const accounts = useAppSelector(selectAccounts);
  const accountBalances = useAppSelector(
    (state) => state.runway.accountBalances,
  );
  const mainAccountId = useAppSelector(selectMainAccountId);
  const liveShares = useAppSelector((state) =>
    selectAccountSharesWaiting(state, today),
  );
  const liveBalances = useAppSelector(selectBalances);
  const liveInputs = useAppSelector(selectBalanceInputs);
  // The save shows its result in the store at once; the sheet keeps the figures it asked about until it closes or the save fails.
  const [frozen, setFrozen] = useState<{
    shares: typeof liveShares;
    balances: typeof liveBalances;
    inputs: typeof liveInputs;
    latePreview: LateBillSplit | null;
    freePreview: FreeMovePreview | null;
  } | null>(null);
  const shares = frozen?.shares ?? liveShares;
  const balances = frozen?.balances ?? liveBalances;
  const inputs = frozen?.inputs ?? liveInputs;
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const [moveId] = useState(newTransferMoveId);
  const initialFrom = fromAccountId === null ? '' : freeKey(fromAccountId);
  const [from, setFrom] = useState(initialFrom);
  const initialTo = toAccountId === null ? '' : freeKey(toAccountId);
  const initialAmount =
    startCents === null ? '' : (startCents / 100).toFixed(2);
  const [to, setTo] = useState(initialTo);
  const [amount, setAmount] = useState(initialAmount);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // The write lands in the lists before the sheet closes, so the check step shows the figures Save was tapped on.
  const [held, setHeld] = useState<{
    review: { place: Place; text: string | null }[];
    code: string | null;
  } | null>(null);
  const [rawError, setRawError] = useState<string | null>(null);
  const [isBillsOpen, setIsBillsOpen] = useState(false);
  const [saved, setSaved] = useState<{
    code: string | null;
    money: string;
  } | null>(null);

  const keptIn = (itemId: string) =>
    getKeptInAccountId(itemId, accounts, mainAccountId);
  const spareOf = (itemId: string) =>
    Math.max(0, balances.assignedByItem[itemId] ?? 0);
  const freePlaces = accounts.flatMap((account): Place[] => {
    const share = shares.accounts.find(
      (entry) => entry.accountId === account.id,
    );
    if (share === undefined) return [];
    const name = MOVE_MONEY_WORDS.freeIn(account.name);
    return [
      {
        key: freeKey(account.id),
        itemId: null,
        accountId: account.id,
        name,
        rowName: name,
        emoji: null,
        kind: 'free',
        spareCents: share.freeCents,
      },
    ];
  });
  const heldPlaces = [
    ...envelopes.map(({ item, version }) => ({
      id: item.id,
      kind: 'envelope' as const,
      name: version.payload.name,
      emoji: emojiOf(version.payload.emoji, version.payload.groupId),
    })),
    ...goals
      .filter(({ version }) => version.payload.state !== 'paused')
      .map(({ item, version }) => ({
        id: item.id,
        kind: 'goal' as const,
        name: version.payload.name,
        emoji: version.payload.emoji,
      })),
  ].flatMap((entry): Place[] => {
    const accountId = keptIn(entry.id);
    return accountId === null
      ? []
      : [
          {
            key: entry.id,
            itemId: entry.id,
            accountId,
            name: entry.name,
            rowName: entry.name,
            emoji: entry.emoji,
            kind: entry.kind,
            spareCents: spareOf(entry.id),
          },
        ];
  });
  const billPlaces = bills.flatMap(({ item, version }): Place[] => {
    const accountId = keptIn(item.id);
    return accountId === null
      ? []
      : [
          {
            key: item.id,
            itemId: item.id,
            accountId,
            name: version.payload.name,
            rowName: MOVE_MONEY_WORDS.setAsideFor(version.payload.name),
            emoji: version.payload.emoji,
            kind: 'bill',
            spareCents: spareOf(item.id),
          },
        ];
  });
  const sources = [...freePlaces, ...heldPlaces];
  const destinations = [...freePlaces, ...heldPlaces, ...billPlaces].filter(
    (place) => place.key !== from,
  );
  const fromPlace = sources.find((place) => place.key === from) ?? null;
  const toPlace = destinations.find((place) => place.key === to) ?? null;

  const parsed = parseMoneyToCents(amount);
  const cents =
    parsed !== null && parsed > 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const cap = Math.max(0, fromPlace?.spareCents ?? 0);
  const getAmountBlocker = () => {
    if (cents === null) return MOVE_MONEY_WORDS.needAmount;
    if (fromPlace === null || cents <= cap) return null;
    return isHidden
      ? MOVE_MONEY_WORDS.showToCheck(fromPlace.name)
      : MOVE_MONEY_WORDS.tooMuch(fromPlace.name);
  };
  const amountBlocker = getAmountBlocker();

  const [page, setPage] = useState<Page>('amount');
  const goBack = () => {
    if (isSaving) return;
    setError(null);
    if (page === 'to' && isBillsOpen) setIsBillsOpen(false);
    else setPage(page === 'check' ? 'to' : 'amount');
  };
  useBackStep(page !== 'amount' && saved === null, goBack);
  const isDirty =
    saved === null &&
    (from !== initialFrom || to !== initialTo || amount !== initialAmount);
  const requestClose = useDiscardGuard({
    isDirty,
    onClose,
    isBusy: isSaving,
    title: MOVE_MONEY_WORDS.discardTitle,
    message: MOVE_MONEY_WORDS.discardMessage,
  });
  const blocker =
    fromPlace === null
      ? MOVE_MONEY_WORDS.needFrom
      : toPlace === null
        ? MOVE_MONEY_WORDS.needTo
        : amountBlocker;

  const route = getAccountMoveRoute(
    level,
    fromPlace?.accountId ?? null,
    toPlace?.accountId ?? null,
  );
  const fromId = fromPlace?.itemId ?? null;
  const toId = toPlace?.itemId ?? null;
  const isReady = blocker === null && cents !== null;

  const before = deriveBalances(inputs);
  const move: OpenMove | null =
    isReady && (fromId !== null || toId !== null)
      ? {
          id: moveId,
          kind: 'transfer',
          date: today,
          refId: fromId ?? toId ?? '',
          reversesMoveId: null,
          createdAt: today,
          payload: {
            fromId,
            toId,
            cents,
            note: null,
            isOutside: false,
            route,
          },
        }
      : null;
  const after =
    move === null
      ? before
      : deriveBalances({ ...inputs, moves: withMove(inputs.moves, move) });
  const figures = (place: Place, change: Cents) => {
    if (place.itemId === null) {
      if (place.spareCents === null) return null;
      const words =
        route === null
          ? MOVE_MONEY_WORDS.change
          : MOVE_MONEY_WORDS.changeAfterMove;
      return words(
        formatCents(place.spareCents),
        formatCents(place.spareCents + change),
      );
    }
    return MOVE_MONEY_WORDS.change(
      formatCents(before.assignedByItem[place.itemId] ?? 0),
      formatCents(after.assignedByItem[place.itemId] ?? 0),
    );
  };
  const lookahead = useDeferredLookahead(today, toPlace?.kind === 'bill');
  const store = useStore<RootState>();
  const getLatePreview = () => {
    if (toPlace?.kind !== 'bill' || toId === null || !isReady) return null;
    const lateDueOns = getLateDueOns(lookahead, toId, today);
    if (lateDueOns.length === 0) return null;
    const facts = selectBillFillFacts(
      stateWithMoves(store.getState(), [
        {
          id: moveId,
          kind: 'transfer',
          date: today,
          refId: toId,
          reversesMoveId: null,
          createdAt: today,
          payload: {
            fromId,
            toId,
            cents,
            note: null,
            isOutside: false,
            route,
          },
        },
      ]),
      today,
      null,
    );
    return getLateBillSplit(
      toId,
      facts,
      lateDueOns,
      getNextUnpaidDueOn(facts.payments[toId] ?? [], today),
    );
  };
  const latePreview = frozen === null ? getLatePreview() : frozen.latePreview;
  const review =
    isReady && fromPlace !== null && toPlace !== null
      ? [
          { place: fromPlace, text: figures(fromPlace, -cents) },
          { place: toPlace, text: figures(toPlace, cents) },
        ]
      : [];
  const getFreePreview = () =>
    move === null ? null : previewFreeMove(store.getState(), [move], today);
  const freePreview = frozen === null ? getFreePreview() : frozen.freePreview;
  const shortNote = describeShort(freePreview?.short ?? [], isHidden);
  const code =
    isReady && route !== null
      ? getHolderMoveCode(moveId, route, accounts)
      : null;

  const shown = held ?? { review, code };

  const itemNames = [fromPlace, toPlace].flatMap((place) =>
    place === null || place.itemId === null ? [] : [place.name],
  );

  const save = async () => {
    if (
      isSavingRef.current ||
      !user ||
      !isReady ||
      fromPlace === null ||
      toPlace === null
    ) {
      return;
    }
    if (!navigator.onLine) {
      setError(MOVE_WORDS.offline);
      return;
    }
    const money = formatCents(cents);
    const undoText = MOVE_WORDS.undone(money, fromPlace.name, toPlace.name);
    isSavingRef.current = true;
    setHeld({ review, code });
    setError(null);
    setRawError(null);
    setIsSaving(true);
    setFrozen({ shares, balances, inputs, latePreview, freePreview });
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const date = await moveLeftover(user.uid, encryption, {
        moveId,
        fromId,
        toId,
        cents,
        isOutside: false,
        leftCents: fromPlace.itemId === null ? 0 : cap,
        note: null,
        summary: MOVE_WORDS.summary(money, fromPlace.name, toPlace.name),
        undoText,
        route,
      });
      addToast({
        title: mask(
          latePreview === null
            ? MOVE_MONEY_WORDS.moved(money, toPlace.name)
            : describeLateToast(latePreview, true, money),
        ),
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
              isOutside: false,
              route,
              undoText,
            }),
        },
      });
      if (route === null) {
        onClose();
      } else {
        setSaved({ code: getHolderMoveCode(moveId, route, accounts), money });
        setIsSaving(false);
      }
    } catch (saveError) {
      setRawError(
        saveError instanceof Error ? saveError.message : String(saveError),
      );
      setError(
        isOfflineFailure(saveError)
          ? MOVE_WORDS.offline
          : getErrorMessage(saveError, MOVE_WORDS.failed),
      );
      isSavingRef.current = false;
      setHeld(null);
      setIsSaving(false);
      setFrozen(null);
    }
  };

  const bankOf = (accountId: string) =>
    accounts.find((account) => account.id === accountId) ?? null;
  const fromBank = fromPlace === null ? null : bankOf(fromPlace.accountId);
  const toBank = toPlace === null ? null : bankOf(toPlace.accountId);
  const describeBank = (account: OpenAccount) => ({
    name: account.name,
    isFromBank: hasBankBalance(account, accountBalances),
  });

  const intoName =
    toPlace === null
      ? null
      : toPlace.itemId === null
        ? (bankOf(toPlace.accountId)?.name ?? null)
        : toPlace.name;

  if (saved !== null && route !== null) {
    return (
      <FormSheet
        isOpen
        onClose={requestClose}
        title={MOVE_MONEY_WORDS.title}
        actions={<ValuesEyeButton />}
      >
        <MoveSavedView
          route={route}
          code={saved.code}
          money={saved.money}
          items={itemNames}
          onSeeToMove={onSeeToMove}
          onDone={onClose}
        />
      </FormSheet>
    );
  }

  const getPage = () => {
    if (page === 'from') {
      return (
        <div className='space-y-4'>
          <h3 className='text-2xl font-semibold'>
            {MOVE_MONEY_WORDS.fromTitle}
          </h3>
          <PlaceList
            label={MOVE_MONEY_WORDS.fromTitle}
            isHidden={isHidden}
            accounts={accounts}
            places={sources}
            value={from}
            hasLocks
            onChange={(key) => {
              setFrom(key);
              if (key === to) setTo('');
              setPage('amount');
            }}
          />
        </div>
      );
    }
    if (page === 'to') {
      return (
        <div className='space-y-4'>
          <h3 className='text-2xl font-semibold'>{MOVE_MONEY_WORDS.toTitle}</h3>
          <PlaceList
            label={MOVE_MONEY_WORDS.toTitle}
            isHidden={isHidden}
            accounts={accounts}
            places={destinations}
            value={to}
            hasLocks={false}
            hasBillDoor
            isBillsOpen={isBillsOpen}
            onOpenBills={() => setIsBillsOpen(true)}
            onChange={setTo}
          />
        </div>
      );
    }
    if (page === 'check' && fromPlace !== null && toPlace !== null) {
      return (
        <div className='space-y-4'>
          <h3 className='text-2xl font-semibold break-words'>
            <MaskedText>
              {MOVE_MONEY_WORDS.sentence(
                formatCents(cents ?? 0),
                fromPlace.name,
                toPlace.name,
              )}
            </MaskedText>
          </h3>
          {shown.review.length > 0 && (
            <ul
              className='border-border divide-border bg-card divide-y rounded-2xl border'
              aria-label={MOVE_MONEY_WORDS.reviewHeading}
            >
              {shown.review.map(({ place, text }) => {
                const bank = bankOf(place.accountId);
                return (
                  <li key={place.key} className='flex items-center gap-3 p-3'>
                    {bank !== null && (
                      <BankBadge name={bank.institution} linkId={bank.linkId} />
                    )}
                    <span className='min-w-0 flex-1 space-y-0.5'>
                      <span className='block font-medium break-words'>
                        {place.name}
                      </span>
                      {text !== null && (
                        <span className='text-muted-foreground block text-sm tabular-nums'>
                          <MaskedText>{text}</MaskedText>
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {before.hasMoney &&
            freePreview !== null &&
            freePreview.freeAfterCents !== freePreview.freeBeforeCents && (
              <p className='flex justify-between gap-3 text-sm'>
                <span>{MOVE_WORDS.freeToSpendNow}</span>
                <span className='font-medium tabular-nums'>
                  <MaskedText>
                    {MOVE_MONEY_WORDS.change(
                      formatCents(freePreview.freeBeforeCents),
                      formatCents(freePreview.freeAfterCents),
                    )}
                  </MaskedText>
                </span>
              </p>
            )}
          {shortNote !== null && (
            <p role='status' className='text-destructive text-sm'>
              {shortNote}
            </p>
          )}
          {latePreview !== null && (
            <dl className='space-y-1 text-sm'>
              <dt className='text-muted-foreground'>{LATE_BILL_WORDS.after}</dt>
              {describeLateRows(latePreview).map((row) => (
                <dd key={row.key} className='flex justify-between gap-3'>
                  <span>{row.name}</span>
                  <span className='font-medium tabular-nums'>
                    <MaskedText>{row.text}</MaskedText>
                  </span>
                </dd>
              ))}
            </dl>
          )}
          {shown.code !== null && (
            <div className='border-border bg-card flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl border p-3'>
              <span className='text-muted-foreground flex items-center gap-1 text-sm font-medium'>
                {MOVE_MONEY_WORDS.codeHeading}
                <HelpTip title={MOVE_MONEY_WORDS.codeHeading}>
                  {MOVE_MONEY_WORDS.codeHelp}
                </HelpTip>
              </span>
              <CodeChip code={shown.code} />
            </div>
          )}
          {route !== null && fromBank !== null && toBank !== null && (
            <p className='text-sm'>
              {MOVE_MONEY_WORDS.whenSaved(
                describeBank(fromBank),
                describeBank(toBank),
                itemNames,
              )}
            </p>
          )}
          {route !== null && (
            <p className='text-muted-foreground text-sm'>
              {shown.code === null
                ? `${MOVE_MONEY_WORDS.neverMoves} ${MOVE_MONEY_WORDS.noCode}.`
                : MOVE_MONEY_WORDS.neverMoves}
            </p>
          )}
          {route === null && fromPlace.accountId === toPlace.accountId && (
            <p className='text-muted-foreground text-sm'>
              {MOVE_MONEY_WORDS.sameAccount}
            </p>
          )}
        </div>
      );
    }
    return (
      <div className='space-y-4'>
        <h3 className='text-2xl font-semibold'>
          {MOVE_MONEY_WORDS.amountTitle}
        </h3>
        <ClearOfFooter>
          <AmountHero
            label={MOVE_MONEY_WORDS.amountLabel}
            value={amount}
            onChange={setAmount}
            disabled={isSaving}
          />
        </ClearOfFooter>
        {fromPlace !== null && fromPlace.spareCents !== null && (
          <div className='flex justify-center'>
            <AvailableChip cents={cap} onUse={setAmount} current={amount} />
          </div>
        )}
        <SummaryRow
          label={MOVE_MONEY_WORDS.fromLabel}
          ariaLabel={`${MOVE_MONEY_WORDS.fromLabel}, ${fromPlace?.name ?? MOVE_MONEY_WORDS.pickFrom}, change`}
          onClick={() => setPage('from')}
        >
          <span className='flex min-w-0 items-center gap-2'>
            {fromBank !== null && (
              <BankBadge name={fromBank.institution} linkId={fromBank.linkId} />
            )}
            <span className='min-w-0 break-words'>
              {fromPlace?.name ?? MOVE_MONEY_WORDS.pickFrom}
            </span>
          </span>
        </SummaryRow>
      </div>
    );
  };

  const getNote = () => {
    if (error !== null) return error;
    if (page === 'amount')
      return fromPlace === null ? MOVE_MONEY_WORDS.needFrom : amountBlocker;
    if (page === 'to') return toPlace === null ? MOVE_MONEY_WORDS.needTo : null;
    return page === 'check' && !isSaving ? blocker : null;
  };

  const getPrimary = () => {
    if (page === 'from') return null;
    if (page === 'check') {
      return (
        <Button
          type='button'
          className='whitespace-nowrap max-sm:px-3'
          loading={isSaving}
          disabled={isSaving || !isReady}
          onClick={() => void save()}
        >
          {cents === null
            ? MOVE_MONEY_WORDS.actionEmpty
            : mask(MOVE_MONEY_WORDS.action(formatCents(cents)))}
        </Button>
      );
    }
    const isBlocked =
      page === 'amount'
        ? fromPlace === null || amountBlocker !== null
        : toPlace === null;
    return (
      <Button
        type='button'
        disabled={isBlocked}
        onClick={() => setPage(page === 'amount' ? 'to' : 'check')}
      >
        {MOVE_MONEY_WORDS.next}
      </Button>
    );
  };

  return (
    <FormSheet
      isOpen
      onClose={requestClose}
      title={MOVE_MONEY_WORDS.title}
      actions={<ValuesEyeButton />}
      viewKey={page}
    >
      <div className='space-y-5'>
        <div className='space-y-1.5'>
          <div
            role='progressbar'
            aria-valuemin={1}
            aria-valuemax={STEP_COUNT}
            aria-valuenow={STEP_OF[page]}
            aria-label={MOVE_MONEY_WORDS.step(STEP_OF[page], STEP_COUNT)}
            className='bg-muted h-1.5 overflow-hidden rounded-full'
          >
            <div
              className='bg-primary h-full rounded-full'
              style={{ width: `${(STEP_OF[page] / STEP_COUNT) * 100}%` }}
            />
          </div>
          <p className='text-muted-foreground text-xs break-words'>
            {MOVE_MONEY_WORDS.step(STEP_OF[page], STEP_COUNT)}
            {page === 'amount' && intoName !== null && (
              <MaskedText>{` · ${MOVE_MONEY_WORDS.into(intoName)}`}</MaskedText>
            )}
          </p>
        </div>
        {getPage()}
        {rawError !== null && <DebugDetails message={rawError} />}
        <ModalFooterActions
          note={getNote()}
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              onClick={page === 'amount' ? requestClose : goBack}
              disabled={isSaving}
            >
              {page === 'amount'
                ? MOVE_MONEY_WORDS.cancel
                : MOVE_MONEY_WORDS.back}
            </Button>
          }
          rightActions={getPrimary()}
        />
      </div>
    </FormSheet>
  );
}

export default MoveMoneySheet;
