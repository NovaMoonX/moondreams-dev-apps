import { useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  ChevronRight,
  Landmark,
  Layers,
  ListChecks,
  Pencil,
  Route,
  Signpost,
  TriangleAlert,
  Wallet,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import AppCheckbox from '@/components/AppCheckbox';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionTiles from '@/components/ActionTiles';
import MoveMoneySheet from '@apps/runway/components/MoveMoneySheet';
import ActionRow from '@/components/ActionRow';
import AmountHero from '@/components/AmountHero';
import BackHeading from '@/components/BackHeading';
import FormSheet from '@/components/FormSheet';
import HelpTip from '@/components/HelpTip';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import SearchInput from '@/components/SearchInput';
import SegmentedBar from '@/components/SegmentedBar';
import SectionDivider from '@/components/SectionDivider';
import SensitiveValue from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinal, formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import AccountContentsView, {
  WorkedSum,
} from '@apps/runway/components/AccountContentsView';
import {
  getArrivedCents,
  getBarCents,
  getContentsParts,
  hasBreakdown,
  isOffBar,
  mergeItems,
  splitPassing,
} from '@apps/runway/utils/accountContents';
import type { ContentsRow } from '@apps/runway/utils/accountContents';
import BankBadge from '@apps/runway/components/BankBadge';
import ItemBadge from '@apps/runway/components/ItemBadge';
import MemoriesSheet from '@apps/runway/components/MemoriesSheet';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { useHoldsUndo } from '@apps/runway/hooks/useHoldsUndo';
import LinkToBankRow from '@apps/runway/components/LinkToBankRow';
import { useLinkedFact } from '@apps/runway/hooks/useLinkedFact';
import { useBankSharing } from '@apps/runway/hooks/useBankSharing';
import { BankDataDebug } from '@apps/runway/components/BankDebugSheets';
import NotSharedNotice from '@apps/runway/components/NotSharedNotice';
import SheetHead from '@apps/runway/components/SheetHead';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import type {
  AccountShare,
  WaitingDoor,
  WaitingMove,
} from '@apps/runway/engine/accountShares';
import {
  ACCOUNT_WORDS,
  joinNames,
  LINK_WORDS,
  MAX_PURCHASE_CENTS,
  MEMORY_WORDS,
  MOVE_MONEY_WORDS,
  MOVE_TODO_WORDS,
  ROUTE_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import {
  getAccountBreakdown,
  getHolderById,
  getPendingCents,
  hasBankBalance,
} from '@apps/runway/engine/accounts';
import { describeBankUpdated } from '@apps/runway/utils/bankFreshness';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useAccountInterest } from '@apps/runway/hooks/useAccountInterest';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  archiveAccount,
  setAccountBalance,
  setAccountHolds,
  setMainAccount,
} from '@apps/runway/store/actions/accountActions';
import AccountRowBreakdown from '@apps/runway/components/AccountRowBreakdown';
import PairSheet from '@apps/runway/components/PairSheet';
import PurchaseScreen from '@apps/runway/screens/spend/PurchaseScreen';
import CardSheets from '@apps/runway/components/CardSheets';
import type { OpenedCard } from '@apps/runway/components/CardSheets';
import { selectAllPurchases } from '@apps/runway/store/selectors/emailSelectors';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { selectCardMoveRows } from '@apps/runway/store/selectors/cardMoveSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectAccountSharesWaiting } from '@apps/runway/store/selectors/waitingMoveSelectors';
import { selectStoppedHolding } from '@apps/runway/store/selectors/stoppedSelectors';
import { selectBankBacking } from '@apps/runway/store/selectors/balanceSelectors';
import { selectAccountGaps } from '@apps/runway/store/selectors/accountGapSelectors';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectAccountPairs,
  selectAccountHoldings,
  selectAccounts,
  selectAllCards,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectIsLedgerReady,
  selectItemLooks,
  selectItemNames,
  selectOpenHorizonItems,
  selectOpenRoutes,
  selectMainAccountId,
  selectRouteMemories,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenAccount } from '@apps/runway/types';
import {
  setBalanceAccepted,
  useIsBalanceAccepted,
} from '@apps/runway/utils/balanceAccepted';
import { selectHomeMoves } from '@apps/runway/store/selectors/moveSelectors';
import { formatApy } from '@apps/runway/utils/accountText';
import { getCardNamer } from '@apps/runway/engine/pairing';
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
  const holdings = useAppSelector((state) =>
    selectAccountHoldings(state, today),
  )[account.id];
  const itemNames = useAppSelector(selectItemNames);
  const goals = useAppSelector((state) => selectGoals(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const events = useAppSelector((state) =>
    selectOpenHorizonItems(state, today),
  );
  const stoppedEnvelopes = useAppSelector((state) =>
    selectStoppedHolding(state, today, 'envelope'),
  );
  const stoppedBills = useAppSelector((state) =>
    selectStoppedHolding(state, today, 'bill'),
  );
  const stoppedGoals = useAppSelector((state) =>
    selectStoppedHolding(state, today, 'goal'),
  );
  const isBacked = useAppSelector(selectBankBacking).isBacked;
  const shares = useAppSelector((state) =>
    selectAccountSharesWaiting(state, today),
  );
  const balances = useAppSelector(selectBalances);
  const gaps = useAppSelector((state) => selectAccountGaps(state, today));
  const assignedByItem = balances.assignedByItem;
  const mainAccountId = useAppSelector(selectMainAccountId);
  const isMain = mainAccountId === account.id;
  const looks = useAppSelector(selectItemLooks);
  const [search, setSearch] = useState('');
  const isBankBalance = useAppSelector((state) =>
    hasBankBalance(account, state.runway.accountBalances),
  );
  const [view, setView] = useState<
    'menu' | 'balance' | 'holds' | 'contents' | 'gap'
  >(startView);
  // An old figure saved untouched would read as checked today and shrink a move to nothing.
  const [startBalanceText] = useState(() =>
    startView === 'balance' && account.balanceOn !== today
      ? ''
      : centsToInputValue(account.balanceCents),
  );
  const [balanceText, setBalanceText] = useState(startBalanceText);
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    () => new Set(account.holds),
  );
  const [holdsFrom, setHoldsFrom] = useState<'menu' | 'contents' | 'gap'>(
    'menu',
  );
  const [balanceFrom, setBalanceFrom] = useState<'menu' | 'gap' | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [isShowingMoves, setIsShowingMoves] = useState(false);
  const [isMovingMoney, setIsMovingMoney] = useState(false);
  const routes = useAppSelector(selectRouteMemories);
  const moneyRoutes = useAppSelector(selectOpenRoutes);
  const { openRoutes, openDay, openView, showOnPlan } = useRunwayUrlState();
  const movesIn = useAppSelector((state) =>
    selectIsLedgerReady(state) ? selectHomeMoves(state, today) : null,
  );
  const allCards = useAppSelector(selectAllCards);
  const cardMoveRows = useAppSelector(selectCardMoveRows);
  const bankOwedByCard = useAppSelector(selectBankOwedByCard);
  const cardNameOf = getCardNamer(allCards);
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
      : (state.runway.links.find((link) => link.id === account.linkId)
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
    account.balanceOn === null
      ? null
      : isBankBalance
        ? (notSharedFact ??
          bankUpdated?.text ??
          ACCOUNT_WORDS.bankBalanceOn(formatDateOrdinalUTC(account.balanceOn)))
        : ACCOUNT_WORDS.balanceOn(formatDateOrdinalUTC(account.balanceOn)),
    isBankBalance && pendingCents > 0
      ? ACCOUNT_WORDS.pendingAmount(formatCents(pendingCents))
      : null,
    account.apyBps === null
      ? null
      : ACCOUNT_WORDS.apyFact(formatApy(account.apyBps)),
    account.isPullAccount ? ACCOUNT_WORDS.pullsFrom : null,
    isBankBalance && (bankUpdated !== null || notSharedFact !== null)
      ? null
      : linkedFact,
  ].filter((fact): fact is string => fact !== null);

  const getRouteMark = (route: (typeof routes)[number]) => {
    const card = allCards.find((entry) => entry.id === route.toCardId);
    if (card) return <BankBadge name={card.issuer} linkId={card.linkId} />;
    const other = openAccounts.find((entry) => entry.id === route.toAccountId);
    return other === undefined ? undefined : (
      <BankBadge name={other.institution} linkId={other.linkId} />
    );
  };
  const moveRows = routes
    .filter((route) => route.fromAccountId === account.id)
    .map((route) => ({
      id: route.id,
      leading: getRouteMark(route),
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
    next: 'menu' | 'contents' | 'gap' = 'menu',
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

  const toHoldRow = ({
    item,
    version,
  }: {
    item: { id: string };
    version: { payload: { name: string } };
  }) => ({
    id: item.id,
    name: version.payload.name,
    emoji: looks.get(item.id)?.emoji ?? null,
    cents: assignedByItem[item.id] ?? 0,
  });
  const allHoldGroups = [
    { heading: ACCOUNT_WORDS.goalsHeading, rows: goals.map(toHoldRow) },
    { heading: ACCOUNT_WORDS.eventsHeading, rows: events.map(toHoldRow) },
    { heading: ACCOUNT_WORDS.envelopesHeading, rows: envelopes.map(toHoldRow) },
    { heading: ACCOUNT_WORDS.billsHeading, rows: bills.map(toHoldRow) },
  ];
  const holdRowCount = allHoldGroups.reduce(
    (count, group) => count + group.rows.length,
    0,
  );
  const searchKey = search.trim().toLocaleLowerCase();
  const holdItems = allHoldGroups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) =>
        row.name.toLocaleLowerCase().includes(searchKey),
      ),
    }))
    .filter((group) => group.rows.length > 0);
  const listedIds = new Set(
    allHoldGroups.flatMap((group) => group.rows.map((row) => row.id)),
  );
  const pickedCents = allHoldGroups
    .flatMap((group) => group.rows)
    .filter((row) => picked.has(row.id))
    .reduce((sum, row) => sum + row.cents, 0);
  const pickedShortCents =
    account.balanceCents === null ? 0 : pickedCents - account.balanceCents;
  const heldElsewhere = Object.fromEntries(
    openAccounts
      .filter((other) => other.id !== account.id)
      .flatMap((other) => other.holds.map((id) => [id, other.name] as const)),
  );

  const saveHolds = () =>
    void run(
      async (uid) => {
        const written = await setAccountHolds(
          uid,
          await getRunwayEncryption(uid),
          account.id,
          [...picked].filter((id) => listedIds.has(id)),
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

  const toggle = (id: string, isOn: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (isOn) next.add(id);
      else next.delete(id);
      return next;
    });

  const openHolds = (from: 'menu' | 'contents' | 'gap') => {
    setPicked(new Set(account.holds));
    setSearch('');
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

  const viewTitle = (title: string, back: typeof view = 'menu') => (
    <BackHeading onBack={() => goTo(back)} title={title} />
  );

  const errorNotice = error && (
    <InlineNotice tone='warning'>{error}</InlineNotice>
  );

  const share = isBacked
    ? (shares.accounts.find((entry) => entry.accountId === account.id) ?? null)
    : null;
  const holdLines = (holdings?.items ?? []).filter(
    (line) => nameOf(line.id) !== '',
  );
  const breakdown = getAccountBreakdown({
    account,
    held: holdLines,
    isMain,
    openItems: allHoldGroups.flatMap((group) => group.rows),
    holderById: getHolderById(openAccounts),
    freeToSpendCents: balances.freeToSpendCents,
  });
  const toNamedRow = (
    line: { id: string; cents: number },
    kind: 'held' | 'counted',
  ): ContentsRow[] =>
    nameOf(line.id) === ''
      ? []
      : [
          {
            id: line.id,
            name: nameOf(line.id),
            emoji: looks.get(line.id)?.emoji ?? null,
            cents: line.cents,
            kind,
            detail: [
              ...stoppedEnvelopes,
              ...stoppedBills,
              ...stoppedGoals,
            ].find((row) => row.itemId === line.id)?.fact,
          },
        ];
  const cardOf = (cardId: string) => {
    const card = allCards.find((entry) => entry.id === cardId);
    return card === undefined
      ? undefined
      : { id: card.id, issuer: card.issuer, linkId: card.linkId };
  };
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
  const toWaitingRows = (
    list: readonly WaitingMove[],
    own: AccountShare,
    kind: 'waiting' | 'arriving',
  ): ContentsRow[] => {
    const keyOf = (move: WaitingMove) =>
      move.door.kind === 'card'
        ? `${move.otherAccountId}-card-${move.door.cardId}`
        : `${move.otherAccountId}${move.isSent ? '-sent' : ''}`;
    const keys = [...new Set(list.map(keyOf))];
    const cardChipOf = (cardId: string, otherName: string) =>
      keys.filter((key) => key.endsWith(`-card-${cardId}`)).length > 1
        ? ACCOUNT_WORDS.chipCardFrom(cardNameOf(cardId), otherName)
        : cardNameOf(cardId);
    return keys.map((key) => {
      const moves = list.filter((move) => keyOf(move) === key);
      const otherId = moves[0].otherAccountId;
      const names = [
        ...new Set(
          moves.flatMap((move) =>
            move.items.map((item) => item.name).filter((name) => name !== ''),
          ),
        ),
      ];
      const otherName = accountNameOf(otherId);
      const cents = moves.reduce((sum, move) => sum + move.cents, 0);
      const { door, isSent } = moves[0];
      const cardMoney =
        door.kind === 'card'
          ? shares.accounts
              .find((entry) => entry.accountId === otherId)
              ?.cardMoney.find((entry) => entry.cardId === door.cardId)
          : undefined;
      return {
        id: `${kind}-${key}`,
        name:
          kind === 'waiting'
            ? (isSent ? ACCOUNT_WORDS.sentTo : ACCOUNT_WORDS.waitingTo)(
                otherName,
              )
            : (isSent ? ACCOUNT_WORDS.sentFrom : ACCOUNT_WORDS.comingFrom)(
                otherName,
              ),
        isSent,
        why: !isSent
          ? undefined
          : kind === 'waiting'
            ? ACCOUNT_WORDS.whySentOut
            : ACCOUNT_WORDS.whySentIn,
        chip:
          door.kind === 'card'
            ? cardChipOf(door.cardId, otherName)
            : kind === 'waiting'
              ? (isSent ? ACCOUNT_WORDS.chipSentTo : ACCOUNT_WORDS.chipToMove)(
                  otherName,
                )
              : (isSent
                  ? ACCOUNT_WORDS.chipSentFrom
                  : ACCOUNT_WORDS.chipComing)(otherName),
        emoji: null,
        cents,
        kind,
        card: door.kind === 'card' ? cardOf(door.cardId) : undefined,
        detail: names.length > 0 ? joinNames(names) : null,
        route: {
          fromAccountId: kind === 'waiting' ? own.accountId : otherId,
          toAccountId: kind === 'waiting' ? otherId : own.accountId,
          codes: [...new Set(moves.flatMap((move) => move.code ?? []))],
        },
        ...(cardMoney?.cents === cents
          ? { parts: cardMoney.parts }
          : { items: mergeItems(moves.flatMap((move) => move.items)) }),
        doors: moves.map((move) => move.door),
      };
    });
  };
  const getShareRows = (own: AccountShare): ContentsRow[] => {
    const cardArrivals = own.waitingIn.filter(
      (move) => move.door.kind === 'card',
    );
    const split = splitPassing(
      own.waitingIn.filter((move) => move.door.kind !== 'card'),
      own.waitingOut,
      own.accountId,
    );
    const keptCents = new Map(
      [
        ...own.held,
        ...own.counted,
        ...own.cardMoney.map(({ cardId, cents }) => ({
          id: `card:${cardId}`,
          cents,
        })),
      ].map((line) => [line.id, line.cents]),
    );
    const arrivingByItem = split.staying
      .flatMap((move) => move.items)
      .reduce(
        (byId, item) =>
          keptCents.has(item.id)
            ? byId.set(item.id, (byId.get(item.id) ?? 0) + item.cents)
            : byId,
        new Map<string, number>(),
      );
    const absorbedCents = [...arrivingByItem.entries()].reduce(
      (sum, [id, cents]) => sum + Math.min(cents, keptCents.get(id) ?? 0),
      0,
    );
    const passingCents = Math.max(
      0,
      split.staying.reduce((sum, move) => sum + move.cents, 0) -
        absorbedCents +
        split.throughCents,
    );
    const withArriving = (row: ContentsRow, itemId = row.id): ContentsRow => {
      const barCents = getArrivedCents(
        row.cents,
        arrivingByItem.get(itemId) ?? 0,
      );
      const sources = split.staying.flatMap((move) =>
        move.items
          .filter((item) => item.id === itemId)
          .map((item) => ({
            rowId: `arriving-${move.otherAccountId}${move.isSent ? '-sent' : ''}`,
            cents: item.cents,
          })),
      );
      const comingIn = sources.reduce<{ rowId: string; cents: number }[]>(
        (list, source) => {
          const room =
            row.cents - barCents - list.reduce((sum, c) => sum + c.cents, 0);
          const cents = Math.min(source.cents, room);
          if (cents <= 0) return list;
          const same = list.find((entry) => entry.rowId === source.rowId);
          return same === undefined
            ? [...list, { rowId: source.rowId, cents }]
            : list.map((entry) =>
                entry === same
                  ? { ...entry, cents: entry.cents + cents }
                  : entry,
              );
        },
        [],
      );
      return { ...row, barCents, comingIn };
    };
    const waitingRows = toWaitingRows(split.leaving, own, 'waiting');
    const waitingBarLeft = Math.max(
      0,
      waitingRows.reduce((sum, row) => sum + row.cents, 0) - passingCents,
    );
    const waitingWithBar = waitingRows.reduce<ContentsRow[]>((rows, row) => {
      const left =
        waitingBarLeft -
        rows.reduce((sum, done) => sum + (done.barCents ?? 0), 0);
      return [...rows, { ...row, barCents: Math.min(row.cents, left) }];
    }, []);
    const passingRows = split.passing.map((entry): ContentsRow => ({
      id: `passing-${entry.fromAccountId}-${entry.toAccountId}`,
      name: ACCOUNT_WORDS.passingThrough,
      chip: ACCOUNT_WORDS.chipPassing(accountNameOf(entry.toAccountId)),
      emoji: null,
      cents: entry.cents,
      kind: 'passing',
      detail: ACCOUNT_WORDS.passingOnTo(accountNameOf(entry.toAccountId)),
      route: {
        fromAccountId: entry.fromAccountId,
        toAccountId: entry.toAccountId,
        codes: entry.codes,
      },
      barCents: 0,
      items: entry.items,
      doors: entry.doors,
    }));
    const hasSomeHere = (row: ContentsRow) =>
      row.cents === 0 || row.barCents !== 0;
    const isCarriedIn = (row: ContentsRow) =>
      own.carried.some((part) => part.itemId === row.id);
    const cardCodeOf = (cardId: string) =>
      cardMoveRows.find(
        (row) => row.cardId === cardId && row.fromAccountId === own.accountId,
      )?.code ?? null;
    const rows: ContentsRow[] = [
      ...own.held.flatMap((line) =>
        toNamedRow(line, 'held')
          .map((row) => withArriving(row))
          .filter((row) => hasSomeHere(row) || !isCarriedIn(row))
          .map((row) =>
            isCarriedIn(row) ? { ...row, why: ACCOUNT_WORDS.whyCarried } : row,
          ),
      ),
      ...own.counted.flatMap((line) =>
        toNamedRow(line, 'counted').map((row) => withArriving(row)),
      ),
      ...own.cardMoney
        .map((entry): ContentsRow => {
          const names = entry.itemIds.map(nameOf).filter((name) => name !== '');
          const movesTo = shares.cardNeeds
            .find((need) => need.cardId === entry.cardId)
            ?.transfers.find(
              (transfer) => transfer.fromAccountId === own.accountId,
            )?.toAccountId;
          const what =
            names.length > 0 ? joinNames(names) : ACCOUNT_WORDS.cardMoneyOther;
          const row: ContentsRow = {
            id: `card-${entry.cardId}`,
            name: ACCOUNT_WORDS.cardMoney(cardNameOf(entry.cardId)),
            emoji: null,
            cents: entry.cents,
            kind: 'card',
            card: cardOf(entry.cardId),
            parts: entry.parts,
            code: movesTo === undefined ? null : cardCodeOf(entry.cardId),
            detail:
              movesTo === undefined
                ? what
                : `${ACCOUNT_WORDS.waitingMovesTo(accountNameOf(movesTo))} · ${what}`,
          };
          return withArriving(row, `card:${entry.cardId}`);
        })
        .filter(hasSomeHere),
      ...waitingWithBar,
      ...(own.pendingCents > 0
        ? [
            {
              id: 'pending-charges',
              name: ACCOUNT_WORDS.pendingCharges,
              emoji: null,
              cents: own.pendingCents,
              kind: 'pending' as const,
            },
          ]
        : []),
      ...own.startedOut.map((entry) => ({
        id: `started-${entry.cardId}`,
        name: ACCOUNT_WORDS.startedOut(cardNameOf(entry.cardId)),
        emoji: null,
        cents: entry.cents,
        kind: 'started' as const,
        card: cardOf(entry.cardId),
        detail: ACCOUNT_WORDS.startedOutSub,
      })),
      ...(own.freeCents !== null && (own.freeCents >= 0 || isUnscaled)
        ? [
            {
              id: 'free-to-spend',
              name: ACCOUNT_WORDS.freeToSpendLine,
              emoji: null,
              cents: Math.max(0, own.freeCents),
              kind: 'free' as const,
            },
          ]
        : []),
      ...passingRows,
      ...[
        ...toWaitingRows(split.arriving, own, 'arriving'),
        ...toWaitingRows(cardArrivals, own, 'arriving'),
      ].map((row) => ({ ...row, barCents: 0 })),
    ];
    // Transfers through several accounts can leave a little no row covers; it is said, so the list always adds up.
    const restCents =
      own.freeCents === null || own.balanceCents === null
        ? 0
        : rows
            .filter((row) => row.kind !== 'free' && !isOffBar(row))
            .reduce(
              (left, row) => left - getBarCents(row),
              own.balanceCents - own.freeCents,
            );
    return restCents === 0
      ? rows
      : [
          ...rows,
          {
            id: 'rest',
            name: ACCOUNT_WORDS.sumOther,
            chip: ACCOUNT_WORDS.sumOther,
            detail: ACCOUNT_WORDS.whyRest,
            emoji: null,
            cents: restCents,
            kind: 'unexplained',
          },
        ];
  };
  const notExplained = breakdown.notExplainedCents;
  const contentsRows: ContentsRow[] = [
    ...holdLines.map((line) => ({ ...line, kind: 'held' as const })),
    ...breakdown.counted.map((line) => ({ ...line, kind: 'counted' as const })),
  ]
    .filter((line) => nameOf(line.id) !== '')
    .map((line) => ({
      id: line.id,
      name: nameOf(line.id),
      emoji: looks.get(line.id)?.emoji ?? null,
      cents: line.cents,
      kind: line.kind,
    }));
  const freeRow: ContentsRow[] =
    breakdown.freeToSpendCents === null
      ? []
      : [
          {
            id: 'free-to-spend',
            name: ACCOUNT_WORDS.freeToSpendLine,
            emoji: null,
            cents: breakdown.freeToSpendCents,
            kind: 'free',
          },
        ];
  const notExplainedRow: ContentsRow[] =
    notExplained !== null && (isUnscaled || notExplained > 0)
      ? [
          {
            id: 'not-explained',
            name: ACCOUNT_WORDS.notExplained,
            emoji: null,
            cents: notExplained,
            kind: 'unexplained',
          },
        ]
      : [];
  const allContentsRows =
    share !== null
      ? getShareRows(share)
      : [...contentsRows, ...freeRow, ...notExplainedRow];
  const sumOf = (kind: ContentsRow['kind']) =>
    allContentsRows
      .filter((row) => row.kind === kind)
      .reduce((total, row) => total + row.cents, 0);
  const sumSent = (kind: ContentsRow['kind']) =>
    allContentsRows
      .filter((row) => row.kind === kind && row.isSent)
      .reduce((total, row) => total + row.cents, 0);
  const toMove = allContentsRows.filter(
    (row) => row.kind === 'waiting' && !row.isSent,
  );
  const toMoveCents = toMove.reduce((total, row) => total + row.cents, 0);
  const sentCents = sumSent('arriving') || sumSent('waiting');
  const getFrontLine = () => {
    if (sumOf('passing') > 0)
      return ACCOUNT_WORDS.frontPassing(formatCents(sumOf('passing')));
    // Money that has yet to arrive can't be moved on, so what brings it is said first.
    if (toMove.some((row) => !isOffBar(row)))
      return ACCOUNT_WORDS.frontToMove(formatCents(toMoveCents));
    if (sentCents > 0) return ACCOUNT_WORDS.frontSent(formatCents(sentCents));
    if (toMoveCents > 0)
      return ACCOUNT_WORDS.frontToMove(formatCents(toMoveCents));
    return sumOf('arriving') > 0
      ? ACCOUNT_WORDS.frontComing(formatCents(sumOf('arriving')))
      : null;
  };
  const frontLine = getFrontLine();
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

  const unplacedNames = shares.unplaced.itemIds
    .map(nameOf)
    .filter((name) => name !== '');
  const unplacedNotice = share !== null &&
    mainAccountId === null &&
    shares.unplaced.cents > 0 && (
      <div className='space-y-2'>
        <InlineNotice tone='info'>
          <MaskedText>
            {ACCOUNT_WORDS.unplaced(
              formatCents(shares.unplaced.cents),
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
      afterBackLayersClose(() => void showOnPlan(section[0], { itemId }));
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
        <div className='space-y-4'>
          {viewTitle(ACCOUNT_WORDS.gapTitle)}
          <WorkedSum
            rows={allContentsRows}
            balanceCents={account.balanceCents}
            resultLabel={ACCOUNT_WORDS.gapResult}
            resultCents={-gapCents}
            getOpener={getRowOpener}
            isShort
          />
          <div className='space-y-1.5'>
            <h3 className='text-muted-foreground text-xs font-medium'>
              {ACCOUNT_WORDS.gapFixes}
            </h3>
            <ActionGroup>
              {gapMoveDay !== null && (
                <ActionRow
                  isGrouped
                  hasChevron
                  icon={<ArrowLeftRight />}
                  label={ACCOUNT_WORDS.gapMoves}
                  subtitle={ACCOUNT_WORDS.gapMovesSub}
                  onClick={() => {
                    if (onLeaveForDay) {
                      onLeaveForDay(gapMoveDay, 'gap');
                      return;
                    }
                    onClose();
                    openDay(gapMoveDay);
                  }}
                />
              )}
              {!isBankBalance && (
                <ActionRow
                  isGrouped
                  hasChevron
                  icon={<Wallet />}
                  label={ACCOUNT_WORDS.updateBalance}
                  subtitle={
                    account.balanceOn === null
                      ? ACCOUNT_WORDS.gapBalanceNone
                      : ACCOUNT_WORDS.gapBalanceFrom(
                          formatDateOrdinalUTC(account.balanceOn),
                        )
                  }
                  onClick={() => openBalance('gap')}
                />
              )}
              <ActionRow
                isGrouped
                hasChevron
                icon={<ListChecks />}
                label={ACCOUNT_WORDS.chooseHolds}
                subtitle={ACCOUNT_WORDS.gapHoldsSub}
                onClick={() => openHolds('gap')}
              />
              {openAccounts.length >= 2 && (
                <ActionRow
                  isGrouped
                  hasChevron
                  icon={<ArrowLeftRight />}
                  label={MOVE_MONEY_WORDS.title}
                  subtitle={ACCOUNT_WORDS.gapMoveSub}
                  onClick={() => setIsMovingMoney(true)}
                />
              )}
            </ActionGroup>
          </div>
          <ModalFooterActions
            note={ACCOUNT_WORDS.gapUseNote}
            rightActions={
              <Button type='button' onClick={acceptBalance}>
                {ACCOUNT_WORDS.gapUse}
              </Button>
            }
          />
        </div>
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
          onCloseRow={() =>
            closeRow(openedRowIds.at(-1), () =>
              setContentsRowIds(openedRowIds.slice(0, -1)),
            )
          }
          getItemOpener={getItemOpener}
          onBack={() => goTo('menu')}
          onChooseHolds={() => openHolds('contents')}
        />
      );
    }
    if (view === 'holds') {
      return (
        <div className='space-y-4'>
          {viewTitle(ACCOUNT_WORDS.chooseHoldsTitle, holdsFrom)}
          {holdRowCount > 0 && (
            <p className='flex items-center gap-1.5 text-sm' aria-live='polite'>
              {!isHidden && pickedShortCents > 0 ? (
                <span className='flex items-center gap-1.5 text-(--runway-warning-ink)'>
                  <TriangleAlert
                    className='h-3.5 w-3.5 shrink-0'
                    aria-hidden='true'
                  />
                  {ACCOUNT_WORDS.shortOfWhatItHolds(
                    formatCents(pickedShortCents),
                  )}
                </span>
              ) : (
                <span className='text-muted-foreground'>
                  {ACCOUNT_WORDS.chooseHoldsTotal}{' '}
                  <SensitiveValue>{formatCents(pickedCents)}</SensitiveValue>
                  {account.balanceCents !== null && (
                    <>
                      {' '}
                      {ACCOUNT_WORDS.chooseHoldsOfBalance}{' '}
                      <SensitiveValue>
                        {formatCents(account.balanceCents)}
                      </SensitiveValue>
                    </>
                  )}
                </span>
              )}
            </p>
          )}
          {holdRowCount >= RUNWAY_SEARCH_THRESHOLD && (
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={ACCOUNT_WORDS.chooseHoldsSearch}
            />
          )}
          {holdRowCount === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {ACCOUNT_WORDS.holdsNothingToPick}
            </p>
          ) : holdItems.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              {ACCOUNT_WORDS.chooseHoldsNoMatch}
            </p>
          ) : (
            <div className='max-h-[max(14rem,calc(92dvh-20rem))] space-y-3 overflow-y-auto [@media(max-height:499px)]:max-h-none'>
              {holdItems.map((group) => (
                <div key={group.heading} className='space-y-2'>
                  <SectionDivider label={group.heading} />
                  <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                    {group.rows.map((row) => (
                      <li key={row.id}>
                        <label className='flex min-h-14 items-center gap-3 px-3 py-2'>
                          <AppCheckbox
                            checked={picked.has(row.id)}
                            onCheckedChange={(next) =>
                              toggle(row.id, Boolean(next))
                            }
                          />
                          <ItemBadge
                            name={row.name}
                            emoji={row.emoji}
                            itemId={row.id}
                          />
                          <span className='block min-w-0 flex-1 text-sm'>
                            <span className='line-clamp-2 font-medium break-words'>
                              {row.name}
                            </span>
                            {heldElsewhere[row.id] && !picked.has(row.id) && (
                              <span className='text-muted-foreground line-clamp-2 break-words'>
                                {ACCOUNT_WORDS.chooseHoldsHeldElsewhere(
                                  heldElsewhere[row.id],
                                )}
                              </span>
                            )}
                          </span>
                          <span className='shrink-0 text-sm whitespace-nowrap tabular-nums'>
                            <SensitiveValue>
                              {formatCents(row.cents)}
                            </SensitiveValue>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          {errorNotice}
          <ModalFooterActions
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={() => goTo('menu')}
                disabled={isBusy}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                loading={isBusy}
                disabled={isBusy}
                onClick={saveHolds}
              >
                {ACCOUNT_WORDS.holdsSave}
              </Button>
            }
          />
        </div>
      );
    }
    return (
      <div className='space-y-4 [@media(max-height:599px)]:space-y-2.5'>
        <SheetHead
          label={ACCOUNT_WORDS.balanceLabel}
          figure={
            account.balanceCents === null
              ? ACCOUNT_WORDS.noBalance
              : formatCents(account.balanceCents)
          }
          fact={facts.length === 0 ? null : facts.join(' · ')}
          isFactFresh={isBankBalance && (bankUpdated?.isFresh ?? false)}
        />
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
        {isBankBalance &&
          !sharing.isNotShared &&
          bank?.hasInstantBalance === true && (
            <HelpTip
              title={ACCOUNT_WORDS.autoCheckTitle}
              badgeLabel={ACCOUNT_WORDS.autoCheckChip}
            >
              <p>
                {ACCOUNT_WORDS.autoCheck(bankName ?? LINK_WORDS.fallbackBank)}
              </p>
            </HelpTip>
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
        {account.holds.length === 0 &&
        (share?.waitingOut.length ?? 0) + (share?.waitingIn.length ?? 0) ===
          0 ? (
          <div className='border-border bg-muted/50 overflow-hidden rounded-2xl border'>
            <Button
              type='button'
              variant='tertiary'
              className='text-foreground! h-auto min-h-11 w-full justify-start gap-3 rounded-none py-2 text-left'
              onClick={() => openHolds('menu')}
            >
              <span className='grid w-5 shrink-0 place-items-center [&_svg]:size-4'>
                <ListChecks aria-hidden='true' />
              </span>
              <span className='min-w-0 flex-1 text-left'>
                <span className='block text-[15px] leading-5'>
                  {ACCOUNT_WORDS.chooseHolds}
                </span>
                <span className='text-muted-foreground block text-[13px] leading-4'>
                  {ACCOUNT_WORDS.chooseHoldsSub}
                </span>
              </span>
              <ChevronRight
                className='text-muted-foreground size-4 shrink-0'
                aria-hidden='true'
              />
            </Button>
          </div>
        ) : (
          <div className='border-border bg-muted/50 overflow-hidden rounded-2xl border'>
            <Button
              type='button'
              variant='tertiary'
              className='text-foreground! h-auto min-h-11 w-full justify-start gap-3 rounded-none py-2 text-left'
              onClick={() => goTo('contents')}
            >
              <span className='grid w-5 shrink-0 place-items-center [&_svg]:size-4'>
                <Layers aria-hidden='true' />
              </span>
              <span className='min-w-0 flex-1 space-y-1.5 text-left'>
                <span className='block text-[15px] leading-5'>
                  {ACCOUNT_WORDS.holdsTitle}
                </span>
                {frontLine !== null && (
                  <span className='text-muted-foreground block text-[13px] leading-4'>
                    {mask(frontLine)}
                  </span>
                )}
                {!isUnscaled && (
                  <SegmentedBar
                    isCompact
                    parts={getContentsParts(allContentsRows, false).map(
                      (entry) => entry.part,
                    )}
                    ariaLabel={ACCOUNT_WORDS.contentsBar}
                  />
                )}
              </span>
              <ChevronRight
                className='text-muted-foreground size-4 shrink-0'
                aria-hidden='true'
              />
            </Button>
          </div>
        )}
        {plannedWarning}
        {errorNotice}
        {openAccounts.length >= 2 && (
          <ActionTiles
            tiles={[
              {
                key: 'move',
                icon: <ArrowLeftRight />,
                label: MOVE_MONEY_WORDS.tile,
                onClick: () => setIsMovingMoney(true),
              },
            ]}
          />
        )}
        <ActionGroup>
          {mainAccountId === null && mainRow}
          {!isBankBalance && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Wallet />}
              label={ACCOUNT_WORDS.updateBalance}
              subtitle={ACCOUNT_WORDS.updateBalanceSub}
              onClick={() => openBalance('menu')}
            />
          )}
          <LinkToBankRow
            linkId={account.linkId}
            isNotShared={sharing.isNotShared}
            onOpen={() => setIsLinking(true)}
          />
          <ActionRow
            isGrouped
            hasChevron
            icon={<Pencil />}
            label={ACCOUNT_WORDS.change}
            subtitle={ACCOUNT_WORDS.changeSub}
            onClick={onChange}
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
          {mainAccountId !== null && mainRow}
          <ActionRow
            isGrouped
            icon={<Archive />}
            label={ACCOUNT_WORDS.archive}
            isDisabled={isBusy}
            onClick={() => void handleArchive()}
          />
        </ActionGroup>
        <BankDataDebug
          targetId={account.id}
          name={account.name}
          linkId={account.linkId}
        />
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
      {isMovingMoney && (
        <MoveMoneySheet
          fromAccountId={account.id}
          onClose={() => setIsMovingMoney(false)}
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
