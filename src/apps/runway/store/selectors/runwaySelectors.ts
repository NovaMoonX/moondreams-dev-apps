import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import {
  buildComingDays,
  getOneTimePayLineIds,
  getPairedByBill,
  describeDay,
  type ComingDay,
  getDayPairingMap,
  withDayPairings,
} from '@apps/runway/engine/comingDays';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  getLinkHistoryRanges,
  toHistoryPurchases,
} from '@apps/runway/engine/mergeMatch';
import { isCardFeeBill } from '@apps/runway/engine/cardFees';
import { toItemLooks } from '@apps/runway/engine/itemLooks';
import { getItemLogos, getPurchaseBrands } from '@apps/runway/engine/itemLogos';
import { brandLogoUrl } from '@/utils/brandLogoUtils';
import { getSyncedBrandsByKey } from '@apps/runway/engine/purchaseBrands';
import { getBankLogoSrc } from '@apps/runway/utils/bankLogo';
import { getTwinMergingIds } from '@apps/runway/engine/emailTwins';
import {
  selectAllPurchases,
  selectEmailTwins,
} from '@apps/runway/store/selectors/emailSelectors';
import {
  getBillProgress,
  getCostPaid,
  getRecordsSinceStart,
  getSettledKey,
  isListed,
  planAllBillPayments,
  resolveAllHorizonItems,
  resolveBills,
  resolveComingDays,
  resolveEnvelopes,
  resolveHorizonItems,
  type ResolvedBill,
  type ResolvedEnvelope,
  type ResolvedHorizon,
} from '@apps/runway/engine/figures';
import {
  findHistoryDuplicates,
  makeIsLinkHistory,
} from '@apps/runway/engine/linkHistory';
import {
  findLostDeposits,
  findMoneyInAsks,
  findPendingHolds,
  getDayKeyDate,
  getDepositsByDay,
  isQuietBySorting,
  listNeedsHome,
  toNeedsHomeSections,
  type NeedsHomeMove,
} from '@apps/runway/engine/needsHomeList';
import {
  getAccountHoldings,
  getHolderById,
  getMainAccountId,
  getPullAccounts,
  keepPullAccountId,
} from '@apps/runway/engine/accounts';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectBalanceInputs,
  selectLedgerOnlyBalances as selectBalances,
} from '@apps/runway/store/selectors/balanceSelectors';
import { deriveHeldByItem } from '@apps/runway/engine/closings';
import {
  selectClosingBase,
  selectIsWindowLoaded,
  selectRecentFrom,
} from '@apps/runway/store/selectors/historySelectors';
import {
  getEffectiveSplit,
  getRecordChain,
  type EffectiveSplit,
} from '@apps/runway/engine/correct';
import { getEarliestPeriodStart } from '@apps/runway/engine/calendar';
import { buildDraft, type Draft } from '@apps/runway/engine/draft';
import {
  NO_PROGRESS,
  type BillProgressInput,
} from '@apps/runway/engine/progress';
import { compareDays, planBillPayments } from '@apps/runway/engine/demands';
import {
  isShownPayment,
  toShownPayments,
} from '@apps/runway/utils/shownPayments';
import { getCostNameKey, getCostShareKey } from '@apps/runway/engine/parts';
import { hashOverride, hashText } from '@apps/runway/engine/fingerprint';
import {
  getFixedByBill,
  getHorizonExtraByItem,
} from '@apps/runway/engine/billShare';
import {
  getFundingRunsOf,
  getStretchesOf,
} from '@apps/runway/engine/billStretches';
import {
  listHorizonPayments,
  type CostPayment,
} from '@apps/runway/engine/horizon';
import {
  getChangesOnlyDoneOn,
  getItemEnds,
  getItemStops,
} from '@apps/runway/engine/horizonLinks';
import { capEnding } from '@apps/runway/engine/endings';
import { getGoalStretches } from '@apps/runway/engine/goalTimeline';
import { findReturning } from '@apps/runway/engine/stretch';
import {
  getLatestRefillMark,
  getRefillBelowCents,
  getRefillWaitingIds,
  isStillWaiting,
  readRefillMark,
  type RefillEnvelope,
} from '@apps/runway/engine/refill';
import { collectItemMoney } from '@apps/runway/engine/itemMoney';
import { resolve, resolveCurrentOrNext } from '@apps/runway/engine/resolve';
import {
  getEffectiveRest,
  getGoalCover,
  type GoalCover,
} from '@apps/runway/engine/horizonGoal';
import { effectiveStance, pick, readStance } from '@apps/runway/engine/stance';
import { LOOKAHEAD_MONTHS, PRIORITIES } from '@apps/runway/constants';
import { addUtcMonths, DAY_MS } from '@apps/runway/engine/dates';
import {
  buildOverdueDays,
  getDepositDays,
  getListedDays,
  toChainsByDay,
  toSplitsByDay,
  type ListedDay,
} from '@apps/runway/engine/depositDays';
import {
  findAccountPairs,
  findLostPairs,
  findPurchaseMatches,
  isBankMove,
  isOwnMoveKind,
} from '@apps/runway/engine/matching';
import { needsNewHome } from '@apps/runway/engine/rules';
import { getOpenRoutes } from '@apps/runway/engine/routes';
import { readHomePins } from '@apps/runway/utils/homePins';
import { readHomeSections } from '@apps/runway/utils/homeSections';
import type {
  BillFundedBy,
  BillVersion,
  Cents,
  DateOnly,
  DayOverrideSealed,
  OpenDay,
  OpenRecord,
  Pairing,
  EnvelopeSealed,
  EnvelopeVersion,
  PairingAmount,
  FundingRule,
  GoalSealed,
  OpenPurchase,
  PurchasePairKind,
  GoalVersion,
  GroupVersion,
  HorizonSealed,
  HorizonVersion,
  OpenVersion,
  PayLineVersion,
  PlanItemDoc,
  RefillMarkPatch,
  SourceVersion,
  Stance,
} from '@apps/runway/types';
import { OVERDUE_DAYS } from '@apps/runway/engine/engineConstants';

const selectItems = (state: RootState) => state.runway.items;

const selectVersions = (state: RootState) => state.runway.versions;
const selectOn = (_state: RootState, on: number) => on;

/** Every item the plan has had, by the name on its newest version, in name order. */
export const selectItemNames = createSelector([selectVersions], (versions) => {
  const newest = versions.reduce<Map<string, OpenVersion>>((acc, version) => {
    const seen = acc.get(version.itemId);
    return seen && seen.createdAt >= version.createdAt
      ? acc
      : acc.set(version.itemId, version);
  }, new Map());
  const result = [...newest.values()]
    .map((version) => ({ id: version.itemId, name: version.payload.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return result;
});

export const selectIsPlanItemsLoaded = (state: RootState) =>
  state.runway.isItemsLoaded && state.runway.isVersionsLoaded;

export const selectIsDaysLoaded = (state: RootState) => {
  const from = selectRecentFrom(state);
  return from !== null && state.runway.daysFrom === from;
};

export interface ResolvedPayLine {
  item: PlanItemDoc;
  version: PayLineVersion;
}

export interface ResolvedSource {
  item: PlanItemDoc;
  version: SourceVersion;
  payLines: ResolvedPayLine[];
}

const isPayLine = (version: OpenVersion): version is PayLineVersion =>
  version.kind === 'payLine';
const isSource = (version: OpenVersion): version is SourceVersion =>
  version.kind === 'source';

/** Each bill no longer on the lists on `on` (archived, or past its last day), by id, with when it stopped. */
export const selectStoppedBills = createSelector(
  [selectItems, selectOn],
  (items, on) =>
    Object.fromEntries(
      items
        .filter((item) => item.kind === 'bill' && !isListed(item, on))
        .map(({ id, archivedAt, endedAt }) => [id, { archivedAt, endedAt }]),
    ) as Readonly<
      Record<string, { archivedAt: number | null; endedAt: DateOnly | null }>
    >,
);

/** The income in the plan on a date, each source with its pay lines: what is in force then, or the first version that starts later. */
export const selectResolvedPlan = createSelector(
  [selectItems, selectVersions, selectOn],
  (items, versions, on): ResolvedSource[] => {
    const sourceVersions = versions.filter(isSource);
    const payLineVersions = versions.filter(isPayLine);
    const live = [...items]
      .filter((item) => isListed(item, on))
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

    const result = live
      .filter((item) => item.kind === 'source')
      .flatMap((item) => {
        const version = resolveCurrentOrNext(sourceVersions, item.id, on);
        if (!version) return [];
        const payLines = live
          .filter(
            (line) => line.kind === 'payLine' && line.parentId === item.id,
          )
          .flatMap((line) => {
            const lineVersion = resolveCurrentOrNext(
              payLineVersions,
              line.id,
              on,
            );
            return lineVersion ? [{ item: line, version: lineVersion }] : [];
          });
        return [{ item, version, payLines }];
      });
    return result;
  },
);

export interface PairedBy {
  sourceName: string;
  amount: PairingAmount;
}

/** For each bill, envelope or goal a pairing names, the sources that send it money and how much: a pairing replaces the item's own rule on that source's income days. */
export const selectPairedBy = createSelector(
  [selectResolvedPlan],
  (plan): Record<string, PairedBy[]> => {
    const entries = plan.flatMap(({ version, payLines }) => {
      const sets = payLines.map(({ version: line }) =>
        line.payload.pairings.length > 0
          ? line.payload.pairings
          : version.payload.pairings,
      );
      const used = sets.length > 0 ? sets : [version.payload.pairings];
      return used.flatMap((pairings) =>
        pairings.map((pairing) => ({
          targetItemId: pairing.targetItemId,
          sourceName: version.payload.name,
          amount: pairing.amount,
        })),
      );
    });
    const result = entries.reduce<Record<string, PairedBy[]>>(
      (acc, { targetItemId, sourceName, amount }) => {
        const own = acc[targetItemId] ?? [];
        const key = JSON.stringify([sourceName, amount]);
        const isSeen = own.some(
          (entry) => JSON.stringify([entry.sourceName, entry.amount]) === key,
        );
        return isSeen
          ? acc
          : { ...acc, [targetItemId]: [...own, { sourceName, amount }] };
      },
      {},
    );
    return result;
  },
);

export const selectSettledKey = (state: RootState) =>
  getSettledKey(state.runway.days);

const toSet = (key: string) => new Set(key === '' ? [] : key.split(','));

/** The income days ahead, computed from schedules each time the plan changes and never stored. A day that is confirmed or marked not arrived is no longer coming. */
export const selectDayPairings = createSelector(
  [(state: RootState) => state.runway.days],
  getDayPairingMap,
);

export const selectComingDays = createSelector(
  [selectItems, selectVersions, selectOn, selectSettledKey, selectDayPairings],
  resolveComingDays,
);

/**
 * Every income day the Days list shows: the ones still to settle (coming, changed, overdue and not
 * arrived) in date order, and the confirmed ones, newest first.
 */
export const selectListedDays = createSelector(
  [
    selectItems,
    selectVersions,
    selectOn,
    (state: RootState) => state.runway.days,
  ],
  getListedDays,
);

export const selectPayDays = createSelector(
  [
    selectComingDays,
    (state: RootState, today: DateOnly) => selectListedDays(state, today),
  ],
  (coming, { confirmed }) => [...coming, ...confirmed],
);

const toConfirmedListed = (
  versions: readonly OpenVersion[],
  today: DateOnly,
  docs: readonly OpenDay[],
): ListedDay[] =>
  docs
    .filter((doc) => doc.status === 'confirmed')
    .flatMap((doc) => {
      const described = describeDay(versions, {
        payLineId: doc.payLineId,
        sourceId: doc.sourceId,
        expectedOn: doc.expectedOn,
      });
      return described
        ? [
            {
              ...described,
              status: doc.status,
              isOverdue: described.on < today,
              arrivedOn: doc.arrivedOn ?? null,
            },
          ]
        : [];
    })
    .sort((a, b) => b.on - a.on || (a.dayKey < b.dayKey ? -1 : 1));

/** The confirmed days of the older month Days has open, newest first. Read-only and never summed into a balance. */
export const selectHistoryListedDays = createSelector(
  [selectVersions, selectOn, (state: RootState) => state.runway.historyDays],
  toConfirmedListed,
);

/** True when the recent window holds no confirmed pay but an older month, already closed, might. */
export const selectNeedsLastPay = (state: RootState) => {
  const from = selectRecentFrom(state);
  const startDate = selectStartDate(state);
  return (
    from !== null &&
    startDate !== null &&
    startDate < from &&
    state.runway.daysFrom !== null &&
    !state.runway.days.some((day) => day.status === 'confirmed')
  );
};

export const selectLastPayRead = (state: RootState) =>
  state.runway.lastPay?.before === selectRecentFrom(state)
    ? state.runway.lastPay
    : null;

const selectLastPayDays = createSelector(
  [(state: RootState) => state.runway.lastPay],
  (read) => (read?.day ? [read.day] : []),
);

const selectLastPayListed = createSelector(
  [selectVersions, selectOn, selectLastPayDays],
  toConfirmedListed,
);

const selectLastPaySplit = createSelector(
  [(state: RootState) => state.runway.lastPay],
  (read) => getEffectiveSplit(read?.records ?? []),
);

export const selectLastPay = (state: RootState, today: DateOnly) => ({
  pay: selectLastPayListed(state, today)[0] ?? null,
  split: selectLastPaySplit(state),
});

/** Whether the plan has ever had a confirmed pay, as far as the window and the older read say. */
export const selectConfirmedEver = (
  state: RootState,
): 'yes' | 'no' | 'unknown' => {
  if (state.runway.days.some((day) => day.status === 'confirmed')) return 'yes';
  if (state.runway.daysFrom === null) return 'unknown';
  if (!selectNeedsLastPay(state)) return 'no';
  const read = selectLastPayRead(state);
  if (read === null || read.error !== null) return 'unknown';
  if (read.day) return 'yes';
  return read.isCapped ? 'unknown' : 'no';
};

/** The confirmed days' ids among every day read, as one string, or null until the days are read; the records listener restarts when it changes, and reads ahead of a wider window before it is shown. */
export const selectConfirmedDayIds = (state: RootState): string | null =>
  state.runway.listenDayIds;

/** True once the records of every confirmed day on screen have been read, so a wider read under way keeps it true. */
export const selectIsRecordsReady = createSelector(
  [
    (state: RootState) => state.runway.days,
    (state: RootState) => state.runway.recordsFor,
  ],
  (days, recordsFor) => {
    if (recordsFor === null) return false;
    const read = new Set(recordsFor.split(','));
    const result = days.every(
      (day) => day.status !== 'confirmed' || read.has(day.id),
    );
    return result;
  },
);

const selectRecords = (state: RootState) => state.runway.records;

const selectMoves = (state: RootState) => state.runway.moves;
const selectStartDate = (state: RootState) =>
  state.runway.plan?.startDate ?? null;

const selectOpenDays = (state: RootState) => state.runway.days;

/** The records a starting amount does not already include: those of days whose money arrived on or after the starting day. */
const selectRecordsSinceStart = createSelector(
  [selectRecords, selectOpenDays, selectStartDate],
  getRecordsSinceStart,
);

/** What each plan item holds from the ledger: its starting amount plus what confirmed days gave it; a goal's held money. */
export const selectHeldByItem = createSelector(
  [selectRecordsSinceStart, selectMoves, selectStartDate, selectClosingBase],
  deriveHeldByItem,
);
/** What confirmed days set aside for each item and which payments were marked paid, from the records and moves read. */
export const selectBillProgress = createSelector(
  [
    selectRecordsSinceStart,
    selectOpenDays,
    selectMoves,
    selectStartDate,
    selectClosingBase,
  ],
  getBillProgress,
);

/** The ledger the balances are summed from is read: the moves and the purchases of the window that follows the closing, and the cards that say which starting amounts are debts. */
export const selectIsMovesLoaded = (state: RootState) =>
  selectIsWindowLoaded(state) && state.runway.isCardsLoaded;

/** The moves and records the figures are summed from have all been read. */
export const selectIsLedgerReady = (state: RootState) =>
  selectIsMovesLoaded(state) && selectIsRecordsReady(state);

const selectHistoryRecords = (state: RootState) => state.runway.historyRecords;

/** A day's records are found in the recent window first, then in the older month Days has open; the balances never read the older ones. */
const findRecord = <Kind extends OpenRecord['kind']>(
  state: RootState,
  dayId: string,
  kind: Kind,
) => {
  const matches = (
    record: OpenRecord,
  ): record is Extract<OpenRecord, { kind: Kind }> =>
    record.dayId === dayId && record.kind === kind;
  return (
    state.runway.records.find(matches) ??
    state.runway.historyRecords.find(matches) ??
    null
  );
};

export const selectProposedRecord = (state: RootState, dayId: string) =>
  findRecord(state, dayId, 'proposed');

export const selectConfirmedRecord = (state: RootState, dayId: string) =>
  findRecord(state, dayId, 'confirmed');

const selectChainsByDay = createSelector([selectRecords], toChainsByDay);
const selectHistoryChainsByDay = createSelector(
  [selectHistoryRecords],
  toChainsByDay,
);

const NO_CHAIN: ReturnType<typeof getRecordChain> = [];

/** A day's confirmed record followed by each correction, oldest first; the last is the split the day stands on. */
export const selectRecordChain = (state: RootState, dayId: string) =>
  selectChainsByDay(state).get(dayId) ??
  selectHistoryChainsByDay(state).get(dayId) ??
  NO_CHAIN;

export const selectSplitsByDay = createSelector(
  [selectChainsByDay],
  toSplitsByDay,
);
export const selectHistorySplitsByDay = createSelector(
  [selectHistoryChainsByDay],
  toSplitsByDay,
);

/** The split a day stands on now: the latest correction no later one supersedes, else the confirmed record. */
export const selectEffectiveSplit = (
  state: RootState,
  dayId: string,
): EffectiveSplit | null =>
  selectSplitsByDay(state).get(dayId) ??
  selectHistorySplitsByDay(state).get(dayId) ??
  null;

/** A day of the recent window, else one of the older month Days has open. */
export const selectOpenDay = (
  state: RootState,
  dayId: string,
): OpenDay | null =>
  state.runway.days.find((day) => day.id === dayId) ??
  state.runway.historyDays.find((day) => day.id === dayId) ??
  null;

/** True once the days and the records of the older month Days has open are read. */
export const selectIsHistoryReady = (state: RootState, key: string) => {
  const ids = state.runway.historyDays
    .filter((day) => day.status === 'confirmed')
    .map((day) => day.id)
    .sort()
    .join(',');
  return (
    state.runway.historyFor === key && state.runway.historyRecordsFor === ids
  );
};

/** True when the key names a day before the recent window, which is read on demand and only looked at. */
export const selectIsDayOlderThanRecent = (
  state: RootState,
  dayKey: string,
) => {
  const recentFrom = selectRecentFrom(state);
  return recentFrom !== null && getDayKeyDate(dayKey) < recentFrom;
};

/** True for a day inside the recent window, the only days a correction is offered for. */
export const selectIsDayCorrectable = (state: RootState, dayKey: string) => {
  const recentFrom = selectRecentFrom(state);
  const day = selectOpenDay(state, dayKey);
  return recentFrom !== null && day !== null && day.expectedOn >= recentFrom;
};

/** The records of a day are read: the recent window's, or the older month's when the day is one of its days. */
export const selectIsDayRecordsReady = (state: RootState, dayKey: string) =>
  state.runway.historyDays.some((day) => day.id === dayKey)
    ? selectIsHistoryReady(state, state.runway.historyFor ?? '')
    : selectIsRecordsReady(state);

export type { ResolvedEnvelope };

const isEnvelope = (version: OpenVersion): version is EnvelopeVersion =>
  version.kind === 'envelope';

/** The envelopes in the plan on a date, in plan order: Must before Should before Want, then rank, then creation. */
export const selectEnvelopes = createSelector(
  [selectItems, selectVersions, selectOn],
  resolveEnvelopes,
);

const selectSavedHomePins = (state: RootState) =>
  state.runway.heldHomePins?.pins ?? state.runway.plan?.homePins ?? null;

/** The envelopes pinned to Home that are still listed on the date, in the person's order. */
export const selectHomePins = createSelector(
  [selectSavedHomePins, selectEnvelopes],
  (saved, envelopes) =>
    readHomePins(
      saved,
      envelopes.map(({ item }) => item.id),
    ),
);

/** The closed Home card ids, with the taps the plan doesn't show yet laid over them. */
export const selectClosedCardIds = createSelector(
  [
    (state: RootState) => state.runway.plan?.closedCards ?? null,
    (state: RootState) => state.runway.heldClosedCards,
  ],
  (saved, held): string[] =>
    Object.entries({
      ...Object.fromEntries((saved ?? []).map((m) => [m.id, m.closedAt])),
      ...held,
    }).flatMap(([id, closedAt]) => (closedAt === null ? [] : [id])),
);

export const selectSeenHomeSections = (state: RootState) =>
  state.runway.plan?.seenHomeSections ?? null;

/** Home's sections in the person's order, with each one's switch, as the person last set them. */
export const selectHomeSections = createSelector(
  [
    (state: RootState) =>
      state.runway.heldHomeSections?.sections ??
      state.runway.plan?.homeSections ??
      null,
  ],
  readHomeSections,
);

export type { ResolvedBill };

const isBill = (version: OpenVersion): version is BillVersion =>
  version.kind === 'bill';

/** The bills in the plan on a date, in plan order: Must before Should before Want, then rank, then creation. */
export const selectBills = createSelector(
  [selectItems, selectVersions, selectOn],
  resolveBills,
);

export interface ResolvedGroup {
  item: PlanItemDoc;
  version: GroupVersion;
}

const isGroup = (version: OpenVersion): version is GroupVersion =>
  version.kind === 'group';

/** The groups on the Bills list on a date, by name; an archived group is gone and its bills list without one. */
export const selectGroups = createSelector(
  [selectItems, selectVersions, selectOn],
  (items, versions, on): ResolvedGroup[] => {
    const groupVersions = versions.filter(isGroup);
    const result = items
      .filter((item) => item.kind === 'group' && isListed(item, on))
      .flatMap((item) => {
        const version = resolveCurrentOrNext(groupVersions, item.id, on);
        return version ? [{ item, version }] : [];
      })
      .sort(
        (a, b) =>
          a.version.payload.name.localeCompare(b.version.payload.name) ||
          a.item.id.localeCompare(b.item.id),
      );
    return result;
  },
);

export interface ResolvedGoal {
  item: PlanItemDoc;
  version: GoalVersion;
}

const isGoal = (version: OpenVersion): version is GoalVersion =>
  version.kind === 'goal';

/** The goals in the plan on a date, in plan order: Must before Should before Want, then rank, then creation. */
export const selectGoals = createSelector(
  [selectItems, selectVersions, selectOn],
  (items, versions, on): ResolvedGoal[] => {
    const goalVersions = versions.filter(isGoal);
    const result = items
      .filter((item) => item.kind === 'goal' && isListed(item, on))
      .flatMap((item) => {
        const version = resolveCurrentOrNext(goalVersions, item.id, on);
        return version ? [{ item, version }] : [];
      })
      .sort(
        (a, b) =>
          PRIORITIES.indexOf(a.version.payload.priority) -
            PRIORITIES.indexOf(b.version.payload.priority) ||
          a.version.payload.orderIndex - b.version.payload.orderIndex ||
          a.item.createdAt - b.item.createdAt ||
          a.item.id.localeCompare(b.item.id),
      );
    return result;
  },
);

export type { ResolvedHorizon };

const isHorizon = (version: OpenVersion): version is HorizonVersion =>
  version.kind === 'horizon';

/** Every Horizon item listed on a date, open or done, soonest next cost first, then the event's own date. */
export const selectAllHorizonItems = createSelector(
  [selectItems, selectVersions, selectOn],
  resolveAllHorizonItems,
);

/** The id of the version of an event in force on a date, which an edit of it is named after; undefined when it is not listed. */
export const selectHorizonVersionId = (
  state: RootState,
  itemId: string,
  on: number,
) =>
  selectAllHorizonItems(state, on).find(({ item }) => item.id === itemId)
    ?.version.id;

/** The day each archived or ended item stops counting, by item id. */
export const selectItemStops = createSelector([selectItems], getItemStops);

/** The first day each ended item is gone, by item id; a link to an item's ending resolves from it. */
export const selectItemEnds = createSelector([selectItems], getItemEnds);

/** The Horizon items still in the plan on a date: the ones that are not finished or called off, and not an event of changes alone whose changes have all happened. */
export const selectHorizonItems = createSelector(
  [
    selectAllHorizonItems,
    selectVersions,
    selectOn,
    selectItemStops,
    selectItemEnds,
  ],
  resolveHorizonItems,
);

/** Every event still open, a finished-by-its-changes one included, which a change can still be linked to. */
export const selectOpenHorizonItems = createSelector(
  [selectAllHorizonItems],
  (all): ResolvedHorizon[] =>
    all.filter(({ version }) => version.payload.state === 'open'),
);

/** The finished and called-off Horizon items, and the events of changes alone that have all happened, the latest first. */
export const selectDoneHorizonItems = createSelector(
  [
    selectAllHorizonItems,
    selectVersions,
    selectOn,
    selectItemStops,
    selectItemEnds,
  ],
  (all, versions, on, stops, ends): ResolvedHorizon[] => {
    const getDoneOn = ({ version }: ResolvedHorizon) =>
      version.payload.state !== 'open'
        ? (version.payload.stateOn ?? 0)
        : getChangesOnlyDoneOn(version.payload, versions, on, stops, ends);
    return all
      .filter((entry) => getDoneOn(entry) !== null)
      .sort(
        (a, b) =>
          (getDoneOn(b) ?? 0) - (getDoneOn(a) ?? 0) ||
          a.item.id.localeCompare(b.item.id),
      );
  },
);

export interface DraftView {
  day: ComingDay;
  /** What the person changed for this day, or null while the day follows the plan. */
  override: DayOverrideSealed | null;
  /** The set that applies when the day has none of its own: the pay line's, else the source's. */
  inheritedPairings: Pairing[];
  draft: Draft;
  /** Names the plan and changes the draft came from; a record keeps it. */
  fingerprint: string;
  /** Names the day's own changes, which confirming compares against what is stored. */
  overrideFingerprint: string;
  /** Names and emoji of the envelopes, goals and bills a draft can name, by item id. */
  items: Record<string, { name: string; emoji: string | null }>;
  sourceNames: Record<string, string>;
  /** Bills set to come from another pay (or the last one before they are due) whose payment this day falls inside, so the day puts nothing toward them. */
  leftOut: { itemId: string; name: string; fundedBy: BillFundedBy }[];
}

/** The plan's stance; an unknown or missing one reads as conservative. */
export const selectStance = (state: RootState) =>
  readStance(state.runway.plan?.stance);
/** Every Horizon item's cost payments through the lookahead's end, each with the mark that settled it, keyed by item id. */
export const selectCostPayments = createSelector(
  [selectAllHorizonItems, selectBillProgress, selectStance, selectOn],
  (items, progress, stance, today): Record<string, CostPayment[]> => {
    const horizon = addUtcMonths(today, LOOKAHEAD_MONTHS);
    return Object.fromEntries(
      items.map(({ item, version }) => [
        item.id,
        listHorizonPayments(
          version.payload.costs,
          horizon,
          stance,
          progress[item.id]?.costPaid ?? [],
          version.payload.state,
        ),
      ]),
    );
  },
);

/** Each Horizon item's payments marked paid and not undone, by item id. */
export const selectCostPaid = createSelector([selectBillProgress], getCostPaid);

/** Each item's payments of costs paid outside the plan that nobody has marked: until they are, the item cannot finish, whatever the date. */
export const selectUnmarkedOutside = createSelector(
  [selectHorizonItems, selectCostPayments],
  (items, payments): Record<string, CostPayment[]> =>
    Object.fromEntries(
      items.map(({ item, version }) => {
        const outside = new Set(
          version.payload.costs
            .filter(({ isOutside }) => isOutside)
            .map(({ id }) => id),
        );
        return [
          item.id,
          (payments[item.id] ?? []).filter(
            ({ costId, paid }) => outside.has(costId) && paid === null,
          ),
        ];
      }),
    ),
);

const selectDays = (state: RootState) => state.runway.days;
const selectDayKey = (_state: RootState, dayKey: string) => dayKey;
const selectToday = (_state: RootState, _dayKey: string, today: number) =>
  today;

const progressHashes = new WeakMap<object, string>();

/** Names what a bill's confirmed days and payments say, once per progress object: a draft's key then reads a short name for each bill, not the lists behind it. */
const hashProgress = (progress: BillProgressInput | undefined) => {
  if (!progress) return '';
  const known = progressHashes.get(progress);
  if (known !== undefined) return known;
  const result = hashText(JSON.stringify(progress));
  progressHashes.set(progress, result);
  return result;
};

const MAX_CACHED_DRAFTS = 24;
const draftCaches = new WeakMap<object, Map<string, DraftView>>();

const priorDayCaches = new WeakMap<object, Map<string, ComingDay[]>>();

/** The income days before the ones listed that fall in the first period of a calendar rule, which take their share of a period's amount first; none when no rule is on the calendar. */
/** Whether a goal covers an event's costs on `on`: not archived and not ended on or before it. */
export const isGoalCovering = (
  header: Pick<PlanItemDoc, 'archivedAt' | 'endedAt'>,
  on: number,
) =>
  (header.archivedAt ?? null) === null &&
  ((header.endedAt ?? null) === null || on < (header.endedAt ?? 0));

/** What the goal an open event draws from holds and will put in, read at `today` with the days the plan has ahead; null when the event has no covering goal. */
export function getEventGoalCover(
  payload: Pick<HorizonSealed, 'goalId' | 'state'>,
  items: RootState['runway']['items'],
  versions: RootState['runway']['versions'],
  today: number,
  days: readonly ComingDay[],
  heldByItem: Readonly<Record<string, number>>,
  stance: ReturnType<typeof readStance>,
  dayPairings: ReadonlyMap<string, readonly Pairing[]>,
): GoalCover | null {
  const { goalId } = payload;
  if (goalId === null || payload.state !== 'open') return null;
  const header = items.find((item) => item.id === goalId);
  if (!header || !isGoalCovering(header, today)) return null;
  const stretches = getGoalStretches(versions, header, today);
  if (stretches.length === 0) return null;
  return getGoalCover(
    goalId,
    stretches,
    heldByItem[goalId] ?? 0,
    days.map((day) => ({
      ...day,
      moneyCents: pick(
        effectiveStance(stance, day.stanceOverride),
        day.amount,
        'income',
      ),
    })),
    getPriorDays(
      items,
      versions,
      today,
      days,
      stretches.map(({ payload }) => payload.funding),
      dayPairings,
    ),
  );
}

export function getPriorDays(
  items: RootState['runway']['items'],
  versions: RootState['runway']['versions'],
  today: number,
  days: readonly { dayKey: string; on: number }[],
  fundings: readonly FundingRule[],
  dayPairings: ReadonlyMap<string, readonly Pairing[]>,
): ComingDay[] {
  if (days.length === 0) return [];
  const firstOn = days.reduce(
    (first, day) => Math.min(first, day.on),
    Infinity,
  );
  const from = getEarliestPeriodStart(fundings, firstOn);
  if (from === null) return [];
  const cache = priorDayCaches.get(versions) ?? new Map<string, ComingDay[]>();
  priorDayCaches.set(versions, cache);
  const cacheKey = `${today}:${from}`;
  const generated =
    cache.get(cacheKey) ?? buildComingDays(items, versions, today, from);
  cache.set(cacheKey, generated);
  const listed = new Set(days.map((day) => day.dayKey));
  const result = withDayPairings(generated, dayPairings).filter(
    (day) => !listed.has(day.dayKey),
  );
  return result;
}

export interface DraftViewOptions {
  /** The coming days, already with each day's own pay-first set applied (`selectComingDays`), when the caller has them, so a walk over many days builds them once. */
  coming?: readonly ComingDay[];
  /** False for a draft that is used once and not kept, such as one step of a lookahead. */
  isCached?: boolean;
  /** The days before this one are already in `heldByItem`, so the walk does not count them again. */
  carriesEarlier?: boolean;
}

export function computeDraftView(
  items: RootState['runway']['items'],
  versions: RootState['runway']['versions'],
  stance: Stance,
  openDays: RootState['runway']['days'],
  dayKey: string,
  today: number,
  heldByItem: Record<string, number>,
  waitingIds: ReadonlySet<string>,
  settledKey: string,
  billProgress: Record<string, BillProgressInput>,
  options: DraftViewOptions = {},
): DraftView | null {
  const settled = toSet(settledKey);
  const dayPairings = getDayPairingMap(openDays);
  const coming =
    options.coming ??
    withDayPairings(
      buildComingDays(items, versions, today).filter(
        (entry) => !settled.has(entry.dayKey),
      ),
      dayPairings,
    );
  const day =
    coming.find((entry) => entry.dayKey === dayKey) ??
    withDayPairings(
      buildOverdueDays(items, versions, today, settled),
      dayPairings,
    ).find((entry) => entry.dayKey === dayKey);
  if (!day) return null;
  const days = coming.some((entry) => entry.dayKey === dayKey)
    ? coming
    : [day, ...coming];

  const resolved = resolve(
    items.filter((item) => item.kind === 'envelope'),
    versions.filter(isEnvelope),
    day.on,
  );
  const resolvedBills = resolve(
    items.filter((item) => item.kind === 'bill'),
    versions.filter(isBill),
    day.on,
  );
  const resolvedGoals = resolve(
    items.filter((item) => item.kind === 'goal'),
    versions.filter(isGoal),
    day.on,
  ).filter(({ version }) => (version.payload.state ?? 'active') === 'active');
  const resolvedHorizon = resolve(
    items.filter((item) => item.kind === 'horizon'),
    versions.filter(isHorizon),
    day.on,
  );
  const horizon = addUtcMonths(today, LOOKAHEAD_MONTHS);
  const override =
    openDays.find((entry) => entry.id === dayKey)?.override ?? null;
  const dayPayloads = override?.payloads ?? {};
  const previousOn = days.reduce(
    (latest, entry) =>
      entry.on < day.on ? Math.max(latest, entry.on) : latest,
    day.on - OVERDUE_DAYS * DAY_MS,
  );
  const returning = findReturning(
    versions,
    [...resolved, ...resolvedGoals].map(({ item }) => item.id),
    day.on,
    previousOn,
  );
  const payLineVersions = versions.filter(isPayLine);
  const sourceVersions = versions.filter(isSource);
  const getPairingSets = (entry: ComingDay) => ({
    day:
      openDays.find(({ id }) => id === entry.dayKey)?.override.pairings ?? null,
    payLine:
      resolveCurrentOrNext(payLineVersions, entry.payLineId, entry.on)?.payload
        .pairings ?? [],
    source:
      entry.sourceId === null
        ? []
        : (resolveCurrentOrNext(sourceVersions, entry.sourceId, entry.on)
            ?.payload.pairings ?? []),
  });
  const { payLine: payLinePairings, source: sourcePairings } =
    getPairingSets(day);
  const earlierDays = options.carriesEarlier
    ? []
    : days
        .filter((entry) => compareDays(entry, day) < 0)
        .map((entry) => ({ ...entry, pairings: getPairingSets(entry) }));
  const priorDays = getPriorDays(
    items,
    versions,
    today,
    days,
    [...resolved, ...resolvedGoals]
      .map(({ version }) => version.payload.funding)
      .concat(Object.values(dayPayloads).map((payload) => payload.funding)),
    dayPairings,
  );
  const isCached = options.isCached ?? true;
  const key = !isCached
    ? ''
    : hashText(
        JSON.stringify([
          override,
          payLinePairings,
          sourcePairings,
          stance,
          dayKey,
          days.map((entry) => [
            entry.dayKey,
            entry.amount,
            entry.stanceOverride,
            entry.carriesNoShares ?? false,
          ]),
          resolved.map(({ version }) => version.id),
          resolvedBills.map(({ version }) => version.id),
          resolvedBills.map(({ item }) => getStretchesOf(versions, item)),
          [...resolved, ...resolvedGoals].map(({ item }) =>
            getFundingRunsOf(versions, item.id),
          ),
          options.carriesEarlier ?? false,
          earlierDays.map((entry) => [entry.dayKey, entry.pairings]),
          priorDays.map((entry) => [
            entry.dayKey,
            entry.carriesNoShares ?? false,
          ]),
          resolvedGoals.map(({ version }) => version.id),
          resolvedGoals.map(({ item }) => heldByItem[item.id] ?? 0),
          resolvedHorizon.map(({ item, version }) => [
            version.id,
            heldByItem[item.id] ?? 0,
            heldByItem[version.payload.goalId ?? ''] ?? 0,
            hashProgress(billProgress[item.id]),
          ]),
          resolved.map(({ item, version }) =>
            version.payload.maxCents === null
              ? 0
              : [heldByItem[item.id] ?? 0, waitingIds.has(item.id)],
          ),
          [...returning].sort(),
          hashText(priorDays.map((entry) => entry.dayKey).join(',')),
          resolvedBills.map(({ item }) => [
            item.endedAt,
            hashProgress(billProgress[item.id]),
          ]),
          horizon,
          openDays
            .filter(
              (entry) => Object.keys(entry.override.billCents ?? {}).length > 0,
            )
            .map((entry) => [entry.id, entry.status, entry.override.billCents]),
          openDays
            .filter(
              (entry) =>
                Object.keys(entry.override.horizonCents ?? {}).length > 0,
            )
            .map((entry) => [
              entry.id,
              entry.status,
              entry.override.horizonCents,
            ]),
          openDays
            .filter((entry) => entry.override.pairings !== null)
            .map((entry) => [entry.id, entry.override.pairings]),
        ]),
      );
  const draftCache = draftCaches.get(versions) ?? new Map<string, DraftView>();
  if (isCached) draftCaches.set(versions, draftCache);
  const cached = isCached ? draftCache.get(key) : undefined;
  if (cached) return cached;

  const payloadOf = <P extends EnvelopeSealed | GoalSealed>(
    itemId: string,
    own: P,
  ): P =>
    Object.hasOwn(dayPayloads, itemId) ? (dayPayloads[itemId] as P) : own;
  const envelopes = resolved.map(({ item, version }) => {
    const payload = payloadOf(item.id, version.payload);
    return {
      itemId: item.id,
      createdAt: item.createdAt,
      priority: payload.priority,
      orderIndex: payload.orderIndex,
      funding: payload.funding,
      extras: payload.extras ?? null,
      fundingRuns: getFundingRunsOf(versions, item.id),
      maxCents: payload.maxCents,
      heldCents: heldByItem[item.id] ?? 0,
      isWaiting: isStillWaiting(
        waitingIds.has(item.id),
        payload.maxCents,
        payload.refillBelow,
        heldByItem[item.id] ?? 0,
      ),
    };
  });
  const fixedByBill = getFixedByBill(openDays);
  const horizonExtraByItem = getHorizonExtraByItem(openDays);
  const pairedByBill = getPairedByBill(versions, openDays, days, stance);
  const oneTimePayLineIds = getOneTimePayLineIds(versions);
  const bills = resolvedBills.map(({ item, version }) => ({
    itemId: item.id,
    createdAt: item.createdAt,
    priority: version.payload.priority,
    orderIndex: version.payload.orderIndex,
    amount: version.payload.amount,
    stanceOverride: version.payload.stanceOverride ?? null,
    schedule: version.payload.timing.schedule,
    ending: capEnding(version.payload.ending, item.endedAt),
    fundedBy: version.payload.fundedBy,
    payOnDay: version.payload.payOnDay ?? null,
    stretches: getStretchesOf(versions, item),
    fixed: fixedByBill.get(item.id),
    paired: pairedByBill.get(item.id),
    oneTimePayLineIds,
    progress: billProgress[item.id] ?? NO_PROGRESS,
    today,
  }));
  const horizonItems = resolvedHorizon.map(({ item, version }) => ({
    itemId: item.id,
    createdAt: item.createdAt,
    priority: version.payload.priority,
    orderIndex: version.payload.orderIndex,
    rest: getEffectiveRest(version.payload),
    costs: version.payload.costs,
    state: version.payload.state,
    heldCents: heldByItem[item.id] ?? 0,
    goalCover: getEventGoalCover(
      version.payload,
      items,
      versions,
      today,
      days,
      heldByItem,
      stance,
      dayPairings,
    ),
    paid: billProgress[item.id]?.costPaid ?? [],
    repaid: billProgress[item.id]?.repaid,
    extra: horizonExtraByItem.get(item.id),
    fixed: Object.fromEntries(
      version.payload.costs.flatMap((cost) => {
        const pinned = fixedByBill.get(getCostShareKey(item.id, cost.id));
        return pinned ? [[cost.id, pinned]] : [];
      }),
    ),
  }));
  const goals = resolvedGoals.map(({ item, version }) => {
    const payload = payloadOf(item.id, version.payload);
    return {
      itemId: item.id,
      createdAt: item.createdAt,
      priority: payload.priority,
      orderIndex: payload.orderIndex,
      funding: payload.funding,
      extras: payload.extras ?? null,
      fundingRuns: getFundingRunsOf(versions, item.id),
      targetCents: version.payload.targetCents,
      heldCents: heldByItem[item.id] ?? 0,
    };
  });
  const draft = buildDraft({
    days: [
      {
        ...day,
        pairings: {
          day: override?.pairings ?? null,
          payLine: payLinePairings,
          source: sourcePairings,
        },
      },
    ],
    plan: {
      carriesEarlier: options.carriesEarlier ?? false,
      earlierDays,
      envelopes,
      bills,
      goals,
      horizonItems,
      horizon,
      returns: [...returning].map((itemId) => `${dayKey}:${itemId}`),
      incomeDays: days.map((entry) => ({
        dayKey: entry.dayKey,
        on: entry.on,
        amount: entry.amount,
        stanceOverride: entry.stanceOverride,
        sourceId: entry.sourceId,
        carriesNoShares: entry.carriesNoShares,
      })),
      priorIncomeDays: priorDays,
    },
    stance,
    overrides: {
      dayCents: {},
      holdResolutions: Object.fromEntries(
        Object.entries(override?.holdResolutions ?? {}).map(
          ([itemId, choice]) => [`${dayKey}:${itemId}`, choice],
        ),
      ),
    },
  });
  const sourceNames = days.reduce<Record<string, string>>(
    (acc, entry) =>
      entry.sourceId !== null && entry.sourceName !== null
        ? { ...acc, [entry.sourceId]: entry.sourceName }
        : acc,
    {},
  );
  const leftOut = bills.flatMap((bill) => {
    if (bill.fundedBy.kind !== 'pay' && bill.fundedBy.kind !== 'lastBefore') {
      return [];
    }
    const payments = planBillPayments(bill, days, horizon, stance);
    const inside = payments.find(
      (payment, index) =>
        payment.paid === null &&
        day.on <= payment.payOn &&
        (index === 0 || day.on > payments[index - 1].payOn),
    );
    const name = resolvedBills.find(({ item }) => item.id === bill.itemId)
      ?.version.payload.name;
    return inside &&
      isShownPayment(inside, bill.itemId, versions, today) &&
      name !== undefined &&
      !inside.parts.some((part) => part.day.dayKey === dayKey)
      ? [{ itemId: bill.itemId, name, fundedBy: bill.fundedBy }]
      : [];
  });
  const result: DraftView = {
    day,
    override,
    inheritedPairings:
      payLinePairings.length > 0 ? payLinePairings : sourcePairings,
    draft,
    fingerprint: key,
    overrideFingerprint: hashOverride({
      pairings: override?.pairings ?? null,
      holdResolutions: override?.holdResolutions ?? {},
      payloads: override?.payloads,
      billCents: override?.billCents,
      horizonCents: override?.horizonCents,
    }),
    items: Object.fromEntries([
      ...[...resolved, ...resolvedBills, ...resolvedGoals].map(
        ({ item, version }) => [
          item.id,
          { name: version.payload.name, emoji: version.payload.emoji },
        ],
      ),
      ...resolvedHorizon.flatMap(({ item, version }) => [
        [item.id, { name: version.payload.name, emoji: version.payload.emoji }],
        ...version.payload.costs.map((cost) => [
          getCostNameKey(item.id, cost.id),
          {
            name: cost.name,
            emoji: version.payload.emoji,
          },
        ]),
      ]),
    ]),
    sourceNames,
    leftOut,
  };
  if (!isCached) return result;
  if (draftCache.size >= MAX_CACHED_DRAFTS) draftCache.clear();
  draftCache.set(key, result);
  return result;
}

/** What the draft is given as held: an envelope's figure is what the person sees left in it (never below zero, none once released), a goal's is its ledger sum. */
export const selectDraftHeldByItem = createSelector(
  [selectHeldByItem, selectBalances, selectItems, () => todayAsUtcDate()],
  (held, balances, items, today) => ({
    ...held,
    ...Object.fromEntries(
      items
        .filter((item) => item.kind === 'envelope')
        .map((item) => [
          item.id,
          item.heldReleasedOn !== null && item.heldReleasedOn <= today
            ? 0
            : Math.max(0, balances.assignedByItem[item.id] ?? 0),
        ]),
    ),
    ...Object.fromEntries(
      items
        .filter((item) => item.kind === 'horizon')
        .map((item) => [
          item.id,
          Math.max(0, balances.assignedByItem[item.id] ?? 0),
        ]),
    ),
  }),
);

const NO_WAITING: ReadonlySet<string> = new Set();

type RefillCandidate = Omit<RefillEnvelope, 'movedCents'> & {
  entries: readonly { on: DateOnly; cents: Cents }[];
};

const NO_REFILL_ENVELOPES: readonly RefillCandidate[] = [];

const selectRefillEnvelopes = createSelector(
  [
    selectItems,
    selectVersions,
    selectBalanceInputs,
    selectDraftHeldByItem,
    (state: RootState) => state.runway.plan?.refillMarks ?? null,
    () => todayAsUtcDate(),
  ],
  (
    items,
    versions,
    inputs,
    held,
    refillMarks,
    today,
  ): readonly RefillCandidate[] => {
    const envelopes = resolve(
      items.filter((item) => item.kind === 'envelope'),
      versions.filter(isEnvelope),
      today,
    ).filter(({ version }) => version.payload.refillBelow !== null);
    if (envelopes.length === 0) return NO_REFILL_ENVELOPES;
    return envelopes.map(({ item, version }) => ({
      itemId: item.id,
      maxCents: version.payload.maxCents,
      refillBelow: version.payload.refillBelow,
      heldCents: held[item.id] ?? 0,
      entries: collectItemMoney(item.id, inputs).map(({ on, cents }) => ({
        on,
        cents,
      })),
      refillMark: refillMarks?.[item.id] ?? null,
    }));
  },
);

/** The envelopes holding at least their start-again level but less than their limit that wait for spending to bring them under it, as of today. */
export const selectRefillWaitingIds = createSelector(
  [selectRefillEnvelopes],
  (envelopes): ReadonlySet<string> =>
    envelopes.length === 0
      ? NO_WAITING
      : getRefillWaitingIds(
          envelopes.map(({ entries, ...envelope }) => ({
            ...envelope,
            movedCents: entries.map((entry) => entry.cents),
          })),
        ),
);

/**
 * What to change in the plan's kept start-again marks: the days envelopes with a level were last seen
 * at their limit or under it, where that differs from what is kept; null when nothing has changed.
 */
export const selectRefillMarkPatch = createSelector(
  [
    selectRefillEnvelopes,
    selectItems,
    (state: RootState) => state.runway.plan?.refillMarks ?? null,
    () => todayAsUtcDate(),
  ],
  (envelopes, items, kept, today): RefillMarkPatch | null => {
    const changes = envelopes.flatMap(
      ({ itemId, maxCents, refillBelow, heldCents, entries, refillMark }) => {
        const below = getRefillBelowCents(maxCents, refillBelow);
        if (maxCents === null || below === null) return [];
        const seen = getLatestRefillMark(
          maxCents,
          below,
          heldCents,
          entries,
          today,
        );
        if (seen === null) return [];
        // Only a change of state is written, so a full envelope is not saved again each day.
        const keptState = readRefillMark(refillMark, maxCents, below);
        const isChanged =
          keptState === null ||
          (seen.on >= (refillMark?.on ?? seen.on) &&
            keptState !== readRefillMark(seen, maxCents, below));
        if (!isChanged) return [];
        // A kept mark that reads neither way at today's limit is replaced even by an older day.
        return [
          {
            itemId,
            seen,
            isReplacing: refillMark !== null && keptState === null,
          },
        ];
      },
    );
    const withLevel = new Set(envelopes.map((envelope) => envelope.itemId));
    const known = new Set(items.map((item) => item.id));
    const drop = Object.keys(kept ?? {}).filter(
      (id) => known.has(id) && !withLevel.has(id),
    );
    if (changes.length === 0 && drop.length === 0) return null;
    return {
      set: Object.fromEntries(
        changes.map(({ itemId, seen }) => [itemId, seen]),
      ),
      replace: changes
        .filter((change) => change.isReplacing)
        .map((change) => change.itemId),
      drop,
    };
  },
);

/**
 * The draft for one coming income day, computed from the plan and never stored. Drafts are kept by a
 * hash of the resolved versions and held against the versions array itself, so an unrelated change
 * returns the same object and a sign-out frees every draft with the plan it came from.
 */
export const selectDraft = createSelector(
  [
    selectItems,
    selectVersions,
    selectStance,
    selectDays,
    selectDayKey,
    selectToday,
    selectDraftHeldByItem,
    selectRefillWaitingIds,
    selectSettledKey,
    selectBillProgress,
  ],
  computeDraftView,
);

const selectPlannedBillPayments = createSelector(
  [
    selectBills,
    selectComingDays,
    selectStance,
    selectBillProgress,
    selectOn,
    selectStartDate,
    selectOpenDays,
    selectVersions,
  ],
  planAllBillPayments,
);

/** Every bill's payments with what has been set aside and what is paid, keyed by bill id; every screen's list reads these. */
export const selectBillPayments = createSelector(
  [selectPlannedBillPayments, selectVersions, selectOn],
  toShownPayments,
);

const CHANGEABLE_KINDS = new Set(['envelope', 'goal', 'bill']);
const changeableCache = new WeakMap<object, ReadonlySet<string>>();

/** The ids of the envelopes, goals and bills a draft line can open to change; one set per items array. */
export const selectChangeableKey = (state: RootState): ReadonlySet<string> => {
  const items = state.runway.items;
  const cached = changeableCache.get(items);
  if (cached) return cached;
  const result = new Set(
    items
      .filter((item) => CHANGEABLE_KINDS.has(item.kind))
      .map((item) => item.id),
  );
  changeableCache.set(items, result);
  return result;
};

/** Whether the plan has an income source that is still paying: the one thing every other screen waits for. */
export const selectHasIncome = (state: RootState, today: number) =>
  state.runway.items.some(
    (item) =>
      item.kind === 'payLine' &&
      item.archivedAt === null &&
      (item.endedAt === null || item.endedAt >= today),
  );

/** Whether the plan has ever had an income source, ended or archived included: a first run has none, and every screen but Home waits for one. */
export const selectHasEverHadIncome = (state: RootState) =>
  state.runway.items.some((item) => item.kind === 'payLine');

/** Where a plan stands before its tabs show: new, started (something saved, no bill, envelope or goal) or ready. */
export const selectSetupState = (
  state: RootState,
): 'new' | 'started' | 'ready' => {
  const { items, plan } = state.runway;
  const setup = plan?.setup as
    { committedAt?: unknown; commitStartedAt?: unknown } | null | undefined;
  // A finished setup is finished, however little of it the person filled in.
  if (typeof setup?.committedAt === 'number') return 'ready';
  // A save that stopped partway keeps the setup open until it is finished.
  if (typeof setup?.commitStartedAt === 'number') return 'started';
  if (items.length === 0 && plan?.startDate == null) return 'new';
  const hasLive = items.some((item) => item.archivedAt === null);
  const hasPlanned = items.some(
    (item) =>
      item.kind === 'bill' || item.kind === 'envelope' || item.kind === 'goal',
  );
  if (hasPlanned || plan?.startDate != null || !hasLive) return 'ready';
  return 'started';
};

/** Each purpose's newest emoji and whether it is archived, as one string, so the maps below only rebuild when one of those changes. */
const selectPurposeEmojiKey = createSelector(
  [selectItems, selectVersions],
  (items, versions): string => {
    const archived = new Map(
      items
        .filter((item) => item.kind === 'group')
        .map((item) => [item.id, item.archivedAt !== null] as const),
    );
    const newest = versions
      .filter(isGroup)
      .reduce<Map<string, GroupVersion>>((acc, version) => {
        const seen = acc.get(version.itemId);
        return seen && seen.createdAt >= version.createdAt
          ? acc
          : acc.set(version.itemId, version);
      }, new Map());
    const entries = [...newest.entries()]
      .flatMap(([id, { payload }]) =>
        payload.emoji === null || !archived.has(id)
          ? []
          : [[id, payload.emoji, archived.get(id)] as const],
      )
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return JSON.stringify(entries);
  },
);

const readPurposeEmojiKey = (key: string) =>
  JSON.parse(key) as [string, string, boolean][];

/** The emoji each live purpose has chosen, by id, for lists of live items; a purpose without one, or archived, is absent. */
export const selectPurposeEmojis = createSelector(
  [selectPurposeEmojiKey],
  (key): ReadonlyMap<string, string> =>
    new Map(
      readPurposeEmojiKey(key).flatMap(([id, emoji, isArchived]) =>
        isArchived ? [] : [[id, emoji] as const],
      ),
    ),
);

/** The emoji every purpose has chosen, archived ones too, so history keeps the look it had. */
export const selectAllPurposeEmojis = createSelector(
  [selectPurposeEmojiKey],
  (key): ReadonlyMap<string, string> =>
    new Map(readPurposeEmojiKey(key).map(([id, emoji]) => [id, emoji])),
);

/** Every item's name and emoji by id, from its newest version (a bill's or envelope's own emoji, else its purpose's), so a purchase still names an envelope that was renamed or archived. */
export const selectItemLooks = createSelector(
  [selectVersions, selectAllPurposeEmojis],
  (versions, purposeEmojis) => toItemLooks(versions, purposeEmojis),
);

const selectPurchases = (state: RootState) => state.runway.purchases;
const selectPeriodPurchases = (state: RootState) =>
  state.runway.periodPurchases;

const byNewest = (a: OpenPurchase, b: OpenPurchase) =>
  b.date - a.date ||
  b.createdAt - a.createdAt ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const selectKnownPurchases = createSelector(
  [selectPurchases, selectPeriodPurchases],
  (purchases, periodPurchases) => {
    const known = new Set(purchases.map((purchase) => purchase.id));
    return [
      ...purchases,
      ...periodPurchases.filter((purchase) => !known.has(purchase.id)),
    ];
  },
);

/** The newest synced charge with a logo or website, by merchant key, for a purchase read from email to borrow from. */
export const selectSyncedBrandsByKey = createSelector(
  [selectKnownPurchases],
  (purchases) => getSyncedBrandsByKey(purchases),
);

/** The recent window's purchases and those of the period Spend is showing, newest day first and, within a day, the last one added first. A card payment or move the bank flagged waits under Account moves instead. */
export const selectSpendPurchases = createSelector(
  [selectKnownPurchases],
  (purchases) => {
    const result = purchases
      .filter(
        (purchase) =>
          purchase.incomeDayId === null &&
          purchase.pairedWithId === null &&
          !(purchase.needsHome && purchase.amountCents < 0) &&
          !isBankMove(purchase),
      )
      .sort(byNewest);
    return result;
  },
);

/** Posted money in held by a pending money out that may be its other side, by the money in's id → the pending purchase. */
export const selectPendingHolds = createSelector(
  [selectKnownPurchases, (state: RootState) => state.runway.needsHome],
  findPendingHolds,
);

const isPendingMoneyIn = (purchase: OpenPurchase) =>
  purchase.source === 'link' &&
  purchase.amountCents < 0 &&
  purchase.status === 'pending' &&
  purchase.pairedWithId === null &&
  purchase.incomeDayId === null;

/** Money that came in, newest first: deposits (linked to a pay or not), refunds and money in left out, never a move between the person's own accounts, paired or likely (a waiting side with a pair offer), and never money still on its way (`selectOnItsWay`). Spend's Money in and Free to Spend's "Money in this month" both read it. */
export const selectMoneyIn = createSelector(
  [
    selectKnownPurchases,
    (state: RootState) => state.runway.needsHome,
    selectPendingHolds,
  ],
  (purchases, waiting, holds) => {
    const { offers } = findAccountPairs(waiting, true);
    const result = purchases
      .filter(
        (purchase) =>
          purchase.amountCents < 0 &&
          purchase.pairedWithId === null &&
          purchase.status !== 'pending' &&
          !holds.has(purchase.id) &&
          !isBankMove(purchase) &&
          !(purchase.needsHome && (offers.get(purchase.id)?.length ?? 0) > 0),
      )
      .sort(byNewest);
    return result;
  },
);

export interface OnItsWayEntry {
  purchase: OpenPurchase;
  /** The pending money out a posted money in waits for; null for money in that is itself pending. */
  heldBy: OpenPurchase | null;
}

/** Money in the bank has not settled, newest first: pending money in, and posted money in held by a pending money out that may be its other side. Never counted and never asked about until it clears. */
export const selectOnItsWay = createSelector(
  [selectKnownPurchases, selectPendingHolds],
  (purchases, holds) => {
    const result = purchases
      .filter(
        (purchase) =>
          isPendingMoneyIn(purchase) ||
          (holds.has(purchase.id) && purchase.pairedWithId === null),
      )
      .sort(byNewest)
      .map((purchase): OnItsWayEntry => ({
        purchase,
        heldBy: holds.get(purchase.id) ?? null,
      }));
    return result;
  },
);

/** Whether a waiting bank move is old enough to be counted as not matched: more than 3 days. */
export const isLongUnmatched = (purchase: OpenPurchase, today: number) =>
  purchase.date < today - 3 * 86_400_000;

/** Card payments and moves the bank flagged that are not paired yet, newest first: they wait under Account moves rather than in spending. Money in on its way waits there instead. */
export const selectWaitingBankMoves = createSelector(
  [
    selectKnownPurchases,
    (state: RootState) => state.runway.needsHome,
    selectPendingHolds,
  ],
  (purchases, waiting, holds) => {
    const known = new Set(purchases.map((purchase) => purchase.id));
    const result = [
      ...purchases,
      ...waiting.filter((purchase) => !known.has(purchase.id)),
    ]
      .filter(
        (purchase) =>
          isBankMove(purchase) &&
          !isPendingMoneyIn(purchase) &&
          !holds.has(purchase.id),
      )
      .sort(byNewest);
    return result;
  },
);

export const isMarkedMove = (purchase: OpenPurchase) =>
  purchase.source === 'link' &&
  purchase.amountCents > 0 &&
  !purchase.needsHome &&
  purchase.lines.length === 0 &&
  purchase.pairedWithId === null &&
  purchase.incomeDayId === null &&
  (purchase.billRef ?? null) === null;

export const selectMarkedMoves = createSelector(
  [selectKnownPurchases],
  (purchases) => purchases.filter(isMarkedMove).sort(byNewest),
);

/** The deposit linked to each income day, by the day's key; when two devices linked two, the lower id holds the day. */
const selectDepositsByDay = createSelector([selectPurchases], getDepositsByDay);

export const selectLinkedDeposit = (state: RootState, dayKey: string) =>
  selectDepositsByDay(state).get(dayKey) ?? null;

/** The income days a deposit may be: those still to settle and the confirmed ones whose records are read, the latter at the amount they stand on now. */
export const selectDepositDays = createSelector(
  [selectListedDays, selectSplitsByDay],
  getDepositDays,
);

/** Deposits linked to a pay day no screen shows: its payday moved, it went unconfirmed past the overdue window, or another deposit holds the day. They wait in Needs a home again, to be linked to the right day or left out. */
export const selectLostDeposits = createSelector(
  [
    selectPurchases,
    selectListedDays,
    (state: RootState) => state.runway.days,
    (state: RootState) => state.runway.daysFrom,
    selectIsDaysLoaded,
    selectIsPlanItemsLoaded,
  ],
  (
    purchases,
    listed,
    days,
    daysFrom,
    isDaysLoaded,
    isPlanLoaded,
  ): OpenPurchase[] =>
    !isDaysLoaded || !isPlanLoaded || daysFrom === null
      ? []
      : findLostDeposits(
          purchases,
          new Set([
            ...listed.open.map((day) => day.dayKey),
            ...listed.confirmed.map((day) => day.dayKey),
            ...days.map((day) => day.id),
          ]),
          daysFrom,
        ),
);

/** Tells a bank purchase its link brought in as history (dated before the bank was linked) from one that came after. */
export const selectIsLinkHistory = createSelector(
  [
    (state: RootState) => state.runway.links,
    (state: RootState) => state.runway.accounts,
    (state: RootState) => state.runway.cards,
  ],
  makeIsLinkHistory,
);

/** A charge stops being held once a server run has seen its latest change, so one the run left unmerged is listed again. */
const selectTwinMergingIds = createSelector(
  [
    selectEmailTwins,
    selectAllPurchases,
    selectIsLinkHistory,
    (state: RootState) => state.runway.serverRanAt,
  ],
  (twins, purchases, isLinkHistory, serverRanAt) => {
    const byId = new Map(purchases.map((purchase) => [purchase.id, purchase]));
    const isUnseen = (ids: readonly string[]) =>
      serverRanAt !== null &&
      ids.some((id) => (byId.get(id)?.updatedAt ?? 0) > serverRanAt);
    const emailOfClear = new Map(
      [...twins.clear].map(([emailId, bankId]) => [bankId, emailId]),
    );
    const merging = getTwinMergingIds(twins, (emailId, bankIds) => {
      const banks = bankIds.flatMap((id) => byId.get(id) ?? []);
      return (
        byId.has(emailId) &&
        banks.length === bankIds.length &&
        !banks.some(isLinkHistory) &&
        isUnseen([emailId, ...bankIds])
      );
    });
    return new Set(
      [...merging].filter((bankId) => {
        const emailId = emailOfClear.get(bankId);
        return emailId === undefined || isUnseen([emailId, bankId]);
      }),
    );
  },
);

/** What waits for a home, leaving out what a link brought in from before it was made: history is never asked about or placed by a pass. */
export const selectLinkWaiting = createSelector(
  [
    (state: RootState) => state.runway.needsHome,
    selectIsLinkHistory,
    (state: RootState) =>
      state.runway.isLinksLoaded &&
      state.runway.isAccountsLoaded &&
      state.runway.isCardsLoaded,
  ],
  (waiting, isLinkHistory, isReady) =>
    isReady ? waiting.filter((purchase) => !isLinkHistory(purchase)) : [],
);

/** The date ranges to read around each day a bank was linked, as `from:to` pairs joined by commas, kept before the recent window and merged where they overlap; empty when there is nothing to read. */
export const selectLinkHistoryRanges = (state: RootState): string =>
  getLinkHistoryRanges(
    state.runway.links.map((link) => todayAsUtcDate(link.createdAt)),
    state.runway.purchasesFrom,
  )
    .map(([from, to]) => `${from}:${to}`)
    .join(',');

/** The recent window's purchases and the ones read around the days banks were linked, which may be older; the window's copy wins. */
export const selectHistoryPurchases = createSelector(
  [selectPurchases, (state: RootState) => state.runway.linkHistoryPurchases],
  toHistoryPurchases,
);

/** History purchases the person placed by hand that look like one they typed: clear ones to merge, the rest to ask about. */
export const selectHistoryDuplicates = createSelector(
  [selectHistoryPurchases, selectIsLinkHistory],
  findHistoryDuplicates,
);

/** The purchases added by hand each bank charge may be, keyed by the charge's id. */
export const selectSameAsOffers = createSelector(
  [
    selectLinkWaiting,
    (state: RootState) => state.runway.purchases,
    selectHistoryPurchases,
    selectHistoryDuplicates,
  ],
  (waiting, windowPurchases, history, { offers }) => {
    const byId = new Map(history.map((entry) => [entry.id, entry]));
    return new Map(
      [...offers, ...findPurchaseMatches(waiting, windowPurchases).offers].map(
        ([bankId, typedIds]) => [
          bankId,
          typedIds.flatMap((id) => byId.get(id) ?? []),
        ],
      ),
    );
  },
);

// The list keeps history until it is turned, so a charge that still counts is never on no screen.
const selectWaitingList = (state: RootState) => state.runway.needsHome;

export interface AccountPairEntry {
  out: OpenPurchase;
  into: OpenPurchase;
  kind: PurchasePairKind;
}

/** Purchases paired as a move between the person's own accounts whose two sides both point at each other, newest first. */
export const selectAccountPairs = createSelector(
  [selectPurchases, selectPeriodPurchases],
  (purchases, periodPurchases): AccountPairEntry[] => {
    const all = new Map(
      [...periodPurchases, ...purchases].map((purchase) => [
        purchase.id,
        purchase,
      ]),
    );
    const result = [...all.values()]
      .flatMap((out) => {
        const into =
          out.pairedWithId === null ? undefined : all.get(out.pairedWithId);
        return out.amountCents > 0 &&
          out.pairKind !== null &&
          into !== undefined &&
          into.pairedWithId === out.id &&
          into.amountCents === -out.amountCents
          ? [{ out, into, kind: out.pairKind }]
          : [];
      })
      .sort(
        (a, b) =>
          Math.max(b.out.date, b.into.date) -
            Math.max(a.out.date, a.into.date) ||
          (a.out.id < b.out.id ? -1 : a.out.id > b.out.id ? 1 : 0),
      );
    return result;
  },
);

/** Purchases paired with one that is gone, no longer points back (a sync removed it, or another device paired it elsewhere) or no longer cancels it (the bank repriced a posted side). They wait in Needs a home again, to be filed or left out; nothing paired is ever left on no screen. */
export const selectLostPairs = createSelector(
  [
    selectPurchases,
    selectPeriodPurchases,
    selectWaitingList,
    (state: RootState) => state.runway.purchasesFrom,
  ],
  (purchases, periodPurchases, waiting, purchasesFrom): OpenPurchase[] =>
    purchasesFrom === null
      ? []
      : findLostPairs(
          [...periodPurchases, ...waiting, ...purchases],
          purchasesFrom,
        ),
);

/** True while "Place new charges later" is on. */
export const selectIsSortingPaused = (state: RootState) =>
  state.runway.plan?.sorting?.isPaused ?? false;

export const selectSorting = (state: RootState) =>
  state.runway.plan?.sorting ?? null;

export { isQuietBySorting };

/** Bank and email charges the server's sort has not had its pass over yet (made after its last run), kept out of Needs a home so nothing asks for what a rule is about to do; one waits at most `SORT_WAIT_MS` (the cutoff moves past it), then shows whatever the server did. */
export const selectAwaitingSortIds = createSelector(
  [
    selectWaitingList,
    (state: RootState) => state.runway.serverRanAt,
    (state: RootState) => state.runway.sortWaitCutoff,
  ],
  (waiting, serverRanAt, cutoff) =>
    cutoff === null
      ? new Set<string>()
      : new Set(
          waiting
            .filter(
              (purchase) =>
                (purchase.source === 'link' || purchase.source === 'email') &&
                (serverRanAt === null || purchase.createdAt > serverRanAt) &&
                purchase.createdAt > cutoff,
            )
            .map((purchase) => purchase.id),
        ),
);

const selectAskableWaiting = createSelector(
  [selectWaitingList, selectAwaitingSortIds],
  (waiting, awaiting) =>
    awaiting.size === 0
      ? waiting
      : waiting.filter((purchase) => !awaiting.has(purchase.id)),
);

/** The money in Needs a home has a question for (`findMoneyInAsks`). At Link the rest, a card refund of a Free to Spend purchase included, is already in Free to Spend through the balance, so it never waits; it is found under Spend's Money in and its Refunds. */
const makeMoneyInAsks = (selectList: (state: RootState) => OpenPurchase[]) =>
  createSelector(
    [
      selectList,
      selectLostDeposits,
      selectLostPairs,
      selectDepositDays,
      selectPurchases,
      selectPendingHolds,
    ],
    (waiting, lostDeposits, lostPairs, depositDays, purchases, holds) =>
      findMoneyInAsks({
        waiting,
        lostDeposits,
        lostPairs,
        depositDays,
        purchases,
        holds,
      }),
  );

export const selectMoneyInAsks = makeMoneyInAsks(selectWaitingList);
const selectListedMoneyInAsks = makeMoneyInAsks(selectAskableWaiting);

const makeNeedsHome = (
  selectList: (state: RootState) => OpenPurchase[],
  selectAsks: typeof selectMoneyInAsks,
) =>
  createSelector(
    [
      selectList,
      selectLostDeposits,
      selectLostPairs,
      selectHistoryPurchases,
      selectHistoryDuplicates,
      selectSorting,
      selectAsks,
      selectTwinMergingIds,
      selectIsLinkHistory,
    ],
    (
      waiting,
      lostDeposits,
      lostPairs,
      historyPurchases,
      duplicates,
      sorting,
      moneyInAsks,
      merging,
      isLinkHistory,
    ) =>
      listNeedsHome({
        waiting,
        lostDeposits,
        lostPairs,
        historyPurchases,
        duplicates,
        sorting,
        moneyInAsks,
        merging,
        isLinkHistory,
      }),
  );

/** What waits in Needs a home, newest day first: charges to send to an envelope, money in set apart under its own heading when there is something to ask (`selectMoneyInAsks`), and history the person placed by hand that may be counted twice. A card payment or move the bank flagged waits under Account moves instead. A charge the server's sort has not seen yet waits out of it (`selectAwaitingSortIds`). */
export const selectNeedsHome = makeNeedsHome(
  selectAskableWaiting,
  selectListedMoneyInAsks,
);
const selectNeedsHomeUnheld = makeNeedsHome(
  selectWaitingList,
  selectMoneyInAsks,
);

/** How many charges Needs a home would list once the server's sort has had its pass over them. */
export const selectAwaitingSortCount = createSelector(
  [selectNeedsHomeUnheld, selectAwaitingSortIds],
  ({ spending, moneyIn }, awaiting) =>
    [...spending, ...moneyIn].filter((purchase) => awaiting.has(purchase.id))
      .length,
);

export type { NeedsHomeMove };

/** `selectNeedsHome` split for the screen (`toNeedsHomeSections`), with a charge the bank files as a move, or whose arrived other side it does, among the moves. */
export const selectNeedsHomeSections = createSelector(
  [
    selectNeedsHome,
    selectPendingHolds,
    (state: RootState) => state.runway.needsHome,
  ],
  (list, holds, waiting) => {
    const sections = toNeedsHomeSections(list);
    const intoByOut = waiting.reduce((byOut, entry) => {
      const out = holds.get(entry.id);
      return out === undefined || byOut.has(out.id)
        ? byOut
        : byOut.set(out.id, entry);
    }, new Map<string, OpenPurchase>());
    const held = sections.charges.flatMap((out): NeedsHomeMove[] => {
      const into = intoByOut.get(out.id);
      // Amount and days alone would call a same-priced store refund a move.
      if (into === undefined || (!isOwnMoveKind(out) && !isOwnMoveKind(into)))
        return [];
      const kind =
        (into.paidByCardId ?? null) === null ? 'transfer' : 'cardPayment';
      return [
        {
          purchase: out,
          others: [{ purchase: into, kind }],
          isAmbiguous: false,
        },
      ];
    });
    const heldIds = new Set(held.map(({ purchase }) => purchase.id));
    return {
      ...sections,
      moves: [...sections.moves, ...held],
      charges: sections.charges.filter(({ id }) => !heldIds.has(id)),
    };
  },
);

export const selectIsNeedsHomeLoaded = (state: RootState) =>
  state.runway.isNeedsHomeLoaded &&
  state.runway.isLinksLoaded &&
  state.runway.isAccountsLoaded &&
  state.runway.isCardsLoaded;

/** Needs a home's rows will not move for loading: every list its sections read is in, and the server's last run is known. */
export const selectIsNeedsHomeSettled = (state: RootState) =>
  selectIsNeedsHomeLoaded(state) &&
  selectIsPlanItemsLoaded(state) &&
  state.runway.purchasesFrom !== null &&
  state.runway.movesFrom !== null &&
  selectIsDaysLoaded(state) &&
  selectIsRecordsReady(state) &&
  state.runway.isEmailEventsLoaded &&
  state.runway.sortWaitCutoff !== null;

const selectCardList = (state: RootState) => state.runway.cards;

/** Every card, archived ones too, oldest first. */
export const selectAllCards = createSelector([selectCardList], (cards) =>
  [...cards].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  ),
);

const selectExpenseList = (state: RootState) => state.runway.expenses;

/** Every expense group, most recently updated first. */
export const selectExpenses = createSelector([selectExpenseList], (expenses) =>
  [...expenses].sort(
    (a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id),
  ),
);

const selectRuleList = (state: RootState) => state.runway.rules;

/** Every always-do-this rule, oldest first. */
export const selectRules = createSelector([selectRuleList], (rules) =>
  [...rules].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  ),
);

export const selectIsRulesLoaded = (state: RootState) =>
  state.runway.isRulesLoaded;

/** The rules whose envelope is gone (archived, ended or made a goal), oldest first; empty until the plan and the rules have loaded, so a slow load never looks like a loss. */
export const selectRulesNeedingHome = createSelector(
  [selectRules, selectEnvelopes, selectIsPlanItemsLoaded, selectIsRulesLoaded],
  (rules, envelopes, isPlanLoaded, isRulesLoaded) => {
    const liveIds = new Set(envelopes.map(({ item }) => item.id));
    return isPlanLoaded && isRulesLoaded
      ? rules.filter((rule) => needsNewHome(rule, liveIds))
      : [];
  },
);

/** What each item that was turned into another finally became, by the first item's id, following the chain to its end; an end that is archived is left out, so a rule can say its envelope is a goal now only while that goal is live. */
export const selectBecameKinds = createSelector(
  [selectItems],
  (items): ReadonlyMap<string, PlanItemDoc['kind']> => {
    const byId = new Map(items.map((item) => [item.id, item]));
    const findEnd = (
      item: PlanItemDoc,
      seen: ReadonlySet<string>,
    ): PlanItemDoc | null => {
      const next = byId.get(item.becameItemId ?? '');
      if (next === undefined || seen.has(next.id)) return null;
      return next.becameItemId
        ? findEnd(next, new Set([...seen, next.id]))
        : next;
    };
    return new Map(
      items.flatMap((item) => {
        const end = findEnd(item, new Set([item.id]));
        return end === null || end.archivedAt !== null
          ? []
          : [[item.id, end.kind] as const];
      }),
    );
  },
);

/** The moves between accounts the person paired by hand. */
export const selectRouteMemories = createSelector(
  [(state: RootState) => state.runway.memories],
  (memories) =>
    memories.flatMap((memory) => (memory.kind === 'route' ? [memory] : [])),
);

/** The payers the person linked to a pay line by hand. */
export const selectPayerMemories = createSelector(
  [(state: RootState) => state.runway.memories],
  (memories) =>
    memories.flatMap((memory) => (memory.kind === 'payer' ? [memory] : [])),
);

/** The cards that can take a new charge, oldest first. */
export const selectCards = createSelector([selectAllCards], (cards) =>
  cards.filter((card) => card.archivedAt === null),
);

/** The logo or website each bill and horizon cost's charges carry, by item id. */
export const selectItemPurchaseBrands = createSelector(
  [
    selectVersions,
    selectKnownPurchases,
    (state: RootState) => state.runway.matchKeys,
  ],
  (versions, purchases, matchKeys) =>
    getPurchaseBrands(versions, purchases, matchKeys),
);

const selectCardBankLogos = createSelector(
  [selectAllCards, (state: RootState) => state.runway.links],
  (cards, links) =>
    new Map(
      cards.flatMap((card) => {
        const src = getBankLogoSrc(
          links.find((link) => link.id === card.linkId) ?? null,
          card.issuer,
        );
        return src === null ? [] : [[card.id, src] as const];
      }),
    ),
);

/** The logo a bill or horizon cost wears in place of its first letter, by item id; an item with an emoji of its own, an envelope and a goal are absent. */
export const selectItemLogos = createSelector(
  [
    selectVersions,
    (state: RootState) => state.runway.matchBrands,
    selectItemPurchaseBrands,
    selectCardBankLogos,
  ],
  (versions, matchBrands, purchaseBrands, cardLogos) =>
    getItemLogos({
      versions,
      matchBrands,
      purchaseBrands,
      cardLogos,
      getDomainLogo: brandLogoUrl,
    }),
);

const selectAccountList = (state: RootState) => state.runway.accounts;

/** Every account, archived ones too, oldest first. */
export const selectAllAccounts = createSelector(
  [selectAccountList],
  (accounts) =>
    [...accounts].sort(
      (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
    ),
);

/** The accounts still in use, oldest first. */
export const selectAccounts = createSelector([selectAllAccounts], (accounts) =>
  accounts.filter((account) => account.archivedAt === null),
);

const selectSavedMoneyRoutes = (state: RootState) =>
  state.runway.plan?.moneyRoutes ?? null;

/** The person's routes between open accounts, in the order they were added. */
export const selectOpenRoutes = createSelector(
  [selectSavedMoneyRoutes, selectAccounts],
  (saved, accounts) =>
    getOpenRoutes(saved, new Set(accounts.map((account) => account.id))),
);

/** The account the pay comes in to, as `getMainAccountId` reads it from the plan's saved choice and the pay lines. */
export const selectMainAccountId = (state: RootState): string | null =>
  getMainAccountId(
    state.runway.plan?.mainAccountId ?? null,
    selectAccounts(state),
    selectResolvedPlan(state, todayAsUtcDate()).flatMap((source) =>
      source.payLines.map((line) => ({
        accountId: line.version.payload.accountId ?? null,
      })),
    ),
  );

/** Which open account holds each item, by item id (the most recently changed account wins a tie). */
export const selectHolderById = createSelector([selectAccounts], getHolderById);

export const selectIsAccountsLoaded = (state: RootState) =>
  state.runway.isAccountsLoaded;

/** The listed bills, goals and envelopes on `on` that no open account holds: what the "where it is kept" question lists. */
export const selectUnheldIds = createSelector(
  [selectHolderById, selectBills, selectGoals, selectEnvelopes],
  (holderById, bills, goals, envelopes) =>
    new Set(
      [...bills, ...goals, ...envelopes]
        .map(({ item }) => item.id)
        .filter((id) => holderById[id] === undefined),
    ),
);

const selectIsHoldsPromptOff = (state: RootState) =>
  state.runway.plan?.holdsPrompt?.isOff === true;

/** The items to mark where they live while their account is not chosen: those the question lists, with two or more accounts, the question not turned off, and a card's annual fee left out since only its card changes it. A "Not now" on Home's row hides the row, never these marks. */
export const selectKeptInAskedIds = createSelector(
  [
    selectIsAccountsLoaded,
    selectAccounts,
    selectIsHoldsPromptOff,
    selectUnheldIds,
    selectBills,
  ],
  (isLoaded, accounts, isOff, unheldIds, bills) => {
    if (!isLoaded || accounts.length < 2 || isOff) return new Set<string>();
    const feeIds = new Set(
      bills
        .filter(({ version }) => isCardFeeBill(version.payload))
        .map(({ item }) => item.id),
    );
    return new Set([...unheldIds].filter((id) => !feeIds.has(id)));
  },
);

/** At Link, the live bills whose "What is it charged to?" is unanswered while the person has a card or an account to choose from: marked like the kept-in nudge until they choose. A card's annual fee is left out since only its card changes it. */
export const selectChargedToAskedIds = createSelector(
  [
    selectLevel,
    selectIsAccountsLoaded,
    selectAccounts,
    selectCards,
    selectBills,
  ],
  (level, isLoaded, accounts, cards, bills) => {
    const hasWays = getPullAccounts(accounts).length > 0 || cards.length > 0;
    if (level !== 'link' || !isLoaded || !hasWays) return new Set<string>();
    return new Set(
      bills
        .filter(
          ({ version: { payload } }) =>
            !isCardFeeBill(payload) &&
            !cards.some(({ id }) => id === payload.paidByCardId) &&
            keepPullAccountId(payload.accountId, accounts) === null,
        )
        .map(({ item }) => item.id),
    );
  },
);

/** Each open account with what its open goals, envelopes and bills hold on `on`, keyed by account id. An archived or ended item holds nothing. */
export const selectAccountHoldings = createSelector(
  [
    selectAccounts,
    selectBalances,
    selectGoals,
    selectEnvelopes,
    selectBills,
    selectOpenHorizonItems,
  ],
  (accounts, balances, goals, envelopes, bills, events) => {
    const holderById = getHolderById(accounts);
    const openIds = new Set(
      [...goals, ...envelopes, ...bills, ...events].map(({ item }) => item.id),
    );
    return Object.fromEntries(
      accounts.map((account) => [
        account.id,
        getAccountHoldings(
          {
            ...account,
            holds: account.holds.filter(
              (id) => holderById[id] === account.id && openIds.has(id),
            ),
          },
          { byId: balances.assignedByItem },
        ),
      ]),
    );
  },
);
