import { useValuesHidden } from '@/hooks/useValuesHidden';
import { isSavingFor } from '@apps/runway/engine/pace';
import { useState, type ReactNode } from 'react';
import { ArrowUpDown, Info, ListOrdered, Loader, Search } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import EmptyCard from '@/components/EmptyCard';
import FoldedSection from '@/components/FoldedSection';
import LazyMount from '@/components/LazyMount';
import SearchInput from '@/components/SearchInput';
import SensitiveValue from '@/components/SensitiveValue';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import BillRow, { BillSheet } from '@apps/runway/components/BillRow';
import EnvelopeTile from '@apps/runway/components/EnvelopeTile';
import GoalRow from '@apps/runway/components/GoalRow';
import HorizonRow from '@apps/runway/components/HorizonRow';
import PriorityMark from '@apps/runway/components/PriorityMark';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { getBillShort } from '@apps/runway/utils/billFill';
import { describeLateShort } from '@apps/runway/utils/homeCards';
import {
  BILL_WORDS,
  BY_PRIORITY_WORDS,
  PLAN_OVERVIEW_WORDS,
  PRIORITIES_WORDS,
  PRIORITY_LABELS,
  PRIORITY_MEANINGS,
  SHORT_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isEnvelopeFull } from '@apps/runway/engine/convertItem';
import { getPartRows } from '@apps/runway/engine/priorities';
import { useNotBegunIds } from '@apps/runway/hooks/useGroupFigures';
import { useGoalPaces } from '@apps/runway/hooks/useGoalPaces';
import { usePriorityMonthly } from '@apps/runway/hooks/usePlanOverview';
import {
  usePriorityOrder,
  type PriorityRow,
} from '@apps/runway/hooks/usePriorityOrder';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { useShortItems } from '@apps/runway/hooks/useShortItems';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectHeldByItem,
  selectPairedBy,
  selectRefillWaitingIds,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  EnvelopeSealed,
  GoalSealed,
  MoneyRange,
  Priority,
} from '@apps/runway/types';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { getBillStartsOn, isUndatedBill } from '@apps/runway/utils/billText';
import { isIdleItem } from '@apps/runway/utils/changeText';
import { describePairedBy } from '@apps/runway/utils/fundingText';

const ROWS_PER_CHUNK = 12;
/** Below this a plan's lanes are read in one or two screens. */
const SEARCH_FROM = 8;
const ESTIMATED_ROW_HEIGHT = 69;

const toPart = <P extends EnvelopeSealed | GoalSealed>(
  row: PriorityRow,
  payload: P,
): P => {
  const parts = getPartRows(row.itemId, payload);
  if (parts.length === 0) return payload;
  const part = parts.find((entry) => entry.rowId === row.rowId);
  // The lane says the level, so a part needs no "· must" after its name.
  if (!part) return { ...payload, extras: null };
  return {
    ...payload,
    priority: part.tier,
    funding: {
      ...payload.funding,
      amount: { kind: 'exact' as const, cents: part.cents },
    },
    extras: null,
  };
};

const describeTotal = ({ lowCents, highCents }: MoneyRange) =>
  lowCents === highCents
    ? formatCentsShort(highCents)
    : `${formatCentsShort(lowCents)} to ${formatCentsShort(highCents)}`;

/** Each lane's month is what the dial adds at its level over the level above, so the lanes add up to the plan's total. */
const useLaneTotals = (today: number): Record<Priority, MoneyRange> => {
  const must = usePriorityMonthly(today, 'must');
  const should = usePriorityMonthly(today, 'should');
  const want = usePriorityMonthly(today, 'want');
  const minus = (total: MoneyRange, above: MoneyRange) => ({
    lowCents: Math.max(0, total.lowCents - above.lowCents),
    highCents: Math.max(0, total.highCents - above.highCents),
  });
  return {
    must,
    should: minus(should, must),
    want: minus(want, should),
  };
};

function HeadingButton({
  label,
  isPressed,
  onClick,
  children,
}: {
  label: string;
  isPressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type='button'
      variant='secondary'
      size='icon'
      rounded='full'
      className="relative size-8 min-w-8 shrink-0 p-0 before:absolute before:-inset-1 before:content-['']"
      aria-label={label}
      aria-pressed={isPressed}
      title={label}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function ByPriorityView() {
  const today = todayAsUtcDate(useNow(60_000));
  const { openMoreEntry, showPlanSection } = useRunwayUrlState();
  const {
    isLoaded,
    bills,
    envelopes,
    goals,
    horizons,
    payments,
    rows,
    order,
    lookahead,
  } = usePriorityOrder(today);
  const { isHidden } = useValuesHidden();
  const dueBills = useDueBillEntries(lookahead, today);
  const billShorts = useBillShorts(today, lookahead, dueBills);
  const facts = useBillFillFacts(today, lookahead);
  const shorts = useShortItems(today);
  const totals = useLaneTotals(today);
  const balances = useAppSelector(selectBalances);
  const heldByItem = useAppSelector(selectHeldByItem);
  const pairedBy = useAppSelector((state) => selectPairedBy(state, today));
  const stance = useAppSelector(selectStance);
  const versions = useAppSelector((state) => state.runway.versions);
  const paces = useGoalPaces(today);
  const notBegun = useNotBegunIds(today);
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [openBillId, setOpenBillId] = useState<string | null>(null);

  const billById = new Map(bills.map((bill) => [bill.item.id, bill]));
  const envelopeById = new Map(
    envelopes.map((entry) => [entry.item.id, entry]),
  );
  const goalById = new Map(goals.map((entry) => [entry.item.id, entry]));
  const horizonById = new Map(horizons.map((entry) => [entry.item.id, entry]));
  const paceById = new Map(paces.map((entry) => [entry.item.id, entry.pace]));
  // While amounts are hidden the rows are drawn as if nothing were short, and one row says to look.
  const shownShorts = isHidden ? [] : shorts;
  const shortById = new Map(shownShorts.map((short) => [short.itemId, short]));

  const getNextPayment = (billId: string) =>
    (payments[billId] ?? []).find((entry) => entry.dueOn >= today) ?? null;

  const getLateLine = (billId: string) => {
    const short = billShorts.find(({ itemId }) => itemId === billId);
    return short?.late && !isHidden
      ? describeLateShort(short.late, short.shortCents, false)
      : null;
  };

  /** Whether the bill's own row says it is short or needs a date. */
  const isSaidByBill = (billId: string) => {
    const bill = billById.get(billId);
    if (!bill) return false;
    if (isUndatedBill(bill.version.payload)) return true;
    if (getLateLine(billId) !== null) return true;
    return !isHidden && getBillShort(billId, facts) !== null;
  };

  /** Starts later, full, completed or not being saved for. */
  const isIdle = ({ itemId, kind }: PriorityRow) => {
    if (notBegun.has(itemId)) return true;
    if (kind === 'goal')
      return (
        paceById.get(itemId)?.isComplete === true ||
        isIdleItem(goalById.get(itemId)?.version.payload)
      );
    const envelope = envelopeById.get(itemId)?.version.payload;
    return (
      envelope !== undefined &&
      (isIdleItem(envelope) ||
        isEnvelopeFull(
          envelope.maxCents,
          heldByItem[itemId] ?? 0,
          waitingIds.has(itemId),
        ))
    );
  };

  const isNoted = (row: PriorityRow) =>
    row.kind === 'bill' ? isSaidByBill(row.itemId) : shortById.has(row.itemId);

  // A part's shortfall is said once, on the item's own row.
  const shortOf = (row: PriorityRow) =>
    row.rowId === row.itemId ? (shortById.get(row.itemId) ?? null) : null;

  // The same test the goal's row draws its "short by" line on.
  const isBehindGoal = (goalId: string) => {
    const entry = goalById.get(goalId);
    const pace = paceById.get(goalId);
    return (
      !isHidden &&
      !!entry &&
      entry.version.effectiveFrom <= today &&
      isSavingFor(entry.version.payload) &&
      entry.version.payload.funding.amount.kind !== 'rest' &&
      !pace?.isComplete &&
      pace?.state === 'behind'
    );
  };

  const isShortRow = (row: PriorityRow) => {
    if (row.rowId !== row.itemId) return false;
    if (row.kind === 'goal' && isBehindGoal(row.itemId)) return true;
    if (row.kind !== 'bill') return shortById.has(row.itemId);
    return (
      !isHidden &&
      (getLateLine(row.itemId) !== null ||
        getBillShort(row.itemId, facts) !== null)
    );
  };

  const renderRow = (row: PriorityRow) => {
    if (row.kind === 'bill') {
      const bill = billById.get(row.itemId);
      if (!bill) return null;
      const { item, version } = bill;
      return (
        <BillRow
          bill={version.payload}
          billId={item.id}
          itemId={item.id}
          payment={getNextPayment(item.id)}
          lateLine={getLateLine(item.id)}
          planStance={stance}
          today={today}
          startsOn={getBillStartsOn(
            version.effectiveFrom,
            version.payload.timing.schedule,
            versions.flatMap((entry) =>
              entry.kind === 'bill' && entry.itemId === item.id
                ? [entry.payload.timing.schedule.anchor]
                : [],
            ),
            today,
          )}
          onOpen={() => setOpenBillId(item.id)}
          isGlance
        />
      );
    }
    if (row.kind === 'envelope') {
      const entry = envelopeById.get(row.itemId);
      if (!entry) return null;
      return (
        <EnvelopeTile
          itemId={row.itemId}
          isPart={row.rowId !== row.itemId}
          envelope={toPart(row, entry.version.payload)}
          cents={balances.assignedByItem[row.itemId] ?? 0}
          pairedNote={describePairedBy(pairedBy[row.itemId] ?? [])}
          today={today}
          startsOn={entry.version.effectiveFrom}
          short={shortOf(row)}
          isGlance
        />
      );
    }
    if (row.kind === 'goal') {
      const entry = goalById.get(row.itemId);
      const pace = paceById.get(row.itemId);
      if (!entry || !pace) return null;
      return (
        <GoalRow
          goalId={row.itemId}
          isPart={row.rowId !== row.itemId}
          goal={toPart(row, entry.version.payload)}
          pace={pace}
          heldCents={heldByItem[row.itemId] ?? 0}
          today={today}
          startsLine={
            entry.version.effectiveFrom > today
              ? BILL_WORDS.startsOn(
                  formatDateOrdinalUTC(entry.version.effectiveFrom),
                )
              : null
          }
          short={shortOf(row)}
          isGlance
        />
      );
    }
    const horizon = horizonById.get(row.itemId);
    if (!horizon) return null;
    return (
      <HorizonRow
        itemId={row.itemId}
        horizon={horizon.version.payload}
        today={today}
        stance={stance}
        hasFigureWord
        isGlance
      />
    );
  };

  const total = rows.size;
  const hasSearch = total >= SEARCH_FROM;
  const needle = hasSearch && isSearching ? query.trim().toLowerCase() : '';
  const isFound = (row: PriorityRow) =>
    !needle || row.name.toLowerCase().includes(needle);
  const lanes = order.sections.map((section) => {
    const all = section.items
      .flatMap((item) => rows.get(item.itemId) ?? [])
      .filter((row) => !isIdle(row) || isNoted(row));
    return {
      tier: section.tier,
      short: all.filter(isShortRow).length,
      shown: all.filter(isFound),
    };
  });
  const idleRows = order.sections
    .flatMap((section) =>
      section.items.flatMap((item) => rows.get(item.itemId) ?? []),
    )
    .filter((row) => isIdle(row) && !isNoted(row) && isFound(row));
  const openBill = openBillId === null ? undefined : billById.get(openBillId);
  const isWarned =
    shorts.length > 0 || paces.some(({ track }) => track === 'behind');

  if (!isLoaded) {
    return (
      <Loader
        className='text-muted-foreground h-5 w-5 animate-spin'
        role='status'
        aria-label='Loading'
      />
    );
  }
  if (total === 0) {
    return (
      <EmptyCard
        icon={<ListOrdered className='h-5 w-5' />}
        action={
          <Button
            type='button'
            variant='secondary'
            onClick={() => void showPlanSection('bills')}
          >
            {BY_PRIORITY_WORDS.addBill}
          </Button>
        }
      >
        {PRIORITIES_WORDS.empty}
      </EmptyCard>
    );
  }

  return (
    <div className='space-y-3 [@media(max-height:599px)]:space-y-1'>
      {isHidden && isWarned && <NeedsALookRow />}
      <div className='flex items-start gap-2'>
        <p className='text-muted-foreground flex min-w-0 flex-1 items-start gap-2 text-sm'>
          <Info className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
          <span>{BY_PRIORITY_WORDS.lightPay}</span>
        </p>
        {hasSearch && (
          <HeadingButton
            label={PRIORITIES_WORDS.searchPlaceholder}
            isPressed={isSearching}
            onClick={() => {
              setIsSearching(!isSearching);
              setQuery('');
            }}
          >
            <Search className='h-4 w-4' aria-hidden='true' />
          </HeadingButton>
        )}
        {total > 1 && (
          <HeadingButton
            label={BY_PRIORITY_WORDS.change}
            onClick={() => void openMoreEntry('priorities')}
          >
            <ArrowUpDown className='h-4 w-4' aria-hidden='true' />
          </HeadingButton>
        )}
      </div>
      {hasSearch && isSearching && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={PRIORITIES_WORDS.searchPlaceholder}
          autoFocus
          isCompact
        />
      )}
      {lanes
        .filter((lane) => lane.shown.length > 0)
        .map((lane, laneIndex) => (
          <section
            key={lane.tier}
            aria-label={PRIORITY_LABELS[lane.tier]}
            className='border-border bg-card rounded-2xl border'
          >
            <div className='border-border flex items-center gap-2 border-b px-3 py-2 [@media(max-height:599px)]:py-0.5'>
              <PriorityMark kind={lane.tier} />
              <h3 className='min-w-0 flex-1'>
                <span className='block leading-5 font-semibold'>
                  {PRIORITY_LABELS[lane.tier]}
                </span>
                <span className='text-muted-foreground block text-xs [@media(max-height:599px)]:hidden'>
                  {PRIORITY_MEANINGS[lane.tier]}
                </span>
              </h3>
              <p className='shrink-0 text-right'>
                {totals[lane.tier].highCents > 0 && (
                  <SensitiveValue className='block leading-5 font-semibold whitespace-nowrap'>
                    {describeTotal(totals[lane.tier])}
                  </SensitiveValue>
                )}
                <span className='text-muted-foreground block text-xs'>
                  {[
                    totals[lane.tier].highCents > 0
                      ? PLAN_OVERVIEW_WORDS.monthly
                      : PLAN_OVERVIEW_WORDS.nothingYet,
                    lane.short > 0 ? SHORT_WORDS.count(lane.short) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </p>
            </div>
            <div className='divide-border divide-y'>
              {Array.from(
                { length: Math.ceil(lane.shown.length / ROWS_PER_CHUNK) },
                (_, chunk) => {
                  const part = lane.shown.slice(
                    chunk * ROWS_PER_CHUNK,
                    (chunk + 1) * ROWS_PER_CHUNK,
                  );
                  return (
                    <LazyMount
                      key={chunk}
                      eager={laneIndex === 0 && chunk === 0}
                      estimatedHeight={part.length * ESTIMATED_ROW_HEIGHT}
                    >
                      <div className='divide-border divide-y'>
                        {part.map((row) => (
                          <ul key={row.rowId}>{renderRow(row)}</ul>
                        ))}
                      </div>
                    </LazyMount>
                  );
                },
              )}
            </div>
          </section>
        ))}
      {needle &&
        idleRows.length === 0 &&
        lanes.every((lane) => lane.shown.length === 0) && (
          <p className='text-muted-foreground text-sm'>
            {PRIORITIES_WORDS.noMatch}
          </p>
        )}
      {idleRows.length > 0 && (
        <FoldedSection
          key={needle ? 'found' : 'all'}
          label={BY_PRIORITY_WORDS.idle}
          count={idleRows.length}
          isInitiallyOpen={needle !== ''}
        >
          <div className='border-border bg-card divide-border divide-y rounded-2xl border'>
            {idleRows.map((row) => (
              <ul key={row.rowId}>{renderRow(row)}</ul>
            ))}
          </div>
        </FoldedSection>
      )}
      {openBill && (
        <BillSheet
          key={openBill.item.id}
          billId={openBill.item.id}
          bill={openBill.version.payload}
          payment={getNextPayment(openBill.item.id)}
          planStance={stance}
          today={today}
          onClose={() => setOpenBillId(null)}
        />
      )}
    </div>
  );
}

export default ByPriorityView;
