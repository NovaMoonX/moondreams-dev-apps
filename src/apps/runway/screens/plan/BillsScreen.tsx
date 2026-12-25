import { useState, type CSSProperties } from 'react';
import { isCardFeeGroup } from '@apps/runway/engine/cardFees';
import { Loader, Receipt, X } from 'lucide-react';

import EmptyCard from '@/components/EmptyCard';
import InlineNotice from '@/components/InlineNotice';
import NewGroupRow from '@apps/runway/components/NewGroupRow';
import StoppedHoldingList from '@apps/runway/components/StoppedHoldingList';
import FloatingAction from '@/components/FloatingAction';
import LazyMount from '@/components/LazyMount';
import RevealChip from '@/components/RevealChip';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  BILL_WORDS,
  GROUP_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { useAutoChecks } from '@apps/runway/hooks/useAutoPay';
import DueBillsCard from '@apps/runway/components/DueBillsCard';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import BillRow, { BillSheet } from '@apps/runway/components/BillRow';
import PlanBulkActions, {
  PlanSelectHeader,
} from '@apps/runway/components/PlanBulkActions';
import PlanTotal from '@apps/runway/components/PlanTotal';
import { usePlanSelection } from '@apps/runway/hooks/usePlanSelection';
import {
  isCountedAt,
  usePriorityDial,
} from '@apps/runway/hooks/usePriorityDial';
import UndatedBillsRow from '@apps/runway/components/UndatedBillsRow';
import GroupTotalHelp from '@apps/runway/components/GroupTotalHelp';
import GroupHeading from '@apps/runway/components/GroupHeading';
import {
  useGroupFigures,
  useNotBegunIds,
  usePlanTotals,
} from '@apps/runway/hooks/useGroupFigures';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { listComingChanges } from '@apps/runway/engine/horizonLinks';
import { selectAllCards } from '@apps/runway/store/selectors/runwaySelectors';
import { getBillPreset, setBillPreset } from '@apps/runway/utils/billPreset';
import {
  describeComingHeadline,
  toPlanChange,
} from '@apps/runway/utils/comingChangeText';
import type { BillPayment } from '@apps/runway/engine/demands';
import { toMonthlyRange } from '@apps/runway/engine/groups';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import type { BillSealed, Stance } from '@apps/runway/types';
import BillForm from '@apps/runway/forms/BillForm';
import {
  describePlanTotal,
  getBillStartsOn,
  isUndatedBill,
} from '@apps/runway/utils/billText';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { describeLateShort } from '@apps/runway/utils/homeCards';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useDueCostRows } from '@apps/runway/hooks/useDueCostRows';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import GroupSheet from '@apps/runway/forms/GroupSheet';
import {
  selectBills,
  selectBillPayments,
  selectGroups,
  selectIsMovesLoaded,
  selectIsPlanItemsLoaded,
  selectIsRecordsReady,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getCardNamer } from '@apps/runway/engine/pairing';

const ROWS_PER_CHUNK = 12;
const ESTIMATED_ROW_HEIGHT = 69;

/** The figure a bill's row leads with (a usual month, or the payment when it has no regular beat), so rows sort by what they show. */
const getRowFigureCents = (
  bill: BillSealed,
  payment: BillPayment | null,
  stance: Stance,
) => {
  const cents =
    payment && !payment.paid
      ? payment.totalCents
      : pick(
          effectiveStance(stance, bill.stanceOverride),
          bill.amount,
          'expense',
        );
  return (
    toMonthlyRange({ lowCents: cents, highCents: cents }, bill.timing.schedule)
      ?.highCents ?? cents
  );
};

function BillsScreen() {
  const today = todayAsUtcDate(useNow(60_000));
  const isLoaded = useAppSelector(
    (state) =>
      selectIsPlanItemsLoaded(state) &&
      selectIsMovesLoaded(state) &&
      selectIsRecordsReady(state),
  );
  const bills = useAppSelector((state) => selectBills(state, today));
  const lookahead = useDeferredLookahead(today, isLoaded);
  const dueCosts = useDueCostRows(lookahead, today);
  const dueBills = useDueBillEntries(lookahead, today);
  const billShorts = useBillShorts(today, lookahead, dueBills);
  const { isHidden } = useValuesHidden();
  const shownShorts = isHidden ? [] : billShorts;
  const { checks } = useAutoChecks();
  const hasDue = dueBills.length + dueCosts.length + checks.length > 0;
  const groups = useAppSelector((state) => selectGroups(state, today));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const stance = useAppSelector(selectStance);
  const versions = useAppSelector((state) => state.runway.versions);
  const billIds = new Set(bills.map(({ item }) => item.id));
  const versionsByBill = versions
    .filter((version) => billIds.has(version.itemId))
    .reduce<Map<string, typeof versions>>(
      (byId, version) =>
        byId.set(version.itemId, [
          ...(byId.get(version.itemId) ?? []),
          version,
        ]),
      new Map(),
    );
  const getAnchors = (itemId: string) =>
    (versionsByBill.get(itemId) ?? []).flatMap((version) =>
      version.kind === 'bill' ? [version.payload.timing.schedule.anchor] : [],
    );
  const cardNamer = getCardNamer(useAppSelector(selectAllCards));
  const getComingLine = (itemId: string, endedAt: number | null) => {
    const coming = listComingChanges(
      versionsByBill.get(itemId) ?? [],
      itemId,
      today,
      endedAt,
    ).find((change) => change.kind !== 'start');
    return coming
      ? describeComingHeadline(toPlanChange(coming), cardNamer)
      : null;
  };
  const {
    addRequest,
    clearAdd,
    openItem,
    closeOpenItem,
    showPlanSection,
    openDueBill,
    isUndatedBillsOnly,
    openUndatedBills,
    closeUndatedBills,
  } = useRunwayUrlState();
  const [formKey, setFormKey] = useState<number | null>(null);
  const isRequested = addRequest === 'bill';
  const [query, setQuery] = useState('');
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [openBillId, setOpenBillId] = useState<string | null>(null);
  const [openDueOn, setOpenDueOn] = useState<number | null>(null);

  const hasSearch = bills.length >= RUNWAY_SEARCH_THRESHOLD;
  const needle = hasSearch ? query.trim().toLowerCase() : '';
  const groupIds = new Set(groups.map(({ item }) => item.id));
  const listed = bills
    .map(({ item, version }) => {
      const payment =
        (payments[item.id] ?? []).find((entry) => entry.dueOn >= today) ?? null;
      const { groupId } = version.payload;
      return {
        item,
        startsOn: getBillStartsOn(
          version.effectiveFrom,
          version.payload.timing.schedule,
          getAnchors(item.id),
          today,
        ),
        comingLine: getComingLine(item.id, item.endedAt ?? null),
        payload: version.payload,
        payment,
        groupId: groupId !== null && groupIds.has(groupId) ? groupId : null,
        figureCents: getRowFigureCents(version.payload, payment, stance),
      };
    })
    .sort((a, b) => b.figureCents - a.figureCents);
  const selection = usePlanSelection(
    'bills',
    listed.map(({ item }) => item.id),
  );
  const isSelecting = selection.isActive;
  const undated = listed.filter(({ payload }) => isUndatedBill(payload));
  const isNarrowed = isUndatedBillsOnly && undated.length > 0;
  const isAllDated = isUndatedBillsOnly && undated.length === 0;
  const isShown = ({ payload, payment }: (typeof listed)[number]) =>
    (!isNarrowed || isUndatedBill(payload)) &&
    `${payload.name} ${payment ? formatDateOrdinalUTC(payment.dueOn) : ''}`
      .toLowerCase()
      .includes(needle);
  const { dial } = usePriorityDial();
  const totals = usePlanTotals(today, dial);
  const total = totals.bills;
  const totalFigure = describePlanTotal(
    { kind: 'monthly', total: totals.plannedBills },
    dial,
    bills.length > 0,
  );
  const visible = listed.filter(isShown);
  const notBegun = useNotBegunIds(today);
  const isLater = ({ item }: (typeof listed)[number]) => notBegun.has(item.id);
  const later = visible
    .filter(isLater)
    .sort((a, b) => a.startsOn - b.startsOn || b.figureCents - a.figureCents);
  const figuresByGroup = useGroupFigures(today, dial);
  const sections = figuresByGroup
    .map((figures) => ({
      figures,
      cents: figures.plannedBillsTotal.total.highCents,
      rows: listed
        .filter((entry) => entry.groupId === figures.id && !isLater(entry))
        .filter(isShown),
    }))
    .sort((a, b) => b.cents - a.cents)
    .filter(
      ({ figures, rows }) =>
        rows.length > 0 ||
        (!isSelecting &&
          needle === '' &&
          !isNarrowed &&
          !isCardFeeGroup(figures.id) &&
          (figures.bills.length +
            figures.envelopes.length +
            figures.goals.length ===
            0 ||
            listed.some(
              (entry) => entry.groupId === figures.id && isLater(entry),
            ))),
    );
  const ungrouped = visible.filter(
    (entry) => entry.groupId === null && !isLater(entry),
  );
  const openBill = listed.find(
    ({ item }) => item.id === (openBillId ?? openItem?.itemId),
  );
  const shownDueOn =
    openBillId === null
      ? (shownShorts.find(({ itemId }) => itemId === openBill?.item.id)
          ?.openDueOn ??
        dueBills.find(({ billId }) => billId === openBill?.item.id)?.dueOn ??
        null)
      : openDueOn;
  const shownPayment =
    (openBill &&
      payments[openBill.item.id]?.find(
        (entry) => entry.dueOn === shownDueOn,
      )) ??
    openBill?.payment ??
    null;
  const getLateLine = (billId: string) => {
    const short = shownShorts.find(({ itemId }) => itemId === billId);
    return short?.late
      ? describeLateShort(short.late, short.shortCents, false)
      : null;
  };
  const openRow = (billId: string, dueOn: number | null) => {
    setOpenBillId(billId);
    setOpenDueOn(dueOn);
  };
  const getOpenStep = () => {
    if (!openBill) return undefined;
    const isUndated = isUndatedBill(openBill.payload);
    if (openBillId !== null) return isNarrowed && isUndated ? 'due' : undefined;
    const step = openItem?.step ?? undefined;
    if (step === 'moveDue') return 'due';
    return step === 'due' && !isUndated ? undefined : step;
  };

  const getCard = (rows: typeof visible) => (
    <div className='border-border divide-border bg-card divide-y rounded-2xl border'>
      {Array.from(
        { length: Math.ceil(rows.length / ROWS_PER_CHUNK) },
        (_, index) =>
          rows.slice(index * ROWS_PER_CHUNK, (index + 1) * ROWS_PER_CHUNK),
      ).map((chunk, index) => (
        <div
          key={chunk[0].item.id}
          data-item-ids={chunk.map(({ item }) => item.id).join(' ')}
          className='defer-offscreen'
          style={
            {
              '--defer-size': `${chunk.length * ESTIMATED_ROW_HEIGHT}px`,
            } as CSSProperties
          }
        >
          <LazyMount
            eager={index === 0}
            estimatedHeight={chunk.length * ESTIMATED_ROW_HEIGHT}
          >
            <ul className='divide-border divide-y'>
              {chunk.map(({ item, payload, payment, startsOn, comingLine }) => (
                <BillRow
                  key={item.id}
                  hasKeptInMark
                  itemId={item.id}
                  bill={payload}
                  payment={payment}
                  startsOn={startsOn}
                  comingLine={comingLine}
                  lateLine={getLateLine(item.id)}
                  planStance={stance}
                  today={today}
                  onOpen={() => openRow(item.id, null)}
                  select={
                    isSelecting
                      ? {
                          checked: selection.ids.has(item.id),
                          onChange: () => selection.toggle([item.id]),
                        }
                      : undefined
                  }
                  onHold={() => selection.begin([item.id])}
                  isFaded={!isCountedAt(payload.priority, dial)}
                />
              ))}
            </ul>
          </LazyMount>
        </div>
      ))}
    </div>
  );

  const getBody = () => {
    if (!isLoaded) {
      return (
        <Loader
          className='text-muted-foreground h-5 w-5 animate-spin'
          role='status'
          aria-label='Loading'
        />
      );
    }
    if (bills.length === 0) {
      return (
        <div className='space-y-3'>
          <DueBillsCard
            lookahead={lookahead}
            today={today}
            onOpenBill={openRow}
            overflow='unfold'
          />
          <EmptyCard icon={<Receipt className='h-5 w-5' />}>
            Bills set money aside before they are due.
          </EmptyCard>
        </div>
      );
    }
    return (
      <div className='space-y-3'>
        {isHidden && billShorts.length > 0 && <NeedsALookRow />}
        {!isNarrowed && !isSelecting && (
          <DueBillsCard
            lookahead={lookahead}
            today={today}
            onOpenBill={openRow}
            overflow='unfold'
          />
        )}
        {hasDue && !isNarrowed && !isSelecting && (
          <SectionDivider label={BILL_WORDS.allBills} />
        )}
        {isAllDated && !isSelecting && (
          <InlineNotice
            tone='success'
            onDismiss={closeUndatedBills}
            dismissLabel={BILL_WORDS.showAllBills}
          >
            {BILL_WORDS.allDated}
          </InlineNotice>
        )}
        {undated.length > 0 &&
          !isSelecting &&
          (isNarrowed || !isHidden) &&
          (isNarrowed ? (
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='min-w-0'>
                <p className='font-medium'>
                  {undated.length === 1
                    ? BILL_WORDS.undatedOne(undated[0].payload.name)
                    : BILL_WORDS.undatedMany(undated.length)}
                </p>
              </div>
              <RevealChip
                icon={<X className='h-3.5 w-3.5' aria-hidden='true' />}
                onClick={closeUndatedBills}
              >
                {BILL_WORDS.showAllBills}
              </RevealChip>
            </div>
          ) : (
            <UndatedBillsRow
              names={undated.map(({ payload }) => payload.name)}
              onOpen={() =>
                undated.length === 1
                  ? openDueBill(undated[0].item.id)
                  : openUndatedBills()
              }
            />
          ))}
        {hasSearch && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder='Search bills'
          />
        )}
        {visible.length === 0 ? (
          <p className='text-muted-foreground text-sm'>No bill matches that.</p>
        ) : (
          <>
            {sections.map(({ figures, rows }) => (
              <div key={figures.id} className='space-y-2'>
                <GroupHeading
                  figures={figures}
                  kind='bills'
                  onOpen={() => setOpenGroupId(figures.id)}
                  select={
                    isSelecting
                      ? {
                          ticked: rows.filter(({ item }) =>
                            selection.ids.has(item.id),
                          ).length,
                          total: rows.length,
                          onToggle: () =>
                            selection.toggle(rows.map(({ item }) => item.id)),
                        }
                      : undefined
                  }
                  onHold={
                    rows.length > 0
                      ? () => selection.begin(rows.map(({ item }) => item.id))
                      : undefined
                  }
                />
                {rows.length > 0 && getCard(rows)}
              </div>
            ))}
            {ungrouped.length > 0 && (
              <div className='space-y-2'>
                {sections.length > 0 && (
                  <SectionDivider label={GROUP_WORDS.ungrouped} />
                )}
                {getCard(ungrouped)}
              </div>
            )}
            {later.length > 0 && (
              <div className='space-y-2'>
                <SectionDivider label={GROUP_WORDS.startingLater} />
                {getCard(later)}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className='space-y-4'>
      {isSelecting ? (
        <PlanSelectHeader
          view='bills'
          tickedIds={selection.ticked}
          allIds={visible.map(({ item }) => item.id)}
          onToggle={selection.toggle}
          onDone={selection.exit}
        />
      ) : (
        <SectionHeader
          title='Bills'
          action={
            isLoaded && totalFigure ? (
              <PlanTotal
                figure={totalFigure}
                dial={dial}
                help={
                  <GroupTotalHelp
                    total={total}
                    hasRange={total.total.lowCents !== total.total.highCents}
                    hasOwnStance={totals.hasOwnStance}
                    stance={stance}
                  />
                }
              />
            ) : undefined
          }
        />
      )}
      {getBody()}
      {isLoaded && !isSelecting && !isNarrowed && bills.length >= 2 && (
        <NewGroupRow view='bills' />
      )}
      {isLoaded && !isSelecting && (
        <StoppedHoldingList kind='bill' today={today} />
      )}
      {isSelecting ? (
        <PlanBulkActions
          view='bills'
          ticked={listed
            .filter(({ item }) => selection.ids.has(item.id))
            .map(({ item, payload }) => ({
              itemId: item.id,
              name: payload.name,
              payload,
            }))}
          onSaved={(saved, failed) =>
            failed.length === 0 ? selection.exit() : selection.toggle(saved)
          }
        />
      ) : (
        <FloatingAction
          label='Add a bill'
          icon={<Receipt className='h-5 w-5' aria-hidden='true' />}
          onClick={() => setFormKey((current) => (current ?? 0) + 1)}
        />
      )}
      {openGroupId !== null && (
        <GroupSheet
          groupId={openGroupId}
          today={today}
          dial={dial}
          onClose={() => setOpenGroupId(null)}
        />
      )}
      {openBill && (
        <BillSheet
          key={openBill.item.id}
          billId={openBill.item.id}
          bill={openBill.payload}
          payment={shownPayment}
          planStance={stance}
          today={today}
          startsAtStep={getOpenStep()}
          presetEventId={openItem?.eventId ?? undefined}
          onClose={() => {
            setOpenBillId(null);
            if (openItem === null) return;
            closeOpenItem();
            if (openItem.returnTo !== null)
              void showPlanSection(openItem.returnTo);
          }}
        />
      )}
      {(formKey !== null || isRequested) && (
        <BillForm
          key={formKey ?? 'requested'}
          isOpen
          title='Bill'
          preset={isRequested ? (getBillPreset() ?? undefined) : undefined}
          onClose={() => {
            setBillPreset(null);
            setFormKey(null);
            clearAdd();
          }}
        />
      )}
    </div>
  );
}

export default BillsScreen;
