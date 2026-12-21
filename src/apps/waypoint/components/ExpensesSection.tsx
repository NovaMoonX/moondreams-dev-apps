import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

import { Button, Clickable } from '@moondreamsdev/dreamer-ui/components';
import AppSelect from '@/components/AppSelect';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  ChevronRight,
  HandCoins,
  ListFilter,
  Lock,
  Receipt,
  Users,
} from 'lucide-react';

import Drawer from '@/components/Drawer';
import { useSheetHistory } from '@/hooks/useBackHistory';
import AppToggle from '@/components/AppToggle';
import HelpTip from '@/components/HelpTip';
import LockedButton from '@/components/LockedButton';
import LazyMount from '@/components/LazyMount';
import SearchInput from '@/components/SearchInput';
import DebugDetails from '@/components/DebugDetails';
import DetailSheet from '@/components/DetailSheet';
import SegmentedControl from '@/components/SegmentedControl';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { MultiPillGroup, PillGroup } from '@/components/PillGroup';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  canChangeExpense,
  isTripMember,
} from '@apps/waypoint/utils/roleGuards';
import {
  getBucketLabel,
  getDayCount,
  getDayLabel,
  getIndexBucket,
  groupByIndexBucket,
} from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  DAY_TOTAL_EMPTY_LINES,
  DAY_TOTAL_KIND_OPTIONS,
  EXPENSE_SORT_OPTIONS,
  LIST_SEARCH_THRESHOLD,
  EXPENSE_TOTALS_VIEW_HINTS,
  EXPENSE_TOTALS_VIEW_OPTIONS,
} from '@apps/waypoint/constants';
import type {
  ExpenseSubmitValues,
  PersonalExpenseSubmitValues,
} from '@apps/waypoint/components/ExpenseFlow';
import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import EarlyPaymentModal from '@apps/waypoint/components/EarlyPaymentModal';
import DuesSummary from '@apps/waypoint/components/DuesSummary';
import PaidBackSheet from '@apps/waypoint/components/PaidBackSheet';
import RemindButton from '@apps/waypoint/components/RemindButton';
import CloseOutCard from '@apps/waypoint/components/CloseOutCard';
import SettleClosedSubview from '@apps/waypoint/components/SettleClosedSubview';
import { usePayerMembers } from '@apps/waypoint/hooks/usePayerMembers';
import { sortIntoBatches } from '@apps/waypoint/utils/closeOutBatches';
import {
  describeReversal,
  getRepaidStatus,
} from '@apps/waypoint/utils/repaidStatus';
import ExpenseDetails from '@apps/waypoint/components/ExpenseDetails';
import ExpenseFlow from '@apps/waypoint/components/ExpenseFlow';
import ReceiptSplitScreen, {
  type ReceiptSplitPrefill,
} from '@apps/waypoint/components/ReceiptSplitScreen';
import ExpenseSplitModal, {
  type ExpenseSplitSubmitValues,
} from '@apps/waypoint/components/ExpenseSplitModal';
import MarkPaidSheet, {
  type MarkExpensePaidValues,
} from '@apps/waypoint/components/MarkPaidSheet';
import {
  createExpense,
  createPersonalExpense,
  markPersonalExpensePaid,
  markPersonalExpenseUnpaid,
  deleteExpense,
  deletePersonalExpense,
  markExpensePaid,
  markExpenseUnpaid,
  putExpenseBack,
  putPersonalExpenseBack,
  removeEarlyPayment,
  setEarlyPayment,
  setEarlyPaymentReturned,
  toggleExpenseRepaid,
  updateExpense,
  updateExpenseSplit,
  updatePersonalExpense,
} from '@apps/waypoint/store/actions/expenseActions';
import {
  computeExpenseTotals,
  computePersonalTotals,
  selectExpenseCloseDays,
  selectPersonalExpenses,
  selectTripExpenses,
  type TripExpenseTotals,
} from '@apps/waypoint/store/selectors';
import type {
  DayTotalKind,
  ExpenseSortBy,
  ExpenseStatus,
  ExpenseTotalsView,
  PersonalExpense,
  TripExpense,
  TripSpace,
} from '@apps/waypoint/types';
import {
  getCloseInstant,
  getExpenseCloseDay,
  getExpenseState,
  getNextCloseInstant,
  isExpenseCounted,
} from '@apps/waypoint/utils/expenseCloseOut';
import {
  getExpenseCategoryKey,
  getExpenseCategoryKeyMark,
  getExpenseCategoryKeyLabel,
  getExpenseCategoryKeys,
} from '@apps/waypoint/utils/expenseCategories';
import {
  computeEvenSplit,
  computeMemberTotals,
  getMemberShareRange,
  computePairSettlements,
  isPairSettled,
  getActiveSplitAmounts,
  getEarlyPaymentLimit,
  getEarlyPayments,
  getExpenseTotalAmount,
  getPerPersonMultiplier,
  getResolvedExpenseAmount,
  getSplitMemberIds,
  scaleAmount,
  type MoneyRange,
} from '@apps/waypoint/utils/splitCalculators';
import {
  formatPersonalRange,
  readPersonalAmount,
} from '@apps/waypoint/utils/personalAmount';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';

interface ExpensesSectionProps {
  trip: TripSpace;
  currentUserId: string;
}

function isCustomSplit(expense: TripExpense, memberIds: string[]): boolean {
  return (
    !['EVERYONE_CURRENT', 'EVERYONE_INCLUDING_FUTURE'].includes(
      expense.targetType,
    ) || getActiveSplitAmounts(expense, memberIds) !== null
  );
}

function getSortAmount(expense: TripExpense, memberIds: string[]): number {
  const multiplier = getPerPersonMultiplier(
    expense,
    getSplitMemberIds(expense, memberIds),
  );
  const amount = scaleAmount(
    getResolvedExpenseAmount(expense) ??
      expense.amountMax ??
      expense.amountMin ??
      0,
    multiplier,
  );
  return amount;
}

function getDisplayRange(expense: TripExpense): { min: number; max: number } {
  if (expense.status === 'PAID' && expense.paidAmount !== null) {
    return { min: expense.paidAmount, max: expense.paidAmount };
  }

  const range = {
    min: expense.amount ?? expense.amountMin ?? 0,
    max: expense.amount ?? expense.amountMax ?? expense.amountMin ?? 0,
  };
  return range;
}

function getSplitTargetLabel(
  expense: TripExpense,
  memberLabel: (uid: string) => string,
): string {
  switch (expense.targetType) {
    case 'EVERYONE_CURRENT':
    case 'EVERYONE_INCLUDING_FUTURE':
      return 'Everyone';
    case 'JUST_ME':
      return expense.payerUid
        ? `Just ${memberLabel(expense.payerUid)}`
        : 'Just the payer';
    case 'SPECIFIC_MEMBERS':
      return expense.targetMemberIds.map(memberLabel).join(', ');
  }
}

function describeSplit(
  expense: TripExpense,
  memberIds: string[],
  memberLabel: (uid: string) => string,
): string {
  const targetLabel = getSplitTargetLabel(expense, memberLabel);
  const splitMemberCount = getSplitMemberIds(expense, memberIds).length;
  if (splitMemberCount <= 1) {
    return `Split · ${targetLabel}`;
  }

  return getActiveSplitAmounts(expense, memberIds) !== null
    ? `Split · ${targetLabel} (custom)`
    : `Split · ${targetLabel} (even)`;
}

const PERSONAL_PREVIEW_COUNT = 3;
const CLOSED_FOLD_HELP =
  'These were expected on days that have passed. Enter what they cost, or put one back if it’s still coming.';
const END_FOLD_KEY = 'end';
const PERSONAL_FOLD_KEY = 'personal';
const PERSONAL_SHEET_FOLD_KEY = 'personal-sheet';
const MAX_TIMER_MS = 2_147_483_647;
const NO_LEFT_IDS: string[] = [];

const parseLeftIds = (stored: unknown): string[] | null =>
  Array.isArray(stored) && stored.every((id) => typeof id === 'string')
    ? (stored as string[])
    : null;
const EAGER_DAYS = 3;
const ESTIMATED_ROW_HEIGHT = 72;

const parseDayTotalKind = (stored: unknown): DayTotalKind | null =>
  DAY_TOTAL_KIND_OPTIONS.find((option) => option.value === stored)?.value ??
  null;

const currencyFormatters = new Map<string, Intl.NumberFormat>();

// A long range wraps before its en dash, never after it, so a second line reads as the upper end, not another figure.
function formatTotal(min: number, max: number, currency: string) {
  const formatter =
    currencyFormatters.get(currency) ??
    new Intl.NumberFormat(undefined, { style: 'currency', currency });
  currencyFormatters.set(currency, formatter);
  const minimum = formatter.format(min);
  return min === max
    ? minimum
    : `${minimum}\u200B\u2013\u2060${formatter.format(max)}`;
}

interface SplitShare {
  uid: string;
  amountLabel: string;
  isPaid: boolean;
  markedByUid: string | null;
  paidAt: number | null;
}

interface SplitBreakdown {
  /** Set only for an even split — one shared "$X per person" line instead of naming everyone. */
  perPersonLabel: string | null;
  /** Every debtor (payer excluded — they don't owe themselves). */
  shares: SplitShare[];
  /** The payer's own part of a custom split, shown last so the list adds up to the total. */
  payerShare: SplitShare | null;
}

function getSplitBreakdown(
  expense: TripExpense,
  memberIds: string[],
): SplitBreakdown | null {
  const splitMemberIds = getSplitMemberIds(expense, memberIds);
  const total = getExpenseTotalAmount(expense, memberIds);
  if (
    expense.status !== 'PAID' ||
    splitMemberIds.length <= 1 ||
    total === null
  ) {
    return null;
  }

  const customAmounts = getActiveSplitAmounts(expense, memberIds);
  const amounts = customAmounts ?? computeEvenSplit(splitMemberIds, total);
  // A null payer means everyone already paid their own share directly — no one owes
  // anyone, so there's nothing to mark repaid.
  const shares =
    expense.payerUid === null
      ? []
      : splitMemberIds
          .filter((uid) => uid !== expense.payerUid)
          .map((uid) => ({
            uid,
            amountLabel: formatTotal(
              amounts[uid] ?? 0,
              amounts[uid] ?? 0,
              expense.currency,
            ),
            isPaid: getRepaidStatus(expense, uid).isPaid,
            markedByUid: getRepaidStatus(expense, uid).markedByUid,
            paidAt: getRepaidStatus(expense, uid).paidAt,
          }));

  const perPersonLabel =
    customAmounts === null
      ? `${formatTotal(amounts[splitMemberIds[0]] ?? 0, amounts[splitMemberIds[0]] ?? 0, expense.currency)} per person`
      : null;

  const payerAmount =
    expense.payerUid === null ? undefined : amounts[expense.payerUid];
  const payerShare =
    customAmounts !== null &&
    expense.payerUid !== null &&
    payerAmount !== undefined
      ? {
          uid: expense.payerUid,
          amountLabel: formatTotal(payerAmount, payerAmount, expense.currency),
          isPaid: true,
          markedByUid: null,
          paidAt: null,
        }
      : null;

  return { perPersonLabel, shares, payerShare };
}

interface ExpenseCluster {
  groupLabel: string | null;
  items: TripExpense[];
}

function clusterByGroup(items: TripExpense[]): ExpenseCluster[] {
  return Array.from(
    items
      .reduce((clusters, item) => {
        const key = item.groupLabel ?? `__single-${item.id}`;
        const existing = clusters.get(key);
        clusters.set(key, {
          groupLabel: item.groupLabel,
          items: [...(existing?.items ?? []), item],
        });
        return clusters;
      }, new Map<string, ExpenseCluster>())
      .values(),
  );
}

function ExpensesSection({ trip, currentUserId }: ExpensesSectionProps) {
  const dispatch = useAppDispatch();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const expenses = useAppSelector(selectTripExpenses);
  const closeDays = useAppSelector(selectExpenseCloseDays);
  const personalExpenses = useAppSelector(selectPersonalExpenses);
  const [sortBy, setSortBy] = useState<ExpenseSortBy>('day');
  const [dayTotalKind, setDayTotalKind] = useLocalStorageState<DayTotalKind>(
    'waypoint:dayTotalKind',
    'total',
    parseDayTotalKind,
  );
  const [totalsView, setTotalsView] = useState<ExpenseTotalsView>('per-person');
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const { dialogId, onDialogClose } = useSheetHistory(isFilterDrawerOpen, () =>
    setIsFilterDrawerOpen(false),
  );
  const [dayFilter, setDayFilter] = useState<string[]>([]);
  const [payerFilter, setPayerFilter] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<ExpenseStatus[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  const [rangedOnly, setRangedOnly] = useState(false);
  const [splitOnly, setSplitOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [receiptPrefill, setReceiptPrefill] =
    useState<ReceiptSplitPrefill | null>(null);
  const [isSplittingReceipt, setIsSplittingReceipt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ id: string } | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const payingExpense = paying
    ? (expenses.find((expense) => expense.id === paying.id) ?? null)
    : null;
  const [editingExpense, setEditingExpense] = useState<TripExpense | null>(
    null,
  );
  const [splittingExpense, setSplittingExpense] = useState<TripExpense | null>(
    null,
  );
  const [earlyExpense, setEarlyExpense] = useState<TripExpense | null>(null);
  const [personalDetailsId, setPersonalDetailsId] = useState<string | null>(
    null,
  );
  const [editingPersonalId, setEditingPersonalId] = useState<string | null>(
    null,
  );
  const [detailsReturnId, setDetailsReturnId] = useState<string | null>(null);
  const [newExpenseAudience, setNewExpenseAudience] = useState<
    'EVERYONE' | 'ME'
  >('EVERYONE');
  const [isPersonalSubmitting, setIsPersonalSubmitting] = useState(false);
  const [showAllPersonal, setShowAllPersonal] = useState(false);
  const [isPersonalListOpen, setIsPersonalListOpen] = useState(false);
  const [personalQuery, setPersonalQuery] = useState('');
  const [isDuesOpen, setIsDuesOpen] = useState(true);
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const [detailExpenseId, setDetailExpenseId] = useState<string | null>(null);
  const [paidBackExpenseId, setPaidBackExpenseId] = useState<string | null>(
    null,
  );
  const [paidBackReturnId, setPaidBackReturnId] = useState<string | null>(null);
  const isSmallScreen = useMediaQuery().isBelow('sm');
  const [isSplitSubmitting, setIsSplitSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [isSettleOpen, setIsSettleOpen] = useState(false);
  const [closeOutLeftIds, setCloseOutLeftIds] = useLocalStorageState<string[]>(
    `waypoint:${currentUserId}:closeOutLeft:${trip.id}`,
    NO_LEFT_IDS,
    parseLeftIds,
  );
  const [openFolds, setOpenFolds] = useState<ReadonlySet<string>>(new Set());
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const currency = 'USD';
  const memberIds = useMemo(() => Object.keys(trip.members), [trip.members]);
  const memberInfo = useUserInfo(memberIds);
  const canAddExpenses = ['ADMIN', 'EDITOR'].includes(
    trip.members[currentUserId]?.role ?? '',
  );
  const memberLabel = (uid: string) =>
    memberInfo?.map[uid]?.displayName || 'Trip member';
  const existingGroupLabels = useMemo(
    () =>
      Array.from(
        new Set(
          expenses
            .map((expense) => expense.groupLabel)
            .filter((label): label is string => label !== null),
        ),
      ).sort(),
    [expenses],
  );
  const categoryKeys = useMemo(
    () => getExpenseCategoryKeys(expenses),
    [expenses],
  );
  const personalCategoryKeys = useMemo(
    () => getExpenseCategoryKeys([...expenses, ...personalExpenses]),
    [expenses, personalExpenses],
  );
  const sortedPersonalExpenses = useMemo(
    () =>
      [...personalExpenses].sort(
        (a, b) =>
          (a.dayIndex ?? Infinity) - (b.dayIndex ?? Infinity) ||
          a.createdAt - b.createdAt,
      ),
    [personalExpenses],
  );
  const showPersonalSearch = personalExpenses.length >= LIST_SEARCH_THRESHOLD;
  const personalMatches =
    showPersonalSearch && personalQuery.trim() !== ''
      ? sortedPersonalExpenses.filter((expense) =>
          expense.title
            .toLowerCase()
            .includes(personalQuery.trim().toLowerCase()),
        )
      : null;
  const isPersonalClosed = (expense: PersonalExpense) =>
    !isExpenseCounted(
      getExpenseState(expense, { trip, linkedDayIndex: null }, now),
    );
  const personalDetailsExpense =
    personalExpenses.find((expense) => expense.id === personalDetailsId) ??
    null;
  const editingPersonal =
    personalExpenses.find((expense) => expense.id === editingPersonalId) ??
    null;
  const personalPool = personalMatches ?? sortedPersonalExpenses;
  const personalOpenPool = personalPool.filter(
    (expense) => !isPersonalClosed(expense),
  );
  const personalClosedPool = personalPool.filter(isPersonalClosed);
  const visiblePersonalExpenses =
    personalMatches !== null || showAllPersonal
      ? personalOpenPool
      : personalOpenPool.slice(0, PERSONAL_PREVIEW_COUNT);
  const getLinkedClose = (expense: TripExpense) =>
    closeDays.get(expense.id) ?? null;
  const getCloseInstantOf = (
    dayIndex: number | null,
    linkedDayIndex: number | null,
  ) => {
    const closeDay = getExpenseCloseDay({ dayIndex }, linkedDayIndex, trip);
    return closeDay === null ? null : getCloseInstant(closeDay, trip);
  };
  const nextCloseInstant = getNextCloseInstant(
    [
      ...expenses.map((expense) => ({
        expense,
        linkedDayIndex: getLinkedClose(expense),
      })),
      ...personalExpenses.map((expense) => ({ expense, linkedDayIndex: null })),
    ],
    trip,
    now,
  );
  useEffect(() => {
    if (nextCloseInstant === null) {
      return undefined;
    }
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(Math.max(nextCloseInstant - Date.now(), 0) + 50, MAX_TIMER_MS),
    );
    return () => window.clearTimeout(timer);
  }, [nextCloseInstant, now]);
  const closedExpenseIds = useMemo(
    () =>
      new Set(
        expenses
          .filter(
            (expense) =>
              !isExpenseCounted(
                getExpenseState(
                  expense,
                  { trip, linkedDayIndex: closeDays.get(expense.id) ?? null },
                  now,
                ),
              ),
          )
          .map((expense) => expense.id),
      ),
    [expenses, closeDays, trip, now],
  );
  const countedExpenses = useMemo(
    () => expenses.filter((expense) => !closedExpenseIds.has(expense.id)),
    [expenses, closedExpenseIds],
  );
  const countedPersonal = personalExpenses.filter(
    (expense) => !isPersonalClosed(expense),
  );
  const personalTotals = computePersonalTotals(countedPersonal);
  const toggleFold = (key: string) =>
    setOpenFolds((current) =>
      current.has(key)
        ? new Set([...current].filter((item) => item !== key))
        : new Set([...current, key]),
    );
  const filteredExpenses = expenses.filter((expense) => {
    const matchesDay =
      dayFilter.length === 0 ||
      (expense.dayIndex === null
        ? dayFilter.includes('other')
        : dayFilter.includes(String(expense.dayIndex)));
    const matchesPayer =
      payerFilter.length === 0 ||
      (expense.payerUid !== null && payerFilter.includes(expense.payerUid));
    const matchesStatus =
      statusFilter.length === 0 || statusFilter.includes(expense.status);
    const matchesCategory =
      categoryFilter.length === 0 ||
      categoryFilter.includes(getExpenseCategoryKey(expense));
    const matchesRanged = !rangedOnly || expense.amount === null;
    const matchesSplit = !splitOnly || isCustomSplit(expense, memberIds);
    const matchesSearch =
      searchQuery.trim() === '' ||
      expense.title.toLowerCase().includes(searchQuery.trim().toLowerCase());
    return (
      matchesDay &&
      matchesPayer &&
      matchesStatus &&
      matchesCategory &&
      matchesRanged &&
      matchesSplit &&
      matchesSearch
    );
  });
  const activeFilterCount =
    dayFilter.length +
    payerFilter.length +
    statusFilter.length +
    categoryFilter.length +
    Number(rangedOnly) +
    Number(splitOnly);
  const clearFilters = () => {
    setDayFilter([]);
    setPayerFilter([]);
    setStatusFilter([]);
    setCategoryFilter([]);
    setRangedOnly(false);
    setSplitOnly(false);
  };
  const toTotalsView = (
    total: TripExpenseTotals['total'],
  ): TripExpenseTotals['total'] => {
    if (totalsView === 'group') {
      return total;
    }

    const headcount = Math.max(1, memberIds.length);
    const perPerson = {
      min: scaleAmount(total.min, 1 / headcount),
      max: scaleAmount(total.max, 1 / headcount),
    };
    return perPerson;
  };
  const totals = useMemo(
    () => computeExpenseTotals(countedExpenses, memberIds),
    [countedExpenses, memberIds],
  );
  const myTotals = useMemo(
    () => ({
      ...computeMemberTotals(countedExpenses, memberIds, currentUserId),
      sentEarly: computeMemberTotals(expenses, memberIds, currentUserId)
        .sentEarly,
    }),
    [countedExpenses, expenses, memberIds, currentUserId],
  );
  const countedFiltered = filteredExpenses.filter(
    (expense) => !closedExpenseIds.has(expense.id),
  );
  const filteredTotal =
    totalsView === 'me'
      ? computeMemberTotals(countedFiltered, memberIds, currentUserId).myTotal
      : toTotalsView(computeExpenseTotals(countedFiltered, memberIds).total);
  const totalCards: {
    label: string;
    total: TripExpenseTotals['total'];
    personal: MoneyRange;
  }[] =
    totalsView === 'me'
      ? [
          {
            label: 'Paid by me',
            total: myTotals.paidByMe,
            personal: personalTotals.paid,
          },
          {
            label: 'Expected for me',
            total: myTotals.expectedForMe,
            personal: personalTotals.expected,
          },
          {
            label: 'My total',
            total: myTotals.myTotal,
            personal: personalTotals.total,
          },
        ]
      : [
          {
            label: 'Paid',
            total: toTotalsView(totals.paid),
            personal: personalTotals.paid,
          },
          {
            label: 'Expected',
            total: toTotalsView(totals.expected),
            personal: personalTotals.expected,
          },
          {
            label: 'Total',
            total: toTotalsView(totals.total),
            personal: personalTotals.total,
          },
        ];
  const pairSettlements = useMemo(
    () => computePairSettlements(expenses, memberIds),
    [expenses, memberIds],
  );
  const myOpenPairs = pairSettlements.filter(
    (settlement) =>
      [settlement.personA, settlement.personB].includes(currentUserId) &&
      !isPairSettled(settlement),
  ).length;

  const isEndFolded = (expense: TripExpense) =>
    closedExpenseIds.has(expense.id) &&
    (sortBy !== 'day' || expense.dayIndex === null);
  const endClosedExpenses = filteredExpenses.filter(isEndFolded);
  const listedExpenses = filteredExpenses.filter(
    (expense) => !isEndFolded(expense),
  );
  const sortedExpenses =
    sortBy === 'day'
      ? listedExpenses
      : [...listedExpenses].sort((a, b) =>
          sortBy === 'amount-desc'
            ? getSortAmount(b, memberIds) - getSortAmount(a, memberIds)
            : getSortAmount(a, memberIds) - getSortAmount(b, memberIds),
        );

  const dayGroups =
    sortBy === 'day'
      ? groupByIndexBucket(
          sortedExpenses,
          (expense) => expense.dayIndex,
          dayCount,
        )
      : null;

  const formatDayTotal = (allItems: TripExpense[]) => {
    const items = allItems.filter(
      (expense) => !closedExpenseIds.has(expense.id),
    );
    const mine = {
      paid: 'paidByMe',
      expected: 'expectedForMe',
      total: 'myTotal',
    } as const;
    const dayTotal =
      totalsView === 'me'
        ? computeMemberTotals(items, memberIds, currentUserId)[
            mine[dayTotalKind]
          ]
        : toTotalsView(computeExpenseTotals(items, memberIds)[dayTotalKind]);
    const basis = { me: ' yours', 'per-person': ' per person', group: '' }[
      totalsView
    ];
    return `${formatTotal(dayTotal.min, dayTotal.max, currency)}${basis}`;
  };

  const isInDayTotal = (expense: TripExpense) => {
    if (closedExpenseIds.has(expense.id)) return false;
    if (dayTotalKind === 'total') return true;
    if (totalsView !== 'me')
      return (expense.status === 'PAID') === (dayTotalKind === 'paid');
    if (dayTotalKind === 'paid')
      return expense.status === 'PAID' && expense.payerUid === currentUserId;
    return (
      expense.status === 'EXPECTED' &&
      getMemberShareRange(expense, memberIds, currentUserId) !== null
    );
  };

  const getDayRows = (items: TripExpense[]) => items.filter(isInDayTotal);

  const handleSubmit = async (values: ExpenseSubmitValues) => {
    setIsSubmitting(true);
    try {
      if (editingExpense) {
        await dispatch(
          updateExpense({
            expense: editingExpense,
            title: values.title,
            amount: values.amount,
            amountMin: values.amountMin,
            amountMax: values.amountMax,
            dayIndex: values.dayIndex,
            category: values.category,
            customCategoryLabel: values.customCategoryLabel,
            note: values.note,
            groupLabel: values.groupLabel,
            isPerPerson: values.isPerPerson,
            linkedTo: values.linkedTo,
          }),
        ).unwrap();
      } else {
        await dispatch(
          createExpense({
            uid: currentUserId,
            tripId: trip.id,
            memberIds: Object.keys(trip.members),
            ...values,
            split: values.split ?? {
              targetType: 'EVERYONE_CURRENT',
              targetMemberIds: [],
            },
          }),
        ).unwrap();
      }
      setEditingExpense(null);
      setIsModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePersonalSubmit = async (values: PersonalExpenseSubmitValues) => {
    if (!editingPersonal) {
      return;
    }
    setIsPersonalSubmitting(true);
    try {
      await dispatch(
        updatePersonalExpense({
          uid: currentUserId,
          expenseId: editingPersonal.id,
          previousDayIndex: editingPersonal.dayIndex,
          ...values,
          status: editingPersonal.status,
        }),
      ).unwrap();
      setEditingPersonalId(null);
      setPersonalDetailsId(detailsReturnId);
      setDetailsReturnId(null);
    } finally {
      setIsPersonalSubmitting(false);
    }
  };

  const handleMarkPersonalPaid = async (
    expense: PersonalExpense,
    amount?: number,
  ) => {
    await dispatch(
      markPersonalExpensePaid({
        uid: currentUserId,
        expenseId: expense.id,
        amount,
      }),
    ).unwrap();
    setPersonalDetailsId(null);
    addToast({
      title: 'Marked as paid',
      description: expense.title,
      type: 'success',
    });
  };

  const handleMarkPersonalUnpaid = async (expense: PersonalExpense) => {
    const confirmed = await confirm({
      title: 'Mark as unpaid',
      message: `Mark "${expense.title}" as not paid yet? It goes back to expected, and the amount stays as you last entered it.`,
    });
    if (!confirmed) {
      return;
    }
    await dispatch(
      markPersonalExpenseUnpaid({
        uid: currentUserId,
        expenseId: expense.id,
        closeInstant: getCloseInstantOf(expense.dayIndex, null),
      }),
    ).unwrap();
    setPersonalDetailsId(null);
    addToast({
      title: 'Marked as unpaid',
      description: expense.title,
      type: 'success',
    });
  };

  const handlePersonalCreate = async (values: PersonalExpenseSubmitValues) => {
    setIsSubmitting(true);
    try {
      await dispatch(
        createPersonalExpense({
          uid: currentUserId,
          tripId: trip.id,
          ...values,
        }),
      ).unwrap();
      setIsModalOpen(false);
      addToast({
        title: 'Added to just for me',
        description: values.title,
        type: 'success',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePersonalDelete = async (expense: PersonalExpense) => {
    setIsPersonalSubmitting(true);
    try {
      await dispatch(
        deletePersonalExpense({ uid: currentUserId, expenseId: expense.id }),
      ).unwrap();
      setEditingPersonalId(null);
      setDetailsReturnId(null);
      setPersonalDetailsId(null);
      addToast({
        title: 'Expense deleted',
        description: expense.title,
        type: 'success',
      });
    } finally {
      setIsPersonalSubmitting(false);
    }
  };

  const handleDelete = async (expense: TripExpense) => {
    setIsSubmitting(true);
    setError(null);
    try {
      await dispatch(deleteExpense(expense)).unwrap();
      setEditingExpense(null);
      setIsModalOpen(false);
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Unable to delete this expense.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkPaid = async (
    expense: TripExpense,
    values: MarkExpensePaidValues,
  ) => {
    setMarkingPaidId(expense.id);
    setPayError(null);
    try {
      await dispatch(markExpensePaid({ expense, ...values })).unwrap();
      setPaying(null);
    } catch (markError) {
      setPayError(
        getErrorMessage(markError, 'Unable to mark this expense as paid.'),
      );
    } finally {
      setMarkingPaidId(null);
    }
  };

  const handleMarkUnpaid = async (expense: TripExpense) => {
    const confirmed = await confirm({
      title: 'Mark as unpaid',
      message: `Mark "${expense.title}" as not paid yet? It goes back to expected and leaves the dues until it is paid again. Repayments marked on it are cleared, and the amount stays as entered.`,
    });
    if (!confirmed) {
      return;
    }
    setError(null);
    try {
      await dispatch(
        markExpenseUnpaid({
          expense,
          actorUid: currentUserId,
          closeInstant: getCloseInstantOf(
            expense.dayIndex,
            getLinkedClose(expense),
          ),
        }),
      ).unwrap();
    } catch (markError) {
      setError(
        getErrorMessage(markError, 'Unable to mark this expense as unpaid.'),
      );
    }
  };

  const showPutBackToast = (title: string, undo: () => Promise<unknown>) =>
    addToast({
      title: 'Put back as expected',
      description: title,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: 'Undo',
        onClick: () =>
          void undo().catch((undoError) =>
            addToast({
              title: 'Unable to undo that',
              description: getErrorMessage(undoError, 'Please try again.'),
              type: 'error',
            }),
          ),
      },
    });

  const handlePutBack = async (expense: TripExpense) => {
    setError(null);
    try {
      const { previous, written } = await dispatch(
        putExpenseBack({ expense }),
      ).unwrap();
      showPutBackToast(expense.title, () =>
        dispatch(
          putExpenseBack({
            expense,
            reopenedAt: previous,
            expectedReopenedAt: written,
          }),
        ).unwrap(),
      );
    } catch (putBackError) {
      setError(getErrorMessage(putBackError, 'Unable to put this back.'));
    }
  };

  const handlePutPersonalBack = async (expense: PersonalExpense) => {
    setError(null);
    const { previous, written } = await dispatch(
      putPersonalExpenseBack({ uid: currentUserId, expenseId: expense.id }),
    ).unwrap();
    setPersonalDetailsId(null);
    showPutBackToast(expense.title, () =>
      dispatch(
        putPersonalExpenseBack({
          uid: currentUserId,
          expenseId: expense.id,
          reopenedAt: previous,
          expectedReopenedAt: written,
        }),
      ).unwrap(),
    );
  };

  const handlePutPersonalBackFromCard = async (expense: PersonalExpense) => {
    try {
      await handlePutPersonalBack(expense);
    } catch (putBackError) {
      setError(getErrorMessage(putBackError, 'Unable to put this back.'));
    }
  };

  const renderPersonalList = (
    items: PersonalExpense[],
    onOpen: (expense: PersonalExpense) => void,
  ) => (
    <ul className='divide-border divide-y'>
      {items.map((expense) => (
        <li key={expense.id}>
          <Clickable
            className='w-full'
            onButtonClick={() => onOpen(expense)}
            buttonProps={{ 'aria-label': `Open ${expense.title}` }}
          >
            <div className='flex w-full items-center gap-3 py-3 text-left'>
              <span
                className='bg-secondary flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base'
                aria-hidden='true'
              >
                <WaypointMark
                  mark={getExpenseCategoryKeyMark(
                    getExpenseCategoryKey(expense),
                  )}
                />
              </span>
              <span className='min-w-0 flex-1'>
                <span
                  className={join(
                    'block truncate font-medium',
                    isPersonalClosed(expense) && 'text-muted-foreground',
                  )}
                >
                  {expense.title}
                </span>
                <span className='text-muted-foreground line-clamp-2 block text-sm'>
                  {getExpenseCategoryKeyLabel(getExpenseCategoryKey(expense))} ·{' '}
                  {expense.status === 'PAID'
                    ? 'Paid'
                    : isPersonalClosed(expense)
                      ? 'Closed'
                      : 'Still to pay'}
                  {expense.dayIndex !== null &&
                    ` · ${getDayLabel(trip.startDate, expense.dayIndex, dayCount)}`}
                </span>
              </span>
              <span className='shrink-0 font-semibold whitespace-nowrap'>
                {formatPersonalRange(readPersonalAmount(expense), currency)}
              </span>
              <ChevronRight
                className='text-muted-foreground h-4 w-4 shrink-0'
                aria-hidden='true'
              />
            </div>
          </Clickable>
        </li>
      ))}
    </ul>
  );

  const handleSplitSubmit = async (values: ExpenseSplitSubmitValues) => {
    if (!splittingExpense) {
      return;
    }
    setIsSplitSubmitting(true);
    try {
      await dispatch(
        updateExpenseSplit({ expense: splittingExpense, ...values }),
      ).unwrap();
      setSplittingExpense(null);
    } finally {
      setIsSplitSubmitting(false);
    }
  };

  const runAction = async (action: Promise<unknown>, fallback: string) => {
    setError(null);
    try {
      await action;
    } catch (actionError) {
      setError(getErrorMessage(actionError, fallback));
    }
  };

  const handleRemoveEarlyFromDues = async (
    expenseId: string,
    fromUid: string,
  ) => {
    const confirmed = await confirm({
      title: 'Remove early payment',
      message: `Remove the early payment ${memberLabel(fromUid)} recorded? It stops counting in the Dues summary.`,
      destructive: true,
    });
    if (confirmed) {
      await runAction(
        dispatch(
          removeEarlyPayment({ uid: fromUid, tripId: trip.id, expenseId }),
        ).unwrap(),
        'Unable to remove this early payment.',
      );
    }
  };

  const handleSaveEarlyPayment = async (
    expense: TripExpense,
    values: { toUid: string; amount: number },
  ) => {
    await dispatch(
      setEarlyPayment({
        uid: currentUserId,
        tripId: trip.id,
        expenseId: expense.id,
        ...values,
      }),
    ).unwrap();
    setEarlyExpense(null);
  };

  const handleRemoveEarlyPayment = async (expense: TripExpense) => {
    await dispatch(
      removeEarlyPayment({
        uid: currentUserId,
        tripId: trip.id,
        expenseId: expense.id,
      }),
    ).unwrap();
    setEarlyExpense(null);
  };

  const getClosedEarlyLine = (expense: TripExpense) => {
    const [first] = Object.entries(getEarlyPayments(expense)).filter(
      ([, payment]) => !payment.isReturned,
    );
    if (!first) {
      return null;
    }
    const [fromUid, payment] = first;
    const amount = formatTotal(
      payment.amount,
      payment.amount,
      expense.currency,
    );
    return fromUid === currentUserId
      ? `You paid ${memberLabel(payment.toUid)} ${amount} early`
      : `${memberLabel(fromUid)} paid ${payment.toUid === currentUserId ? 'you' : memberLabel(payment.toUid)} ${amount} early`;
  };

  const getPayerLine = (expense: TripExpense) =>
    closedExpenseIds.has(expense.id)
      ? 'Closed'
      : expense.status === 'PAID'
        ? expense.payerUid
          ? `Paid by ${memberLabel(expense.payerUid)}`
          : 'Paid by each person'
        : 'Expected, not yet paid';

  const getActions = (expense: TripExpense) => [
    ...(canAddExpenses && expense.status === 'EXPECTED'
      ? [
          {
            key: 'mark-paid',
            label: closedExpenseIds.has(expense.id)
              ? 'Enter what it really cost'
              : 'Mark paid',
            description: 'Record who covered it and what it cost.',
            run: () => {
              setPayError(null);
              setPaying({ id: expense.id });
            },
          },
        ]
      : []),
    ...(closedExpenseIds.has(expense.id) &&
    canChangeExpense(trip, currentUserId, expense)
      ? [
          {
            key: 'put-back',
            label: 'Put it back',
            description:
              'Count it again as expected, for a cost that is still coming.',
            run: () => void handlePutBack(expense),
          },
        ]
      : []),
    ...(expense.status === 'EXPECTED' &&
    !closedExpenseIds.has(expense.id) &&
    getEarlyPaymentLimit(expense, memberIds, currentUserId).canPayEarly
      ? [
          {
            key: 'early-payment',
            label: getEarlyPayments(expense)[currentUserId]
              ? 'Edit my early payment'
              : 'Record an early payment',
            description: 'Money you already sent someone for this.',
            run: () => setEarlyExpense(expense),
          },
        ]
      : []),
    ...(canChangeExpense(trip, currentUserId, expense) &&
    !closedExpenseIds.has(expense.id) &&
    getResolvedExpenseAmount(expense) !== null
      ? [
          {
            key: 'edit-split',
            label: 'Edit split',
            description: 'Choose who shares it and how much each owes.',
            run: () => setSplittingExpense(expense),
          },
        ]
      : []),
    ...(canChangeExpense(trip, currentUserId, expense)
      ? [
          {
            key: 'modify',
            label: 'Modify',
            description: 'Change the details, or delete this expense.',
            run: () => {
              setEditingExpense(expense);
              setIsModalOpen(true);
            },
          },
        ]
      : []),
    ...(canChangeExpense(trip, currentUserId, expense) &&
    expense.status === 'PAID'
      ? [
          {
            key: 'mark-unpaid',
            label: 'Mark as unpaid',
            description:
              'Put it back to expected if it was marked paid by mistake.',
            run: () => void handleMarkUnpaid(expense),
          },
        ]
      : []),
  ];

  const getPayerLock = (expense: TripExpense) => {
    if (
      closedExpenseIds.has(expense.id) &&
      !canChangeExpense(trip, currentUserId, expense)
    ) {
      return {
        title: 'Only an Admin or Editor can change this',
        reason:
          'This closed expense can be entered or put back by an Admin or an Editor.',
        extra: null,
      };
    }
    if (
      !canAddExpenses ||
      expense.payerUid === null ||
      canChangeExpense(trip, currentUserId, expense)
    ) {
      return null;
    }
    return isTripMember(trip, expense.payerUid)
      ? {
          title: `Only ${memberLabel(expense.payerUid)} can change this`,
          reason: `${memberLabel(expense.payerUid)} paid for this, so only they can change it, edit its split, mark it unpaid or delete it.`,
          extra: 'You can still mark your own share as repaid.',
        }
      : {
          title: 'Only an Admin can change this',
          reason:
            'Whoever paid for this has left the trip, so only an Admin can change it now.',
          extra: 'You can still mark your own share as repaid.',
        };
  };

  const renderPayerLock = (lock: { reason: string; extra: string | null }) => (
    <>
      <p>{lock.reason}</p>
      {lock.extra && <p>{lock.extra}</p>}
    </>
  );

  const renderEarlyPayments = (expense: TripExpense) => {
    const entries = Object.entries(getEarlyPayments(expense));
    if (entries.length === 0) {
      return null;
    }

    return (
      <div className='mt-1 space-y-0.5'>
        <p className='text-muted-foreground text-xs font-medium tracking-wide uppercase'>
          Paid early
        </p>
        {entries.map(([fromUid, payment]) => (
          <p key={fromUid} className='text-muted-foreground text-xs'>
            {memberLabel(fromUid)} → {memberLabel(payment.toUid)} ·{' '}
            {formatTotal(payment.amount, payment.amount, expense.currency)}
            {payment.isReturned
              ? ' · sent back'
              : expense.status === 'EXPECTED'
                ? ' · waiting for this to be paid'
                : ''}
          </p>
        ))}
      </div>
    );
  };

  const renderExpenseDetail = (expense: TripExpense, isRow: boolean) => {
    const splitDescription = describeSplit(expense, memberIds, memberLabel);
    const displayRange = getDisplayRange(expense);
    const multiplier = getPerPersonMultiplier(
      expense,
      getSplitMemberIds(expense, memberIds),
    );
    const splitBreakdown = getSplitBreakdown(expense, memberIds);
    const isPayer = expense.payerUid === currentUserId;
    const isExpenseClosed = closedExpenseIds.has(expense.id);
    const renderRepaidControl = (share: SplitShare | undefined) => {
      if (!share) {
        return null;
      }

      const toggle = () =>
        void runAction(
          dispatch(
            toggleExpenseRepaid({
              uid: share.uid,
              actorUid: currentUserId,
              tripId: trip.id,
              expenseId: expense.id,
            }),
          ).unwrap(),
          'Unable to update this mark. Someone may have just changed the expense.',
        );

      if (!share.isPaid) {
        return (
          <Button
            type='button'
            variant='secondary'
            size='sm'
            className='h-10 shrink-0'
            onClick={toggle}
          >
            Mark as repaid
          </Button>
        );
      }

      return (
        <span className='inline-flex shrink-0 items-baseline gap-1.5 whitespace-nowrap'>
          <span className='text-muted-foreground text-xs'>
            {share.markedByUid !== null && share.markedByUid !== currentUserId
              ? `Marked by ${memberLabel(share.markedByUid)}`
              : 'Marked paid back'}
          </span>
          <Button
            type='button'
            variant='secondary'
            size='sm'
            className='h-10'
            onClick={toggle}
          >
            Undo
          </Button>
        </span>
      );
    };
    const myShare = splitBreakdown?.shares.find(
      (share) => share.uid === currentUserId,
    );
    const renderMarkedBy = (share: SplitShare | undefined) => {
      if (!share) {
        return null;
      }
      const reversal = describeReversal(
        expense,
        share.uid,
        currentUserId,
        memberLabel,
      );
      if (reversal !== null) {
        return (
          <p className='text-muted-foreground text-right text-xs text-pretty'>
            {reversal}
          </p>
        );
      }
      return null;
    };
    const renderPayerRow = (shares: SplitShare[]) => (
      <Button
        type='button'
        variant='tertiary'
        className='bg-muted/50 h-auto min-h-10 w-full justify-start gap-2 rounded-xl px-3! py-2 text-left text-sm font-normal sm:max-w-sm'
        onClick={() => {
          setPaidBackReturnId(isRow ? null : expense.id);
          setDetailExpenseId(null);
          setPaidBackExpenseId(expense.id);
        }}
      >
        <span className='min-w-0 flex-1'>
          Paid back by {shares.filter((share) => share.isPaid).length} of{' '}
          {shares.length}
        </span>
        <ChevronRight
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
    );

    const breakdown = splitBreakdown && (
      <div className='mt-0.5 space-y-1'>
        {isPayer ? (
          <>
            {splitBreakdown.perPersonLabel !== null && !expense.isPerPerson && (
              <p className='text-muted-foreground text-xs'>
                {splitBreakdown.perPersonLabel}
              </p>
            )}
            {renderPayerRow(splitBreakdown.shares)}
          </>
        ) : splitBreakdown.perPersonLabel !== null ? (
          <>
            <div className='flex flex-wrap items-baseline justify-end gap-x-2'>
              {!expense.isPerPerson && (
                <p className='text-muted-foreground mr-auto text-xs whitespace-nowrap'>
                  {splitBreakdown.perPersonLabel}
                </p>
              )}
              {renderRepaidControl(myShare)}
            </div>
            {renderMarkedBy(myShare)}
          </>
        ) : (
          splitBreakdown.shares.map((share) => (
            <div key={share.uid}>
              <div className='flex flex-wrap items-baseline justify-end gap-x-2'>
                <p className='text-muted-foreground mr-auto text-xs whitespace-nowrap'>
                  {memberLabel(share.uid)} {share.amountLabel}
                </p>
                {share.uid === currentUserId && renderRepaidControl(share)}
              </div>
              {share.uid === currentUserId && renderMarkedBy(share)}
            </div>
          ))
        )}
        {splitBreakdown.payerShare && (
          <p className='text-muted-foreground text-xs'>
            {memberLabel(splitBreakdown.payerShare.uid)}{' '}
            {splitBreakdown.payerShare.amountLabel} (paid it, so their own part)
          </p>
        )}
      </div>
    );

    return (
      <>
        <div className='flex min-w-0 gap-3'>
          <span
            className='bg-secondary flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base'
            aria-hidden='true'
          >
            <WaypointMark
              mark={getExpenseCategoryKeyMark(getExpenseCategoryKey(expense))}
            />
          </span>
          <div className='min-w-0'>
            <p
              className={join(
                'font-medium',
                isExpenseClosed && 'text-muted-foreground',
              )}
            >
              {expense.title}
            </p>
            <p className='text-muted-foreground text-sm'>
              {getExpenseCategoryKeyLabel(getExpenseCategoryKey(expense))} ·{' '}
              {getPayerLine(expense)}
            </p>
            {isRow && isExpenseClosed && getClosedEarlyLine(expense) && (
              <p className='text-muted-foreground truncate text-xs'>
                {getClosedEarlyLine(expense)}
              </p>
            )}
            {expense.status === 'PAID' && (
              <p className='text-muted-foreground flex items-center gap-1 text-xs'>
                <Users className='h-3 w-3 shrink-0' aria-hidden='true' />
                {splitDescription}
              </p>
            )}
            {!(isRow && isExpenseClosed) && renderEarlyPayments(expense)}
            {expense.note && (
              <p className='text-muted-foreground mt-1 text-sm italic'>
                {expense.note}
              </p>
            )}
          </div>
        </div>
        <div className={isRow ? 'text-right' : 'col-span-2'}>
          <p
            className={join(
              'font-medium whitespace-nowrap',
              isExpenseClosed && 'text-muted-foreground',
            )}
          >
            {formatTotal(displayRange.min, displayRange.max, expense.currency)}
            {expense.isPerPerson && (
              <span className='text-muted-foreground text-sm font-normal'>
                {' '}
                per person
              </span>
            )}
          </p>
          {expense.isPerPerson && (
            <p className='text-muted-foreground text-xs whitespace-nowrap'>
              {formatTotal(
                scaleAmount(displayRange.min, multiplier),
                scaleAmount(displayRange.max, multiplier),
                expense.currency,
              )}{' '}
              total for {multiplier} {multiplier === 1 ? 'person' : 'people'}
            </p>
          )}
          {!isRow && breakdown}
        </div>
        {isRow && breakdown && (
          <div className='col-span-2 pl-12'>{breakdown}</div>
        )}
      </>
    );
  };

  const renderExpenseRow = (expense: TripExpense) => {
    if (isSmallScreen) {
      const displayRange = getDisplayRange(expense);
      const isRowClosed = closedExpenseIds.has(expense.id);
      const hasEarly = Object.values(getEarlyPayments(expense)).some(
        (payment) => !payment.isReturned,
      );
      const myShare =
        totalsView === 'me'
          ? getMemberShareRange(expense, memberIds, currentUserId)
          : null;
      return (
        <li key={expense.id}>
          <Button
            type='button'
            variant='tertiary'
            aria-label={`Open details for ${expense.title}`}
            onClick={() => setDetailExpenseId(expense.id)}
            className='h-auto w-full justify-between gap-3 rounded-none px-0! py-3 text-left font-normal'
          >
            <span
              className='bg-secondary flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base'
              aria-hidden='true'
            >
              <WaypointMark
                mark={getExpenseCategoryKeyMark(getExpenseCategoryKey(expense))}
              />
            </span>
            <span className='min-w-0 flex-1'>
              <span
                className={join(
                  'block truncate font-medium',
                  isRowClosed && 'text-muted-foreground',
                )}
              >
                {expense.title}
              </span>
              <span className='text-muted-foreground line-clamp-2 block text-sm'>
                {getExpenseCategoryKeyLabel(getExpenseCategoryKey(expense))} ·{' '}
                {expense.status === 'PAID' || isRowClosed
                  ? getPayerLine(expense)
                  : 'Expected'}
                {hasEarly && !isRowClosed ? ' · Paid early' : ''}
              </span>
              {isRowClosed && getClosedEarlyLine(expense) && (
                <span className='text-muted-foreground block truncate text-xs'>
                  {getClosedEarlyLine(expense)}
                </span>
              )}
            </span>
            <span className='max-w-32 min-w-0 shrink-0 text-right'>
              <span
                className={join(
                  'block text-balance',
                  isRowClosed ? 'text-muted-foreground' : 'font-medium',
                )}
              >
                {formatTotal(
                  displayRange.min,
                  displayRange.max,
                  expense.currency,
                )}
              </span>
              {myShare && (
                <span className='text-muted-foreground block text-xs'>
                  Mine {formatTotal(myShare.min, myShare.max, expense.currency)}
                </span>
              )}
              {!myShare && expense.isPerPerson && (
                <span className='text-muted-foreground block text-xs'>
                  per person
                </span>
              )}
            </span>
            <ChevronRight
              className='text-muted-foreground h-4 w-4 shrink-0'
              aria-hidden='true'
            />
          </Button>
        </li>
      );
    }

    const actions = getActions(expense);
    const payerLock = getPayerLock(expense);
    return (
      <li
        key={expense.id}
        className='grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 py-3'
      >
        {renderExpenseDetail(expense, true)}
        {(actions.length > 0 || payerLock !== null) && (
          <div className='col-span-2 flex flex-wrap items-start justify-end gap-2'>
            {payerLock !== null && (
              <LockedButton size='sm' label='Modify' title={payerLock.title}>
                {renderPayerLock(payerLock)}
              </LockedButton>
            )}
            {actions.map((action) => (
              <Button
                key={action.key}
                type='button'
                size='sm'
                variant='secondary'
                disabled={markingPaidId === expense.id}
                title={action.description}
                onClick={action.run}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </li>
    );
  };

  const detailExpense = expenses.find(
    (expense) => expense.id === detailExpenseId,
  );
  const paidBackExpense = expenses.find(
    (expense) =>
      expense.id === paidBackExpenseId && expense.payerUid === currentUserId,
  );
  const paidBackShares = paidBackExpense
    ? (getSplitBreakdown(paidBackExpense, memberIds)?.shares ?? [])
    : [];
  const detailPayerLock = detailExpense ? getPayerLock(detailExpense) : null;

  const renderClusters = (items: TripExpense[]) =>
    clusterByGroup(items).map((cluster, index) => {
      if (cluster.groupLabel === null) {
        return renderExpenseRow(cluster.items[0]);
      }

      const groupTotals = computeExpenseTotals(cluster.items, memberIds);

      return (
        <li key={`group-${cluster.groupLabel}-${index}`} className='py-3'>
          <div className='grid grid-cols-[1fr_auto] gap-x-3'>
            <div className='min-w-0'>
              <p className='text-sm font-medium'>{cluster.groupLabel}</p>
              <p className='text-muted-foreground text-xs'>
                {cluster.items.length}{' '}
                {cluster.items.length === 1 ? 'expense' : 'expenses'}
              </p>
            </div>
            <p className='text-muted-foreground max-w-32 pr-2 text-right text-sm sm:pr-0'>
              {formatTotal(
                groupTotals.total.min,
                groupTotals.total.max,
                currency,
              )}
            </p>
          </div>
          <ul className='divide-border border-border mt-1 ml-1 divide-y border-l pl-3'>
            {cluster.items.map(renderExpenseRow)}
          </ul>
        </li>
      );
    });

  const renderClosedFold = (
    key: string,
    label: string,
    count: number,
    renderItems: () => ReactNode,
  ) => {
    const isOpen = openFolds.has(key);
    return (
      <div id={`waypoint-closed-${key}`} className='scroll-mt-16 space-y-1'>
        <Button
          type='button'
          variant='tertiary'
          aria-expanded={isOpen}
          onClick={() => toggleFold(key)}
          className='text-muted-foreground! h-11 w-full justify-between! rounded-none px-0! text-left text-sm font-normal'
        >
          <span className='min-w-0 flex-1 truncate text-left'>{label}</span>
          <ChevronRight
            className={join('h-4 w-4 shrink-0', isOpen && 'rotate-90')}
            aria-hidden='true'
          />
        </Button>
        {isOpen && (
          <>
            <p className='text-muted-foreground text-xs'>{CLOSED_FOLD_HELP}</p>
            <LazyMount estimatedHeight={count * ESTIMATED_ROW_HEIGHT}>
              {renderItems()}
            </LazyMount>
          </>
        )}
      </div>
    );
  };

  const renderClosedExpenseFold = (
    key: string,
    label: string,
    items: TripExpense[],
  ) =>
    renderClosedFold(key, label, items.length, () => (
      <ul className='divide-border divide-y'>{items.map(renderExpenseRow)}</ul>
    ));

  const askedShared =
    closedExpenseIds.size === 0
      ? []
      : expenses.filter(
          (expense) =>
            closedExpenseIds.has(expense.id) &&
            canChangeExpense(trip, currentUserId, expense) &&
            (trip.members[currentUserId]?.role === 'ADMIN' ||
              expense.createdBy === currentUserId),
        );
  const askedPersonal = personalExpenses.filter(
    (expense) => expense.status === 'EXPECTED' && isPersonalClosed(expense),
  );

  const scrollToClosed = () => {
    const targets = askedShared
      .map((expense) => {
        const bucket = getIndexBucket(expense.dayIndex, dayCount, 0);
        return isEndFolded(expense)
          ? { key: END_FOLD_KEY, order: Infinity }
          : {
              key: `day-${bucket}`,
              order: typeof bucket === 'number' ? bucket : dayCount,
            };
      })
      .sort((a, b) => a.order - b.order);
    const [first] = targets;
    const keys = [
      ...targets.map((item) => item.key),
      ...(askedPersonal.length > 0 ? [PERSONAL_FOLD_KEY] : []),
    ];
    setOpenFolds((current) => new Set([...current, ...keys]));
    const targetId = `waypoint-closed-${first?.key ?? PERSONAL_FOLD_KEY}`;
    // Two frames: the opened fold has to be mounted before its header can be scrolled to.
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() =>
        document
          .getElementById(targetId)
          ?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
      ),
    );
  };

  const closeSettle = useCallback(() => setIsSettleOpen(false), []);
  const batches = sortIntoBatches(askedShared, askedPersonal);
  const payerMembers = usePayerMembers(memberIds, currentUserId);

  const renderClosedCard = () => (
    <CloseOutCard
      trip={trip}
      currency={currency}
      dayCount={dayCount}
      memberIds={memberIds}
      askedShared={askedShared}
      askedPersonal={askedPersonal}
      exact={batches.exact}
      estimates={batches.estimates}
      leftIds={closeOutLeftIds}
      onEnterOne={() =>
        askedShared.length === 1
          ? (setPayError(null), setPaying({ id: askedShared[0].id }))
          : setPersonalDetailsId(askedPersonal[0].id)
      }
      onPutBackOne={() =>
        void (askedShared.length === 1
          ? handlePutBack(askedShared[0])
          : handlePutPersonalBackFromCard(askedPersonal[0]))
      }
      onShowFolds={scrollToClosed}
      onSettle={() => setIsSettleOpen(true)}
    />
  );

  const renderChipGroup = (
    label: string,
    options: { value: string; label: string }[],
    selected: string[],
    onChange: (values: string[]) => void,
  ) => (
    <div className='space-y-2'>
      <p className='text-muted-foreground text-sm font-medium'>{label}</p>
      <MultiPillGroup
        label={`Filter by ${label.toLowerCase()}`}
        options={options}
        values={selected}
        onChange={onChange}
      />
    </div>
  );

  return (
    <section className='space-y-5 pt-4'>
      <SectionHeader
        title='Expenses'
        action={
          <Button
            onClick={() => {
              setEditingExpense(null);
              setNewExpenseAudience(canAddExpenses ? 'EVERYONE' : 'ME');
              setIsModalOpen(true);
            }}
          >
            Add
          </Button>
        }
      />
      <div className='space-y-3'>
        <PillGroup
          label='Totals view'
          isThin
          options={EXPENSE_TOTALS_VIEW_OPTIONS}
          value={totalsView}
          onChange={setTotalsView}
        />
        <p className='text-muted-foreground text-xs'>
          {EXPENSE_TOTALS_VIEW_HINTS[totalsView]}
          {totalsView === 'me' && (
            <>
              {' '}
              <HelpTip
                title='Your share'
                linkLabel='What do these mean?'
                className="relative after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']"
              >
                <p>
                  <strong>Paid by me</strong> is what you covered up front.
                </p>
                <p>
                  <strong>Expected for me</strong> is your share of what is
                  still to pay.
                </p>
                <p>
                  <strong>My total</strong> is your share of everything,
                  including what others covered.
                </p>
              </HelpTip>
            </>
          )}
        </p>
        {personalTotals.total.max > 0 && (
          <p className='text-muted-foreground flex items-start gap-1.5 text-xs'>
            <Lock className='mt-0.5 h-3 w-3 shrink-0' aria-hidden='true' />
            <span>
              The orange amount is what you&apos;re covering yourself. Only you
              see it, and it isn&apos;t in anyone else&apos;s totals.
            </span>
          </p>
        )}
        <div className='grid grid-cols-2 gap-3 sm:grid-cols-3'>
          {totalCards.map(({ label, total, personal }) => (
            <div
              key={label}
              className={join(
                'border-border min-w-0 rounded-lg border p-3 text-center sm:text-left',
                (label === 'Total' || label === 'My total') &&
                  'col-span-2 sm:col-span-1',
              )}
            >
              <p className='text-muted-foreground text-sm'>{label}</p>
              <p className='mt-1 text-base font-semibold text-balance sm:text-lg'>
                {formatTotal(total.min, total.max, currency)}
              </p>
              {personal.max > 0 && (
                <>
                  <p className='bg-accent text-accent-foreground mt-1.5 inline-block max-w-full rounded-2xl px-2 py-0.5 text-xs font-medium text-balance'>
                    + {formatPersonalRange(personal, currency)} personal
                  </p>
                  <p className='mt-1 text-sm font-semibold text-balance'>
                    ={' '}
                    {formatPersonalRange(
                      {
                        min: total.min + personal.min,
                        max: total.max + personal.max,
                      },
                      currency,
                    )}
                  </p>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      {totalsView === 'me' && myTotals.sentEarly > 0 && (
        <p className='text-muted-foreground -mt-2 text-sm'>
          You&apos;ve sent{' '}
          {formatTotal(myTotals.sentEarly, myTotals.sentEarly, currency)} early
          toward expenses not paid yet.
        </p>
      )}
      {renderClosedCard()}
      <div id='waypoint-just-for-me' className='space-y-1'>
        <div className='flex items-start justify-between gap-3'>
          <div className='min-w-0'>
            <h3 className='flex h-10 items-center gap-1.5 text-base font-semibold'>
              <Lock className='h-4 w-4 shrink-0' aria-hidden='true' />
              Just for me
            </h3>
            <p className='text-muted-foreground -mt-1 text-sm'>
              Only you can see these
              {personalTotals.total.max > 0 &&
                ` · ${formatPersonalRange(personalTotals.total, currency)}`}
              {personalClosedPool.length > 0 &&
                personalMatches === null &&
                ` · ${personalClosedPool.length} closed`}
            </p>
          </div>
          <div className='flex h-10 shrink-0 items-center'>
            <Button
              size='sm'
              variant='secondary'
              className="relative after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
              onClick={() => {
                setEditingExpense(null);
                setNewExpenseAudience('ME');
                setIsModalOpen(true);
              }}
            >
              Add
            </Button>
          </div>
        </div>
        {personalExpenses.length === 0 ? (
          <p className='text-muted-foreground py-2 text-sm'>
            Something you&apos;re covering yourself? Add it here and see your
            full total.
          </p>
        ) : (
          <>
            {showPersonalSearch && (
              <SearchInput
                value={personalQuery}
                onChange={setPersonalQuery}
                placeholder='Search your personal expenses'
              />
            )}
            {personalMatches?.length === 0 && (
              <p className='text-muted-foreground py-2 text-sm'>
                Nothing matches that.
              </p>
            )}
            {renderPersonalList(visiblePersonalExpenses, (expense) =>
              setPersonalDetailsId(expense.id),
            )}
            {personalMatches === null &&
              personalOpenPool.length > PERSONAL_PREVIEW_COUNT && (
                <Button
                  type='button'
                  variant='link'
                  size='sm'
                  className='min-h-10 px-0!'
                  onClick={() =>
                    isSmallScreen
                      ? setIsPersonalListOpen(true)
                      : setShowAllPersonal((current) => !current)
                  }
                >
                  {!isSmallScreen && showAllPersonal
                    ? 'Show fewer'
                    : `View all ${personalOpenPool.length}`}
                </Button>
              )}
            {personalClosedPool.length > 0 &&
              renderClosedFold(
                PERSONAL_FOLD_KEY,
                `${personalClosedPool.length} closed · ${openFolds.has(PERSONAL_FOLD_KEY) ? 'Hide' : 'Show'}`,
                personalClosedPool.length,
                () =>
                  renderPersonalList(personalClosedPool, (expense) =>
                    setPersonalDetailsId(expense.id),
                  ),
              )}
          </>
        )}
      </div>
      <div className='space-y-1'>
        <div className='flex items-start justify-between gap-3'>
          <div className='min-w-0'>
            <h3 className='flex h-10 items-center gap-1.5 text-base font-semibold'>
              <HandCoins className='h-4 w-4 shrink-0' aria-hidden='true' />
              Dues summary
            </h3>
            <p className='text-muted-foreground -mt-1 text-sm'>
              {pairSettlements.length === 0
                ? 'Nothing to settle yet.'
                : myOpenPairs > 0
                  ? `${myOpenPairs} for you to settle`
                  : 'You’re all square.'}
            </p>
          </div>
          <div className='flex h-10 shrink-0 items-center'>
            {pairSettlements.length > 0 && (
              <Button
                size='sm'
                variant='secondary'
                aria-expanded={isDuesOpen}
                className="relative after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
                onClick={() => setIsDuesOpen((open) => !open)}
              >
                {isDuesOpen ? 'Hide' : 'Show'}
              </Button>
            )}
          </div>
        </div>
        {isDuesOpen && pairSettlements.length > 0 && (
          <div>
            <DuesSummary
              settlements={pairSettlements}
              currentUserId={currentUserId}
              memberLabel={memberLabel}
              formatAmount={(amount) => formatTotal(amount, amount, currency)}
              closedExpenseIds={closedExpenseIds}
              onToggleRepaid={(expenseId, debtorUid) =>
                void runAction(
                  dispatch(
                    toggleExpenseRepaid({
                      uid: debtorUid,
                      actorUid: currentUserId,
                      tripId: trip.id,
                      expenseId,
                    }),
                  ).unwrap(),
                  'Unable to update this mark. Someone may have just changed the expense.',
                )
              }
              onSetEarlyReturned={(expenseId, isReturned) =>
                void runAction(
                  dispatch(
                    setEarlyPaymentReturned({
                      uid: currentUserId,
                      tripId: trip.id,
                      expenseId,
                      isReturned,
                    }),
                  ).unwrap(),
                  'Unable to update this early payment.',
                )
              }
              canRemoveEarly={(fromUid) =>
                fromUid === currentUserId || canAddExpenses
              }
              onRemoveEarly={(expenseId, fromUid) =>
                void handleRemoveEarlyFromDues(expenseId, fromUid)
              }
              renderRemind={
                isEasierPlanning
                  ? (debtorUid) => (
                      <RemindButton
                        trip={trip}
                        currentUserId={currentUserId}
                        targetUid={debtorUid}
                        firstName={getMemberFirstName(
                          memberInfo?.map[debtorUid]?.displayName,
                        )}
                        from='DUES'
                      />
                    )
                  : undefined
              }
            />
          </div>
        )}
      </div>
      <div className='space-y-1'>
        <h3 className='flex h-10 items-center gap-1.5 text-base font-semibold'>
          <Receipt className='h-4 w-4 shrink-0' aria-hidden='true' />
          All expenses
        </h3>
        <p className='text-muted-foreground -mt-2 text-sm'>
          {filteredExpenses.length === expenses.length
            ? `${countedExpenses.length} ${countedExpenses.length === 1 ? 'expense' : 'expenses'}`
            : `${countedFiltered.length} of ${countedExpenses.length}`}
          {filteredExpenses.length > 0 && (
            <>
              {' · '}
              {formatTotal(filteredTotal.min, filteredTotal.max, currency)}
              {totalsView !== 'group' &&
                (totalsView === 'me' ? ' your share' : ' per person')}
              {countedFiltered.length < filteredExpenses.length &&
                ` · ${filteredExpenses.length - countedFiltered.length} closed`}
            </>
          )}
        </p>
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        <div className='w-full min-w-0 sm:w-auto sm:flex-1'>
          <SearchInput
            placeholder='Search expenses'
            isCompact
            value={searchQuery}
            onChange={setSearchQuery}
          />
        </div>
        <AppSelect
          className='min-w-0 flex-1 sm:w-44 sm:flex-none'
          options={EXPENSE_SORT_OPTIONS}
          value={sortBy}
          onChange={(value) => setSortBy(value as ExpenseSortBy)}
        />
        <Button
          type='button'
          variant='tertiary'
          size='icon'
          aria-label={
            activeFilterCount > 0
              ? `Filters (${activeFilterCount} applied)`
              : 'Filters'
          }
          className='relative mx-1 shrink-0 sm:mx-0'
          onClick={() => setIsFilterDrawerOpen(true)}
        >
          <ListFilter className='h-4 w-4' />
          {activeFilterCount > 0 && (
            <span className='bg-primary text-primary-foreground absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold'>
              {activeFilterCount}
            </span>
          )}
        </Button>
      </div>
      {sortBy === 'day' && (
        <div className='flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3'>
          <span className='text-muted-foreground shrink-0 text-sm'>
            Each day&apos;s total
          </span>
          <SegmentedControl
            label="Each day's total"
            options={DAY_TOTAL_KIND_OPTIONS}
            value={dayTotalKind}
            onChange={setDayTotalKind}
            className='w-full sm:w-72'
          />
        </div>
      )}
      <Drawer
        id={dialogId}
        isOpen={isFilterDrawerOpen}
        onClose={onDialogClose}
        title='Filters'
        footer={
          <div className='flex items-center justify-between gap-2'>
            <Button
              type='button'
              variant='link'
              size='sm'
              disabled={activeFilterCount === 0}
              onClick={clearFilters}
            >
              Clear all
            </Button>
            <Button type='button' onClick={() => setIsFilterDrawerOpen(false)}>
              Show {filteredExpenses.length}{' '}
              {filteredExpenses.length === 1 ? 'expense' : 'expenses'}
            </Button>
          </div>
        }
      >
        {isFilterDrawerOpen && (
          <div className='space-y-5'>
            <div className='divide-border divide-y'>
              <label className='flex items-center justify-between gap-4 py-2.5 text-sm'>
                Custom split only
                <AppToggle
                  size='sm'
                  checked={splitOnly}
                  onCheckedChange={setSplitOnly}
                />
              </label>
              <label className='flex items-center justify-between gap-4 py-2.5 text-sm'>
                Estimated range only
                <AppToggle
                  size='sm'
                  checked={rangedOnly}
                  onCheckedChange={setRangedOnly}
                />
              </label>
            </div>
            {renderChipGroup(
              'Status',
              (['PAID', 'EXPECTED'] as const).map((status) => ({
                value: status,
                label: status === 'PAID' ? 'Paid' : 'Expecting',
              })),
              statusFilter,
              (values) => setStatusFilter(values as ExpenseStatus[]),
            )}
            {renderChipGroup(
              'Category',
              categoryKeys.map((key) => ({
                value: key,
                label: getExpenseCategoryKeyLabel(key),
              })),
              categoryFilter,
              setCategoryFilter,
            )}
            {renderChipGroup(
              'Day',
              [
                ...Array.from({ length: dayCount }, (_, index) => ({
                  value: String(index),
                  label: getDayLabel(trip.startDate, index, dayCount),
                })),
                { value: 'other', label: 'No specific day' },
              ],
              dayFilter,
              setDayFilter,
            )}
            {renderChipGroup(
              'Paid by',
              memberIds.map((uid) => ({ value: uid, label: memberLabel(uid) })),
              payerFilter,
              setPayerFilter,
            )}
          </div>
        )}
      </Drawer>
      {filteredExpenses.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          No expenses for this selection.
        </p>
      ) : (
        <div className='space-y-3'>
          {dayGroups ? (
            dayGroups.map(({ bucket, items }, dayPosition) => {
              const closedHere = items.filter((expense) =>
                closedExpenseIds.has(expense.id),
              );
              const rows = getDayRows(items);
              return (
                <div
                  key={bucket}
                  className='defer-offscreen space-y-3'
                  style={
                    {
                      '--defer-size': `${rows.length * ESTIMATED_ROW_HEIGHT}px`,
                    } as CSSProperties
                  }
                >
                  <div className='space-y-1'>
                    <SectionDivider
                      label={getBucketLabel(bucket, trip.startDate)}
                      trailing={
                        <span className='text-foreground text-sm font-semibold max-sm:hidden'>
                          {formatDayTotal(items)}
                        </span>
                      }
                    />
                    <p className='text-foreground text-right text-sm font-semibold sm:hidden'>
                      {formatDayTotal(items)}
                    </p>
                  </div>
                  {rows.length === 0 && dayTotalKind !== 'total' ? (
                    <p className='text-muted-foreground text-sm'>
                      {DAY_TOTAL_EMPTY_LINES[dayTotalKind]}
                    </p>
                  ) : (
                    <LazyMount
                      eager={dayPosition < EAGER_DAYS}
                      estimatedHeight={rows.length * ESTIMATED_ROW_HEIGHT}
                    >
                      <ul className='divide-border divide-y'>
                        {renderClusters(rows)}
                      </ul>
                    </LazyMount>
                  )}
                  {closedHere.length > 0 &&
                    renderClosedExpenseFold(
                      `day-${bucket}`,
                      `${closedHere.length} closed · ${openFolds.has(`day-${bucket}`) ? 'Hide' : 'Show'}`,
                      closedHere,
                    )}
                </div>
              );
            })
          ) : (
            <ul className='divide-border divide-y'>
              {renderClusters(sortedExpenses)}
            </ul>
          )}
          {endClosedExpenses.length > 0 &&
            renderClosedExpenseFold(
              END_FOLD_KEY,
              `Closed · ${endClosedExpenses.length}`,
              endClosedExpenses,
            )}
        </div>
      )}
      {error && (
        <>
          <p className='text-destructive text-sm'>{error}</p>
          <DebugDetails message={error} />
        </>
      )}
      {isSplittingReceipt && (
        <ReceiptSplitScreen
          trip={trip}
          currentUserId={currentUserId}
          prefill={receiptPrefill}
          onClose={() => setIsSplittingReceipt(false)}
        />
      )}
      <ExpenseFlow
        key={`${editingExpense?.id ?? editingPersonal?.id ?? 'new'}-${newExpenseAudience}-${isModalOpen || editingPersonal !== null ? 'open' : 'closed'}`}
        isOpen={isModalOpen || editingPersonal !== null}
        trip={trip}
        initialExpense={editingExpense ?? undefined}
        initialPersonal={editingPersonal ?? undefined}
        currentUserId={currentUserId}
        initialAudience={newExpenseAudience}
        canShare={
          canAddExpenses || editingExpense !== null || editingPersonal !== null
        }
        onSubmitPersonal={
          editingExpense
            ? undefined
            : editingPersonal
              ? handlePersonalSubmit
              : handlePersonalCreate
        }
        onSplitReceipt={(prefill) => {
          setReceiptPrefill(prefill);
          setIsModalOpen(false);
          setIsSplittingReceipt(true);
        }}
        categoryKeys={categoryKeys}
        personalCategoryKeys={personalCategoryKeys}
        existingGroupLabels={existingGroupLabels}
        isSubmitting={isSubmitting || isPersonalSubmitting}
        onSubmit={handleSubmit}
        onDelete={
          editingExpense
            ? () => handleDelete(editingExpense)
            : editingPersonal
              ? () => handlePersonalDelete(editingPersonal)
              : undefined
        }
        onClose={() => {
          setEditingExpense(null);
          setEditingPersonalId(null);
          setPersonalDetailsId(detailsReturnId);
          setDetailsReturnId(null);
          setIsModalOpen(false);
        }}
      />
      <ExpenseDetails
        key={
          personalDetailsExpense
            ? `${personalDetailsExpense.id}-${personalDetailsExpense.status}`
            : 'personal-none'
        }
        isOpen={personalDetailsExpense !== null}
        trip={trip}
        expense={personalDetailsExpense}
        isClosed={
          personalDetailsExpense !== null &&
          isPersonalClosed(personalDetailsExpense)
        }
        onMarkPaid={(amount) =>
          personalDetailsExpense
            ? handleMarkPersonalPaid(personalDetailsExpense, amount)
            : Promise.resolve()
        }
        onMarkUnpaid={() =>
          personalDetailsExpense
            ? handleMarkPersonalUnpaid(personalDetailsExpense)
            : Promise.resolve()
        }
        onPutBack={() =>
          personalDetailsExpense
            ? handlePutPersonalBack(personalDetailsExpense)
            : Promise.resolve()
        }
        onModify={() => {
          setEditingPersonalId(personalDetailsExpense?.id ?? null);
          setDetailsReturnId(personalDetailsExpense?.id ?? null);
          setPersonalDetailsId(null);
        }}
        onDelete={() =>
          personalDetailsExpense
            ? handlePersonalDelete(personalDetailsExpense)
            : Promise.resolve()
        }
        onClose={() => setPersonalDetailsId(null)}
      />
      <DetailSheet
        isOpen={isPersonalListOpen && isSmallScreen}
        onClose={() => setIsPersonalListOpen(false)}
        title='Just for me'
      >
        <div className='space-y-2'>
          {showPersonalSearch && (
            <SearchInput
              value={personalQuery}
              onChange={setPersonalQuery}
              placeholder='Search your personal expenses'
            />
          )}
          {personalMatches?.length === 0 && (
            <p className='text-muted-foreground py-2 text-sm'>
              Nothing matches that.
            </p>
          )}
          {renderPersonalList(personalOpenPool, (expense) => {
            setIsPersonalListOpen(false);
            setPersonalDetailsId(expense.id);
          })}
          {personalClosedPool.length > 0 &&
            renderClosedFold(
              PERSONAL_SHEET_FOLD_KEY,
              `${personalClosedPool.length} closed · ${openFolds.has(PERSONAL_SHEET_FOLD_KEY) ? 'Hide' : 'Show'}`,
              personalClosedPool.length,
              () =>
                renderPersonalList(personalClosedPool, (expense) => {
                  setIsPersonalListOpen(false);
                  setPersonalDetailsId(expense.id);
                }),
            )}
        </div>
      </DetailSheet>
      <MarkPaidSheet
        key={`paying-${payingExpense?.id ?? 'none'}`}
        isOpen={payingExpense !== null && payingExpense.status !== 'PAID'}
        trip={trip}
        expense={payingExpense}
        isClosed={
          payingExpense !== null && closedExpenseIds.has(payingExpense.id)
        }
        currentUserId={currentUserId}
        error={payError}
        isSubmitting={
          payingExpense !== null && markingPaidId === payingExpense.id
        }
        onSubmit={(values) => {
          if (payingExpense) {
            void handleMarkPaid(payingExpense, values);
          }
        }}
        onClose={() => setPaying(null)}
      />
      {isSmallScreen && (
        <DetailSheet
          isOpen={detailExpense !== undefined}
          onClose={() => setDetailExpenseId(null)}
          title='Expense'
        >
          {detailExpense && (
            <div className='space-y-4'>
              <div className='grid grid-cols-[1fr_auto] gap-x-3 gap-y-2'>
                {renderExpenseDetail(detailExpense, false)}
              </div>
              {detailPayerLock !== null && (
                <div className='text-muted-foreground flex gap-2 text-sm'>
                  <Lock
                    className='mt-0.5 h-4 w-4 shrink-0'
                    aria-hidden='true'
                  />
                  <div className='space-y-1'>
                    {renderPayerLock(detailPayerLock)}
                  </div>
                </div>
              )}
              {getActions(detailExpense).length > 0 && (
                <div className='border-border divide-border divide-y rounded-xl border'>
                  {getActions(detailExpense).map((action) => (
                    <Button
                      key={action.key}
                      type='button'
                      variant='tertiary'
                      className='h-auto w-full flex-col items-start gap-0 px-3 py-2.5 text-left font-normal'
                      onClick={() => {
                        setDetailExpenseId(null);
                        action.run();
                      }}
                    >
                      <span className='text-sm font-medium'>
                        {action.label}
                      </span>
                      <span className='text-muted-foreground text-xs'>
                        {action.description}
                      </span>
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}
        </DetailSheet>
      )}
      <PaidBackSheet
        isOpen={paidBackExpense !== undefined}
        onClose={() => {
          setPaidBackExpenseId(null);
          setDetailExpenseId(paidBackReturnId);
          setPaidBackReturnId(null);
        }}
        expense={paidBackExpense}
        shares={paidBackShares}
        currentUserId={currentUserId}
        memberLabel={memberLabel}
        onToggle={(uid) =>
          runAction(
            dispatch(
              toggleExpenseRepaid({
                uid,
                actorUid: currentUserId,
                tripId: trip.id,
                expenseId: paidBackExpense?.id ?? '',
              }),
            ).unwrap(),
            'Unable to update this mark. Someone may have just changed the expense.',
          )
        }
      />
      <EarlyPaymentModal
        key={`early-${earlyExpense?.id ?? 'none'}`}
        isOpen={earlyExpense !== null}
        trip={trip}
        expense={earlyExpense}
        currentUserId={currentUserId}
        formatAmount={(amount) => formatTotal(amount, amount, currency)}
        onSubmit={(values) =>
          earlyExpense
            ? handleSaveEarlyPayment(earlyExpense, values)
            : Promise.resolve()
        }
        onRemove={() =>
          earlyExpense
            ? handleRemoveEarlyPayment(earlyExpense)
            : Promise.resolve()
        }
        onClose={() => setEarlyExpense(null)}
      />
      <ExpenseSplitModal
        key={splittingExpense?.id ?? 'none'}
        isOpen={splittingExpense !== null}
        trip={trip}
        expense={splittingExpense}
        isSubmitting={isSplitSubmitting}
        onSubmit={handleSplitSubmit}
        onClose={() => setSplittingExpense(null)}
      />
      {isSettleOpen && (
        <SettleClosedSubview
          trip={trip}
          currentUserId={currentUserId}
          currency={currency}
          memberIds={memberIds}
          members={payerMembers}
          exact={batches.exact}
          estimates={batches.estimates}
          yours={batches.yours}
          canAnswerShared={canAddExpenses}
          getLinkedDay={(id) => closeDays.get(id) ?? null}
          onClose={closeSettle}
          onLeaveRest={(ids) => {
            setCloseOutLeftIds((current) =>
              Array.from(new Set([...current, ...ids])),
            );
            closeSettle();
          }}
        />
      )}
    </section>
  );
}

export default memo(ExpensesSection);
