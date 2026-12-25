import { useState } from 'react';
import { Loader, Wallet } from 'lucide-react';

import EmptyCard from '@/components/EmptyCard';
import NewGroupRow from '@apps/runway/components/NewGroupRow';
import StoppedHoldingList from '@apps/runway/components/StoppedHoldingList';
import FloatingAction from '@/components/FloatingAction';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import { GROUP_WORDS, RUNWAY_SEARCH_THRESHOLD } from '@apps/runway/constants';
import GroupHeading from '@apps/runway/components/GroupHeading';
import GroupSheet from '@apps/runway/forms/GroupSheet';
import {
  useGroupFigures,
  useIncomeDaysPerMonth,
  useNotBegunIds,
} from '@apps/runway/hooks/useGroupFigures';
import { toMonthlyEnvelopeCents } from '@apps/runway/engine/groups';
import { withExtras } from '@apps/runway/engine/parts';
import SectionHeader from '@/components/SectionHeader';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import EnvelopeForm from '@apps/runway/forms/EnvelopeForm';
import {
  selectEnvelopes,
  selectPairedBy,
  selectIsPlanItemsLoaded,
  selectIsMovesLoaded,
  selectIsRecordsReady,
  selectStance,
  selectRefillWaitingIds,
} from '@apps/runway/store/selectors/runwaySelectors';
import { describePairedBy } from '@apps/runway/utils/fundingText';
import GroupTotalHelp from '@apps/runway/components/GroupTotalHelp';
import PlanBulkActions, {
  PlanSelectHeader,
} from '@apps/runway/components/PlanBulkActions';
import PlanTotal from '@apps/runway/components/PlanTotal';
import { usePlanSelection } from '@apps/runway/hooks/usePlanSelection';
import {
  isCountedAt,
  usePriorityDial,
} from '@apps/runway/hooks/usePriorityDial';
import { usePlanTotals } from '@apps/runway/hooks/useGroupFigures';
import { describePlanTotal } from '@apps/runway/utils/billText';
import EnvelopeTile from '@apps/runway/components/EnvelopeTile';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { isEnvelopeFull } from '@apps/runway/engine/convertItem';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { useShortItems } from '@apps/runway/hooks/useShortItems';

function EnvelopesScreen() {
  const today = todayAsUtcDate(useNow(60_000));
  const shortById = new Map(
    useShortItems(today).map((short) => [short.itemId, short]),
  );
  const balances = useAppSelector(selectBalances);
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  const { isHidden } = useValuesHidden();
  const isLoaded = useAppSelector(
    (state) =>
      selectIsPlanItemsLoaded(state) &&
      selectIsMovesLoaded(state) &&
      selectIsRecordsReady(state),
  );
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const pairedBy = useAppSelector((state) => selectPairedBy(state, today));
  const { addRequest, clearAdd } = useRunwayUrlState();
  const [formKey, setFormKey] = useState<number | null>(null);
  const isRequested = addRequest === 'envelope';
  const [query, setQuery] = useState('');
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const { dial } = usePriorityDial();
  const figuresByGroup = useGroupFigures(today, dial);
  const total = usePlanTotals(today, dial).envelopes;
  const stance = useAppSelector(selectStance);
  const totalFigure = describePlanTotal(
    { kind: 'monthly', total },
    dial,
    envelopes.length > 0,
  );

  const selection = usePlanSelection(
    'envelopes',
    envelopes.map(({ item }) => item.id),
  );
  const isSelecting = selection.isActive;
  const hasSearch = envelopes.length >= RUNWAY_SEARCH_THRESHOLD;
  const needle = hasSearch ? query.trim().toLowerCase() : '';
  const groupIds = new Set(figuresByGroup.map(({ id }) => id));
  const isShown = ({ version }: (typeof envelopes)[number]) =>
    version.payload.name.toLowerCase().includes(needle);
  const getIncomeDays = useIncomeDaysPerMonth(today);
  const getFigureCents = ({ item, version }: (typeof envelopes)[number]) => {
    if (
      !isHidden &&
      isEnvelopeFull(
        version.payload.maxCents,
        balances.assignedByItem[item.id] ?? 0,
        waitingIds.has(item.id),
      )
    ) {
      return 0;
    }
    const funding = withExtras(version.payload);
    const eachTime = funding.amount.kind === 'exact' ? funding.amount.cents : 0;
    return (
      toMonthlyEnvelopeCents(funding, getIncomeDays(version.payload.funding)) ??
      eachTime
    );
  };
  const byFigure = (rows: typeof envelopes) =>
    rows
      .map((row) => ({ row, cents: getFigureCents(row) }))
      .sort((a, b) => b.cents - a.cents)
      .map(({ row }) => row);
  const visible = byFigure(envelopes.filter(isShown));
  const notBegun = useNotBegunIds(today);
  const isLater = ({ item }: (typeof envelopes)[number]) =>
    notBegun.has(item.id);
  const isIdle = (row: (typeof envelopes)[number]) =>
    !isLater(row) && row.version.payload.funding.cadence.kind === 'none';
  const isLive = (row: (typeof envelopes)[number]) =>
    !isLater(row) && !isIdle(row);
  const later = visible
    .filter(isLater)
    .sort((a, b) => a.version.effectiveFrom - b.version.effectiveFrom);
  const idle = visible.filter(isIdle);
  const sections = figuresByGroup
    .map((figures) => ({
      figures,
      cents: figures.envelopesTotal.total.highCents,
      rows: byFigure(figures.envelopes.filter(isLive).filter(isShown)),
    }))
    .filter(
      ({ figures, rows }) =>
        rows.length > 0 ||
        (!isSelecting &&
          needle === '' &&
          figures.envelopes.some((row) => !isLive(row))),
    )
    .sort((a, b) => b.cents - a.cents);
  const ungrouped = visible.filter(
    (row) =>
      isLive(row) &&
      (row.version.payload.groupId === null ||
        !groupIds.has(row.version.payload.groupId)),
  );

  const getList = (rows: typeof envelopes) => (
    <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
      {rows.map(({ item, version }) => (
        <EnvelopeTile
          key={item.id}
          hasKeptInMark
          short={shortById.get(item.id)}
          itemId={item.id}
          envelope={version.payload}
          cents={balances.assignedByItem[item.id] ?? 0}
          startsOn={version.effectiveFrom}
          pairedNote={describePairedBy(pairedBy[item.id] ?? [])}
          today={today}
          isFaded={!isCountedAt(version.payload.priority, dial)}
          dial={dial}
          select={
            isSelecting
              ? {
                  checked: selection.ids.has(item.id),
                  onChange: () => selection.toggle([item.id]),
                }
              : undefined
          }
          onHold={() => selection.begin([item.id])}
        />
      ))}
    </ul>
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
    if (envelopes.length === 0) {
      return (
        <EmptyCard icon={<Wallet className='h-5 w-5' />}>
          Envelopes hold money for groceries, gas and the like.
        </EmptyCard>
      );
    }
    return (
      <div className='space-y-3'>
        {isHidden && envelopes.some(({ item }) => shortById.has(item.id)) && (
          <NeedsALookRow />
        )}
        {hasSearch && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder='Search envelopes'
          />
        )}
        {visible.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            No envelope matches that.
          </p>
        ) : (
          <>
            {sections.map(({ figures, rows }) => (
              <div key={figures.id} className='space-y-2'>
                <GroupHeading
                  figures={figures}
                  kind='envelopes'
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
                  onHold={() =>
                    selection.begin(rows.map(({ item }) => item.id))
                  }
                />
                {rows.length > 0 && getList(rows)}
              </div>
            ))}
            {ungrouped.length > 0 && (
              <div className='space-y-2'>
                {sections.length > 0 && (
                  <SectionDivider label={GROUP_WORDS.ungroupedEnvelopes} />
                )}
                {getList(ungrouped)}
              </div>
            )}
            {idle.length > 0 && (
              <div className='space-y-2'>
                <SectionDivider label={GROUP_WORDS.envelopesIdle} />
                {getList(idle)}
              </div>
            )}
            {later.length > 0 && (
              <div className='space-y-2'>
                <SectionDivider label={GROUP_WORDS.startingLater} />
                {getList(later)}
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
          view='envelopes'
          tickedIds={selection.ticked}
          allIds={visible.map(({ item }) => item.id)}
          onToggle={selection.toggle}
          onDone={selection.exit}
        />
      ) : (
        <SectionHeader
          title='Envelopes'
          action={
            isLoaded && totalFigure ? (
              <PlanTotal
                figure={totalFigure}
                dial={dial}
                help={
                  <GroupTotalHelp
                    total={total}
                    hasRange={total.total.lowCents !== total.total.highCents}
                    stance={stance}
                  />
                }
              />
            ) : undefined
          }
        />
      )}
      {getBody()}
      {isLoaded && !isSelecting && envelopes.length >= 2 && (
        <NewGroupRow view='envelopes' />
      )}
      {isLoaded && !isSelecting && (
        <StoppedHoldingList kind='envelope' today={today} />
      )}
      {isSelecting ? (
        <PlanBulkActions
          view='envelopes'
          ticked={envelopes
            .filter(({ item }) => selection.ids.has(item.id))
            .map(({ item, version }) => ({
              itemId: item.id,
              name: version.payload.name,
              payload: version.payload,
            }))}
          onSaved={(saved, failed) =>
            failed.length === 0 ? selection.exit() : selection.toggle(saved)
          }
        />
      ) : (
        <FloatingAction
          label='Add an envelope'
          icon={<Wallet className='h-5 w-5' aria-hidden='true' />}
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
      {(formKey !== null || isRequested) && (
        <EnvelopeForm
          key={formKey ?? 'requested'}
          isOpen
          title='Envelope'
          onClose={() => {
            setFormKey(null);
            clearAdd();
          }}
        />
      )}
    </div>
  );
}

export default EnvelopesScreen;
