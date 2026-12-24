import { useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  ChevronRight,
  Ellipsis,
  History,
  Landmark,
  ListChecks,
  CircleHelp,
  Pencil,
  RefreshCw,
  Route,
  Signpost,
  TriangleAlert,
  Wallet,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import ActionTiles from '@/components/ActionTiles';
import AmountHero from '@/components/AmountHero';
import BackHeading from '@/components/BackHeading';
import FormSheet from '@/components/FormSheet';
import HelpTip from '@/components/HelpTip';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import SegmentedBar from '@/components/SegmentedBar';
import SensitiveValue from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinal, formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import AccountActCard from '@apps/runway/components/AccountActCard';
import AccountContentsView from '@apps/runway/components/AccountContentsView';
import AccountGapView from '@apps/runway/components/AccountGapView';
import AccountHoldsView from '@apps/runway/components/AccountHoldsView';
import { AccountMoveList } from '@apps/runway/components/AccountMoveList';
import { BankDataDebug } from '@apps/runway/components/BankDebugSheets';
import CardSheets from '@apps/runway/components/CardSheets';
import type { OpenedCard } from '@apps/runway/components/CardSheets';
import LinkToBankRow from '@apps/runway/components/LinkToBankRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import MemoriesSheet from '@apps/runway/components/MemoriesSheet';
import MoveMoneySheet from '@apps/runway/components/MoveMoneySheet';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import NotSharedNotice from '@apps/runway/components/NotSharedNotice';
import SheetHead from '@apps/runway/components/SheetHead';
import {
  ACCOUNT_WORDS,
  joinNames,
  LINK_WORDS,
  MAX_PURCHASE_CENTS,
  MEMORY_WORDS,
  MOVE_MONEY_WORDS,
  MOVE_TODO_WORDS,
  ROUTE_WORDS,
} from '@apps/runway/constants';
import { getPendingCents, hasBankBalance } from '@apps/runway/engine/accounts';
import type { WaitingDoor } from '@apps/runway/engine/accountShares';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getCardNamer } from '@apps/runway/engine/pairing';
import { useAccountContents } from '@apps/runway/hooks/useAccountContents';
import { useAccountMoveEntries } from '@apps/runway/hooks/useAccountMoveEntries';
import { useAccountInterest } from '@apps/runway/hooks/useAccountInterest';
import { useBankSharing } from '@apps/runway/hooks/useBankSharing';
import { useCanLinkBank } from '@apps/runway/hooks/useCanLinkBank';
import { useHoldsUndo } from '@apps/runway/hooks/useHoldsUndo';
import { useLinkedFact } from '@apps/runway/hooks/useLinkedFact';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useRefreshLink } from '@apps/runway/hooks/useRefreshLink';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import {
  archiveAccount,
  setAccountBalance,
  setAccountHolds,
  setMainAccount,
} from '@apps/runway/store/actions/accountActions';
import AccountRowBreakdown from '@apps/runway/components/AccountRowBreakdown';
import PairSheet from '@apps/runway/components/PairSheet';
import PurchaseScreen from '@apps/runway/screens/spend/PurchaseScreen';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectBankBacking } from '@apps/runway/store/selectors/balanceSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectAccountGaps } from '@apps/runway/store/selectors/accountGapSelectors';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import { selectHomeMoves } from '@apps/runway/store/selectors/moveSelectors';
import {
  selectAccountPairs,
  selectAccounts,
  selectAllCards,
  selectIsLedgerReady,
  selectItemNames,
  selectMainAccountId,
  selectOpenRoutes,
  selectRouteMemories,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectCardMoveRows } from '@apps/runway/store/selectors/waitingMoveSelectors';
import type { OpenAccount } from '@apps/runway/types';
import {
  formatSigned,
  getContentsParts,
  getMoveInNeed,
  hasBreakdown,
  getToMoveCents,
} from '@apps/runway/utils/accountContents';
import type { ContentsRow } from '@apps/runway/utils/accountContents';
import { formatApy } from '@apps/runway/utils/accountText';
import { describeBankUpdated } from '@apps/runway/utils/bankFreshness';
import {
  setBalanceAccepted,
  useIsBalanceAccepted,
} from '@apps/runway/utils/balanceAccepted';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface AccountSheetProps {
  account: OpenAccount;
  /** Opens on the balance question, or on what is planned beyond the balance, instead of the menu. */
  startView?: 'menu' | 'balance' | 'gap' | 'contents';
  /** The rows of that view to open on, outermost first. */
  startRowIds?: readonly string[];
  onClose: () => void;
  onChange: () => void;
  /** Opens a day over the screen and notes this sheet (in `view`, with `rowIds` open), so Back from the day reopens it. Without it the sheet closes and the day replaces it. */
  onLeaveForDay?: (
    dayKey: string,
    view: 'menu' | 'balance' | 'gap' | 'contents',
    rowIds?: readonly string[],
  ) => void;
}

/** What an account row opens: what it holds as the figure, then updating the balance, choosing what it holds, changing it and archiving it. */
function AccountSheet({
  account,
  startView = 'menu',
  startRowIds = [],
  onClose,
  onChange,
  onLeaveForDay,
}: AccountSheetProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const { isHidden, isScrambled } = useValuesHidden();
  const isUnscaled = isHidden || isScrambled;
  const toastHoldsSaved = useHoldsUndo();
  const today = todayAsUtcDate(useNow(60_000));
  const openAccounts = useAppSelector(selectAccounts);
  const itemNames = useAppSelector(selectItemNames);
  const gaps = useAppSelector((state) => selectAccountGaps(state, today));
  const level = useAppSelector(selectLevel);
  const isBacked = useAppSelector((state) => selectBankBacking(state).isBacked);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const isMain = mainAccountId === account.id;
  const isBankBalance = useAppSelector((state) =>
    hasBankBalance(account, state.runway.accountBalances),
  );
  const [view, setView] = useState<
    'menu' | 'balance' | 'holds' | 'contents' | 'gap' | 'more' | 'history'
  >(startView);
  // An old figure saved untouched would read as checked today and shrink a move to nothing.
  const [startBalanceText] = useState(() =>
    startView === 'balance' && account.balanceOn !== today
      ? ''
      : centsToInputValue(account.balanceCents),
  );
  const [balanceText, setBalanceText] = useState(startBalanceText);
  const [holdsFrom, setHoldsFrom] = useState<
    'menu' | 'contents' | 'gap' | 'more'
  >('menu');
  const [balanceFrom, setBalanceFrom] = useState<'menu' | 'gap' | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [isShowingMoves, setIsShowingMoves] = useState(false);
  const [moveWay, setMoveWay] = useState<'out' | 'in' | null>(null);
  const routes = useAppSelector(selectRouteMemories);
  const moneyRoutes = useAppSelector(selectOpenRoutes);
  const { openRoutes, openDay, openView, showOnPlan } = useRunwayUrlState();
  const movesIn = useAppSelector((state) =>
    selectIsLedgerReady(state) ? selectHomeMoves(state, today) : null,
  );
  const allCards = useAppSelector(selectAllCards);
  const bankOwedByCard = useAppSelector(selectBankOwedByCard);
  const cardNameOf = getCardNamer(allCards);
  const cardMoveRows = useAppSelector(selectCardMoveRows);
  const allPurchases = useAppSelector(selectAllPurchases);
  const accountPairs = useAppSelector(selectAccountPairs);
  const [openPurchaseId, setOpenPurchaseId] = useState<string | null>(null);
  const openPair = accountPairs.find(
    ({ out, into }) => out.id === openPurchaseId || into.id === openPurchaseId,
  );
  const [openCard, setOpenCard] = useState<OpenedCard | null>(null);
  const [gapRowId, setGapRowId] = useState<string | null>(
    startView === 'gap' ? (startRowIds[0] ?? null) : null,
  );
  const [contentsRowIds, setContentsRowIds] = useState<readonly string[]>(
    startView === 'contents' ? startRowIds : [],
  );
  const [isRowFromMenu, setIsRowFromMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameOf = (id: string) =>
    itemNames.find((item) => item.id === id)?.name ?? '';
  const accountNameOf = (id: string) =>
    openAccounts.find((entry) => entry.id === id)?.name ?? '';
  const comesInFrom = moneyRoutes.find(
    (route) => route.toAccountId === account.id,
  );
  const goesOnTo = moneyRoutes.find(
    (route) => route.fromAccountId === account.id,
  );
  const routeSummary = comesInFrom
    ? ROUTE_WORDS.doorComesIn(accountNameOf(comesInFrom.fromAccountId))
    : goesOnTo
      ? ROUTE_WORDS.doorGoesOn(accountNameOf(goesOnTo.toAccountId))
      : MOVE_TODO_WORDS.paydayRouteNotSet;
  const balanceCents = parseMoneyToCents(balanceText);
  const isBalanceValid =
    balanceCents !== null &&
    balanceCents >= 0 &&
    balanceCents <= MAX_PURCHASE_CENTS;
  const isBalanceSame =
    balanceCents === account.balanceCents && account.balanceOn === today;
  const linkedFact = useLinkedFact(account.linkId);
  const { interest, uncounted } = useAccountInterest(account, today);
  const mask = useMaskedText();
  const interestLine =
    interest === null
      ? null
      : uncounted !== null
        ? (isBankBalance
            ? ACCOUNT_WORDS.interestUncountedBank
            : ACCOUNT_WORDS.interestUncounted)(
            formatCents(uncounted.cents),
            formatDateOrdinalUTC(uncounted.on),
          )
        : interest.isActual
          ? ACCOUNT_WORDS.interestActual(
              formatCents(interest.cents),
              formatDateOrdinalUTC(interest.on),
            )
          : ACCOUNT_WORDS.interestEstimate(
              formatCents(interest.cents),
              formatDateOrdinalUTC(interest.on),
            );
  const now = useNow(60_000);
  const bank = useAppSelector((state) =>
    account.linkId === null
      ? null
      : (state.runway.accountBalances.find(
          (entry) => entry.id === account.id,
        ) ?? null),
  );
  const bankName = useAppSelector((state) =>
    account.linkId === null
      ? null
      : (state.runway.links.find((entry) => entry.id === account.linkId)
          ?.institutionName ?? null),
  );
  const sharing = useBankSharing(account.id, account.linkId);
  const bankUpdated =
    bank === null || sharing.isNotShared
      ? null
      : describeBankUpdated(bank.asOf, now);
  const fromAt = bank?.asOf ?? sharing.sharing?.seenAt ?? null;
  const notSharedFact =
    sharing.isNotShared && fromAt !== null
      ? LINK_WORDS.lastUpdated(formatDateOrdinal(fromAt))
      : null;
  const pendingCents = getPendingCents(bank ?? undefined) ?? 0;
  const facts = [
    account.balanceOn === null || isBankBalance
      ? null
      : ACCOUNT_WORDS.balanceOn(formatDateOrdinalUTC(account.balanceOn)),
    isBankBalance && pendingCents > 0
      ? ACCOUNT_WORDS.stillPending(formatCents(pendingCents))
      : null,
    interest === null && account.apyBps !== null
      ? ACCOUNT_WORDS.apyFact(formatApy(account.apyBps))
      : null,
    account.isPullAccount && !(isBankBalance && pendingCents > 0)
      ? level === 'plan'
        ? ACCOUNT_WORDS.pullsFromAtPlan
        : ACCOUNT_WORDS.pullsFrom
      : null,
  ].filter((fact): fact is string => fact !== null);
  const bankLine =
    account.linkId === null
      ? null
      : !isBankBalance || account.balanceOn === null
        ? linkedFact
        : ACCOUNT_WORDS.fromBank(
            notSharedFact ??
              bankUpdated?.text ??
              formatDateOrdinalUTC(account.balanceOn),
          );

  const moveRows = routes
    .filter((route) => route.fromAccountId === account.id)
    .map((route) => ({
      id: route.id,
      name:
        route.toCardId !== null
          ? MEMORY_WORDS.paymentTo(cardNameOf(route.toCardId))
          : MEMORY_WORDS.moveTo(
              openAccounts.find((other) => other.id === route.toAccountId)
                ?.name ?? 'another account',
            ),
    }));

  const goTo = (next: typeof view) => {
    setError(null);
    setView(next);
  };
  const openContents = (rowIds: readonly string[] = []) => {
    setIsRowFromMenu(false);
    setContentsRowIds(rowIds);
    goTo('contents');
  };
  const openBalance = (from: 'menu' | 'gap') => {
    setBalanceFrom(from);
    goTo('balance');
  };
  const isBalanceDirty =
    view === 'balance' &&
    balanceText !== centsToInputValue(account.balanceCents) &&
    balanceText !== startBalanceText;
  const closeAsking = useDiscardGuard({
    isDirty: isBalanceDirty,
    isBusy,
    onClose,
  });
  const backAsking = useDiscardGuard({
    isDirty: isBalanceDirty,
    isBusy,
    onClose: () => {
      if (isBalanceDirty) setBalanceText(startBalanceText);
      goTo(balanceFrom ?? 'menu');
    },
  });
  const leaveBalance = () =>
    balanceFrom === null ? closeAsking() : backAsking();

  const run = async (
    work: (uid: string) => Promise<void>,
    failure: string,
    success: string | null,
    next: typeof holdsFrom = 'menu',
  ) => {
    if (!user || isBusy) return;
    setError(null);
    setIsBusy(true);
    try {
      await work(user.uid);
      if (success) addToast({ title: success, type: 'success' });
      setIsBusy(false);
      setView(next);
    } catch (saveError) {
      setError(
        `${failure}. ${getErrorMessage(saveError, ACCOUNT_WORDS.failed)}`,
      );
      setIsBusy(false);
    }
  };

  const handleArchive = async () => {
    if (!user || isBusy) return;
    const isConfirmed = await confirm({
      title: ACCOUNT_WORDS.archiveConfirmTitle(account.name),
      message: ACCOUNT_WORDS.archiveSub,
      confirmText: ACCOUNT_WORDS.archiveConfirmText,
    });
    if (!isConfirmed) return;
    setError(null);
    setIsBusy(true);
    try {
      await archiveAccount(
        user.uid,
        await getRunwayEncryption(user.uid),
        account.id,
        ACCOUNT_WORDS.changeArchived(account.name),
      );
      addToast({
        title: ACCOUNT_WORDS.archived(account.name),
        type: 'success',
      });
      onClose();
    } catch (archiveError) {
      setError(
        `${ACCOUNT_WORDS.archiveFailed}. ${getErrorMessage(archiveError, ACCOUNT_WORDS.failed)}`,
      );
      setIsBusy(false);
    }
  };

  const saveBalance = () => {
    if (balanceCents === null || !isBalanceValid || isBalanceSame) return;
    void run(
      async (uid) =>
        setAccountBalance(
          uid,
          await getRunwayEncryption(uid),
          account.id,
          balanceCents,
          today,
        ),
      ACCOUNT_WORDS.balanceFailed,
      ACCOUNT_WORDS.balanceSaved(account.name),
    );
  };

  const saveHolds = (ids: string[]) =>
    void run(
      async (uid) => {
        const written = await setAccountHolds(
          uid,
          await getRunwayEncryption(uid),
          account.id,
          ids,
          openAccounts,
          nameOf,
        );
        toastHoldsSaved(ACCOUNT_WORDS.holdsSaved(account.name), written);
      },
      ACCOUNT_WORDS.holdsFailed,
      null,
      holdsFrom,
    );

  const makeMain = () =>
    void run(
      async (uid) =>
        setMainAccount(
          uid,
          await getRunwayEncryption(uid),
          account.id,
          ACCOUNT_WORDS.changeMainSet(account.name),
        ),
      ACCOUNT_WORDS.mainFailed,
      ACCOUNT_WORDS.mainSaved(account.name),
    );

  const openHolds = (from: typeof holdsFrom) => {
    setHoldsFrom(from);
    goTo('holds');
  };

  const mainRow = !isMain && (
    <ActionRow
      isGrouped
      icon={<Landmark />}
      label={ACCOUNT_WORDS.makeMain}
      subtitle={
        mainAccountId === null
          ? ACCOUNT_WORDS.makeMainSub
          : ACCOUNT_WORDS.makeMainSubNow(accountNameOf(mainAccountId))
      }
      isDisabled={isBusy}
      onClick={makeMain}
    />
  );

  const errorNotice = error && (
    <InlineNotice tone='warning'>{error}</InlineNotice>
  );

  const openWaiting = (door: WaitingDoor) => {
    if (door.kind === 'card')
      setOpenCard({ cardId: door.cardId, view: 'moves' });
    else if (door.kind === 'payday') {
      if (onLeaveForDay) {
        if (view === 'contents')
          onLeaveForDay(door.dayKey, 'contents', contentsRowIds);
        else if (view === 'gap')
          onLeaveForDay(door.dayKey, 'gap', gapRowId ? [gapRowId] : []);
        else onLeaveForDay(door.dayKey, 'menu');
        return;
      }
      onClose();
      openDay(door.dayKey);
    } else {
      onClose();
      afterBackLayersClose(() => void openView('accountMoves'));
    }
  };
  const {
    rows: allContentsRows,
    share,
    unplaced,
    holdGroups,
    goals,
    events,
    envelopes,
    bills,
    looks,
    stoppedEnvelopes,
    stoppedBills,
    stoppedGoals,
  } = useAccountContents(account, today);
  const gapCents = gaps[account.id] ?? 0;
  const isGapAccepted = useIsBalanceAccepted(
    user?.uid ?? null,
    account.id,
    account.balanceCents,
    gapCents,
  );
  const gapMoveDay =
    movesIn !== null &&
    movesIn.moves.some((move) => move.toAccountId === account.id)
      ? movesIn.dayKey
      : null;
  const plannedWarning =
    gapCents > 0 &&
    !isGapAccepted &&
    (isHidden ? (
      <NeedsALookRow />
    ) : (
      <Button
        type='button'
        variant='tertiary'
        className='text-foreground! h-auto min-h-11 w-full items-center justify-start gap-3 rounded-2xl border border-(--runway-warning-edge) bg-(--runway-warning-soft) px-3! py-1.5 text-left font-normal whitespace-normal'
        onClick={() => goTo('gap')}
      >
        <span
          className='grid size-8 shrink-0 place-items-center rounded-full bg-(--runway-warning-edge)/40 text-(--runway-warning-ink)'
          aria-hidden='true'
        >
          <TriangleAlert className='h-4 w-4' />
        </span>
        <span className='min-w-0 flex-1 text-sm font-medium'>
          <MaskedText>
            {ACCOUNT_WORDS.morePlannedThanBalance(formatCents(gapCents))}
          </MaskedText>
        </span>
        <ChevronRight
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
    ));

  const unplacedNames = unplaced.itemIds
    .map(nameOf)
    .filter((name) => name !== '');
  const unplacedNotice = share !== null &&
    mainAccountId === null &&
    unplaced.cents > 0 && (
      <div className='space-y-2'>
        <InlineNotice tone='info'>
          <MaskedText>
            {ACCOUNT_WORDS.unplaced(
              formatCents(unplaced.cents),
              unplacedNames.length > 0
                ? joinNames(unplacedNames)
                : ACCOUNT_WORDS.cardMoneyOther.toLowerCase(),
            )}
          </MaskedText>
        </InlineNotice>
        {mainRow}
      </div>
    );

  const acceptBalance = () => {
    if (!user || account.balanceCents === null) return;
    const undo = setBalanceAccepted(
      user.uid,
      account.id,
      account.balanceCents,
      [gapCents],
    );
    goTo('menu');
    const state = { hasRun: false };
    addToast({
      title: ACCOUNT_WORDS.gapUsed,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: ACCOUNT_WORDS.undo,
        onClick: () => {
          if (state.hasRun) return;
          state.hasRun = true;
          undo();
        },
      },
    });
  };

  const history = useAccountMoveEntries(account.id);
  const onWayCents = history.todos
    .filter(
      (todo) => todo.route.toAccountId === account.id && todo.reached === null,
    )
    .reduce((sum, todo) => sum + todo.cents, 0);
  const hasGapWarning = gapCents > 0 && !isGapAccepted;
  const isBelowZero = (account.balanceCents ?? 0) < 0;
  const need = getMoveInNeed({
    level,
    balanceCents: account.balanceCents ?? 0,
    gapCents: hasGapWarning ? gapCents : 0,
    nettedCents: isBacked
      ? (share?.waitingIn ?? [])
          .filter((move) => move.door.kind === 'todo')
          .reduce((sum, move) => sum + move.cents, 0)
      : 0,
    onWayCents,
  });
  const shortCents = isHidden ? null : need.shortCents;
  // Why the card asks for less than the band above it names.
  const countedOnWayCents = isBelowZero
    ? onWayCents
    : Math.max(0, gapCents - (shortCents ?? gapCents));
  // A short account with nothing free has nothing to give, so its move starts as money coming in.
  const openMoveMoney = () => {
    const isShort = hasGapWarning || need.shortCents !== null;
    setMoveWay(isShort && (share?.freeCents ?? 0) <= 0 ? 'in' : 'out');
  };
  const getHeadWarning = () => {
    if (isHidden) return null;
    if (need.isCovered && onWayCents > 0) {
      return (isBelowZero ? ACCOUNT_WORDS.belowZeroOnWay : ACCOUNT_WORDS.onWay)(
        formatCents(onWayCents),
      );
    }
    if (isBelowZero) return ACCOUNT_WORDS.belowZeroBand;
    return hasGapWarning
      ? ACCOUNT_WORDS.morePlannedThanBalance(formatCents(gapCents))
      : null;
  };
  const headWarning = getHeadWarning();
  const getBalanceFigure = () => {
    if (account.balanceCents === null) return ACCOUNT_WORDS.noBalance;
    return isBelowZero && !isHidden ? (
      <span className='text-destructive'>
        <SensitiveValue>{formatSigned(account.balanceCents)}</SensitiveValue>
      </span>
    ) : (
      formatCents(account.balanceCents)
    );
  };
  const waitingRows = allContentsRows.filter((row) => row.kind === 'waiting');
  const passingRows = allContentsRows.filter((row) => row.kind === 'passing');
  const payHops =
    level === 'link'
      ? (movesIn?.moves ?? []).filter((hop) => hop.fromAccountId === account.id)
      : [];
  const otherMoves = isBacked
    ? (share?.waitingOut ?? []).filter((move) => move.door.kind !== 'payday')
    : [];
  const otherCents = otherMoves.reduce((sum, move) => sum + move.cents, 0);
  const moving = [...waitingRows, ...passingRows];
  const sumOf = (list: readonly { cents: number }[]) =>
    list.reduce((sum, entry) => sum + entry.cents, 0);
  // A card's money moves from here too, less what a payday transfer already asks for it.
  const cardHops = (isBacked ? cardMoveRows : []).flatMap((row) => {
    const asked = sumOf(
      payHops
        .filter((hop) => hop.toAccountId === row.toAccountId)
        .flatMap((hop) => hop.parts)
        .filter((part) => part.itemId === row.cardId),
    );
    return row.fromAccountId === account.id && row.cents > asked
      ? [{ ...row, cents: row.cents - asked }]
      : [];
  });
  const cardHopCents = sumOf(cardHops);
  const movingCents =
    getToMoveCents(payHops, otherMoves, moving) + cardHopCents;
  const [biggest] = [...moving].sort((a, b) => b.cents - a.cents);
  const getMovingDetail = () => {
    if (payHops.length > 0) {
      const toNames = ACCOUNT_WORDS.actNames([
        ...new Set(
          [
            ...payHops.map((hop) => hop.toAccountId),
            ...otherMoves.map((move) => move.otherAccountId),
            ...cardHops.map((hop) => hop.toAccountId),
          ].map(accountNameOf),
        ),
      ]);
      const names =
        payHops.length === 1 && otherCents === 0
          ? ACCOUNT_WORDS.actNames([
              ...new Set([
                ...payHops[0].parts.map((part) => part.name),
                ...cardHops.map((hop) => cardNameOf(hop.cardId)),
              ]),
            ])
          : '';
      return [names, ACCOUNT_WORDS.actTo(toNames)].filter(Boolean).join(', ');
    }
    if (cardHops.length > 0) {
      const names = ACCOUNT_WORDS.actNames([
        ...moving.map((row) => row.chip ?? row.name),
        ...new Set(cardHops.map((hop) => cardNameOf(hop.cardId))),
      ]);
      const toIds = [...new Set(cardHops.map((hop) => hop.toAccountId))];
      return moving.length === 0 && toIds.length === 1
        ? `${names}, ${ACCOUNT_WORDS.actTo(accountNameOf(toIds[0]))}`
        : names;
    }
    return moving.length === 1 && biggest.route && waitingRows.length > 0
      ? [
          biggest.items
            ? ACCOUNT_WORDS.actNames([
                ...new Set(
                  biggest.items.map((item) => item.name).filter(Boolean),
                ),
              ])
            : biggest.detail,
          ACCOUNT_WORDS.actTo(accountNameOf(biggest.route.toAccountId)),
        ]
          .filter(Boolean)
          .join(', ')
      : ACCOUNT_WORDS.actNames(moving.map((row) => row.chip ?? row.name));
  };
  const getOpenMoving = () => {
    if (movingCents === 0) return null;
    if (payHops.length > 0 && otherCents + cardHopCents === 0) {
      const door = { kind: 'payday' as const, dayKey: movesIn?.dayKey ?? '' };
      return () => openWaiting(door);
    }
    if (payHops.length > 0 || moving.length + cardHops.length > 1)
      return () => openContents();
    if (cardHops.length === 1)
      return () => openWaiting({ kind: 'card', cardId: cardHops[0].cardId });
    const doors = biggest.doors ?? [];
    return doors.length === 1
      ? () => openWaiting(doors[0])
      : () => {
          openContents([biggest.id]);
          setIsRowFromMenu(true);
        };
  };
  const openMoving = getOpenMoving();
  const isPassingOnly =
    waitingRows.length === 0 && sumOf(passingRows) === movingCents;
  const toMove = openMoving
    ? {
        title: (isPassingOnly
          ? ACCOUNT_WORDS.frontPassing
          : ACCOUNT_WORDS.frontToMove)(formatCents(movingCents)),
        detail: getMovingDetail(),
        open: openMoving,
      }
    : null;
  const hasHistory =
    history.pairs.length + history.waiting.length + history.todos.length > 0;
  const link = useAppSelector(
    (state) =>
      state.runway.links.find((entry) => entry.id === account.linkId) ?? null,
  );
  const isRevoked = link?.status === 'revoked';
  const canLink = useCanLinkBank();
  const { isRefreshing, refresh } = useRefreshLink(account.linkId);
  const canRefresh =
    canLink && link?.status === 'active' && !sharing.isNotShared;

  const getItemOpener = (itemId: string) => {
    const idsOf = (list: readonly { item: { id: string } }[]) =>
      list.map(({ item }) => item.id);
    const stoppedIdsOf = (list: readonly { itemId: string }[]) =>
      list.map((row) => row.itemId);
    const section = (
      [
        ['goals', [...idsOf(goals), ...stoppedIdsOf(stoppedGoals)]],
        ['horizon', idsOf(events)],
        ['envelopes', [...idsOf(envelopes), ...stoppedIdsOf(stoppedEnvelopes)]],
        ['bills', [...idsOf(bills), ...stoppedIdsOf(stoppedBills)]],
      ] as const
    ).find(([, ids]) => ids.includes(itemId));
    if (section === undefined) return null;
    return () => {
      onClose();
      const show = () => void showOnPlan(section[0], { itemId });
      afterBackLayersClose(show, {
        keepsPage: new URLSearchParams(window.location.search).has('more'),
      });
    };
  };
  const getRowOpener = (row: ContentsRow): (() => void) | null => {
    if (hasBreakdown(row)) return () => setGapRowId(row.id);
    if (row.kind === 'held' || row.kind === 'counted') {
      return getItemOpener(row.id);
    }
    return null;
  };

  const pendingIds = new Set((share?.pending ?? []).map((entry) => entry.id));
  const renderBreakdown = (
    row: ContentsRow,
    back: { title: string; onBack: () => void },
  ) => (
    <AccountRowBreakdown
      key={row.id}
      row={row}
      backTitle={back.title}
      holds={account.holds}
      isMain={isMain}
      purchases={allPurchases}
      pendingIds={pendingIds}
      looks={looks}
      owed={row.card === undefined ? undefined : bankOwedByCard[row.card.id]}
      accountNameOf={accountNameOf}
      cardNameOf={cardNameOf}
      getItemOpener={getItemOpener}
      onOpenDoor={openWaiting}
      onOpenPurchase={setOpenPurchaseId}
      onOpenCard={(cardId, cardView) => setOpenCard({ cardId, view: cardView })}
      onBack={back.onBack}
    />
  );
  // Back lands on the row that was opened, for a keyboard or a screen reader.
  const closeRow = (rowId: string | undefined, close: () => void) => {
    close();
    if (rowId === undefined) return;
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          `[data-row-id="${CSS.escape(rowId)}"] button`,
        )
        ?.focus({ preventScroll: true }),
    );
  };
  const gapRow = allContentsRows.find((row) => row.id === gapRowId);
  // A row can go while it is open (its charge moved to another card): what was opened from it closes too.
  const goneIndex = contentsRowIds.findIndex(
    (id) => !allContentsRows.some((row) => row.id === id),
  );
  const openedRowIds =
    goneIndex === -1 ? contentsRowIds : contentsRowIds.slice(0, goneIndex);

  const getBody = () => {
    if (view === 'balance' && !isBankBalance) {
      return (
        <div className='space-y-4'>
          <BackHeading
            onBack={leaveBalance}
            title={ACCOUNT_WORDS.balanceTitle}
          />
          <AmountHero
            label={ACCOUNT_WORDS.balanceLabel}
            value={balanceText}
            onChange={setBalanceText}
            disabled={isBusy}
          />
          {errorNotice}
          <ModalFooterActions
            note={
              !isBalanceValid
                ? ACCOUNT_WORDS.balanceNeeded
                : isBalanceSame
                  ? ACCOUNT_WORDS.balanceSame
                  : null
            }
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={leaveBalance}
                disabled={isBusy}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                loading={isBusy}
                disabled={isBusy || !isBalanceValid || isBalanceSame}
                onClick={saveBalance}
              >
                {ACCOUNT_WORDS.balanceSave}
              </Button>
            }
          />
        </div>
      );
    }
    if (view === 'gap' && gapRow !== undefined) {
      return renderBreakdown(gapRow, {
        title: ACCOUNT_WORDS.gapTitle,
        onBack: () => closeRow(gapRow.id, () => setGapRowId(null)),
      });
    }
    if (view === 'gap' && gapCents > 0) {
      return (
        <AccountGapView
          account={account}
          rows={allContentsRows}
          gapCents={gapCents}
          getOpener={getRowOpener}
          onBack={() => goTo('menu')}
          onFinishMoves={
            gapMoveDay === null
              ? null
              : () => {
                  if (onLeaveForDay) {
                    onLeaveForDay(gapMoveDay, 'gap');
                    return;
                  }
                  onClose();
                  openDay(gapMoveDay);
                }
          }
          onUpdateBalance={isBankBalance ? null : () => openBalance('gap')}
          onChooseHolds={() => openHolds('gap')}
          onMoveMoney={openAccounts.length >= 2 ? () => openMoveMoney() : null}
          onAccept={acceptBalance}
        />
      );
    }
    if (view === 'contents') {
      return (
        <AccountContentsView
          rows={allContentsRows}
          balanceCents={account.balanceCents}
          warning={
            <>
              {plannedWarning}
              {unplacedNotice}
            </>
          }
          renderBreakdown={renderBreakdown}
          openedIds={openedRowIds}
          onOpenRow={(rowId) => setContentsRowIds([...openedRowIds, rowId])}
          onCloseRow={() => {
            if (isRowFromMenu && openedRowIds.length === 1) {
              openContents();
              goTo('menu');
              return;
            }
            closeRow(openedRowIds.at(-1), () =>
              setContentsRowIds(openedRowIds.slice(0, -1)),
            );
          }}
          getItemOpener={getItemOpener}
          onBack={() => goTo('menu')}
          onChooseHolds={() => openHolds('contents')}
        />
      );
    }
    if (view === 'holds') {
      return (
        <AccountHoldsView
          account={account}
          groups={holdGroups}
          openAccounts={openAccounts}
          isBusy={isBusy}
          error={errorNotice}
          onBack={() => goTo(holdsFrom)}
          onSave={saveHolds}
        />
      );
    }
    if (view === 'history') {
      return (
        <div className='space-y-4'>
          <BackHeading
            onBack={() => goTo('menu')}
            title={ACCOUNT_WORDS.history}
          />
          <AccountMoveList accountId={account.id} />
        </div>
      );
    }
    const isMainOffered =
      mainAccountId === null && !hasGapWarning && toMove === null;
    if (view === 'more') {
      return (
        <div className='space-y-4'>
          <BackHeading onBack={() => goTo('menu')} title={ACCOUNT_WORDS.more} />
          <ActionGroup>
            {(account.linkId === null || isRevoked) && (
              <LinkToBankRow
                linkId={account.linkId}
                isNotShared={sharing.isNotShared}
                onOpen={() => setIsLinking(true)}
              />
            )}
            <ActionRow
              isGrouped
              hasChevron
              icon={<Pencil />}
              label={ACCOUNT_WORDS.change}
              subtitle={ACCOUNT_WORDS.changeSub}
              onClick={onChange}
            />
            <ActionRow
              isGrouped
              hasChevron
              icon={<ListChecks />}
              label={ACCOUNT_WORDS.chooseHolds}
              subtitle={ACCOUNT_WORDS.chooseHoldsSub}
              onClick={() => openHolds('more')}
            />
            {openAccounts.length >= 2 && (
              <ActionRow
                isGrouped
                hasChevron
                icon={<Signpost />}
                label={MOVE_TODO_WORDS.paydayRoute}
                subtitle={routeSummary}
                onClick={openRoutes}
              />
            )}
            {moveRows.length > 0 && (
              <ActionRow
                isGrouped
                hasChevron
                icon={<Route />}
                label={MEMORY_WORDS.movesRow}
                subtitle={MEMORY_WORDS.movesRowSub}
                onClick={() => setIsShowingMoves(true)}
              />
            )}
            {!isMainOffered && mainRow}
            <ActionRow
              isGrouped
              icon={<Archive />}
              label={ACCOUNT_WORDS.archive}
              isDisabled={isBusy}
              onClick={() => void handleArchive()}
            />
          </ActionGroup>
          {errorNotice}
          <BankDataDebug
            targetId={account.id}
            name={account.name}
            linkId={account.linkId}
          />
        </div>
      );
    }
    const tiles = [
      openAccounts.length >= 2 && {
        key: 'move',
        icon: <ArrowLeftRight />,
        label: MOVE_MONEY_WORDS.tile,
        onClick: () => openMoveMoney(),
      },
      hasHistory && {
        key: 'history',
        icon: <History />,
        label: ACCOUNT_WORDS.history,
        onClick: () => goTo('history'),
      },
      // The bank line under the tiles refreshes too, so it gives way to Update on a typed balance.
      canRefresh &&
        (isBankBalance || bankLine === null) && {
          key: 'refresh',
          icon: <RefreshCw />,
          label: isRefreshing ? LINK_WORDS.refreshing : ACCOUNT_WORDS.refresh,
          onClick: () => void refresh(),
        },
      !isBankBalance && {
        key: 'balance',
        icon: <Wallet />,
        label: ACCOUNT_WORDS.update,
        onClick: () => openBalance('menu'),
      },
    ].filter((tile) => tile !== false);
    const hasContents =
      account.holds.length > 0 ||
      (share?.waitingOut.length ?? 0) + (share?.waitingIn.length ?? 0) > 0;
    return (
      <div className='space-y-4 [@media(max-height:599px)]:space-y-2.5'>
        <SheetHead
          label={ACCOUNT_WORDS.balanceLabel}
          figure={getBalanceFigure()}
          fact={facts.length === 0 ? null : facts.join(' · ')}
          warning={headWarning}
        />
        {link?.status === 'needsAttention' && (
          <ActionGroup>
            <LinkToBankRow
              linkId={account.linkId}
              onOpen={() => setIsLinking(true)}
            />
          </ActionGroup>
        )}
        {account.linkId !== null && sharing.isNotShared && (
          <NotSharedNotice
            kind='account'
            name={account.name}
            linkId={account.linkId}
            bank={bankName ?? ''}
            stoppedAt={sharing.sharing?.stoppedAt ?? null}
            isBusy={isBusy}
            onClosed={() => void handleArchive()}
          />
        )}
        {interest !== null && interestLine !== null && (
          <HelpTip
            title={ACCOUNT_WORDS.interestTitle(account.name)}
            badgeLabel={mask(
              uncounted === null
                ? ACCOUNT_WORDS.interestChip(
                    formatCents(interest.cents),
                    formatDateOrdinalUTC(interest.on),
                    interest.isActual,
                  )
                : (isBankBalance
                    ? ACCOUNT_WORDS.interestUncountedBankChip
                    : ACCOUNT_WORDS.interestUncountedChip)(
                    formatCents(uncounted.cents),
                  ),
            )}
          >
            <p>
              <MaskedText>{interestLine}</MaskedText>
            </p>
          </HelpTip>
        )}
        {hasGapWarning && isHidden && plannedWarning}
        {shortCents !== null && openAccounts.length >= 2 && (
          <AccountActCard
            title={ACCOUNT_WORDS.moveIn(formatCents(shortCents))}
            detail={
              countedOnWayCents > 0
                ? ACCOUNT_WORDS.moveInSubOnWay(formatCents(countedOnWayCents))
                : ACCOUNT_WORDS.moveInSub
            }
            action={ACCOUNT_WORDS.move}
            onAct={() => setMoveWay('in')}
          />
        )}
        {hasGapWarning && !isHidden && (
          <ActionGroup>
            <ActionRow
              isGrouped
              hasChevron
              icon={<CircleHelp />}
              label={ACCOUNT_WORDS.seeWhyShort}
              onClick={() => goTo('gap')}
            />
          </ActionGroup>
        )}
        {(!hasGapWarning || (!isHidden && need.isCovered)) &&
          shortCents === null &&
          toMove !== null && (
            <AccountActCard
              title={toMove.title}
              detail={toMove.detail}
              action={ACCOUNT_WORDS.moveIt}
              onAct={toMove.open}
            />
          )}
        {isMainOffered && <ActionGroup>{mainRow}</ActionGroup>}
        {hasContents ? (
          <div className='border-border bg-card space-y-2 rounded-2xl border p-3'>
            <Button
              type='button'
              variant='tertiary'
              className='text-foreground! flex h-auto min-h-10 w-full items-center justify-between gap-2 px-0! py-1 text-left'
              onClick={() => openContents()}
            >
              <span className='min-w-0 flex-1 text-left text-sm font-semibold'>
                {ACCOUNT_WORDS.holdsTitle}
              </span>
              <ChevronRight
                className='text-muted-foreground size-4 shrink-0'
                aria-hidden='true'
              />
            </Button>
            <SegmentedBar
              isHidden={isUnscaled}
              parts={getContentsParts(allContentsRows, isUnscaled).map(
                (entry) => entry.part,
              )}
              ariaLabel={ACCOUNT_WORDS.contentsBar}
              onSelect={() => openContents()}
            />
          </div>
        ) : (
          <ActionGroup>
            <ActionRow
              isGrouped
              hasChevron
              icon={<ListChecks />}
              label={ACCOUNT_WORDS.chooseHolds}
              subtitle={ACCOUNT_WORDS.chooseHoldsSub}
              onClick={() => openHolds('menu')}
            />
          </ActionGroup>
        )}
        {errorNotice}
        <ActionTiles tiles={tiles} />
        <ActionGroup>
          <ActionRow
            isGrouped
            hasChevron
            icon={<Ellipsis />}
            label={ACCOUNT_WORDS.more}
            subtitle={ACCOUNT_WORDS.moreSub}
            onClick={() => goTo('more')}
          />
        </ActionGroup>
        {bankLine !== null && (
          <div className='text-muted-foreground flex min-h-10 flex-wrap items-center justify-center gap-x-2 text-[13px]'>
            {canRefresh ? (
              <Button
                type='button'
                variant='tertiary'
                className='text-muted-foreground! h-auto min-h-10 gap-1 px-1! py-1 text-[13px] font-normal'
                disabled={isRefreshing}
                onClick={() => void refresh()}
              >
                {mask(bankLine)}
                <ChevronRight className='size-4 shrink-0' aria-hidden='true' />
              </Button>
            ) : (
              <span>{mask(bankLine)}</span>
            )}
            {isBankBalance &&
              !sharing.isNotShared &&
              bank?.hasInstantBalance === true && (
                <HelpTip
                  title={ACCOUNT_WORDS.autoCheckTitle}
                  badgeLabel={ACCOUNT_WORDS.autoCheckChip}
                >
                  <p>
                    {ACCOUNT_WORDS.autoCheck(
                      bankName ?? LINK_WORDS.fallbackBank,
                    )}
                  </p>
                </HelpTip>
              )}
          </div>
        )}
      </div>
    );
  };

  if (isLinking) {
    return (
      <LinkBankScreen
        startedFrom={{ target: 'account', id: account.id }}
        onClose={() => setIsLinking(false)}
      />
    );
  }

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={closeAsking}
      title={account.name}
      actions={<ValuesEyeButton />}
      viewKey={[
        view,
        ...(view === 'gap' && gapRow !== undefined ? [gapRow.id] : []),
        ...(view === 'contents' ? openedRowIds : []),
      ].join('/')}
    >
      {getBody()}
      {moveWay !== null && (
        <MoveMoneySheet
          fromAccountId={moveWay === 'out' ? account.id : null}
          toAccountId={moveWay === 'in' ? account.id : null}
          startCents={moveWay === 'in' && !isUnscaled ? shortCents : null}
          onClose={() => setMoveWay(null)}
        />
      )}
      {isShowingMoves && moveRows.length > 0 && (
        <MemoriesSheet
          title={MEMORY_WORDS.movesTitle}
          rows={moveRows}
          onClose={() => setIsShowingMoves(false)}
        />
      )}
      <CardSheets cards={allCards} open={openCard} onChange={setOpenCard} />
      {openPair !== undefined && (
        <PairSheet pair={openPair} onClose={() => setOpenPurchaseId(null)} />
      )}
      {openPurchaseId !== null && openPair === undefined && (
        <PurchaseScreen
          key={openPurchaseId}
          purchaseId={openPurchaseId}
          fallback={
            allPurchases.find((entry) => entry.id === openPurchaseId) ?? null
          }
          onOpen={setOpenPurchaseId}
          onClose={() => setOpenPurchaseId(null)}
        />
      )}
    </FormSheet>
  );
}

export default AccountSheet;
