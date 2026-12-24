import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useState } from 'react';
import { ArrowUpDown, Info, ListOrdered, Loader } from 'lucide-react';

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
import ShortNote from '@apps/runway/components/ShortNote';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { getBillShort } from '@apps/runway/utils/billFill';
import { describeLateShort } from '@apps/runway/utils/homeCards';
import {
  BILL_WORDS,
  BY_PRIORITY_WORDS,
  PAYDAY_WORDS,
  PLAN_OVERVIEW_WORDS,
  PRIORITIES_WORDS,
  PRIORITY_LABELS,
  PRIORITY_MEANINGS,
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
/** Below this a plan's lanes are read in one or two screens, and the search would only push the first row down. */
const SEARCH_FROM = 12;
const ESTIMATED_ROW_HEIGHT = 69;

const toPart = <P extends EnvelopeSealed | GoalSealed>(
  row: PriorityRow,
  payload: P,
): P => {
  const parts = getPartRows(row.itemId, payload);
  if (parts.length === 0) return payload;
  const part = parts.find((entry) => entry.rowId === row.rowId);
  if (!part) return { ...payload, name: row.name, extras: null };
  return {
    ...payload,
    name: row.name,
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
  const [openBillId, setOpenBillId] = useState<string | null>(null);

  const billById = new Map(bills.map((bill) => [bill.item.id, bill]));
  const envelopeById = new Map(
    envelopes.map((entry) => [entry.item.id, entry]),
  );
  const goalById = new Map(goals.map((entry) => [entry.item.id, entry]));
  const horizonById = new Map(horizons.map((entry) => [entry.item.id, entry]));
  const paceById = new Map(paces.map((entry) => [entry.item.id, entry.pace]));
  const shortById = new Map(shorts.map((short) => [short.itemId, short]));

  const getNextPayment = (billId: string) =>
    (payments[billId] ?? []).find((entry) => entry.dueOn >= today) ?? null;

  const getLateLine = (billId: string) => {
    const short = billShorts.find(({ itemId }) => itemId === billId);
    return short?.late
      ? describeLateShort(short.late, short.shortCents, isHidden)
      : null;
  };

  /** Whether the bill's own row says it is short or needs a date. */
  const isSaidByBill = (billId: string) => {
    const bill = billById.get(billId);
    if (!bill) return false;
    if (isUndatedBill(bill.version.payload)) return true;
    if (getLateLine(billId) !== null) return true;
    return getBillShort(billId, facts) !== null;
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

  const getNote = (row: PriorityRow) => {
    // An event's row says it itself; a part's note sits under the item's own row.
    if (row.kind === 'horizon' || row.rowId !== row.itemId) return null;
    const short = row.kind === 'bill' ? undefined : shortById.get(row.itemId);
    if (short)
      return (
        <li>
          <ShortNote short={short} />
        </li>
      );
    if (row.kind !== 'goal') return null;
    const startsOn = goalById.get(row.itemId)?.version.effectiveFrom ?? 0;
    return startsOn > today ? (
      <li className='text-muted-foreground pr-3 pb-2 pl-16 text-sm'>
        {BILL_WORDS.startsOn(formatDateOrdinalUTC(startsOn))}
      </li>
    ) : null;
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
      />
    );
  };

  const total = rows.size;
  const hasSearch = total >= SEARCH_FROM;
  const needle = hasSearch ? query.trim().toLowerCase() : '';
  const isFound = (row: PriorityRow) =>
    !needle || row.name.toLowerCase().includes(needle);
  const lanes = order.sections.map((section) => {
    const all = section.items
      .flatMap((item) => rows.get(item.itemId) ?? [])
      .filter((row) => !isIdle(row) || isNoted(row));
    return {
      tier: section.tier,
      notes: all.filter((row) => row.rowId === row.itemId && isNoted(row))
        .length,
      shown: all.filter(isFound),
    };
  });
  const idleRows = order.sections
    .flatMap((section) =>
      section.items.flatMap((item) => rows.get(item.itemId) ?? []),
    )
    .filter((row) => isIdle(row) && !isNoted(row) && isFound(row));
  const openBill = openBillId === null ? undefined : billById.get(openBillId);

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
    <div className='space-y-3'>
      <p className='text-muted-foreground flex items-start gap-2 text-sm'>
        <Info className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
        <span>{BY_PRIORITY_WORDS.lightPay}</span>
      </p>
      {total > 1 && (
        <Button
          type='button'
          variant='secondary'
          className='w-full gap-2'
          onClick={() => void openMoreEntry('priorities')}
        >
          <ArrowUpDown className='h-4 w-4' aria-hidden='true' />
          {BY_PRIORITY_WORDS.change}
        </Button>
      )}
      {hasSearch && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={PRIORITIES_WORDS.searchPlaceholder}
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
            <div className='border-border flex items-center gap-2 border-b px-3 py-2'>
              <PriorityMark kind={lane.tier} />
              <h3 className='min-w-0 flex-1'>
                <span className='block leading-5 font-semibold'>
                  {PRIORITY_LABELS[lane.tier]}
                </span>
                <span className='text-muted-foreground block text-xs'>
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
                    lane.notes > 0 ? PAYDAY_WORDS.notes(lane.notes) : null,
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
                          <ul key={row.rowId}>
                            {renderRow(row)}
                            {getNote(row)}
                          </ul>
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
              <ul key={row.rowId}>
                {renderRow(row)}
                {getNote(row)}
              </ul>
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
