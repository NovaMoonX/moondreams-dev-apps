import { useState } from 'react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  ArrowLeftRight,
  Layers,
  Repeat,
  ShoppingBag,
  Wallet,
} from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import EmptyCard from '@/components/EmptyCard';
import FormSheet from '@/components/FormSheet';
import FloatingAction from '@/components/FloatingAction';
import HelpTip from '@/components/HelpTip';
import { MultiPillGroup, PillGroup } from '@/components/PillGroup';
import RangeSlider from '@/components/RangeSlider';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import FilterBar, { FilterSection } from '@/components/FilterBar';
import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import ScopeChip from '@/components/ScopeChip';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import SpendWaitingCard from '@apps/runway/components/SpendWaitingCard';
import PurchaseRow from '@apps/runway/components/PurchaseRow';
import {
  DEFAULT_SPEND_PERIOD,
  SPEND_PAGE_SIZE,
  SPEND_PERIOD_LABELS,
  SPEND_PERIOD_WORDS,
  AUTO_PAY_WORDS,
  SPEND_FILTER_WORDS,
  SPEND_KINDS,
  SPEND_PERIODS,
  PAIR_WORDS,
  RULE_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
  SHORT_PHONE_CLASS,
  SPEND_WORDS,
} from '@apps/runway/constants';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import GroupsScreen from '@apps/runway/screens/spend/GroupsScreen';
import PurchaseScreen from '@apps/runway/screens/spend/PurchaseScreen';
import BankDot from '@apps/runway/components/BankDot';
import MoneyInSheet from '@apps/runway/components/MoneyInSheet';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import {
  getMonthStart,
  getPreviousMonth,
  listMonths,
  toMonthKey,
} from '@apps/runway/engine/closings';
import PaydayCodeLookup from '@apps/runway/components/PaydayCodeLookup';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { isRefundLike } from '@apps/runway/engine/matching';
import { findCodesIn } from '@apps/runway/engine/transferCodes';
import { getSpendRange } from '@apps/runway/utils/spendPeriod';
import { useNow } from '@/hooks/useNow';
import { useIsOutOfView } from '@apps/runway/hooks/useIsOutOfView';
import { useSpendSeen } from '@apps/runway/hooks/useSpendSeen';
import {
  selectExpenses,
  selectItemLooks,
  selectIsMovesLoaded,
  selectIsRulesLoaded,
  selectAccountPairs,
  selectMarkedMoves,
  selectAllCards,
  selectRules,
  selectRulesNeedingHome,
  selectMoneyIn,
  selectOnItsWay,
  selectSpendPurchases,
  selectWaitingBankMoves,
  isLongUnmatched,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';
import { selectHolderMoveTodos } from '@apps/runway/store/selectors/holderMoveSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import {
  getPaidWithName,
  getPurchaseTitle,
} from '@apps/runway/utils/purchaseText';

type SpendKind = (typeof SPEND_KINDS)[number];
type AmountEnds = readonly [number, number];

const isCounted = (purchase: OpenPurchase) => purchase.lines.length > 0;

const fitsKind = (purchase: OpenPurchase, kind: SpendKind | null) => {
  if (kind === 'notCounted') return !isCounted(purchase);
  if (!isCounted(purchase)) return false;
  if (kind === 'purchases') return purchase.amountCents > 0;
  if (kind === 'moneyIn') return purchase.amountCents < 0;
  return true;
};

const NEEDS_HOME_PLACE = 'needs-home';
const FREE_PLACE = 'free-to-spend';
const CASH_SOURCE = 'cash';
const getSourceId = (purchase: OpenPurchase) =>
  purchase.paidByCardId ?? purchase.accountId ?? CASH_SOURCE;

const DOLLAR = 100;
const DAY_MS = 86_400_000;
/** The amount slider's top end: the largest amount in view, up to the next whole dollar. */
const getAmountTop = (purchases: readonly OpenPurchase[]) =>
  Math.max(
    DOLLAR,
    Math.ceil(
      purchases.reduce(
        (top, purchase) => Math.max(top, Math.abs(purchase.amountCents)),
        0,
      ) / DOLLAR,
    ) * DOLLAR,
  );

const monthFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const groupByDay = (purchases: readonly OpenPurchase[]) =>
  purchases.reduce<{ label: string; rows: OpenPurchase[] }[]>((groups, row) => {
    const label = formatDateOrdinalUTC(row.date);
    const last = groups.at(-1);
    return last && last.label === label
      ? [...groups.slice(0, -1), { label, rows: [...last.rows, row] }]
      : [...groups, { label, rows: [row] }];
  }, []);

/** The purchases of the period in view, newest first. Search covers that period. */
function SpendScreen() {
  useSpendSeen();
  const isLoaded = useAppSelector(selectIsMovesLoaded);
  const allSpendPurchases = useAppSelector(selectSpendPurchases);
  const allMoneyIn = useAppSelector(selectMoneyIn);
  const allOnItsWay = useAppSelector(selectOnItsWay);
  const recentFrom = useAppSelector(selectRecentFrom);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? null,
  );
  const looks = useAppSelector(selectItemLooks);
  const { isHidden, isScrambled } = useValuesHidden();
  // A range would carry real cents into the address bar and to a screen reader.
  const isAmountShown = !isHidden && !isScrambled;
  const {
    spendEnvelope,
    showSpendEnvelope,
    spendKind,
    showSpendKind,
    spendFrom,
    showSpendFrom,
    spendMin,
    spendMax,
    showSpendAmount,
    openPurchase,
    purchaseId,
    closePurchase,
    spendPeriod,
    showSpendPeriod,
    isGroupsOpen,
    openGroups,
    closeGroups,
    openView,
  } = useRunwayUrlState();
  const bankMoves = useAppSelector(selectWaitingBankMoves);
  const pairCount =
    useAppSelector(selectAccountPairs).length +
    bankMoves.length +
    useAppSelector(selectMarkedMoves).length +
    useAppSelector(selectHolderMoveTodos).filter(
      (todo) => todo.reached === null,
    ).length;
  const cards = useAppSelector(selectAllCards);
  const accounts = useAppSelector((state) => state.runway.accounts);
  const expenseCount = useAppSelector(selectExpenses).length;
  const level = useAppSelector(selectLevel);
  const ruleCount = useAppSelector(selectRules).length;
  const isRulesLoaded = useAppSelector(selectIsRulesLoaded);
  const today = todayAsUtcDate(useNow(60_000));
  const homelessCount = useAppSelector((state) =>
    selectRulesNeedingHome(state, today),
  ).length;
  const periodFor = useAppSelector((state) => state.runway.periodFor);
  const periodFailedFor = useAppSelector(
    (state) => state.runway.periodFailedFor,
  );

  const range = getSpendRange(spendPeriod, today);
  const isInRange = (purchase: OpenPurchase) =>
    purchase.date >= range.from && purchase.date < range.to;
  const purchases = allSpendPurchases.filter(isInRange);
  const moneyIn = allMoneyIn.filter(isInRange);
  const refunds = moneyIn.filter(isRefundLike);
  const onItsWay = allOnItsWay.filter(({ purchase }) => isInRange(purchase));
  // A deposit waiting, on its way or linked to a pay is not in the purchase list, so its own sheet opens it.
  const openedDeposit =
    allMoneyIn.find(
      (purchase) =>
        purchase.id === purchaseId &&
        (purchase.needsHome || purchase.incomeDayId !== null),
    ) ??
    allOnItsWay.find(({ purchase }) => purchase.id === purchaseId)?.purchase ??
    null;
  const isPeriodReady =
    periodFor === range.key ||
    (recentFrom !== null && range.from >= recentFrom);
  const areDoorsReady = isLoaded && isPeriodReady && isRulesLoaded;
  const unmatchedCount = bankMoves.filter((purchase) =>
    isLongUnmatched(purchase, today),
  ).length;
  const doors = !areDoorsReady
    ? []
    : [
        ...(expenseCount > 0
          ? [
              {
                id: 'groups',
                short: 'groups',
                icon: <Layers />,
                label: SPEND_WORDS.groups,
                subtitle: SPEND_WORDS.groupsCount(expenseCount),
                onClick: openGroups,
              },
            ]
          : []),
        ...(isTrackingLevel(level)
          ? [
              {
                id: 'rules',
                short: 'rules',
                icon: <Repeat />,
                label: RULE_WORDS.doorLabel,
                subtitle:
                  homelessCount > 0
                    ? RULE_WORDS.doorNeedsHome(homelessCount)
                    : ruleCount > 0
                      ? RULE_WORDS.doorCount(ruleCount)
                      : undefined,
                onClick: () => openView('rules'),
              },
            ]
          : []),
        ...(pairCount > 0
          ? [
              {
                id: 'accountMoves',
                short: 'moves',
                icon: <ArrowLeftRight />,
                label: PAIR_WORDS.doorTitle,
                subtitle:
                  unmatchedCount > 0
                    ? PAIR_WORDS.notMatched(unmatchedCount)
                    : PAIR_WORDS.waitingCount(pairCount),
                onClick: () => openView('accountMoves'),
              },
            ]
          : []),
      ];
  const needsHomeCount = isTrackingLevel(level) ? homelessCount : 0;
  const waitingLines = [
    needsHomeCount > 0 ? RULE_WORDS.doorNeedsHome(needsHomeCount) : null,
    unmatchedCount > 0 ? PAIR_WORDS.notMatched(unmatchedCount) : null,
  ].filter((line) => line !== null);
  const [firstLine] = waitingLines;
  // Beside "+1 more" the rules line takes its short words, so the row stays one line on a narrow phone.
  const doorsLine =
    waitingLines.length > 1
      ? SPEND_WORDS.andMore(
          needsHomeCount > 0 ? RULE_WORDS.toFix(needsHomeCount) : firstLine,
          waitingLines.length - 1,
        )
      : firstLine;
  const doorsLabel = SPEND_WORDS.doors(doors.map((door) => door.short));
  const [onlyDoor] = doors.length === 1 ? doors : [];
  const total = purchases
    .filter(isCounted)
    .reduce((sum, purchase) => sum + purchase.amountCents, 0);
  const getInTotal = (rows: readonly OpenPurchase[]) =>
    rows.reduce((sum, purchase) => sum - purchase.amountCents, 0);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(SPEND_PAGE_SIZE);
  const [formKey, setFormKey] = useState<number | null>(null);
  const [amountDraft, setAmountDraft] = useState<AmountEnds | null>(null);
  const [isDoorsOpen, setIsDoorsOpen] = useState(false);
  const [addRef, isAddGone] = useIsOutOfView();

  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';
  const paidWithOf = (purchase: OpenPurchase) =>
    getPaidWithName(purchase, cards, accounts);
  const getEmptyWhere = (purchase: OpenPurchase) => {
    const billRef = purchase.billRef ?? null;
    if (billRef !== null && purchase.lines.length === 0)
      return SPEND_FILTER_WORDS.paidBill(
        looks.get(billRef.billId)?.name ?? AUTO_PAY_WORDS.fallbackBillName,
      );
    if ((kindId !== 'moneyIn' && kindId !== 'refunds') || level !== 'link')
      return undefined;
    return purchase.incomeDayId !== null
      ? SPEND_FILTER_WORDS.toPay
      : SPEND_FILTER_WORDS.inFree;
  };
  const openForm = () => setFormKey((current) => (current ?? 0) + 1);
  const resetPaging = () => setShown(SPEND_PAGE_SIZE);

  const kindCounts = SPEND_KINDS.reduce<Record<SpendKind, number>>(
    (acc, kind) => ({
      ...acc,
      [kind]:
        kind === 'moneyIn'
          ? moneyIn.length
          : kind === 'refunds'
            ? refunds.length
            : purchases.filter((purchase) => fitsKind(purchase, kind)).length,
    }),
    { purchases: 0, moneyIn: 0, refunds: 0, notCounted: 0 },
  );
  // Purchases, Money in and Refunds split by sign, so they wait until amounts show.
  const shownKinds = SPEND_KINDS.filter((kind) => {
    if (kind === 'notCounted') return kindCounts.notCounted > 0;
    if (kind === 'refunds') return !isHidden && kindCounts.refunds > 0;
    return !isHidden;
  });
  const kindId: SpendKind | null =
    spendKind !== null &&
    (kindCounts[spendKind] > 0 ||
      (spendKind === 'moneyIn' && onItsWay.length > 0)) &&
    shownKinds.includes(spendKind)
      ? spendKind
      : null;
  const getOfKind = () => {
    if (kindId === 'moneyIn') return moneyIn;
    if (kindId === 'refunds') return refunds;
    return purchases.filter((purchase) => fitsKind(purchase, kindId));
  };
  const ofKind = getOfKind();

  const sources = ofKind.reduce<Map<string, { name: string; count: number }>>(
    (acc, purchase) => {
      const id = getSourceId(purchase);
      const name = paidWithOf(purchase) ?? SPEND_WORDS.cashOrTyped;
      return acc.set(id, { name, count: (acc.get(id)?.count ?? 0) + 1 });
    },
    new Map(),
  );
  const sourceIds = spendFrom.filter((id) => sources.has(id));

  const placesOf = (purchase: OpenPurchase) =>
    purchase.needsHome
      ? [NEEDS_HOME_PLACE]
      : [
          ...new Set(
            purchase.lines.map((line) => line.envelopeId ?? FREE_PLACE),
          ),
        ];
  const counts = ofKind.reduce<Map<string, number>>(
    (acc, purchase) =>
      placesOf(purchase).reduce(
        (inner, id) => inner.set(id, (inner.get(id) ?? 0) + 1),
        acc,
      ),
    new Map(),
  );
  const filterId =
    spendEnvelope !== null && counts.has(spendEnvelope) ? spendEnvelope : null;
  const placeName = (id: string) =>
    id === NEEDS_HOME_PLACE
      ? SPEND_FILTER_WORDS.needsHome
      : id === FREE_PLACE
        ? SPEND_FILTER_WORDS.freeToSpend
        : nameOf(id);
  const filterEnvelopeId =
    filterId === NEEDS_HOME_PLACE || filterId === FREE_PLACE ? null : filterId;

  const amountTop = getAmountTop(ofKind);
  const low = spendMin !== null && spendMin < amountTop ? spendMin : 0;
  const committedAmount: AmountEnds = [
    low,
    Math.max(low, Math.min(spendMax ?? amountTop, amountTop)),
  ];
  const amount = amountDraft ?? committedAmount;
  const isAmountOn = isAmountShown && (amount[0] > 0 || amount[1] < amountTop);

  const showEnvelope = (envelopeId: string | null) => {
    showSpendEnvelope(envelopeId);
    resetPaging();
  };
  const showKind = (kind: SpendKind | null) => {
    showSpendKind(kind);
    showSpendAmount(null, null);
    resetPaging();
  };
  const showSources = (ids: string[]) => {
    showSpendFrom(ids);
    resetPaging();
  };
  const commitAmount = ([low, high]: AmountEnds) => {
    setAmountDraft(null);
    showSpendAmount(low > 0 ? low : null, high < amountTop ? high : null);
    resetPaging();
  };
  const clearFilters = () => {
    showSpendKind(null);
    showSpendFrom([]);
    showSpendEnvelope(null);
    showSpendAmount(null, null);
    resetPaging();
  };
  const removeFilter = (key: string) => {
    if (key === 'kind') showKind(null);
    if (key === 'from') showSources([]);
    if (key === 'envelope') showEnvelope(null);
    if (key === 'amount') commitAmount([0, amountTop]);
  };

  const hasBar =
    purchases.length >= RUNWAY_SEARCH_THRESHOLD ||
    kindCounts.notCounted > 0 ||
    kindCounts.moneyIn > 0 ||
    sources.size >= 2 ||
    counts.size >= 2;
  const needle = hasBar ? query.trim().toLowerCase() : '';
  const searched = needle !== '' && kindId === null ? purchases : ofKind;
  const matches = searched.filter(
    (purchase) =>
      (filterId === null || placesOf(purchase).includes(filterId)) &&
      (sourceIds.length === 0 || sourceIds.includes(getSourceId(purchase))) &&
      (!isAmountOn ||
        (Math.abs(purchase.amountCents) >= amount[0] &&
          Math.abs(purchase.amountCents) < amount[1] + DOLLAR)) &&
      (needle === '' ||
        `${getPurchaseTitle(purchase, nameOf, isHidden)} ${purchase.label ?? ''} ${purchase.merchant ?? ''} ${purchase.bankName ?? ''} ${purchase.note ?? ''} ${paidWithOf(purchase) ?? ''} ${purchase.lines.map((line) => (line.envelopeId === null ? SPEND_WORDS.freeToSpend : nameOf(line.envelopeId))).join(' ')} ${isHidden ? '' : formatCents(Math.abs(purchase.amountCents))}`
          .toLowerCase()
          .includes(needle)),
  );
  const showOnItsWay =
    kindId === 'moneyIn' &&
    onItsWay.length > 0 &&
    needle === '' &&
    sourceIds.length === 0 &&
    filterId === null &&
    !isAmountOn;
  const visible = matches.slice(0, shown);
  const groups = groupByDay(visible);
  const isRecent = spendPeriod === DEFAULT_SPEND_PERIOD;
  const currentMonth = toMonthKey(today);
  const startMonth = toMonthKey(startDate ?? today - 365 * DAY_MS);
  const isQuickPeriod = (SPEND_PERIODS as readonly string[]).includes(
    spendPeriod,
  );
  const olderChoices = listMonths(startMonth, getPreviousMonth(currentMonth))
    .reverse()
    .slice(0, 120)
    .filter(
      (month) =>
        month === spendPeriod ||
        recentFrom === null ||
        getMonthStart(month) < recentFrom ||
        allSpendPurchases.some(
          (purchase) => toMonthKey(purchase.date) === month,
        ),
    );
  const periodLabel = isQuickPeriod
    ? SPEND_PERIOD_LABELS[spendPeriod as keyof typeof SPEND_PERIOD_LABELS]
    : monthFormat.format(range.from);
  const periodOptions = SPEND_PERIODS.map((value) => ({
    value: value as string,
    label: SPEND_PERIOD_LABELS[value],
  }));
  const monthOptions = olderChoices.map((month) => ({
    value: month,
    label: monthFormat.format(getMonthStart(month)),
  }));

  const countedCount = purchases.length - kindCounts.notCounted;
  const kindOptions = [
    {
      value: '',
      label: SPEND_WORDS.all,
      detail: String(countedCount),
      ariaLabel: `${SPEND_WORDS.all}, ${countedCount}`,
    },
    ...shownKinds.map((kind) => ({
      value: kind as string,
      label: SPEND_FILTER_WORDS.kinds[kind],
      detail: String(kindCounts[kind]),
      ariaLabel: `${SPEND_FILTER_WORDS.kinds[kind]}, ${kindCounts[kind]}`,
    })),
  ];
  const toSourceOption = ([id, { name, count }]: [
    string,
    { name: string; count: number },
  ]) => {
    const card = cards.find((entry) => entry.id === id);
    const account = accounts.find((entry) => entry.id === id);
    return {
      value: id,
      label: name,
      detail: String(count),
      ariaLabel: `${name}, ${count}`,
      icon: card ? (
        <BankDot name={card.issuer} linkId={card.linkId} />
      ) : account ? (
        <BankDot name={account.institution} linkId={account.linkId} />
      ) : id === CASH_SOURCE ? (
        <Wallet
          className='text-muted-foreground size-5 shrink-0'
          aria-hidden='true'
        />
      ) : undefined,
      isCard: card !== undefined,
      isCash: id === CASH_SOURCE,
    };
  };
  const allSourceOptions = [...sources.entries()]
    .map(toSourceOption)
    .sort(
      (a, b) =>
        Number(a.isCash) - Number(b.isCash) || a.label.localeCompare(b.label),
    );
  const cardOptions = allSourceOptions.filter((option) => option.isCard);
  const accountOptions = allSourceOptions.filter((option) => !option.isCard);
  const sourceSections = [
    { title: SPEND_FILTER_WORDS.cards, options: cardOptions },
    { title: SPEND_FILTER_WORDS.accounts, options: accountOptions },
  ].filter((section) => section.options.length > 0);
  const formatDollars = (cents: number) =>
    formatCents(cents).replace(/\.00$/, '');
  const activeFilters = [
    ...(kindId === null
      ? []
      : [{ key: 'kind', label: SPEND_FILTER_WORDS.kinds[kindId] }]),
    ...(sourceIds.length === 0
      ? []
      : [
          {
            key: 'from',
            label:
              sourceIds.length === 1
                ? (sources.get(sourceIds[0])?.name ?? SPEND_WORDS.cashOrTyped)
                : `${sources.get(sourceIds[0])?.name ?? SPEND_WORDS.cashOrTyped} and ${sourceIds.length - 1} more`,
          },
        ]),
    ...(filterId === null
      ? []
      : [{ key: 'envelope', label: placeName(filterId) }]),
    ...(isAmountOn
      ? [
          {
            key: 'amount',
            label: SPEND_FILTER_WORDS.amountChip(
              formatDollars(amount[0]),
              formatDollars(amount[1]),
            ),
          },
        ]
      : []),
  ];
  const filterOptions = [
    {
      value: '',
      label: SPEND_WORDS.all,
      detail: String(ofKind.length),
      ariaLabel: `${SPEND_WORDS.all}, ${ofKind.length}`,
    },
    ...[NEEDS_HOME_PLACE, FREE_PLACE].flatMap((id) => {
      const count = counts.get(id);
      return count === undefined
        ? []
        : [
            {
              value: id,
              label: placeName(id),
              detail: String(count),
              ariaLabel: `${placeName(id)}, ${count}`,
            },
          ];
    }),
    ...[...counts.entries()]
      .filter(([id]) => id !== NEEDS_HOME_PLACE && id !== FREE_PLACE)
      .map(([id, count]) => ({
        value: id,
        label: nameOf(id),
        emoji: looks.get(id)?.emoji ?? undefined,
        detail: String(count),
        ariaLabel: `${nameOf(id)}, ${count}`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];

  const isFirstRun =
    allSpendPurchases.length === 0 && purchases.length === 0 && isRecent;
  const periodChip =
    isLoaded && !isFirstRun ? (
      <ScopeChip label={periodLabel} title={SPEND_PERIOD_WORDS.period}>
        {(close) => (
          <>
            <PillGroup
              label={SPEND_PERIOD_WORDS.period}
              options={periodOptions}
              value={isQuickPeriod ? spendPeriod : null}
              onChange={(value) => {
                showSpendPeriod(value);
                close();
              }}
            />
            {monthOptions.length > 0 && (
              <div className='space-y-1.5'>
                <p className='text-muted-foreground text-xs'>
                  {SPEND_PERIOD_WORDS.months}
                </p>
                <PillGroup
                  label={SPEND_PERIOD_WORDS.months}
                  options={monthOptions}
                  value={isQuickPeriod ? null : spendPeriod}
                  onChange={(value) => {
                    showSpendPeriod(value);
                    close();
                  }}
                />
              </div>
            )}
          </>
        )}
      </ScopeChip>
    ) : null;

  const getPeriodLine = () =>
    range.to > today
      ? SPEND_WORDS.since(formatDateOrdinalUTC(range.from))
      : SPEND_WORDS.span(
          formatDateOrdinalUTC(range.from),
          formatDateOrdinalUTC(range.to - DAY_MS),
        );

  const getBody = () => {
    if (periodFailedFor === range.key && !isPeriodReady) {
      return (
        <p className='text-muted-foreground text-sm'>
          {SPEND_PERIOD_WORDS.failed}
        </p>
      );
    }
    if (!isLoaded || !isPeriodReady) {
      return (
        <p className='text-muted-foreground text-sm'>{SPEND_WORDS.loading}</p>
      );
    }
    if (isFirstRun) {
      return (
        <EmptyCard icon={<Wallet className='h-5 w-5' />}>
          {SPEND_WORDS.empty}
        </EmptyCard>
      );
    }
    return (
      <div className={join('space-y-4', SHORT_PHONE_CLASS.tighter)}>
        <div>
          <p className='text-muted-foreground text-xs'>
            {kindId === 'moneyIn' && SPEND_FILTER_WORDS.cameIn}
            {kindId === 'refunds' && SPEND_FILTER_WORDS.cameBack}
            {kindId !== 'moneyIn' &&
              kindId !== 'refunds' &&
              SPEND_PERIOD_WORDS.total}
          </p>
          <p className='text-3xl font-semibold tracking-tight tabular-nums'>
            <SensitiveValue>
              {kindId === 'moneyIn' || kindId === 'refunds'
                ? `+${formatCents(getInTotal(ofKind))}`
                : formatCents(total)}
            </SensitiveValue>
          </p>
          <p className='text-muted-foreground text-sm'>{getPeriodLine()}</p>
        </div>
        {isTrackingLevel(level) && (
          <SpendWaitingCard homelessCount={homelessCount} />
        )}
        {hasBar && (
          <FilterBar
            query={query}
            onQueryChange={(text) => {
              setQuery(text);
              setShown(SPEND_PAGE_SIZE);
            }}
            searchPlaceholder={
              isQuickPeriod ? SPEND_WORDS.search : `Search ${periodLabel}`
            }
            filterLabel={SPEND_FILTER_WORDS.label}
            activeFilters={activeFilters}
            onRemoveFilter={removeFilter}
            onClearFilters={clearFilters}
            doneLabel={SPEND_FILTER_WORDS.show(matches.length)}
            compactDoneLabel={SPEND_FILTER_WORDS.showShort(matches.length)}
          >
            {shownKinds.length > 0 && (
              <FilterSection title={SPEND_FILTER_WORDS.kind}>
                <PillGroup
                  label={SPEND_FILTER_WORDS.kind}
                  options={kindOptions}
                  value={kindId ?? ''}
                  onChange={(value) =>
                    showKind(value === '' ? null : (value as SpendKind))
                  }
                />
              </FilterSection>
            )}
            {sources.size >= 2 &&
              sourceSections.map((section) => {
                const own = new Set(section.options.map((o) => o.value));
                return (
                  <FilterSection key={section.title} title={section.title}>
                    <MultiPillGroup
                      label={section.title}
                      options={section.options}
                      values={sourceIds.filter((id) => own.has(id))}
                      onChange={(ids) =>
                        showSources([
                          ...sourceIds.filter((id) => !own.has(id)),
                          ...ids,
                        ])
                      }
                    />
                  </FilterSection>
                );
              })}
            {isAmountShown && ofKind.length >= 2 && (
              <FilterSection title={SPEND_FILTER_WORDS.amount}>
                <div className='flex justify-between text-sm tabular-nums'>
                  <span>{formatDollars(amount[0])}</span>
                  <span>{formatDollars(amount[1])}</span>
                </div>
                <RangeSlider
                  label={SPEND_FILTER_WORDS.amountLabel}
                  handleLabels={[
                    SPEND_FILTER_WORDS.minLabel,
                    SPEND_FILTER_WORDS.maxLabel,
                  ]}
                  min={0}
                  max={amountTop}
                  step={DOLLAR}
                  value={amount}
                  onChange={setAmountDraft}
                  onCommit={commitAmount}
                  formatValue={formatDollars}
                  className='-mx-3'
                />
              </FilterSection>
            )}
            {counts.size >= 2 && (
              <FilterSection title={SPEND_FILTER_WORDS.where}>
                <PillGroup
                  label={SPEND_FILTER_WORDS.where}
                  options={filterOptions}
                  value={filterId ?? ''}
                  onChange={(value) =>
                    showEnvelope(value === '' ? null : value)
                  }
                />
              </FilterSection>
            )}
          </FilterBar>
        )}
        {hasBar && <PaydayCodeLookup query={query} />}
        {doors.length > 0 && (
          <ActionRow
            hasChevron
            icon={onlyDoor?.icon ?? <Layers />}
            label={onlyDoor?.label ?? doorsLabel}
            subtitle={onlyDoor !== undefined ? onlyDoor.subtitle : doorsLine}
            ariaLabel={
              onlyDoor === undefined && waitingLines.length > 1
                ? `${doorsLabel}. ${waitingLines.join('. ')}`
                : undefined
            }
            onClick={onlyDoor?.onClick ?? (() => setIsDoorsOpen(true))}
          />
        )}
        {showOnItsWay && (
          <div className='space-y-2'>
            <SectionDivider
              label={SPEND_FILTER_WORDS.onItsWay}
              trailing={
                <HelpTip title={SPEND_FILTER_WORDS.onItsWay}>
                  <p>{SPEND_FILTER_WORDS.onItsWayIntro}</p>
                </HelpTip>
              }
            />
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {onItsWay.map(({ purchase, heldBy }) => (
                <PurchaseRow
                  key={purchase.id}
                  purchase={purchase}
                  looks={looks}
                  paidWith={paidWithOf(purchase)}
                  emptyWhere={
                    heldBy === null
                      ? SPEND_FILTER_WORDS.onItsWayPending
                      : SPEND_FILTER_WORDS.waitingFor(
                          paidWithOf(heldBy) ?? SPEND_FILTER_WORDS.otherAccount,
                        )
                  }
                  onOpen={() => openPurchase(purchase.id)}
                />
              ))}
            </ul>
          </div>
        )}
        {matches.length === 0 &&
        (showOnItsWay ||
          (hasBar && findCodesIn(query).length > 0)) ? null : matches.length ===
          0 ? (
          <p className='text-muted-foreground text-sm'>
            {ofKind.length === 0 && kindId === null
              ? SPEND_PERIOD_WORDS.emptyPeriod
              : SPEND_WORDS.noMatch}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.label} className='space-y-2'>
              <SectionDivider label={group.label} />
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {group.rows.map((purchase) => (
                  <PurchaseRow
                    key={purchase.id}
                    purchase={purchase}
                    looks={looks}
                    paidWith={paidWithOf(purchase)}
                    isUnsorted={
                      purchase.needsHome &&
                      (purchase.amountCents > 0 ||
                        filterId === NEEDS_HOME_PLACE)
                    }
                    emptyWhere={getEmptyWhere(purchase)}
                    isGlance
                    onOpen={() => openPurchase(purchase.id)}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
        {matches.length > visible.length && (
          <ShowMoreButton
            onClick={() => setShown((current) => current + SPEND_PAGE_SIZE)}
          >
            Show {Math.min(SPEND_PAGE_SIZE, matches.length - visible.length)}{' '}
            more
          </ShowMoreButton>
        )}
      </div>
    );
  };

  return (
    <div className={join('space-y-4', SHORT_PHONE_CLASS.tighter)}>
      <SectionHeader
        title={SPEND_WORDS.title}
        action={
          <div className='flex items-center gap-2'>
            {periodChip}
            <div
              ref={addRef}
              className={join('shrink-0', SHORT_PHONE_CLASS.onlyShort)}
            >
              <Button
                type='button'
                size='stripped'
                rounded='full'
                aria-label={SPEND_WORDS.newPurchase}
                className='h-10 min-w-10 shrink-0 gap-1.5 px-3 text-sm font-medium max-[359px]:px-0'
                onClick={openForm}
              >
                <ShoppingBag className='h-5 w-5' aria-hidden='true' />
                <span className='max-[359px]:hidden'>
                  {SPEND_WORDS.addShort}
                </span>
              </Button>
            </div>
          </div>
        }
      />
      {getBody()}
      <div className={isAddGone ? undefined : SHORT_PHONE_CLASS.onlyTall}>
        <FloatingAction
          label={SPEND_WORDS.newPurchase}
          icon={<ShoppingBag className='h-5 w-5' aria-hidden='true' />}
          onClick={openForm}
        />
      </div>
      {isDoorsOpen && (
        <FormSheet
          isOpen
          isDrawerWhenShort
          onClose={() => setIsDoorsOpen(false)}
          title={doorsLabel}
        >
          <div className='pb-4'>
            <ActionGroup isRoomy>
              {doors.map((door) => (
                <ActionRow
                  key={door.id}
                  isGrouped
                  isRoomy
                  hasChevron
                  icon={door.icon}
                  label={door.label}
                  subtitle={door.subtitle}
                  onClick={() => {
                    setIsDoorsOpen(false);
                    door.onClick();
                  }}
                />
              ))}
            </ActionGroup>
          </div>
        </FormSheet>
      )}
      {isGroupsOpen && <GroupsScreen onClose={closeGroups} />}
      {openedDeposit !== null && (
        <MoneyInSheet
          key={openedDeposit.id}
          purchase={openedDeposit}
          onClose={closePurchase}
        />
      )}
      {purchaseId !== null && openedDeposit === null && (
        <PurchaseScreen
          key={purchaseId}
          purchaseId={purchaseId}
          onClose={closePurchase}
        />
      )}
      {formKey !== null && (
        <PurchaseForm
          key={formKey}
          isOpen
          presetEnvelopeId={filterEnvelopeId}
          onClose={() => setFormKey(null)}
        />
      )}
    </div>
  );
}

export default SpendScreen;
