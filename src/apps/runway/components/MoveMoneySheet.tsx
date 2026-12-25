import { useRef, useState } from 'react';
import { useStore } from 'react-redux';

import { ChevronDown, ChevronRight, Lock, Wallet } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import AmountHero from '@/components/AmountHero';
import ClearOfFooter from '@/components/ClearOfFooter';
import BackLink from '@/components/BackLink';
import CodeChip from '@/components/CodeChip';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import HelpTip from '@/components/HelpTip';
import ModalFooterActions from '@/components/ModalFooterActions';
import QuestionFlow from '@/components/QuestionFlow';
import SearchInput from '@/components/SearchInput';
import SummaryRow from '@/components/SummaryRow';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useNow } from '@/hooks/useNow';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents, parseMoneyToCents } from '@/utils/moneyUtils';
import AvailableChip from '@apps/runway/components/AvailableChip';
import BankBadge from '@apps/runway/components/BankBadge';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import MoveSavedView from '@apps/runway/components/MoveSavedView';
import {
  MAX_PURCHASE_CENTS,
  LATE_BILL_WORDS,
  MOVE_MONEY_WORDS,
  MOVE_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { getKeptInAccountId } from '@apps/runway/engine/accounts';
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
  selectBillPaymentsWithMove,
  withMove,
} from '@apps/runway/store/selectors/lateBillSelectors';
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
import type { Cents, OpenAccount } from '@apps/runway/types';
import { describeAccountLine } from '@apps/runway/utils/accountText';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';

interface Place {
  key: string;
  /** Null is an account's own share of Free to Spend. */
  itemId: string | null;
  accountId: string;
  name: string;
  rowName: string;
  emoji: string | null;
  kind: 'free' | 'envelope' | 'goal' | 'bill';
  /** What can leave it; null when its account's balance is not known. */
  spareCents: Cents | null;
}

const freeKey = (accountId: string) => `free:${accountId}`;

// While amounts are hidden only an unknown balance locks: a lock on an empty one would say which are empty.
const getLock = (place: Place, isHidden: boolean) => {
  if (place.spareCents === null) return 'unknown' as const;
  if (isHidden || place.spareCents > 0) return null;
  return 'empty' as const;
};

interface PlaceListProps {
  label: string;
  accounts: readonly OpenAccount[];
  places: readonly Place[];
  value: string;
  hasLocks: boolean;
  isHidden: boolean;
  hasBillDoor?: boolean;
  isBillsOpen?: boolean;
  onOpenBills?: () => void;
  onChange: (key: string) => void;
}

const getDetail = (place: Place, hasLocks: boolean) => {
  if (place.kind === 'bill' || place.spareCents === null) return null;
  if (!hasLocks && place.spareCents <= 0) return null;
  return place.kind === 'free'
    ? MOVE_MONEY_WORDS.spare(formatCents(place.spareCents))
    : MOVE_MONEY_WORDS.left(formatCents(place.spareCents));
};

function PlaceList({
  label,
  isHidden,
  accounts,
  places,
  value,
  hasLocks,
  hasBillDoor = false,
  isBillsOpen = false,
  onOpenBills,
  onChange,
}: PlaceListProps) {
  const [query, setQuery] = useState('');
  const [isEmptyOpen, setIsEmptyOpen] = useState(false);
  const needle = query.trim().toLowerCase();
  const isSearching = needle !== '';
  const billCount = places.filter((place) => place.kind === 'bill').length;
  const isDoorShown =
    hasBillDoor && !isBillsOpen && !isSearching && billCount > 0;
  const pool = places.filter((place) => {
    if (isBillsOpen) return place.kind === 'bill';
    if (isDoorShown) return place.kind !== 'bill';
    return true;
  });
  const matched = pool.filter(
    (place) =>
      !isSearching ||
      place.rowName.toLowerCase().includes(needle) ||
      place.name.toLowerCase().includes(needle),
  );
  const lockOf = (place: Place) => (hasLocks ? getLock(place, isHidden) : null);
  const usable = matched.filter((place) => lockOf(place) !== 'empty');
  const empty = matched.filter((place) => lockOf(place) === 'empty');
  const nameOfAccount = (id: string) =>
    accounts.find((account) => account.id === id)?.name ?? '';

  const renderRow = (place: Place) => {
    const lock = lockOf(place);
    const isChosen = value === place.key;
    const detail = getDetail(place, hasLocks);
    return (
      <Button
        key={place.key}
        type='button'
        variant='tertiary'
        aria-pressed={lock === null ? isChosen : undefined}
        aria-disabled={lock !== null}
        className={join(
          'text-foreground! border-border h-auto min-h-14 w-full items-center justify-start gap-3 rounded-2xl border px-3! py-2! text-left font-normal whitespace-normal transition-none',
          isChosen &&
            'bg-accent! shadow-[inset_0_0_0_1.5px_var(--color-primary)]',
          lock !== null && 'border-dashed',
        )}
        onClick={() => {
          if (lock === null) onChange(place.key);
        }}
      >
        {place.kind === 'free' ? (
          <span
            className='bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-4'
            aria-hidden='true'
          >
            <Wallet />
          </span>
        ) : (
          <ItemBadge
            name={place.name}
            emoji={place.emoji}
            itemId={place.itemId}
          />
        )}
        <span className='min-w-0 flex-1'>
          <span
            className={join(
              'block text-[15px] leading-5 font-medium break-words',
              lock !== null && 'text-muted-foreground',
            )}
          >
            {place.rowName}
          </span>
          {(lock !== null || detail !== null) && (
            <span className='text-muted-foreground block text-sm leading-5'>
              {lock === 'unknown' ? (
                MOVE_MONEY_WORDS.balanceUnknown
              ) : (
                <MaskedText>{detail ?? ''}</MaskedText>
              )}
            </span>
          )}
        </span>
        {lock !== null && (
          <Lock
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        )}
      </Button>
    );
  };

  return (
    <div role='group' aria-label={label} className='space-y-4'>
      {pool.length >= RUNWAY_SEARCH_THRESHOLD && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={MOVE_MONEY_WORDS.searchPlaces}
        />
      )}
      {accounts.map((account) => {
        const rows = usable.filter((place) => place.accountId === account.id);
        if (rows.length === 0) return null;
        return (
          <div key={account.id} className='space-y-2'>
            <div className='flex items-center gap-3'>
              <BankBadge name={account.institution} linkId={account.linkId} />
              <span className='min-w-0'>
                <span className='block truncate text-[15px] leading-5 font-medium'>
                  {account.name}
                </span>
                <span className='text-muted-foreground block truncate text-sm leading-5'>
                  {describeAccountLine(account)}
                </span>
              </span>
            </div>
            {rows.map(renderRow)}
          </div>
        );
      })}
      {isSearching && matched.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          {MOVE_MONEY_WORDS.noMatch}
        </p>
      )}
      {isDoorShown && (
        <Button
          type='button'
          variant='tertiary'
          className='text-foreground! border-border h-auto min-h-14 w-full justify-between gap-3 rounded-2xl border px-3! py-2! text-left font-normal transition-none'
          onClick={onOpenBills}
        >
          <span className='text-[15px] font-medium'>
            {MOVE_MONEY_WORDS.billsDoor(billCount)}
          </span>
          <ChevronRight
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        </Button>
      )}
      {empty.length > 0 && (
        <div className='space-y-2'>
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            aria-expanded={isEmptyOpen}
            className='text-muted-foreground! h-auto min-h-10 gap-1 px-1 text-sm font-medium'
            onClick={() => setIsEmptyOpen(!isEmptyOpen)}
          >
            {MOVE_MONEY_WORDS.emptyPlaces(empty.length)}
            <ChevronDown
              className={join('size-4', isEmptyOpen && 'rotate-180')}
              aria-hidden='true'
            />
          </Button>
          {isEmptyOpen &&
            empty.map((place) => (
              <div
                key={place.key}
                className='border-border text-muted-foreground flex min-h-14 items-center gap-3 rounded-2xl border border-dashed px-3 py-2'
              >
                {place.kind === 'free' ? (
                  <span
                    className='bg-muted grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-4'
                    aria-hidden='true'
                  >
                    <Wallet />
                  </span>
                ) : (
                  <ItemBadge
                    name={place.name}
                    emoji={place.emoji}
                    itemId={place.itemId}
                  />
                )}
                <span className='min-w-0 flex-1'>
                  <span className='block text-[15px] leading-5 font-medium break-words'>
                    {place.rowName}
                  </span>
                  <span className='block truncate text-sm leading-5'>
                    {nameOfAccount(place.accountId)}
                  </span>
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

interface MoveMoneySheetProps {
  fromAccountId?: string | null;
  onSeeToMove?: () => void;
  onClose: () => void;
}

function MoveMoneySheet({
  fromAccountId = null,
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
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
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

  const steps: QuestionStep[] = [
    {
      id: 'from',
      title: MOVE_MONEY_WORDS.fromTitle,
      summaryLabel: MOVE_MONEY_WORDS.fromLabel,
      summaryValue: fromPlace?.name ?? '',
      isAnswered: fromPlace !== null,
      isPreAnswered: initialFrom !== '' && fromPlace !== null,
      blocker: MOVE_MONEY_WORDS.needFrom,
      render: ({ moveOn }) => (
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
            moveOn();
          }}
        />
      ),
    },
    {
      id: 'to',
      title: MOVE_MONEY_WORDS.toTitle,
      summaryLabel: MOVE_MONEY_WORDS.toLabel,
      summaryValue: toPlace?.rowName ?? '',
      isAnswered: toPlace !== null,
      blocker: MOVE_MONEY_WORDS.needTo,
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          {questions.open?.id === 'to' && (
            <BackLink
              onBack={() => {
                if (isBillsOpen) setIsBillsOpen(false);
                else questions.reopen('from');
              }}
            />
          )}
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
            onChange={(key) => {
              setTo(key);
              setIsBillsOpen(false);
              moveOn();
            }}
          />
        </div>
      ),
    },
    {
      id: 'amount',
      title: MOVE_MONEY_WORDS.amountTitle,
      summaryLabel: MOVE_MONEY_WORDS.amountSummary,
      summaryValue: cents === null ? '' : mask(formatCents(cents)),
      summaryText: cents === null ? '' : mask(formatCents(cents)),
      isAnswered: cents !== null && amountBlocker === null,
      blocker: amountBlocker,
      render: () => (
        <div className='space-y-3'>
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
        </div>
      ),
    },
  ];
  const questions = useQuestionFlow({
    steps,
    foldAnswered: initialFrom !== '',
  });
  const isAsking = !questions.hasReviewed;
  const isDirty =
    saved === null && (from !== initialFrom || to !== '' || amount !== '');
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
  const after =
    isReady && (fromId !== null || toId !== null)
      ? deriveBalances({
          ...inputs,
          moves: withMove(inputs.moves, {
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
          }),
        })
      : before;
  const figures = (place: Place, change: Cents) => {
    if (place.itemId === null) {
      return place.spareCents === null
        ? null
        : MOVE_MONEY_WORDS.change(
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
    const payments =
      selectBillPaymentsWithMove(store.getState(), today, {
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
      })[toId] ?? [];
    return getLateBillSplit(
      payments,
      lateDueOns,
      getNextUnpaidDueOn(payments, today),
      today,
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
  const code =
    isReady && route !== null
      ? getHolderMoveCode(moveId, route, accounts)
      : null;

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
    setError(null);
    setRawError(null);
    setIsSaving(true);
    setFrozen({ shares, balances, inputs, latePreview });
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
      setIsSaving(false);
      setFrozen(null);
    }
  };

  const note = error ?? (isAsking ? questions.blocker : blocker);
  const bankOf = (accountId: string) =>
    accounts.find((account) => account.id === accountId) ?? null;
  const getRowName = (step: QuestionStep) =>
    `${step.summaryLabel}, ${typeof step.summaryValue === 'string' && step.summaryValue !== '' ? step.summaryValue : 'not answered yet'}, change`;

  const renderAnswered = (
    answered: QuestionStep[],
    reopen: (id: string) => void,
  ) => {
    if (isAsking && answered.length === 1) return null;
    return (
      answered.length > 0 && (
        <div className='space-y-2'>
          {answered.map((step) => (
            <SummaryRow
              key={step.id}
              label={step.summaryLabel}
              ariaLabel={getRowName(step)}
              onClick={() => reopen(step.id)}
            >
              {step.summaryValue || (
                <span className='text-muted-foreground'>Not answered yet</span>
              )}
            </SummaryRow>
          ))}
        </div>
      )
    );
  };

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
          onSeeToMove={onSeeToMove}
          onDone={onClose}
        />
      </FormSheet>
    );
  }

  return (
    <FormSheet
      isOpen
      onClose={requestClose}
      title={MOVE_MONEY_WORDS.title}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-5'>
        <QuestionFlow flow={questions} renderAnswered={renderAnswered} />
        {!isAsking && code !== null && (
          <div className='border-border bg-card flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl border p-3'>
            <span className='text-muted-foreground flex items-center gap-1 text-sm font-medium'>
              {MOVE_MONEY_WORDS.codeHeading}
              <HelpTip title={MOVE_MONEY_WORDS.codeHeading}>
                {MOVE_MONEY_WORDS.codeHelp}
              </HelpTip>
            </span>
            <CodeChip code={code} />
          </div>
        )}
        {!isAsking && review.length > 0 && (
          <div className='space-y-2'>
            <h3 className='text-muted-foreground text-sm font-medium'>
              {MOVE_MONEY_WORDS.reviewHeading}
            </h3>
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {review.map(({ place, text }) => {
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
            {latePreview !== null && (
              <dl className='space-y-1 text-sm'>
                <dt className='text-muted-foreground'>
                  {LATE_BILL_WORDS.after}
                </dt>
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
            {code === null && route !== null && (
              <p className='text-muted-foreground text-sm'>
                {MOVE_MONEY_WORDS.noCode}
              </p>
            )}
            {route === null &&
              fromPlace?.accountId != null &&
              fromPlace.accountId === toPlace?.accountId && (
                <p className='text-muted-foreground text-sm'>
                  {MOVE_MONEY_WORDS.sameAccount}
                </p>
              )}
          </div>
        )}
        {rawError !== null && <DebugDetails message={rawError} />}
        <ModalFooterActions
          note={note}
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              onClick={requestClose}
              disabled={isSaving}
            >
              {MOVE_MONEY_WORDS.cancel}
            </Button>
          }
          rightActions={
            isAsking ? (
              questions.open?.id === 'amount' ? (
                <Button
                  type='button'
                  disabled={!questions.open.isAnswered}
                  onClick={questions.advance}
                >
                  {MOVE_MONEY_WORDS.next}
                </Button>
              ) : null
            ) : (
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
            )
          }
        />
      </div>
    </FormSheet>
  );
}

export default MoveMoneySheet;
