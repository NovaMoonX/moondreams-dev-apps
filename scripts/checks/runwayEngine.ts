// Pure checks for Runway's engine; run under several time zones: `TZ=America/Los_Angeles npm run check:runway-engine`.
import assert from 'node:assert/strict';
import { START_DAY_KEY } from '../../src/apps/runway/constants.ts';

import { createSealedReader } from '../../src/lib/security/sealedReader.ts';
import { openJson, sealJson } from '../../src/apps/runway/security.ts';
import {
  listChangesBetweenIncomeDays,
  listPlanChangeDays,
} from '../../src/apps/runway/engine/planChanges.ts';
import { parseAmountDraft } from '../../src/apps/runway/utils/rangeInput.ts';
import { cleanBankName } from '../../src/apps/runway/utils/accountText.ts';
import {
  addLink,
  canCancelChange,
  findLinkHolder,
  getCancelTarget,
  getChangesOnlyDoneOn,
  getEndChangeId,
  getEndEntryId,
  getItemEnds,
  getItemStops,
  getLinkSpan,
  hasLinkHappened,
  listCancellableLinks,
  listComingChanges,
  removeLink,
  removeLinks,
  sortLinksByDate,
} from '../../src/apps/runway/engine/horizonLinks.ts';
import { DAY_MS as LINK_DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import { isSameStore } from '../../src/apps/runway/engine/storeNames.ts';
import {
  findAccountPairs,
  findLostPairs,
  findRefundOriginal,
  isRefundCandidate,
  isBankMove,
  isRefundLike,
  findDepositDays,
  findPendingMoveHolds,
  findPurchaseMatches,
  type DepositDay,
} from '../../src/apps/runway/engine/matching.ts';
import {
  getEarliestTrackingStart,
  getLevel,
  isTrackingLevel,
  linkTrackingPeriod,
  startTrackingPeriod,
  stopTrackingPeriod,
  unlinkTrackingPeriod,
} from '../../src/apps/runway/engine/level.ts';
import {
  findHistoryDuplicates,
  getPairSideIds,
  isStillCounted,
  makeIsLinkHistory,
} from '../../src/apps/runway/engine/linkHistory.ts';
import {
  deriveBalances,
  deriveBalancesBefore,
  getFreeToSpendFigure,
} from '../../src/apps/runway/engine/balances.ts';
import {
  getAccountHoldings,
  getPullAccounts,
  keepPullAccountId,
  getPendingCents,
  hasBankBalance,
  resolvePayFromAccountId,
  withBankBalances,
} from '../../src/apps/runway/engine/accounts.ts';
import {
  findCoveringRules,
  findRule,
  findPlacementRun,
  findRulePlacements,
  isBroadMerchant,
  planRulePlacements,
  RULE_VARIES,
} from '../../src/apps/runway/engine/rules.ts';
import type {
  OpenCardStatement,
  OpenRule,
} from '../../src/apps/runway/types.ts';
import {
  estimateMonthlyInterest,
  getInterestDay,
  getMonthInterest,
  getUncountedInterest,
  shareInterest,
} from '../../src/apps/runway/engine/interest.ts';
import { matchLinkRows } from '../../src/apps/runway/engine/linkMatch.ts';
import { getAccountMoves } from '../../src/apps/runway/engine/moves.ts';
import {
  collectCardHistory,
  getCardDueState,
  getBankDueDay,
  getDueCards,
  getMinimumDue,
  getNextDueOn,
  getPrevDueOn,
  getUsualCardId,
  withOwedAfter,
} from '../../src/apps/runway/engine/cards.ts';
import {
  buildClosings,
  closing as buildClosing,
  CLOSED_DAY_KEY,
  decodeClosing,
  deriveBillProgress,
  deriveHeldByItem,
  encodeClosing,
  getDirtyFrom,
  getHistory,
  getLastClosableMonth,
  getMonthStart,
  getNextMonth,
  getPreviousMonth,
  getRebuildRange,
  getValidClosing,
  listMonths,
  toMonthKey,
  withoutSpending,
  type ClosingEntries,
  type ClosingState,
} from '../../src/apps/runway/engine/closings.ts';
import {
  getPeriodIndex,
  getPeriodStart,
  spreadCalendarAmount,
} from '../../src/apps/runway/engine/calendar.ts';
import {
  describeCadenceLine,
  describeFunding,
  describeFundingShort,
} from '../../src/apps/runway/utils/fundingText.ts';
import {
  countReceiptItems,
  describeReceiptRead,
  formatReceiptItems,
  splitReceiptRow,
} from '../../src/apps/runway/utils/receiptText.ts';
import type { ReceiptReading } from '../../src/lib/receipts/receiptTypes.ts';
import {
  getGoalBalanceAt,
  getGoalCost,
  getGoalCostId,
  getGoalCover,
  getGoalLinkBlock,
  getHorizonNudgeFrom,
  getLinkedEventId,
  getTargetDateSetOn,
  shouldNudgeHorizon,
} from '../../src/apps/runway/engine/horizonGoal.ts';
import type {
  BillFundedBy,
  GoalSealed,
  OpenAccount,
  OpenCard,
  OpenLink,
  HorizonCost,
  HorizonSealed,
  OpenDay,
  Pairing,
  TrackingPeriod,
} from '../../src/apps/runway/types.ts';
import type { DraftDayInput } from '../../src/apps/runway/engine/demands.ts';
import type { ComingDay } from '../../src/apps/runway/engine/comingDays.ts';
import {
  matchMovedDates,
  planOverrideCarry,
} from '../../src/apps/runway/engine/moved.ts';
import {
  getIncomeDaysPerMonth,
  monthlyTotal,
  toMonthlyEnvelopeCents,
  toMonthlyRange,
} from '../../src/apps/runway/engine/groups.ts';
import {
  describeBillMonthly,
  describeEnvelopeMonthly,
  joinPaymentAndState,
} from '../../src/apps/runway/utils/billText.ts';
import {
  clipStretches,
  withFundedBy,
  findPayRule,
  getFixedByBill,
  previewBillShare,
} from '../../src/apps/runway/engine/billShare.ts';
import { checkAmount } from '../../src/apps/runway/engine/checkAmount.ts';
import {
  resolveSpill,
  splitAtShortfall,
  moveShortToFree,
  unspill,
} from '../../src/apps/runway/engine/spill.ts';
import { hasPaysToChoose } from '../../src/apps/runway/utils/payFrom.ts';
import {
  describePurchaseAssigned,
  describePurchaseEdit,
  describePurchaseKeptFree,
  describePurchaseRemoval,
  describePurchaseReturned,
  readPurchaseChange,
} from '../../src/apps/runway/utils/purchaseText.ts';
import { describeRulePlaced } from '../../src/apps/runway/utils/ruleText.ts';
import {
  describePurchaseHistory,
  describeRule,
  describeRuleParts,
} from '../../src/apps/runway/engine/doneText.ts';
import { describeAmountCheck } from '../../src/apps/runway/utils/checkText.ts';
import {
  describeCoverage,
  describeHoldsBlocks,
  describeHoldsChange,
  describeProblemShort,
  isSameLookahead,
  sortProblems,
} from '../../src/apps/runway/utils/lookaheadText.ts';
import type { Lookahead } from '../../src/apps/runway/engine/lookahead.ts';
import {
  getLineEffect,
  getPurchaseEffect,
  getCountedFrom,
  getRefundableCents,
  getRefundLines,
  isInTrackingPeriods,
  splitEvenly,
  sumLines as sumPurchaseLines,
  toChosenLines,
} from '../../src/apps/runway/engine/purchases.ts';
import type {
  FundingRule,
  OpenPurchase,
  RecordLine,
} from '../../src/apps/runway/types.ts';
import { describeEnvelopeFigure } from '../../src/apps/runway/utils/purchaseText.ts';
import { getLevelWords } from '../../src/apps/runway/utils/levelText.ts';
import { getCashPosition } from '../../src/apps/runway/engine/cash.ts';
import { layerVersion } from '../../src/apps/runway/engine/whatIf.ts';
import {
  previewBillShareView,
  previewChange,
  previewItemShorts,
} from '../../src/apps/runway/store/selectors/previewSelectors.ts';
import {
  computeDraftView,
  isGoalCovering,
} from '../../src/apps/runway/store/selectors/runwaySelectors.ts';
import { getCreatedProblems } from '../../src/apps/runway/utils/lookaheadText.ts';
import {
  describeChange,
  isMoneylessChange,
  isSamePayload,
  type ItemPayload,
} from '../../src/apps/runway/utils/changeText.ts';
import {
  getChangeSpan,
  INITIAL_FROM_WHEN,
} from '../../src/apps/runway/utils/fromWhen.ts';
import { describeLineReason } from '../../src/apps/runway/utils/draftText.ts';
import {
  capEnding,
  findReachedEnding,
  getHeldReleaseDay,
  getLaterReleaseDay,
  listReachedEndings,
  readHeldReleasedOn,
} from '../../src/apps/runway/engine/endings.ts';
import {
  buildMoves,
  getNextTierRank,
  isDueBeforeNext,
  orderPriorities,
  placeBetween,
  planReorder,
  reconcileWorking,
  type PriorityItem,
} from '../../src/apps/runway/engine/priorities.ts';
import {
  getDayKeyMonth,
  getHistoryRange,
  listHistoryMonths,
} from '../../src/apps/runway/utils/historyWindow.ts';
import {
  findReturning,
  getStretchEnd,
} from '../../src/apps/runway/engine/stretch.ts';

import {
  buildComingDays,
  describeDay,
  getPairedByBill,
} from '../../src/apps/runway/engine/comingDays.ts';
import {
  buildCorrection,
  getCorrectionCover,
  getCorrectionGap,
  getCorrectionId,
  getDayCover,
  getEffectiveSplit,
  getEffectiveSplits,
  getRecordChain,
  keepTicks,
  toSplit,
} from '../../src/apps/runway/engine/correct.ts';
import {
  buildRecords,
  countUnresolvedHolds,
  getFreeAfterArrival,
  sumConfirmedByItem,
  toRecordLines,
} from '../../src/apps/runway/engine/confirm.ts';
import {
  applyLineEdits,
  getLineDifferences,
  getCoverable,
  getRemainder,
  isWithinCover,
  sumLines,
  suggestShortfall,
} from '../../src/apps/runway/engine/differences.ts';
import { hashOverride } from '../../src/apps/runway/engine/fingerprint.ts';
import {
  DAY_MS,
  addUtcMonths,
  toDayKey,
  payLineIdOfDayKey,
  toDayStamp,
  todayAsUtcDate,
} from '../../src/apps/runway/engine/dates.ts';
import {
  buildDemands,
  planBillPayments,
  planCostShares,
  type DraftBillInput,
  type DraftGoalInput,
} from '../../src/apps/runway/engine/demands.ts';
import {
  buildDraft,
  pickPairings,
  type Draft,
  type DraftInput,
} from '../../src/apps/runway/engine/draft.ts';
import { getCostNameKey } from '../../src/apps/runway/engine/parts.ts';
import {
  openPurchase,
  withLineDefaults,
} from '../../src/apps/runway/store/listeners/openLedger.ts';
import { describeCostGivesBack } from '../../src/apps/runway/utils/changeText.ts';
import {
  getNextFill,
  getStanceCushion,
  lookahead,
  type LookaheadCarry,
  type LookaheadDraft,
} from '../../src/apps/runway/engine/lookahead.ts';
import {
  changeCost,
  getBringableCents,
  getCostShare,
  getHorizonStage,
  getCostPriority,
  getLiveCosts,
  listEndlessCosts,
  getMadeBillId,
  getMakeBillBlock,
  getNextUnpaidPayment,
  getNextVersionId,
  hasOtherOpenCost,
  listCostPayments,
  listHorizonPayments,
  listMadeBills,
  listOpenCosts,
  listUnmarkedOutside,
  needsCostAmount,
  planHorizon,
  readHorizon,
  removeCost,
  restoreCost,
  setCostPrice,
  getPurchaseMarkFigures,
  setHorizonState,
  settleCostPaid,
  settleCostPaidWithGoal,
  getHorizonFigures,
  sumCostPayments,
  sumCostSpent,
  sumCountedShortCents,
  getHorizonPaceCents,
  type CostPaidEntry,
} from '../../src/apps/runway/engine/horizon.ts';
import { formatDateRangeOrdinalUTC } from '../../src/apps/runway/utils/horizonText.ts';
import { computeLookahead } from '../../src/apps/runway/store/selectors/lookaheadSelectors.ts';
import {
  collectStarted,
  countFundedDays,
  collectFunded,
  collectPaid,
  countMarks,
  getPaidMoveId,
  getUndoMoveId,
} from '../../src/apps/runway/engine/progress.ts';
import {
  collectMovedIn,
  getHeldForPayment,
} from '../../src/apps/runway/engine/progress.ts';
import type { FundedDay } from '../../src/apps/runway/engine/progress.ts';
import {
  getGoalTrack,
  getMonthlyPaceCents,
  getPace,
  isSavingFor,
  planGoalContributions,
} from '../../src/apps/runway/engine/pace.ts';
import { buildCalendarEntries } from '../../src/apps/runway/engine/dayCalendar.ts';
import {
  describeAmount,
  normalizeFunding,
} from '../../src/apps/runway/utils/fundingText.ts';
import { parsePercentToBps } from '../../src/utils/moneyUtils.ts';
import {
  formatDateOrdinal,
  formatDateOrdinalUTC,
  toDayOrdinal,
} from '../../src/utils/formatUtils.ts';
import {
  allocate,
  percentOf,
  percentShares,
} from '../../src/apps/runway/engine/money.ts';
import {
  applyFieldChanges,
  getChangedKeys,
  getVersionStretches,
  isSameValue,
  planStretches,
  resolve,
  resolveCurrentOrNext,
  resolveNextChange,
  resolveVersion,
} from '../../src/apps/runway/engine/resolve.ts';
import {
  occurrences,
  selectFundedDays,
  toPayOn,
} from '../../src/apps/runway/engine/schedule.ts';
import {
  effectiveStance,
  pick,
  readStance,
} from '../../src/apps/runway/engine/stance.ts';
import type {
  ConfirmedSealed,
  Ending,
  MoneyRange,
  OpenMove,
  OpenRecord,
  OpenVersion,
  PlanItemDoc,
  Schedule,
} from '../../src/apps/runway/types.ts';

const utc = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);
const stamps = (dates: number[]) => dates.map(toDayStamp);
const NEVER: Ending = { onDate: null, afterCount: null };

const makeRandom = (seed: number) => () => {
  const next = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
  seed = next;
  return next / 2 ** 32;
};
const shuffled = <T>(list: readonly T[], random: () => number) =>
  list
    .map((value) => ({ value, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.value);

// Money.
assert.equal(percentOf(10_001, 2_500), 2_500, 'percentOf floors');
assert.equal(
  percentOf(1_000_000_000_00, 2_500),
  25_000_000_000,
  'percentOf at a large balance',
);
assert.deepEqual(
  allocate(100, [1, 1, 1], ['a', 'b', 'c']),
  [34, 33, 33],
  'tie goes to the lowest id',
);
assert.deepEqual(
  allocate(100, [1, 1, 1], ['c', 'b', 'a']),
  [33, 33, 34],
  'ties follow ids, not position',
);
assert.deepEqual(
  allocate(10, [5, 3, 2], ['a', 'b', 'c']),
  [5, 3, 2],
  'exact weights split exactly',
);
assert.deepEqual(allocate(0, [1, 2], ['a', 'b']), [0, 0]);
assert.deepEqual(
  allocate(5, [0, 0], ['a', 'b']),
  [0, 0],
  'no weight gives nothing',
);
assert.deepEqual(
  allocate(-100, [1, 1, 1], ['a', 'b', 'c']),
  [-34, -33, -33],
  'a negative total splits the same way',
);
assert.deepEqual(
  allocate(7, [1, 0, 2], ['a', 'b', 'c']),
  [2, 0, 5],
  'largest remainder wins the spare cent',
);
{
  const random = makeRandom(7);
  Array.from({ length: 300 }, (_, round) => round).forEach(() => {
    const count = 1 + Math.floor(random() * 8);
    const ids = Array.from({ length: count }, (_, index) => `id${index}`);
    const weights = ids.map(() => Math.floor(random() * 50));
    const total = Math.floor(random() * 200_000) - 50_000;
    const shares = allocate(total, weights, ids);
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    assert.equal(
      shares.reduce((sum, share) => sum + share, 0),
      weightSum === 0 ? 0 : total,
      'shares add up to the total',
    );
    const order = shuffled(
      ids.map((_, index) => index),
      random,
    );
    const permuted = allocate(
      total,
      order.map((index) => weights[index]),
      order.map((index) => ids[index]),
    );
    ids.forEach((_, index) =>
      assert.equal(
        permuted[order.indexOf(index)],
        shares[index],
        'shares do not depend on input order',
      ),
    );
  });
}

// Dates.
assert.equal(toDayKey('pl1', utc(2026, 3, 9)), 'pl1_20260309');
assert.equal(toDayStamp(utc(2026, 12, 1)), '20261201');
assert.equal(
  addUtcMonths(utc(2026, 1, 31), 1),
  utc(2026, 2, 28),
  'month math clamps',
);
assert.equal(addUtcMonths(utc(2026, 10, 23), 12), utc(2027, 10, 23));
{
  const lateEvening = Date.UTC(2026, 2, 1, 3, 0, 0);
  const expected =
    process.env.TZ === 'America/Los_Angeles' ? utc(2026, 2, 28) : undefined;
  if (expected !== undefined) {
    assert.equal(
      todayAsUtcDate(lateEvening),
      expected,
      'local evening west of UTC is still that local day',
    );
  }
  const today = todayAsUtcDate(lateEvening);
  assert.equal(today % DAY_MS, 0, 'today is a UTC midnight');
}

// Schedules.
const weekly: Schedule = {
  kind: 'weekly',
  anchor: utc(2026, 3, 6),
  monthDays: [],
};
assert.deepEqual(
  stamps(occurrences(weekly, NEVER, utc(2026, 3, 1), utc(2026, 3, 31))),
  ['20260306', '20260313', '20260320', '20260327'],
  'weekly steps 7 UTC days across the US clock change',
);
assert.deepEqual(
  stamps(
    occurrences(
      { ...weekly, kind: 'everyOtherWeek' },
      NEVER,
      utc(2026, 3, 1),
      utc(2026, 4, 10),
    ),
  ),
  ['20260306', '20260320', '20260403'],
);
assert.deepEqual(
  stamps(
    occurrences(
      { ...weekly, anchor: utc(2026, 3, 6) },
      NEVER,
      utc(2026, 3, 14),
      utc(2026, 3, 27),
    ),
  ),
  ['20260320', '20260327'],
  'from and to are inclusive window edges',
);
assert.deepEqual(
  occurrences(weekly, NEVER, utc(2026, 3, 7), utc(2026, 3, 8)),
  [],
  'a window with no payday is empty',
);

const thirty1: Schedule = {
  kind: 'monthly',
  anchor: utc(2026, 1, 31),
  monthDays: [31],
};
assert.deepEqual(
  stamps(occurrences(thirty1, NEVER, utc(2026, 1, 1), utc(2026, 6, 30))),
  ['20260131', '20260228', '20260331', '20260430', '20260531', '20260630'],
  'monthly on the 31st lands on each month last day',
);
assert.deepEqual(
  stamps(occurrences(thirty1, NEVER, utc(2028, 2, 1), utc(2028, 2, 29))),
  ['20280229'],
  'a leap February keeps its 29th',
);
assert.deepEqual(
  stamps(
    occurrences(
      { kind: 'monthly', anchor: utc(2026, 12, 15), monthDays: [15] },
      NEVER,
      utc(2026, 12, 1),
      utc(2027, 2, 28),
    ),
  ),
  ['20261215', '20270115', '20270215'],
  'monthly crosses a year',
);
assert.deepEqual(
  stamps(
    occurrences(
      { kind: 'twiceMonthly', anchor: utc(2026, 2, 1), monthDays: [31, 15] },
      NEVER,
      utc(2026, 2, 1),
      utc(2026, 4, 30),
    ),
  ),
  ['20260215', '20260228', '20260315', '20260331', '20260415', '20260430'],
  'twice a month sorts its days and clamps the long one',
);
assert.deepEqual(
  stamps(
    occurrences(
      { kind: 'twiceMonthly', anchor: utc(2026, 1, 30), monthDays: [30, 31] },
      NEVER,
      utc(2026, 1, 1),
      utc(2026, 3, 31),
    ),
  ),
  ['20260130', '20260131', '20260228', '20260330', '20260331'],
  'twice a month never lists a clamped day twice',
);
assert.deepEqual(
  stamps(
    occurrences(
      { kind: 'twiceMonthly', anchor: utc(2026, 2, 20), monthDays: [5, 20] },
      NEVER,
      utc(2026, 2, 1),
      utc(2026, 3, 31),
    ),
  ),
  ['20260220', '20260305', '20260320'],
  'nothing lands before the anchor',
);
assert.deepEqual(
  stamps(
    occurrences(
      { kind: 'once', anchor: utc(2026, 5, 4), monthDays: [] },
      NEVER,
      utc(2026, 1, 1),
      utc(2027, 1, 1),
    ),
  ),
  ['20260504'],
  'once is one day',
);
assert.deepEqual(
  occurrences(
    { kind: 'once', anchor: utc(2026, 5, 4), monthDays: [] },
    NEVER,
    utc(2026, 5, 5),
    utc(2027, 1, 1),
  ),
  [],
);
assert.deepEqual(
  occurrences(
    { kind: 'irregular', anchor: utc(2026, 5, 4), monthDays: [] },
    NEVER,
    0,
    utc(2030, 1, 1),
  ),
  [],
);
assert.deepEqual(
  occurrences(
    { kind: 'weekly', anchor: null, monthDays: [] },
    NEVER,
    0,
    utc(2030, 1, 1),
  ),
  [],
);

const threeTimes: Ending = { onDate: null, afterCount: 3 };
assert.equal(
  occurrences(weekly, threeTimes, 0, utc(2030, 1, 1)).length,
  3,
  'after 3 times gives exactly 3 days',
);
assert.deepEqual(
  stamps(occurrences(weekly, threeTimes, utc(2026, 3, 14), utc(2030, 1, 1))),
  ['20260320'],
  'a count ending counts the days already behind the window',
);
assert.deepEqual(
  stamps(
    occurrences(
      weekly,
      { onDate: utc(2026, 3, 20), afterCount: null },
      0,
      utc(2030, 1, 1),
    ),
  ),
  ['20260306', '20260313', '20260320'],
  'an end date covers its whole day',
);
assert.deepEqual(
  stamps(
    occurrences(
      weekly,
      { onDate: utc(2026, 3, 20), afterCount: 2 },
      0,
      utc(2030, 1, 1),
    ),
  ),
  ['20260306', '20260313'],
  'whichever ending comes first wins',
);
assert.equal(
  occurrences(
    { kind: 'weekly', anchor: utc(2000, 1, 1), monthDays: [] },
    NEVER,
    0,
    utc(2100, 1, 1),
  ).length,
  2_000,
  'a runaway schedule is capped',
);

// Resolve.
const item = (
  id: string,
  createdAt: number,
  over: Partial<PlanItemDoc> = {},
): PlanItemDoc => ({
  id,
  kind: 'source',
  parentId: null,
  createdAt,
  endedAt: null,
  archivedAt: null,
  heldReleasedOn: null,
  becameItemId: null,
  ...over,
});
const version = (
  id: string,
  itemId: string,
  createdAt: number,
  effectiveFrom: number,
  name: string,
  effectiveUntil: number | null = null,
): OpenVersion => ({
  id,
  itemId,
  kind: 'source',
  createdAt,
  effectiveFrom,
  effectiveUntil,
  changeId: `c_${id}`,
  payload: { name, pairings: [] },
});

{
  const versions = [
    version('v1', 'a', 100, utc(2026, 1, 1), 'first'),
    version('v2', 'a', 200, utc(2026, 6, 1), 'second'),
    version(
      'v3',
      'a',
      300,
      utc(2026, 3, 1),
      'later decision, earlier date',
      utc(2026, 4, 1),
    ),
    version('v4', 'a', 300, utc(2026, 9, 1), 'tie broken by id'),
    version('v5', 'a', 300, utc(2026, 9, 1), 'tie loser'),
  ];
  const nameOn = (list: OpenVersion[], on: number, knownAt?: number) => {
    const found = resolveVersion(list, 'a', on, knownAt);
    return found && found.kind === 'source' ? found.payload.name : null;
  };
  const random = makeRandom(11);
  Array.from({ length: 50 }, (_, round) => round).forEach(() => {
    const list = shuffled(versions, random);
    assert.equal(
      nameOn(list, utc(2025, 12, 31)),
      null,
      'nothing before the first version',
    );
    assert.equal(nameOn(list, utc(2026, 2, 1)), 'first');
    assert.equal(
      nameOn(list, utc(2026, 3, 15)),
      'later decision, earlier date',
      'the latest decision covering a date wins',
    );
    assert.equal(
      nameOn(list, utc(2026, 4, 1)),
      'first',
      'a stretch that has run out stops covering, the earlier version returns',
    );
    assert.equal(nameOn(list, utc(2026, 7, 1)), 'second');
    assert.equal(
      nameOn(list, utc(2026, 10, 1)),
      'tie loser',
      'equal createdAt falls to the greater id',
    );
    assert.equal(
      nameOn(list, utc(2026, 7, 1), 150 - DAY_MS),
      'first',
      'known at: versions made later are left out',
    );
    assert.equal(
      nameOn(list, utc(2026, 7, 1), 50 - DAY_MS),
      null,
      'known at: nothing was made yet',
    );
    assert.equal(
      nameOn(list, utc(2026, 7, 1), 199),
      'second',
      'known at keeps what was made that same day',
    );
  });
  assert.equal(
    resolveCurrentOrNext(versions, 'a', utc(2025, 1, 1))?.id,
    'v1',
    'an item that has not begun resolves to its first version',
  );
  assert.equal(resolveCurrentOrNext(versions, 'zzz', utc(2025, 1, 1)), null);
  const notBegun = [
    version('n1', 'n', 100, utc(2026, 5, 1), 'old'),
    version('n2', 'n', 200, utc(2026, 5, 1), 'newer, same start'),
    version('n3', 'n', 300, utc(2026, 8, 1), 'newer, starts later'),
  ];
  assert.equal(
    resolveCurrentOrNext(notBegun, 'n', utc(2026, 4, 1))?.id,
    'n2',
    'a not-begun item resolves to the newest version of its first start',
  );
  assert.equal(
    resolveCurrentOrNext(notBegun, 'n', utc(2026, 4, 1))?.id,
    resolveVersion(notBegun, 'n', utc(2026, 5, 1))?.id,
    'the lists agree with the lookahead on the first start',
  );

  const headers = [
    item('a', 5),
    item('b', 6, { endedAt: utc(2026, 2, 1) }),
    item('c', 7, { archivedAt: utc(2026, 2, 1) }),
  ];
  const all = [
    ...versions,
    version('vb', 'b', 1, utc(2026, 1, 1), 'b'),
    version('vc', 'c', 1, utc(2026, 1, 1), 'c'),
  ];
  const idsOn = (on: number) =>
    resolve(
      shuffled(headers, makeRandom(3)),
      shuffled(all, makeRandom(4)),
      on,
    ).map((entry) => entry.item.id);
  assert.deepEqual(idsOn(utc(2026, 1, 15)), ['a', 'b', 'c']);
  assert.deepEqual(
    idsOn(utc(2026, 2, 1)),
    ['a', 'b'],
    'an archived item has no later dates',
  );
  assert.deepEqual(
    idsOn(utc(2026, 2, 2)),
    ['a'],
    'an ended item has no later dates',
  );
}

// Coming days.
{
  const payLine = (
    id: string,
    createdAt: number,
    parentId: string,
  ): PlanItemDoc => ({
    id,
    kind: 'payLine',
    parentId,
    createdAt,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
    becameItemId: null,
  });
  const payVersion = (
    id: string,
    itemId: string,
    createdAt: number,
    effectiveFrom: number,
    schedule: Schedule,
    ending: Ending,
    cents: number,
  ): OpenVersion => ({
    id,
    itemId,
    kind: 'payLine',
    createdAt,
    effectiveFrom,
    effectiveUntil: null,
    changeId: `c_${id}`,
    payload: {
      name: `line ${itemId}`,
      schedule,
      amount: { lowCents: cents, highCents: cents },
      ending,
      stanceOverride: null,
      isKeptFree: null,
      hourly: null,
      accountId: null,
      pairings: [],
    },
  });
  const items = [
    item('src', 1),
    payLine('lineA', 2, 'src'),
    payLine('lineB', 3, 'src'),
  ];
  const versions: OpenVersion[] = [
    version('vs', 'src', 1, utc(2026, 1, 1), 'Acme'),
    payVersion(
      'va',
      'lineA',
      2,
      utc(2026, 1, 1),
      { kind: 'everyOtherWeek', anchor: utc(2026, 10, 23), monthDays: [] },
      { onDate: null, afterCount: 3 },
      200_000,
    ),
    payVersion(
      'vb',
      'lineB',
      3,
      utc(2026, 1, 1),
      { kind: 'once', anchor: utc(2026, 11, 2), monthDays: [] },
      NEVER,
      50_000,
    ),
    payVersion(
      'vb2',
      'lineB',
      4,
      utc(2026, 11, 1),
      { kind: 'once', anchor: utc(2026, 11, 2), monthDays: [] },
      NEVER,
      60_000,
    ),
  ];
  const today = utc(2026, 10, 23);
  const random = makeRandom(5);
  Array.from({ length: 30 }, (_, round) => round).forEach(() => {
    const days = buildComingDays(
      shuffled(items, random),
      shuffled(versions, random),
      today,
    );
    assert.deepEqual(
      days.map((day) => day.dayKey),
      ['lineA_20261023', 'lineB_20261102', 'lineA_20261106', 'lineA_20261120'],
      'sorted by date then key, whatever order the data arrives in',
    );
    assert.equal(
      days.filter((day) => day.payLineId === 'lineA').length,
      3,
      'a line ending after 3 times has exactly 3 coming days',
    );
    assert.equal(
      days.find((day) => day.payLineId === 'lineB')?.amount.lowCents,
      60_000,
      'a day takes the amount from the version in force on it',
    );
    assert.equal(days[0].sourceName, 'Acme');
  });
  assert.deepEqual(
    buildComingDays(items, versions, utc(2026, 10, 24)).map(
      (day) => day.dayKey,
    ),
    ['lineB_20261102', 'lineA_20261106', 'lineA_20261120'],
    'the count already used by past days still counts',
  );
  assert.deepEqual(buildComingDays([], versions, today), []);
  assert.deepEqual(
    buildComingDays(items, versions.slice(0, 2), today).map(
      (day) => day.dayKey,
    ),
    ['lineA_20261023', 'lineA_20261106', 'lineA_20261120'],
    'a pay line with no version is skipped',
  );
  const monthly = buildComingDays(
    [payLine('m', 1, 'src')],
    [
      payVersion(
        'vm',
        'm',
        1,
        utc(2026, 1, 1),
        { kind: 'monthly', anchor: utc(2026, 1, 31), monthDays: [31] },
        NEVER,
        1,
      ),
    ],
    utc(2027, 1, 1),
  );
  assert.equal(
    monthly.length,
    12,
    'twelve months ahead of January 1 end on December 31',
  );
  assert.equal(
    monthly[1].dayKey,
    'm_20270228',
    'monthly on the 31st lands on February 28',
  );
  assert.deepEqual(
    buildComingDays(
      [payLine('late', 1, 'src')],
      [
        payVersion(
          'vl',
          'late',
          1,
          utc(2030, 1, 1),
          { kind: 'once', anchor: utc(2030, 1, 1), monthDays: [] },
          NEVER,
          1,
        ),
      ],
      today,
    ),
    [],
    'nothing past the lookahead is listed',
  );
}

// Funding cadences.
{
  const everyOther = (anchor: number): Schedule => ({
    kind: 'everyOtherWeek',
    anchor,
    monthDays: [],
  });
  const today = utc(2026, 10, 1);
  const pay = (id: string, schedule: Schedule): OpenVersion => ({
    id: `v_${id}`,
    itemId: id,
    kind: 'payLine',
    createdAt: 1,
    effectiveFrom: utc(2026, 1, 1),
    effectiveUntil: null,
    changeId: 'c',
    payload: {
      name: id,
      schedule,
      amount: { lowCents: 1, highCents: 1 },
      ending: { onDate: null, afterCount: 4 },
      stanceOverride: null,
      isKeptFree: null,
      hourly: null,
      accountId: null,
      pairings: [],
    },
  });
  const header = (id: string): PlanItemDoc => ({
    id,
    kind: 'payLine',
    parentId: null,
    createdAt: 1,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
    becameItemId: null,
  });
  // Two pay lines, each every other week, a week apart: A on Oct 2nd, 16, 30 ...; B on Oct 9th, 23, Nov 6th ...
  const days = buildComingDays(
    [header('A'), header('B')],
    [
      pay('A', everyOther(utc(2026, 10, 2))),
      pay('B', everyOther(utc(2026, 10, 9))),
    ],
    today,
  );
  const labels = days.map((day) => day.dayKey);
  assert.equal(days.length, 8, 'two lines of four payments interleave');
  assert.deepEqual(
    days.map((day) => day.payLineId),
    ['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B'],
    'the plan-wide list alternates between the lines',
  );
  assert.deepEqual(
    selectFundedDays(
      { kind: 'everyNth', n: 2, anchorDayKey: labels[0] },
      days,
    ).map((day) => day.dayKey),
    [0, 2, 4, 6].map((index) => labels[index]),
    'every other income day is the alternate days of the combined list',
  );
  assert.deepEqual(
    selectFundedDays(
      { kind: 'everyNth', n: 2, anchorDayKey: labels[1] },
      days,
    ).map((day) => day.dayKey),
    [1, 3, 5, 7].map((index) => labels[index]),
    'the anchor sets which alternate days',
  );
  assert.deepEqual(
    selectFundedDays(
      { kind: 'everyNth', n: 3, anchorDayKey: labels[1] },
      days,
    ).map((day) => day.dayKey),
    [1, 4, 7].map((index) => labels[index]),
    'every third counts from the anchor',
  );
  assert.deepEqual(
    selectFundedDays(
      { kind: 'everyNth', n: 2, anchorDayKey: 'gone' },
      days,
    ).map((day) => day.dayKey),
    [0, 2, 4, 6].map((index) => labels[index]),
    'an anchor no longer listed counts from the first day',
  );
  assert.deepEqual(
    selectFundedDays({ kind: 'everyIncomeDay' }, days).map((day) => day.dayKey),
    labels,
    'every income day selects them all',
  );
  assert.deepEqual(
    selectFundedDays(
      { kind: 'chosen', dayKeys: [labels[5], labels[2], 'gone'] },
      days,
    ).map((day) => day.dayKey),
    [labels[2], labels[5]],
    'chosen days come back in plan order and ignore days not listed',
  );
  assert.deepEqual(
    selectFundedDays(
      { kind: 'everyNth', n: 2, anchorDayKey: labels[0] },
      [...days].reverse(),
    ).map((day) => day.dayKey),
    [0, 2, 4, 6].map((index) => labels[index]),
    'input order does not change which days are selected',
  );
  assert.deepEqual(
    selectFundedDays({ kind: 'chosen', dayKeys: [] }, days),
    [],
    'no chosen days fund nothing',
  );
  assert.deepEqual(
    selectFundedDays({ kind: 'everyNth', n: 2, anchorDayKey: 'x' }, []),
    [],
    'no income days, no funded days',
  );
}

// Draft: the day's money walked through the envelopes in priority order.
{
  const PRIORITY_NAMES = ['must', 'should', 'want'] as const;
  const makeDays = (count: number, cents: number) =>
    Array.from({ length: count }, (_, index) => {
      const on = utc(2026, 11, 6) + index * 14 * DAY_MS;
      return {
        dayKey: toDayKey('line-a', on),
        sourceId: index % 2 === 0 ? 'src-a' : 'src-b',
        on,
        amount: { lowCents: cents, highCents: cents },
      };
    });
  const makeEnvelope = (
    id: string,
    priority: (typeof PRIORITY_NAMES)[number],
    orderIndex: number,
    cents: number,
    createdAt = 1_000,
    cadence: DraftInput['plan']['envelopes'][number]['funding']['cadence'] = {
      kind: 'everyIncomeDay',
    },
  ) => ({
    itemId: id,
    createdAt,
    priority,
    orderIndex,
    funding: { amount: { kind: 'exact' as const, cents }, cadence },
  });
  const draftOf = (
    envelopes: DraftInput['plan']['envelopes'],
    days = makeDays(1, 100_000),
    overrides: DraftInput['overrides'] = { dayCents: {} },
    incomeDays = makeDays(8, 100_000),
  ) =>
    buildDraft({
      days,
      plan: { envelopes, bills: [], goals: [], horizon: 0, incomeDays },
      stance: 'conservative',
      overrides,
    });

  // An envelope with a max asks only for the room left under it; the rest flows on.
  const withMax = (maxCents: number | null, heldCents: number) =>
    draftOf(
      [
        {
          ...makeEnvelope('capped', 'must', 1, 30_000),
          maxCents,
          heldCents,
        },
        makeEnvelope('next', 'should', 1, 20_000),
      ],
      makeDays(1, 100_000),
    );
  const cents = (draft: ReturnType<typeof withMax>) =>
    draft.lines.map((line) => [line.itemId, line.cents]);
  assert.deepEqual(
    cents(withMax(60_000, 60_000)),
    [['next', 20_000]],
    'an envelope at its max gets nothing',
  );
  assert.deepEqual(
    cents(withMax(60_000, 50_000)),
    [
      ['capped', 10_000],
      ['next', 20_000],
    ],
    'a partly full envelope gets the gap',
  );
  assert.deepEqual(
    cents(withMax(null, 500_000)),
    [
      ['capped', 30_000],
      ['next', 20_000],
    ],
    'no max leaves the amount unchanged',
  );
  assert.equal(withMax(60_000, 60_000).freeToSpend.cents, 80_000);
  assert.equal(withMax(60_000, 50_000).freeToSpend.cents, 70_000);

  const random = makeRandom(7);
  const randomEnvelopes = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      makeEnvelope(
        `env-${String(index).padStart(3, '0')}`,
        PRIORITY_NAMES[Math.floor(random() * 3)],
        Math.floor(random() * 4),
        Math.floor(random() * 30_000) + 1,
        1_000 + Math.floor(random() * 3),
        random() < 0.5
          ? { kind: 'everyIncomeDay' }
          : { kind: 'everyNth', n: random() < 0.5 ? 2 : 3, anchorDayKey: 'x' },
      ),
    );

  // Must is funded before Should before Want, and what ran short is named.
  const tight = draftOf(
    [
      makeEnvelope('want', 'want', 1, 20_000),
      makeEnvelope('should', 'should', 1, 20_000),
      makeEnvelope('must', 'must', 1, 50_000),
    ],
    makeDays(1, 60_000),
  );
  assert.deepEqual(
    tight.lines.map((line) => [line.itemId, line.cents, line.shortBy]),
    [
      ['must', 50_000, 0],
      ['should', 10_000, 10_000],
      ['want', 0, 20_000],
    ],
    'Must before Should before Want, with the shortfall named',
  );
  assert.deepEqual(
    tight.lines.map((line) => line.reason.code),
    ['funded', 'poolExhausted', 'poolExhausted'],
  );
  assert.equal(tight.freeToSpend.cents, 0);
  assert.equal(
    tight.lines[0].lineId,
    `${tight.days[0].dayKey}:must`,
    'a line id is the day key and the item id',
  );
  assert.deepEqual(tight.lines[0].paidBy, [
    { dayKey: tight.days[0].dayKey, sourceId: 'src-a', cents: 50_000 },
  ]);

  // Free to Spend is what is left, by source; a typed amount replaces the plan's.
  const roomy = draftOf([makeEnvelope('a', 'must', 1, 30_000)]);
  assert.equal(roomy.freeToSpend.cents, 70_000);
  assert.deepEqual(roomy.freeToSpend.bySource, [
    { sourceId: 'src-a', cents: 70_000 },
  ]);
  const typed = draftOf([makeEnvelope('a', 'must', 1, 30_000)], undefined, {
    dayCents: { [roomy.days[0].dayKey]: 10_000 },
  });
  assert.equal(typed.moneyCents, 10_000, 'a typed day amount is used');
  assert.equal(typed.lines[0].cents, 10_000);
  assert.equal(typed.lines[0].shortBy, 20_000);
  assert.equal(
    draftOf([], undefined, { dayCents: { [roomy.days[0].dayKey]: -5 } })
      .moneyCents,
    0,
    'day money is never negative',
  );
  assert.deepEqual(draftOf([]).lines, [], 'no envelopes, no lines');

  // Two demands equal on tier, order and date added: the same one first every run, and it says so.
  const tie = [
    makeEnvelope('zeta', 'should', 1, 60_000),
    makeEnvelope('alpha', 'should', 1, 60_000),
  ];
  const tieRuns = [tie, [...tie].reverse()].map((order) =>
    draftOf(order, makeDays(1, 80_000)),
  );
  assert.equal(JSON.stringify(tieRuns[0]), JSON.stringify(tieRuns[1]));
  assert.deepEqual(
    tieRuns[0].lines.map((line) => [line.itemId, line.cents, line.tieBrokenBy]),
    [
      ['alpha', 60_000, 'itemId'],
      ['zeta', 20_000, null],
    ],
    'an exact tie goes to the lower id and the first line says so',
  );
  const earlier = draftOf(
    [
      makeEnvelope('b', 'should', 1, 60_000, 2_000),
      makeEnvelope('a', 'should', 1, 60_000, 3_000),
    ],
    makeDays(1, 80_000),
  );
  assert.deepEqual(
    earlier.lines.map((line) => [line.itemId, line.tieBrokenBy]),
    [
      ['b', 'createdAt'],
      ['a', null],
    ],
    'the envelope added first goes first and names the date added',
  );
  assert.equal(
    draftOf(tie, makeDays(1, 200_000)).lines.every(
      (line) => line.tieBrokenBy === null,
    ),
    true,
    'no tie is claimed when the money covers both',
  );

  // Cadences pick days from the plan-wide list.
  const eight = makeDays(8, 100_000);
  const everyOther = (anchor: number) =>
    makeEnvelope('n', 'must', 1, 1_000, 1_000, {
      kind: 'everyNth',
      n: 2,
      anchorDayKey: eight[anchor].dayKey,
    });
  assert.deepEqual(
    eight.map((day) => buildDemands([day], eight, [everyOther(0)]).length),
    [1, 0, 1, 0, 1, 0, 1, 0],
    'every other day funds the anchor and every second day after it',
  );

  // Properties over random plans.
  const planned = makeDays(3, 90_000);
  Array.from({ length: 40 }, (_, round) => {
    const envelopes = randomEnvelopes(5 + (round % 20));
    const days = round % 2 === 0 ? planned.slice(0, 1) : planned;
    const baseline = draftOf(envelopes, days, { dayCents: {} }, planned);
    const json = JSON.stringify(baseline);

    assert.equal(
      JSON.stringify(draftOf(envelopes, days, { dayCents: {} }, planned)),
      json,
      'the same inputs give identical JSON',
    );
    assert.equal(
      JSON.stringify(
        draftOf(
          shuffled(envelopes, random),
          shuffled(days, random),
          { dayCents: {} },
          shuffled(planned, random),
        ),
      ),
      json,
      'shuffling the inputs changes nothing',
    );
    assert.equal(
      baseline.lines.reduce((sum, line) => sum + line.cents, 0) +
        baseline.freeToSpend.cents,
      baseline.moneyCents,
      'line cents plus Free to Spend equal the day money',
    );
    assert.equal(
      baseline.freeToSpend.cents,
      baseline.freeToSpend.bySource.reduce(
        (sum, entry) => sum + entry.cents,
        0,
      ),
    );
    baseline.lines.forEach((line) => {
      assert.ok(line.cents >= 0 && line.shortBy >= 0, 'no line is negative');
      assert.equal(line.cents + line.shortBy, line.demandCents);
      assert.equal(
        line.paidBy.reduce((sum, part) => sum + part.cents, 0),
        line.cents,
        'paidBy adds up to the line',
      );
    });

    // Dropping a lower-priority demand never reduces a higher one.
    baseline.lines.forEach((dropped, droppedIndex) => {
      const without = draftOf(
        envelopes.filter((envelope) => envelope.itemId !== dropped.itemId),
        days,
        { dayCents: {} },
        planned,
      );
      const after = new Map(
        without.lines.map((line) => [line.lineId, line.cents]),
      );
      baseline.lines.slice(0, droppedIndex).forEach((higher) => {
        if (higher.itemId === dropped.itemId) return;
        assert.ok(
          (after.get(higher.lineId) ?? 0) >= higher.cents,
          'dropping a later demand does not reduce an earlier line',
        );
      });
    });

    // A priority never loses money to a lower one while it is short.
    const firstShort = baseline.lines.findIndex((line) => line.shortBy > 0);
    if (firstShort >= 0) {
      baseline.lines.slice(firstShort + 1).forEach((line) => {
        assert.equal(
          line.cents,
          0,
          'nothing is funded after the money runs out',
        );
      });
      assert.equal(baseline.freeToSpend.cents, 0);
    }
  });

  // 50 envelopes over a year of income days recompute well inside the budget.
  const yearDays = makeDays(26, 250_000);
  const fifty = randomEnvelopes(50);
  const timings = Array.from({ length: 30 }, () => {
    const started = performance.now();
    draftOf(fifty, yearDays.slice(0, 1), { dayCents: {} }, yearDays);
    return performance.now() - started;
  }).sort((a, b) => a - b);
  assert.ok(timings[15] < 30, `50-envelope draft median ${timings[15]}ms`);
  console.log(
    `runway engine: 50-envelope draft median ${timings[15].toFixed(2)} ms, worst ${timings[29].toFixed(2)} ms`,
  );
}

// Bills: suggested spreads a payment over the income days before it is due, chosen days split it.
{
  const day = (stamp: number, key = String(stamp)) => ({
    dayKey: `pay_${key}`,
    sourceId: 'src',
    on: stamp,
    amount: { lowCents: 500_000, highCents: 500_000 },
  });
  const makeBill = (
    over: Partial<DraftBillInput> & Pick<DraftBillInput, 'schedule'>,
  ): DraftBillInput => ({
    itemId: 'rent',
    createdAt: 1,
    priority: 'must',
    orderIndex: 1,
    amount: { lowCents: 150_000, highCents: 150_000 },
    ending: NEVER,
    fundedBy: { kind: 'suggested' },
    ...over,
  });
  const once = (on: number): Schedule => ({
    kind: 'once',
    anchor: on,
    monthDays: [],
  });
  const monthly = (on: number): Schedule => ({
    kind: 'monthly',
    anchor: on,
    monthDays: [new Date(on).getUTCDate()],
  });
  const horizon = utc(2027, 10, 1);
  const demandsOf = (
    bills: DraftBillInput[],
    incomeDays: ReturnType<typeof day>[],
    planned = incomeDays,
  ) =>
    buildDemands(planned, incomeDays, [], bills, horizon)
      .sort(
        (a, b) =>
          a.dayKey.localeCompare(b.dayKey) ||
          a.itemId.localeCompare(b.itemId) ||
          (a.bill?.dueOn ?? 0) - (b.bill?.dueOn ?? 0),
      )
      .map((d) => [d.dayKey, d.cents, d.dueBeforeNext, d.bill?.dueOn]);

  // Rent due the 1st with income on the 24th, 31st and 7th.
  const incomes = [
    day(utc(2026, 11, 24), 'a'),
    day(utc(2026, 12, 31), 'b'),
    day(utc(2027, 1, 7), 'c'),
  ];
  const rent = makeBill({
    amount: { lowCents: 150_001, highCents: 150_001 },
    schedule: once(utc(2027, 1, 1)),
  });
  assert.deepEqual(
    demandsOf([rent], incomes),
    [
      ['pay_a', 75_001, false, utc(2027, 1, 1)],
      ['pay_b', 75_000, true, utc(2027, 1, 1)],
    ],
    'rent funds across the first two income days and the third is not needed',
  );

  // A payment due before the next income day demands all of it on the day before.
  assert.deepEqual(
    demandsOf(
      [makeBill({ schedule: once(utc(2026, 12, 1)) })],
      [day(utc(2026, 11, 24), 'a'), day(utc(2026, 12, 7), 'c')],
    ),
    [['pay_a', 150_000, true, utc(2026, 12, 1)]],
    'one income day before the due date takes it all',
  );
  assert.deepEqual(
    demandsOf([makeBill({ schedule: once(utc(2026, 11, 1)) })], incomes),
    [],
    'a bill due before any income day asks nothing',
  );
  assert.deepEqual(
    demandsOf([makeBill({ schedule: once(utc(2026, 11, 24)) })], incomes),
    [['pay_a', 150_000, true, utc(2026, 11, 24)]],
    'income on the due date itself counts',
  );

  // A monthly bill: each payment is funded by the days after the one before it.
  const biweekly = Array.from({ length: 8 }, (_, index) =>
    day(utc(2026, 11, 6) + index * 14 * DAY_MS, String(index)),
  );
  const monthlyRent = makeBill({
    amount: { lowCents: 100_000, highCents: 100_000 },
    schedule: monthly(utc(2026, 12, 1)),
  });
  const payments = planBillPayments(monthlyRent, biweekly, horizon);
  assert.deepEqual(
    payments.slice(0, 3).map((p) => [toDayStamp(p.dueOn), p.parts.length]),
    [
      ['20261201', 2],
      ['20270101', 3],
      ['20270201', 2],
    ],
    'monthly payments take the income days between their dues',
  );
  assert.ok(
    payments.every(
      (payment) =>
        payment.parts.reduce((sum, part) => sum + part.cents, 0) ===
          payment.totalCents || payment.parts.length === 0,
    ),
    'every payment is set aside in full',
  );
  const ordered = demandsOf([monthlyRent], biweekly);
  assert.equal(
    new Set(ordered.map((entry) => entry[0])).size,
    ordered.length,
    'a day never asks twice for one bill',
  );

  // Shares re-divide what is left, so they never pass the bill and always sum to it.
  const uneven = planBillPayments(
    makeBill({
      amount: { lowCents: 10, highCents: 10 },
      schedule: once(utc(2027, 1, 1)),
    }),
    [...incomes, day(utc(2026, 12, 15), 'd')],
    horizon,
  );
  assert.deepEqual(
    uneven[0].parts.map((part) => part.cents),
    [4, 3, 3],
    'ceil of what is left over the days left, summing to the bill',
  );

  // A bill paid on a day of its own is saved for by the pays before that day, and keeps its due date as its key.
  const checkPayOnDays = () => {
    assert.deepEqual(
      [
        toPayOn(utc(2026, 12, 15), 1),
        toPayOn(utc(2026, 12, 1), 1),
        toPayOn(utc(2026, 12, 3), 5),
        toPayOn(utc(2027, 3, 10), 31),
        toPayOn(utc(2026, 12, 15), null),
      ].map(toDayStamp),
      ['20261201', '20261201', '20261105', '20270228', '20261215'],
      'the pay day is the last one on or before the due date, clamped to a short month',
    );
    const monthEndPays = Array.from({ length: 3 }, (_, index) =>
      day(Date.UTC(2026, 10 + index, 30), String(index)),
    );
    const carNote = makeBill({
      schedule: monthly(utc(2026, 12, 15)),
      fundedBy: { kind: 'lastBefore' },
    });
    const byDue = planBillPayments(carNote, monthEndPays, horizon);
    const byPayDay = planBillPayments(
      { ...carNote, payOnDay: 1 },
      monthEndPays,
      horizon,
    );
    assert.deepEqual(
      [byDue[0].parts.map((part) => toDayStamp(part.day.on)), byDue[0].payOn],
      [['20261130'], byDue[0].dueOn],
      'with no pay day the payment is paid and saved for by its due date',
    );
    assert.deepEqual(
      byPayDay
        .slice(0, 2)
        .map((payment) => [
          toDayStamp(payment.dueOn),
          toDayStamp(payment.payOn),
          payment.parts.map((part) => toDayStamp(part.day.on)),
        ]),
      [
        ['20261215', '20261201', ['20261130']],
        ['20270115', '20270101', ['20261230']],
      ],
      'paid on the 1st, the pay on the 30th before it carries it',
    );
    {
      const shortHorizon = utc(2026, 12, 31);
      const early = planBillPayments(
        makeBill({
          schedule: monthly(utc(2027, 1, 3)),
          fundedBy: { kind: 'lastBefore' },
          payOnDay: 25,
        }),
        monthEndPays,
        shortHorizon,
      );
      assert.deepEqual(
        [toDayStamp(early[0].dueOn), toDayStamp(early[0].payOn)],
        ['20270103', '20261225'],
        'a payment due past the horizon but paid inside it is planned',
      );
      const twice = planBillPayments(
        makeBill({
          schedule: {
            kind: 'monthly',
            anchor: utc(2027, 1, 1),
            monthDays: [1, 15],
          },
          payOnDay: 20,
        }),
        monthEndPays,
        horizon,
      );
      assert.ok(
        twice.every((payment) => payment.payOn === payment.dueOn),
        'two payments a month ignore a pay day, so they never share one',
      );
    }
  };
  checkPayOnDays();

  // A monthly bill on the 31st lands on the last day of shorter months.
  assert.deepEqual(
    planBillPayments(
      makeBill({ schedule: monthly(utc(2026, 12, 31)) }),
      biweekly,
      horizon,
    )
      .slice(0, 3)
      .map((payment) => toDayStamp(payment.dueOn)),
    ['20261231', '20270131', '20270228'],
    'day 31 clamps to the month length',
  );

  // Paid from: the pay before it's due, or one pay line (and day of the month).
  {
    const payDay = (payLineId: string, on: number) => ({
      dayKey: toDayKey(payLineId, on),
      on,
    });
    assert.equal(payLineIdOfDayKey(toDayKey('pl1', utc(2026, 3, 9))), 'pl1');
    const workPays = [
      payDay('work', utc(2026, 11, 15)),
      payDay('work', utc(2026, 11, 30)),
      payDay('work', utc(2026, 12, 15)),
    ];
    const pays = [...workPays, payDay('side', utc(2026, 11, 20))].sort(
      (a, b) => a.on - b.on,
    );
    const rent = (
      fundedBy: DraftBillInput['fundedBy'],
      fixed: Record<string, number> = {},
    ) => makeBill({ schedule: once(utc(2026, 12, 1)), fundedBy, fixed });
    const partsOf = (bill: DraftBillInput, days = pays) =>
      planBillPayments(bill, days, horizon)[0].parts.map((part) => [
        toDayStamp(part.day.on),
        part.cents,
      ]);
    assert.deepEqual(
      partsOf(rent({ kind: 'lastBefore' }), workPays),
      [['20261130', 150_000]],
      'the pay before it is due carries the whole payment',
    );
    assert.deepEqual(
      partsOf(rent({ kind: 'pay', payLineId: 'work', monthDay: 15 })),
      [['20261115', 150_000]],
      'a pay on the 15th carries it all',
    );
    assert.deepEqual(
      partsOf(rent({ kind: 'pay', payLineId: 'work', monthDay: null })),
      [
        ['20261115', 75_000],
        ['20261130', 75_000],
      ],
      'a pay line without a day shares it over its days',
    );
    assert.deepEqual(
      partsOf(rent({ kind: 'pay', payLineId: 'gone', monthDay: null })),
      [],
      'a pay that is no longer coming funds nothing',
    );
    assert.deepEqual(
      partsOf(rent({ kind: 'pay', payLineId: 'work', monthDay: 15 }), [
        payDay('work', utc(2026, 11, 30)),
      ]),
      [],
      'a pay on another day of the month funds nothing',
    );
    const february = planBillPayments(
      makeBill({
        schedule: once(utc(2027, 3, 1)),
        fundedBy: { kind: 'pay', payLineId: 'work', monthDay: 30 },
      }),
      [payDay('work', utc(2027, 2, 15)), payDay('work', utc(2027, 2, 28))],
      horizon,
    );
    assert.deepEqual(
      february[0].parts.map((part) => toDayStamp(part.day.on)),
      ['20270228'],
      'the 30th lands on the 28th in February',
    );
    assert.deepEqual(
      partsOf(
        rent({ kind: 'suggested' }, { [workPays[0].dayKey]: 0 }),
        workPays,
      ),
      [
        ['20261115', 0],
        ['20261130', 150_000],
      ],
      'the 30th takes the whole when the 15th is fixed at nothing',
    );
    assert.deepEqual(
      partsOf(
        rent(
          { kind: 'pay', payLineId: 'work', monthDay: null },
          { [workPays[0].dayKey]: 1_000_000, [workPays[1].dayKey]: 0 },
        ),
      ),
      [
        ['20261115', 150_000],
        ['20261130', 0],
      ],
      'a fixed share is capped at what remains, and with no other day the rest stays unfunded',
    );
    assert.deepEqual(
      partsOf(
        rent(
          { kind: 'pay', payLineId: 'work', monthDay: null },
          { [workPays[0].dayKey]: 50_000 },
        ),
      ),
      [
        ['20261115', 50_000],
        ['20261130', 100_000],
      ],
      'a fixed day under a pay leaves the rest to its other days',
    );
    assert.deepEqual(
      partsOf(
        rent(
          { kind: 'pay', payLineId: 'work', monthDay: 15 },
          { [workPays[1].dayKey]: 10_000 },
        ),
      ),
      [['20261115', 150_000]],
      'a fixed share on a day the pay does not allow is ignored',
    );

    // The change log says what changed in plain words.
    const logBill = {
      name: 'Rent',
      emoji: null,
      priority: 'must',
      orderIndex: 1,
      amount: { lowCents: 125_000, highCents: 125_000 },
      timing: { kind: 'date', schedule: once(utc(2026, 12, 1)) },
      ending: NEVER,
      fundedBy: { kind: 'suggested' },
      stanceOverride: null,
      groupId: null,
    } as const;
    assert.equal(
      describeChange(
        logBill as never,
        {
          ...logBill,
          fundedBy: { kind: 'pay', payLineId: 'work', monthDay: 30 },
        } as never,
        () => '',
        undefined,
        () => 'the pay on the 30th',
      ),
      'Comes out of spread across your pays → the pay on the 30th',
      'a Comes out of change reads as plain words',
    );
    // A window with no pin of its own spreads as before, whatever is pinned in other months.
    assert.deepEqual(
      partsOf(
        rent({ kind: 'suggested' }, { [workPays[2].dayKey]: 0 }),
        workPays,
      ),
      [
        ['20261115', 75_000],
        ['20261130', 75_000],
      ],
      'a pin outside the payment window leaves its spread alone',
    );

    // A pay that puts in less pushes the rest onto the next repeating pay, never onto one-time pays or all the others.
    const oneTimeIds = new Set(['free', 'bonus']);
    const mixed = [
      payDay('free', utc(2026, 11, 7)),
      workPays[0],
      payDay('bonus', utc(2026, 11, 21)),
      workPays[1],
    ];
    const rentOneTime = (fixed: Record<string, number>) => ({
      ...rent({ kind: 'suggested' }, fixed),
      oneTimePayLineIds: oneTimeIds,
    });
    assert.deepEqual(
      partsOf(rentOneTime({ [workPays[0].dayKey]: 0 }), mixed),
      [
        ['20261107', 0],
        ['20261115', 0],
        ['20261121', 0],
        ['20261130', 150_000],
      ],
      'the next repeating pay carries all of it when the 15th puts in nothing',
    );
    assert.deepEqual(
      partsOf(rentOneTime({ [workPays[0].dayKey]: 50_000 }), mixed),
      [
        ['20261107', 0],
        ['20261115', 50_000],
        ['20261121', 0],
        ['20261130', 100_000],
      ],
      'a pay that puts in less pushes exactly the rest onto the next repeating pay',
    );
    assert.deepEqual(
      partsOf(rentOneTime({ [workPays[1].dayKey]: 0 }), mixed).map(
        (part) => part[1],
      ),
      [0, 150_000, 0, 0],
      'with no repeating pay after the pinned one, the first repeating pay in the window carries it',
    );
    assert.deepEqual(
      partsOf(
        rentOneTime({ [workPays[0].dayKey]: 0, [workPays[1].dayKey]: 0 }),
        mixed,
      ).map((part) => part[1]),
      [0, 0, 0, 0],
      'with every repeating pay pinned the rest is unfunded, not given to a one-time pay',
    );

    // A temporary change is cut off where it ends.
    const clipFrom = utc(2026, 10, 24);
    const clipped = clipStretches(
      [
        { effectiveFrom: clipFrom, effectiveUntil: clipFrom + 10 * DAY_MS },
        { effectiveFrom: clipFrom + 10 * DAY_MS, effectiveUntil: null },
      ],
      clipFrom + 5 * DAY_MS,
    );
    assert.deepEqual(
      clipped.map((stretch) => [stretch.effectiveFrom, stretch.effectiveUntil]),
      [[clipFrom, clipFrom + 5 * DAY_MS]],
      'stretches that start after the end go and the last one ends there',
    );
    assert.deepEqual(
      clipStretches(
        [{ effectiveFrom: clipFrom, effectiveUntil: null }],
        clipFrom + 5 * DAY_MS,
      ).map((stretch) => stretch.effectiveUntil),
      [clipFrom + 5 * DAY_MS],
      'an open stretch ends where the change ends',
    );

    // A pay's own share of a bill: the other pays, the shortfall and the rule it could become.
    const never = () => false;
    const monthDayOf = (_payLineId: string, on: number) =>
      new Date(on).getUTCDate();
    const base = rent({ kind: 'suggested' });
    const nov15 = workPays[0].dayKey;
    const nov30 = workPays[1].dayKey;
    const zero = previewBillShare(
      base,
      workPays,
      horizon,
      'conservative',
      nov15,
      0,
    );
    assert.deepEqual(
      zero?.rows.map((row) => [row.dayKey, row.beforeCents, row.afterCents]),
      [
        [nov15, 75_000, 0],
        [nov30, 75_000, 150_000],
      ],
      'setting a pay to nothing moves its share to the other pay in the window',
    );
    assert.equal(zero?.shortCents, 0, 'the other pay carries the rest');
    assert.deepEqual(
      zero && findPayRule(zero, nov15, monthDayOf, never),
      { kind: 'pay', payLineId: 'work', monthDay: 30 },
      'one other pay carrying it all maps to a Paid from rule',
    );
    assert.deepEqual(
      zero && findPayRule(zero, nov15, () => null, never),
      { kind: 'lastBefore' },
      "a pay its line can't single out, last before the due date, is the pay right before it's due",
    );
    const lateZero = previewBillShare(
      base,
      workPays,
      horizon,
      'conservative',
      nov30,
      0,
    );
    assert.equal(
      lateZero && findPayRule(lateZero, nov30, () => null, never),
      null,
      "an earlier pay its line can't single out is not offered as a rule",
    );
    const withFreelance = [
      workPays[0],
      payDay('free', utc(2026, 11, 7)),
      workPays[1],
    ].sort((a, b) => a.on - b.on);
    const isFree = (payLineId: string) => payLineId === 'free';
    const amongOneTime = previewBillShare(
      base,
      withFreelance,
      horizon,
      'conservative',
      nov15,
      0,
    );
    assert.deepEqual(
      amongOneTime && findPayRule(amongOneTime, nov15, monthDayOf, isFree),
      { kind: 'pay', payLineId: 'work', monthDay: 30 },
      'a one-time pay in the window does not stop the rule',
    );
    assert.equal(
      amongOneTime && findPayRule(amongOneTime, nov15, monthDayOf, never),
      null,
      'counted as a pay, the one-time pay leaves two others, so no rule',
    );
    const freeZero = previewBillShare(
      base,
      withFreelance,
      horizon,
      'conservative',
      toDayKey('free', utc(2026, 11, 7)),
      0,
    );
    assert.equal(
      freeZero &&
        findPayRule(
          freeZero,
          toDayKey('free', utc(2026, 11, 7)),
          monthDayOf,
          isFree,
        ),
      null,
      'a rule is never offered for a one-time pay',
    );
    const capped = previewBillShare(
      base,
      workPays,
      horizon,
      'conservative',
      nov15,
      999_999,
    );
    assert.equal(
      capped?.cents,
      150_000,
      'a share above what the bill needs is capped',
    );
    assert.deepEqual(
      capped && findPayRule(capped, nov15, monthDayOf, never),
      { kind: 'pay', payLineId: 'work', monthDay: 15 },
      'the pay set to the whole amount maps to that pay',
    );
    const middle = previewBillShare(
      base,
      workPays,
      horizon,
      'conservative',
      nov15,
      100_000,
    );
    assert.equal(
      middle && findPayRule(middle, nov15, monthDayOf, never),
      null,
      'two pays sharing it is not a rule',
    );
    const stuck = previewBillShare(
      rent({ kind: 'suggested' }, { [nov30]: 0 }),
      workPays,
      horizon,
      'conservative',
      nov15,
      0,
    );
    assert.equal(
      stuck?.shortCents,
      150_000,
      'with no other pay the whole payment is short',
    );
    assert.equal(
      previewBillShare(
        base,
        workPays,
        horizon,
        'conservative',
        'work_20300101',
        0,
      ),
      null,
      'a pay outside any payment window has no preview',
    );

    // A day's own share reaches the demands, and the line stays at nothing.
    const fixedDemands = buildDemands(
      workPays.slice(0, 2).map((entry) => ({
        ...entry,
        sourceId: 'src',
        amount: { lowCents: 500_000, highCents: 500_000 },
      })),
      workPays.slice(0, 2),
      [],
      [rent({ kind: 'suggested' }, { [nov15]: 0 })],
      horizon,
    ).map((demand) => [demand.dayKey, demand.cents, demand.isFixed]);
    assert.deepEqual(
      fixedDemands,
      [
        [nov15, 0, true],
        [nov30, 150_000, false],
      ],
      'a pay fixed at nothing still has its line and the other takes the rest',
    );
    const open = (
      id: string,
      status: 'draft' | 'confirmed',
      billCents: Record<string, number>,
    ) => ({
      id,
      status,
      override: { billCents },
    });
    assert.deepEqual(
      [
        ...getFixedByBill([
          open(nov15, 'draft', { rent: 0 }),
          open(nov30, 'confirmed', { rent: 5 }),
          open('other', 'draft', {}),
        ]).entries(),
      ],
      [['rent', { [nov15]: 0 }]],
      'only draft days set a share',
    );
    assert.notEqual(
      hashOverride({
        pairings: null,
        holdResolutions: {},
        billCents: { rent: 0 },
      }),
      hashOverride({ pairings: null, holdResolutions: {} }),
      'a changed share changes the day fingerprint',
    );
    assert.equal(
      hashOverride({ pairings: null, holdResolutions: {}, billCents: {} }),
      hashOverride({ pairings: null, holdResolutions: {} }),
      'an empty set of shares is the legacy fingerprint',
    );

    // A chosen bill honours a pinned share too, and over-asked pins name the pay they cut.
    const chosenFixed = planBillPayments(
      makeBill({
        schedule: once(utc(2026, 12, 1)),
        fundedBy: { kind: 'chosen', dayKeys: [nov15, nov30] },
        fixed: { [nov15]: 0 },
      }),
      workPays,
      horizon,
    )[0].parts.map((part) => [toDayStamp(part.day.on), part.cents]);
    assert.deepEqual(
      chosenFixed,
      [
        ['20261115', 0],
        ['20261130', 150_000],
      ],
      'a chosen day pinned at nothing leaves the rest to the others',
    );
    const overAsked = previewBillShare(
      rent({ kind: 'suggested' }, { [nov30]: 100_000 }),
      workPays,
      horizon,
      'conservative',
      nov15,
      100_000,
    );
    assert.deepEqual(
      overAsked?.rows.map((row) => [row.dayKey, row.afterCents, row.isPinned]),
      [
        [nov15, 100_000, false],
        [nov30, 50_000, true],
      ],
      'a pinned pay that is cut is named as one the person set',
    );
  }

  // Endings reuse the schedule machinery.
  const sixTimes = makeBill({
    schedule: monthly(utc(2026, 12, 1)),
    ending: { onDate: null, afterCount: 6 },
  });
  assert.equal(
    planBillPayments(sixTimes, biweekly, horizon).length,
    6,
    'a bill ending after 6 payments has 6',
  );
  assert.equal(
    planBillPayments(
      makeBill({
        schedule: monthly(utc(2026, 12, 1)),
        ending: { onDate: utc(2027, 2, 1), afterCount: null },
      }),
      biweekly,
      horizon,
    ).length,
    3,
    'an end date covers its whole day',
  );

  // Chosen days split the amount with allocate, ignoring days that have passed.
  const chosen = makeBill({
    amount: { lowCents: 100, highCents: 100 },
    schedule: once(utc(2027, 1, 1)),
    fundedBy: { kind: 'chosen', dayKeys: ['pay_c', 'pay_a', 'pay_b', 'gone'] },
  });
  assert.deepEqual(
    demandsOf([chosen], [...incomes].reverse()).map((entry) => entry[1]),
    [34, 33, 33],
    'three chosen days split with the extra cent first',
  );
  assert.deepEqual(
    demandsOf(
      [{ ...chosen, fundedBy: { kind: 'chosen', dayKeys: [] } }],
      incomes,
    ),
    [],
    'no chosen days fund nothing',
  );

  // A bill competes with envelopes by priority and urgency in the draft.
  const draft = buildDraft({
    days: [incomes[1]],
    plan: {
      envelopes: [
        {
          itemId: 'dining',
          createdAt: 1,
          priority: 'want',
          orderIndex: 1,
          funding: {
            amount: { kind: 'exact', cents: 500_000 },
            cadence: { kind: 'everyIncomeDay' },
          },
        },
      ],
      bills: [rent],
      goals: [],
      horizon,
      incomeDays: incomes,
    },
    stance: 'conservative',
    overrides: { dayCents: {} },
  });
  assert.deepEqual(
    draft.lines.map((line) => [line.itemId, line.cents, line.shortBy]),
    [
      ['rent', 75_000, 0],
      ['dining', 425_000, 75_000],
    ],
    'a Must bill is set aside before a Want envelope',
  );
  assert.equal(draft.lines[0].bill?.totalCents, 150_001);
  assert.equal(draft.freeToSpend.cents, 0);

  // A pay that pays a bill first carries its figure, and the other pays share only the rest.
  {
    const window = [5, 8, 15, 19].map((date) =>
      day(utc(2026, 11, date), `n${date}`),
    );
    const pairedRent = (
      paired: Record<string, number>,
      fixed?: Record<string, number>,
    ) =>
      makeBill({
        amount: { lowCents: 120_000, highCents: 120_000 },
        schedule: once(utc(2026, 12, 1)),
        paired,
        fixed,
      });
    const sharesOf = (bill: DraftBillInput) =>
      planBillPayments(bill, window, horizon)[0].parts.map((part) => [
        part.day.dayKey,
        part.cents,
      ]);
    assert.deepEqual(
      sharesOf(pairedRent({ pay_n8: 60_000 })),
      [
        ['pay_n5', 20_000],
        ['pay_n8', 60_000],
        ['pay_n15', 20_000],
        ['pay_n19', 20_000],
      ],
      'the other pays spread only what the paired pay leaves',
    );
    assert.deepEqual(
      sharesOf(pairedRent({ pay_n8: 200_000 })).map(([, cents]) => cents),
      [0, 120_000, 0, 0],
      'a paired figure over the payment carries all of it and no more',
    );
    assert.deepEqual(
      sharesOf(pairedRent({ pay_n8: 60_000 }, { pay_n8: 10_000 })),
      [
        ['pay_n5', 0],
        ['pay_n8', 10_000],
        ['pay_n15', 110_000],
        ['pay_n19', 0],
      ],
      'a share the person set wins over the pay that pays it first',
    );
    assert.deepEqual(
      sharesOf(pairedRent({ pay_n15: 120_000 }, { pay_n5: 10_000 })),
      [
        ['pay_n5', 10_000],
        ['pay_n8', 0],
        ['pay_n15', 110_000],
        ['pay_n19', 0],
      ],
      'a share the person set on another pay is kept before a pairing takes the rest',
    );
    assert.deepEqual(
      planBillPayments(
        {
          ...pairedRent({ pay_n8: 60_000 }),
          fundedBy: { kind: 'chosen', dayKeys: ['pay_n5', 'pay_n15'] },
        },
        window,
        horizon,
      )[0].parts.map((part) => [part.day.dayKey, part.cents]),
      [
        ['pay_n5', 30_000],
        ['pay_n8', 60_000],
        ['pay_n15', 30_000],
      ],
      'chosen days share only what a paired pay leaves',
    );
    const lowPay: ComingDay = {
      dayKey: 'pay_low',
      payLineId: 'low',
      sourceId: null,
      on: utc(2026, 11, 8),
      sourceName: null,
      payLineName: 'Freelance',
      amount: { lowCents: 12_000, highCents: 12_000 },
      stanceOverride: null,
    };
    const pairsOn = (pairings: Pairing[]) =>
      getPairedByBill(
        [],
        [{ id: 'pay_low', override: { pairings } }],
        [lowPay],
        'conservative',
      );
    const ask = (targetItemId: string, cents: number): Pairing => ({
      targetItemId,
      amount: { kind: 'exact', cents },
      topUpFromAnySource: false,
    });
    assert.deepEqual(
      pairsOn([ask('rent', 15_000)]).get('rent'),
      { pay_low: 12_000 },
      'a pairing counts only what its pay brings in',
    );
    assert.deepEqual(
      pairsOn([ask('rent', 10_000), ask('water', 5_000)]).get('rent'),
      { pay_low: 7_000 },
      "and only what is left once the pay's other pairings have theirs",
    );
    const draftFor = (index: number, withPairing: boolean) =>
      buildDraft({
        days: [
          {
            ...window[index],
            pairings: {
              day: null,
              payLine: withPairing
                ? [
                    {
                      targetItemId: 'rent',
                      amount: { kind: 'exact', cents: 60_000 },
                      topUpFromAnySource: false,
                    },
                  ]
                : [],
              source: [],
            },
          },
        ],
        plan: {
          envelopes: [],
          bills: [pairedRent({ pay_n8: 60_000 })],
          goals: [],
          horizon,
          incomeDays: window,
        },
        stance: 'conservative',
        overrides: { dayCents: {}, holdResolutions: {} },
      }).lines.find((line) => line.itemId === 'rent')?.cents;
    assert.deepEqual(
      [draftFor(0, false), draftFor(1, true), draftFor(2, false)],
      [20_000, 60_000, 20_000],
      'each pay plans its own part, and together they plan the bill once',
    );
  }

  // The same bills give the same demands whatever order they arrive in.
  const random = makeRandom(5);
  const bills = [
    rent,
    { ...chosen, itemId: 'chosen' },
    { ...monthlyRent, itemId: 'monthly' },
    makeBill({ itemId: 'a', schedule: once(utc(2027, 3, 1)) }),
    makeBill({ itemId: 'b', schedule: monthly(utc(2026, 12, 15)) }),
  ];
  const expected = JSON.stringify(demandsOf(bills, biweekly));
  Array.from({ length: 20 }).forEach(() => {
    assert.equal(
      JSON.stringify(
        demandsOf(shuffled(bills, random), shuffled(biweekly, random)),
      ),
      expected,
      'bill demands do not depend on input order',
    );
  });
}

// Goals: the seeded three, worked by hand against the seed's income days.
{
  const today = utc(2026, 11, 1);
  const offsets = [3, 6, 17, 20, 31, 45, 59, 73];
  const incomes = offsets.map((offset) => {
    const on = today + offset * DAY_MS;
    return { dayKey: toDayKey(`line-${offset}`, on), on };
  });
  const exact = (cents: number) => ({ kind: 'exact' as const, cents });
  const vacation = {
    targetCents: 180_000,
    targetDate: today + 50 * DAY_MS,
    heldCents: 0,
    funding: {
      amount: exact(30_000),
      cadence: { kind: 'everyIncomeDay' as const },
    },
  };
  const cushion = {
    targetCents: 60_000,
    targetDate: null,
    heldCents: 0,
    funding: {
      amount: exact(15_000),
      cadence: {
        kind: 'everyNth' as const,
        n: 2 as const,
        anchorDayKey: incomes[0].dayKey,
      },
    },
  };
  const phone = {
    targetCents: 20_000,
    targetDate: today + 30 * DAY_MS,
    heldCents: 0,
    funding: {
      amount: exact(20_000),
      cadence: { kind: 'everyIncomeDay' as const },
    },
  };
  const dayOf = (offset: number) => incomes[offsets.indexOf(offset)];

  // Vacation fund: income days through +50 are +3, +6, +17, +20, +31 and +45, six of them, so
  // $1,800 / 6 = $300 each; six funded days at $300 reach $1,800 on the last, exactly on pace.
  assert.deepEqual(
    getPace(vacation, incomes),
    {
      isComplete: false,
      remainingCents: 180_000,
      dayCount: 6,
      neededPerDayCents: 30_000,
      plannedByDateCents: 180_000,
      reachedOn: dayOf(45),
      state: 'onPace',
      targetDate: vacation.targetDate,
    },
    'vacation fund: $300 each of six income days, on pace',
  );

  // Emergency cushion, no date: every other income day is +3, +17, +31 and +59; four times $150
  // is $600, reached on +59.
  assert.deepEqual(
    getPace(cushion, incomes),
    {
      isComplete: false,
      remainingCents: 60_000,
      dayCount: 0,
      neededPerDayCents: null,
      plannedByDateCents: 0,
      reachedOn: dayOf(59),
      state: null,
      targetDate: null,
    },
    'cushion: no date, reached on the fourth funded day',
  );

  // New phone: income days through +30 are +3, +6, +17 and +20, so $200 / 4 = $50; the first
  // $200 contribution reaches it and three funded days are to spare.
  assert.deepEqual(
    getPace(phone, incomes),
    {
      isComplete: false,
      remainingCents: 20_000,
      dayCount: 4,
      neededPerDayCents: 5_000,
      plannedByDateCents: 20_000,
      reachedOn: dayOf(3),
      state: 'ahead',
      targetDate: phone.targetDate,
    },
    'phone: $50 each of four income days, ahead',
  );

  // Behind: $250 each of seven income days through +59 is $1,750, short of $1,800; it needs $257.15.
  const behind = getPace(
    {
      ...vacation,
      targetDate: today + 59 * DAY_MS,
      funding: { amount: exact(25_000), cadence: { kind: 'everyIncomeDay' } },
    },
    incomes,
  );
  assert.equal(behind.state, 'behind');
  assert.equal(behind.neededPerDayCents, 25_715);
  assert.equal(behind.plannedByDateCents, 175_000);
  assert.equal(behind.reachedOn?.on, dayOf(73).on, 'reached after the date');

  // The monthly pace that finishes a goal on time: what is left over the months to its date, never under one month.
  assert.equal(
    getMonthlyPaceCents(vacation, today),
    Math.ceil(180_000 / (50 / (365.25 / 12))),
    'vacation fund: $1,800 over 50 days',
  );
  assert.equal(
    getMonthlyPaceCents(phone, today),
    20_000,
    'a date inside the first month asks for what is left',
  );
  assert.equal(
    getMonthlyPaceCents({ ...phone, targetDate: today - DAY_MS }, today),
    null,
    'a date already past has no pace; the goal counts what its rule puts in',
  );
  assert.equal(
    getMonthlyPaceCents({ ...vacation, heldCents: 180_000 }, today),
    null,
    'a goal at its target needs nothing',
  );
  assert.equal(
    getMonthlyPaceCents(cushion, today),
    null,
    'a goal with no date has no pace',
  );

  // Being saved for: active and money goes in. A paused goal and one set to "Not saving for it yet" are not, and have no track.
  const everyDay = vacation.funding;
  const noneFunding = { ...everyDay, cadence: { kind: 'none' as const } };
  assert.equal(isSavingFor({ state: 'active', funding: everyDay }), true);
  assert.equal(
    isSavingFor({ state: 'paused', funding: everyDay }),
    false,
    'a paused goal is not being saved for',
  );
  assert.equal(
    isSavingFor({ state: 'active', funding: noneFunding }),
    false,
    'a goal nothing goes into is not being saved for',
  );
  assert.equal(
    getGoalTrack({ state: 'paused', funding: everyDay }, behind),
    null,
    'a paused goal is never behind',
  );
  assert.equal(
    getGoalTrack({ state: 'active', funding: everyDay }, behind),
    'behind',
  );

  // A goal at its target is complete and funds nothing.
  const complete = getPace({ ...phone, heldCents: 20_000 }, incomes);
  assert.equal(complete.isComplete, true);
  assert.equal(complete.state, null);
  assert.deepEqual(
    planGoalContributions({ ...phone, heldCents: 20_000 }, incomes),
    [],
  );
  assert.deepEqual(
    planGoalContributions({ ...phone, heldCents: 15_000 }, incomes).map(
      (part) => part.cents,
    ),
    [5_000],
    'the last contribution is cut to what is left',
  );

  // The draft stops drawing money once the target is reached.
  const goalInput = (
    itemId: string,
    goal: typeof vacation | typeof phone,
  ): DraftGoalInput => ({
    itemId,
    createdAt: 1_000,
    priority: 'want',
    orderIndex: 1,
    funding: goal.funding,
    targetCents: goal.targetCents,
    heldCents: 0,
  });
  const goals = [goalInput('vacation', vacation), goalInput('phone', phone)];
  const draftAt = (offset: number) =>
    buildDraft({
      days: [
        {
          ...dayOf(offset),
          sourceId: null,
          amount: { lowCents: 214_000, highCents: 214_000 },
        },
      ],
      plan: {
        envelopes: [],
        bills: [],
        goals,
        horizon: 0,
        incomeDays: incomes,
      },
      stance: 'conservative',
      overrides: { dayCents: {} },
    }).lines.map((line) => [line.itemId, line.cents]);
  assert.deepEqual(draftAt(3), [
    ['phone', 20_000],
    ['vacation', 30_000],
  ]);
  assert.deepEqual(
    draftAt(6),
    [['vacation', 30_000]],
    'the phone goal is full after the first day',
  );
  assert.deepEqual(
    draftAt(45),
    [['vacation', 30_000]],
    'the sixth day still funds the vacation goal',
  );
  assert.deepEqual(
    draftAt(59),
    [],
    'the vacation goal is full after the sixth day',
  );

  // Input order changes nothing.
  const random = makeRandom(9);
  Array.from({ length: 20 }).forEach(() => {
    assert.deepEqual(
      getPace(vacation, shuffled(incomes, random)),
      getPace(vacation, incomes),
      'pace does not depend on income day order',
    );
    assert.deepEqual(
      planGoalContributions(cushion, shuffled(incomes, random)).map(
        (part) => part.cents,
      ),
      [15_000, 15_000, 15_000, 15_000],
    );
  });
}

// Percentages and the rest (Issue 10).
{
  assert.equal(percentOf(1_999, 1_000), 199, 'percentOf rounds down once');
  assert.deepEqual(
    percentShares(10_001, [3_333, 3_333, 3_333], ['c', 'a', 'b']),
    [3_333, 3_333, 3_333],
    'three 33.33% lines of $100.01 add to the one rounded total',
  );
  assert.deepEqual(
    percentShares(101, [5_000, 5_000], ['b', 'a']),
    [50, 51],
    'two halves of $1.01 share $1.01, the odd cent going to the first id',
  );
  assert.deepEqual(
    percentShares(1_000, [10_000, 1_000], ['a', 'b']),
    [1_000, 100],
    'over 100% in all, each rounds on its own and the walk cuts the later line',
  );

  const on = utc(2026, 11, 6);
  const day = {
    dayKey: toDayKey('line-p', on),
    sourceId: 'src-a',
    on,
    amount: { lowCents: 100_001, highCents: 100_001 },
  };
  const incomeDays = [
    { dayKey: day.dayKey, on, moneyCents: 100_001 },
    ...[1, 2, 3].map((n) => ({
      dayKey: toDayKey('line-p', on + n * 14 * DAY_MS),
      on: on + n * 14 * DAY_MS,
      moneyCents: 100_001,
    })),
  ];
  const line = (
    itemId: string,
    priority: 'must' | 'should' | 'want',
    orderIndex: number,
    amount: DraftInput['plan']['envelopes'][number]['funding']['amount'],
  ) => ({
    itemId,
    createdAt: 1_000,
    priority,
    orderIndex,
    funding: { amount, cadence: { kind: 'everyIncomeDay' as const } },
  });
  const percent = (bps: number) =>
    ({ kind: 'percent', bps, of: 'dayMoney' }) as const;
  const draftOf = (
    envelopes: DraftInput['plan']['envelopes'],
    dayCents = 100_001,
    goals: DraftGoalInput[] = [],
  ) =>
    buildDraft({
      days: [day],
      plan: { envelopes, bills: [], goals, horizon: 0, incomeDays },
      stance: 'conservative',
      overrides: { dayCents: { [day.dayKey]: dayCents } },
    });
  const spent = (draft: ReturnType<typeof draftOf>) =>
    draft.lines.reduce((sum, item) => sum + item.cents, 0);

  // A 100% line plus any other line never funds more than the day's money.
  [1, 500, 2_500, 10_000].forEach((bps) => {
    const draft = draftOf([
      line('whole', 'must', 1, percent(10_000)),
      line('other', 'should', 1, percent(bps)),
      line('plain', 'want', 1, { kind: 'exact', cents: 500_000 }),
    ]);
    assert.ok(spent(draft) <= 100_001, `100% plus ${bps} bps stays in the day`);
    assert.equal(
      spent(draft) + draft.freeToSpend.cents,
      100_001,
      'lines plus free to spend equal the day money',
    );
  });
  assert.deepEqual(
    draftOf([
      line('whole', 'must', 1, percent(10_000)),
      line('other', 'should', 1, percent(1_000)),
    ]).lines.map((item) => [item.itemId, item.cents]),
    [
      ['whole', 100_001],
      ['other', 0],
    ],
    'a 100% line takes the whole day; the later line is left short',
  );

  // Percent lines on one day share one rounded total; the odd cent goes to the first id.
  const halves = draftOf([
    line('b', 'should', 1, percent(5_000)),
    line('a', 'should', 2, percent(5_000)),
  ]);
  assert.deepEqual(
    halves.lines.map((item) => [item.itemId, item.cents]).sort(),
    [
      ['a', 50_001],
      ['b', 50_000],
    ],
    'two halves of $1,000.01 add to $1,000.01, the odd cent to the first id',
  );
  assert.equal(
    halves.lines.find((item) => item.itemId === 'a')?.ask.kind,
    'percent',
  );

  // Rest takes what its day then holds, last in its tier, and a second rest follows the normal order.
  const rest = { kind: 'rest' } as const;
  const withRest = draftOf([
    line('rest', 'should', 1, rest),
    line('ten', 'should', 2, percent(1_000)),
    line('rent', 'must', 1, { kind: 'exact', cents: 30_000 }),
    line('fun', 'want', 1, { kind: 'exact', cents: 5_000 }),
  ]);
  assert.deepEqual(
    withRest.lines.map((item) => [item.itemId, item.cents]),
    [
      ['rent', 30_000],
      ['ten', 10_000],
      ['rest', 60_001],
      ['fun', 0],
    ],
    'rest sorts last in its tier, takes the pool then and leaves the lower tier nothing',
  );
  assert.equal(withRest.freeToSpend.cents, 0);
  const twoRests = draftOf([
    line('r2', 'should', 2, rest),
    line('r1', 'should', 1, rest),
  ]);
  assert.deepEqual(
    twoRests.lines.map((item) => [item.itemId, item.cents, item.reason.code]),
    [
      ['r1', 100_001, 'funded'],
      ['r2', 0, 'nothingLeft'],
    ],
    'two rest demands in a tier follow the normal order; the second finds nothing',
  );
  const empty = draftOf([
    line('rent', 'must', 1, { kind: 'exact', cents: 100_001 }),
    line('rest', 'want', 1, rest),
  ]);
  assert.deepEqual(
    empty.lines.map((item) => [
      item.itemId,
      item.cents,
      item.shortBy,
      item.reason.code,
    ]),
    [
      ['rent', 100_001, 0, 'funded'],
      ['rest', 0, 0, 'nothingLeft'],
    ],
    'rest on a day with nothing left shows $0 funded and says why',
  );

  // A rest line takes only its own day's money in a draft of several days.
  const nextOn = on + 14 * DAY_MS;
  const second = {
    dayKey: toDayKey('line-p', nextOn),
    sourceId: 'src-b',
    on: nextOn,
    amount: { lowCents: 40_000, highCents: 40_000 },
  };
  const together = buildDraft({
    days: [day, second],
    plan: {
      envelopes: [
        line('rent', 'must', 1, { kind: 'exact', cents: 20_000 }),
        line('rest', 'want', 1, rest),
      ],
      bills: [],
      goals: [],
      horizon: 0,
      incomeDays,
    },
    stance: 'conservative',
    overrides: { dayCents: {} },
  });
  assert.deepEqual(
    together.lines
      .filter((item) => item.itemId === 'rest')
      .map((item) => [item.dayKey === day.dayKey, item.cents]),
    [
      [true, 60_001],
      [false, 40_000],
    ],
    'each day funds its rest from what is left of its own money, after the earlier lines drew from the front of the pool',
  );

  // A goal at a percentage stops at its target; a rest goal is capped by it.
  const goal = (amount: ReturnType<typeof percent> | typeof rest) => ({
    ...line('goal', 'should', 1, amount),
    targetCents: 150_000,
    heldCents: 0,
  });
  assert.deepEqual(
    planGoalContributions(goal(percent(5_000)), incomeDays).map(
      (part) => part.cents,
    ),
    [50_000, 50_000, 50_000],
    '50% of $1,000.01 each day, three days reach $1,500',
  );
  assert.equal(
    getPace({ ...goal(rest), targetDate: null }, incomeDays).state,
    null,
    'a rest goal has no pace to measure',
  );
  assert.deepEqual(
    draftOf([], 100_001, [goal(rest)]).lines.map((item) => item.cents),
    [100_001],
    'a rest goal takes the day when the target is far',
  );
  assert.deepEqual(
    draftOf([], 100_001, [{ ...goal(rest), targetCents: 30_000 }]).lines.map(
      (item) => item.cents,
    ),
    [30_000],
    'a rest goal never takes more than the target left',
  );

  // Words and legacy shapes.
  assert.equal(describeAmount(percent(1_250), 'Main job'), '12.5% of Main job');
  assert.equal(describeAmount(percent(1_000)), '10% of each pay');
  assert.equal(describeAmount(rest), 'the rest');
  assert.deepEqual(
    normalizeFunding({
      amount: { cents: 1_500 },
      cadence: { kind: 'everyIncomeDay' },
    } as never).amount,
    { kind: 'exact', cents: 1_500 },
    'a funding amount written before it had a kind reads as exact',
  );
  assert.deepEqual(
    ['10', '12.5', '12.50', '0', '100', '100.5', '12.3', 'x', ''].map((text) =>
      parsePercentToBps(text),
    ),
    [1_000, 1_250, 1_250, null, 10_000, null, null, null, null],
    'whole and half percents only, above zero up to 100',
  );

  // Order of the input changes nothing.
  const mixed = [
    line('a', 'should', 1, percent(2_500)),
    line('b', 'should', 2, percent(2_500)),
    line('c', 'should', 3, rest),
    line('d', 'must', 1, { kind: 'exact', cents: 12_345 }),
  ];
  assert.deepEqual(
    draftOf([...mixed].reverse()),
    draftOf(mixed),
    'shuffled envelopes give the same draft',
  );
}

// Pairings: a day's money goes to named targets first; a short one is topped up, held or left short.
{
  const on1 = utc(2026, 11, 6);
  const on2 = on1 + 14 * DAY_MS;
  const mkDay = (
    key: string,
    on: number,
    cents: number,
    pairings: NonNullable<Parameters<typeof pickPairings>[0]['pairings']>,
  ) => ({
    dayKey: key,
    sourceId: 'src',
    on,
    amount: { lowCents: cents, highCents: cents },
    pairings,
  });
  const none = { day: null, payLine: [], source: [] };
  const exact = (cents: number) => ({ kind: 'exact', cents }) as const;
  const env = (
    itemId: string,
    priority: 'must' | 'should' | 'want',
    cents: number,
    orderIndex = 1,
  ) => ({
    itemId,
    createdAt: 1,
    priority,
    orderIndex,
    funding: {
      amount: exact(cents),
      cadence: { kind: 'everyIncomeDay' as const },
    },
  });
  const pair = (
    targetItemId: string,
    cents: number,
    topUpFromAnySource = false,
  ) => ({ targetItemId, amount: exact(cents), topUpFromAnySource });
  const envelopes = [
    env('rent', 'must', 5_000),
    env('taxes', 'must', 45_000, 2),
    env('save', 'should', 30_000),
    env('fun', 'want', 20_000),
  ];
  const incomeDays = [
    { dayKey: 'd1', on: on1, moneyCents: 100_000 },
    { dayKey: 'd2', on: on2, moneyCents: 50_000 },
  ];
  const build = (
    pairings: ReturnType<typeof pair>[],
    holdResolutions: Record<string, 'topUp' | 'leaveShort'> = {},
    list = envelopes,
  ) =>
    buildDraft({
      days: [
        mkDay('d1', on1, 100_000, { ...none, payLine: pairings }),
        mkDay('d2', on2, 50_000, none),
      ],
      plan: {
        envelopes: list,
        bills: [],
        goals: [],
        horizon: 0,
        incomeDays,
      },
      stance: 'conservative',
      overrides: { dayCents: {}, holdResolutions },
    });
  const lineOf = (draft: ReturnType<typeof build>, id: string, day = 'd1') =>
    draft.lines.find((item) => item.lineId === `${day}:${id}`);
  const total = (draft: ReturnType<typeof build>) =>
    draft.lines.reduce((sum, item) => sum + item.cents, 0) +
    draft.heldCents +
    draft.freeToSpend.cents;

  // A pairing the day's own money covers is one line, and replaces the target's own rule.
  const covered = build([pair('rent', 40_000)]);
  assert.equal(lineOf(covered, 'rent')?.cents, 40_000);
  assert.equal(
    covered.lines.filter(
      (item) => item.itemId === 'rent' && item.dayKey === 'd1',
    ).length,
    1,
    'a paired target is never funded twice on its day',
  );
  assert.equal(lineOf(covered, 'rent')?.pairing?.state, 'funded');
  assert.equal(
    lineOf(covered, 'rent', 'd2')?.cents,
    5_000,
    'the other day keeps the target rule',
  );
  assert.equal(covered.lines[0].itemId, 'rent', 'pairings come first');

  // Short by $100 with a top-up allowed: funded at the target tier from the pool.
  const topUp = build([pair('rent', 110_000, true)]);
  const rentTop = lineOf(topUp, 'rent');
  assert.equal(rentTop?.cents, 110_000, 'a topped-up pairing is whole');
  assert.equal(rentTop?.shortBy, 0);
  assert.equal(rentTop?.pairing?.state, 'autoTopUp');
  assert.deepEqual(
    rentTop?.paidBy.map((part) => [part.dayKey, part.cents]),
    [
      ['d1', 100_000],
      ['d2', 10_000],
    ],
    'the top-up names the day whose money paid it',
  );
  assert.equal(
    lineOf(topUp, 'taxes')?.cents,
    35_000,
    'a Must top-up goes before a Should or Want',
  );
  assert.equal(lineOf(topUp, 'save')?.cents, 0);
  assert.equal(total(topUp), 150_000);

  // A Must or Should that cannot be topped up is held: money reserved, not funded.
  const held = build([pair('rent', 110_000)]);
  const rentHeld = lineOf(held, 'rent');
  assert.equal(rentHeld?.pairing?.state, 'held');
  assert.equal(rentHeld?.cents, 100_000);
  assert.equal(rentHeld?.shortBy, 10_000);
  assert.equal(rentHeld?.pairing?.heldCents, 10_000);
  assert.equal(held.heldCents, 10_000);
  assert.equal(
    total(held),
    150_000,
    'lines, held money and free to spend add up',
  );
  assert.equal(
    (lineOf(held, 'save', 'd2')?.cents ?? 0) +
      (lineOf(held, 'fun', 'd2')?.cents ?? 0),
    0,
    'envelopes below the hold on its pool get only what the hold left',
  );
  const leftShort = build([pair('rent', 110_000)], { 'd1:rent': 'leaveShort' });
  assert.equal(leftShort.heldCents, 0, 'leaving it short releases the money');
  assert.equal(lineOf(leftShort, 'rent')?.pairing?.state, 'leftShort');
  assert.equal(lineOf(leftShort, 'rent')?.shortBy, 10_000);
  assert.ok(
    (lineOf(leftShort, 'taxes')?.cents ?? 0) >=
      (lineOf(held, 'taxes')?.cents ?? 0),
    'releasing a hold never lowers a line below it',
  );
  const chosenTop = build([pair('rent', 110_000)], { 'd1:rent': 'topUp' });
  assert.equal(lineOf(chosenTop, 'rent')?.cents, 110_000);
  assert.equal(lineOf(chosenTop, 'rent')?.pairing?.state, 'toppedUp');
  assert.equal(chosenTop.heldCents, 0);

  // A hold on a Should never starves a Must; it takes only what the Must left.
  const shouldHeld = build([pair('save', 110_000)]);
  assert.equal(
    lineOf(shouldHeld, 'taxes')?.cents,
    40_000,
    'a Must takes the whole pool before a Should hold',
  );
  assert.equal(lineOf(shouldHeld, 'rent', 'd2')?.cents, 5_000);
  assert.equal(
    shouldHeld.heldCents,
    0,
    'a Should hold takes only what a Must left of the pool',
  );
  assert.equal(lineOf(shouldHeld, 'save')?.pairing?.state, 'held');
  assert.equal(total(shouldHeld), 150_000);

  // A Want is a plain short line: nothing held, a top-up is offered.
  const want = build([pair('fun', 110_000)]);
  assert.equal(lineOf(want, 'fun')?.pairing?.state, 'offered');
  assert.equal(want.heldCents, 0);
  assert.equal(lineOf(want, 'fun')?.shortBy, 10_000);
  assert.deepEqual(
    want.lines.filter((item) => item.pairing === null),
    build([pair('fun', 110_000)], { 'd1:fun': 'leaveShort' }).lines.filter(
      (item) => item.pairing === null,
    ),
    'a short Want reserves nothing',
  );
  const wantTop = build([pair('fun', 110_000)], { 'd1:fun': 'topUp' });
  assert.equal(lineOf(wantTop, 'fun')?.pairing?.state, 'toppedUp');
  assert.equal(
    lineOf(wantTop, 'fun')?.cents,
    100_000,
    'a Want top-up waits behind the Musts and Shoulds',
  );
  assert.equal(lineOf(wantTop, 'fun')?.shortBy, 10_000);

  // The narrowest set wins, and `rest` and `remaining` follow the order of the other pairings.
  const sets = {
    day: [pair('a', 1)],
    payLine: [pair('b', 1)],
    source: [pair('c', 1)],
  };
  const pick = (value: typeof sets) =>
    pickPairings(mkDay('x', on1, 1, value)).map((item) => item.targetItemId);
  assert.deepEqual(pick(sets), ['a'], 'the day wins');
  assert.deepEqual(
    pick({ ...sets, day: null as never }),
    ['b'],
    'else the pay line',
  );
  assert.deepEqual(
    pick({ ...sets, day: null as never, payLine: [] }),
    ['c'],
    'else the source',
  );
  const shares = buildDraft({
    days: [
      mkDay('d1', on1, 100_000, {
        ...none,
        payLine: [
          {
            targetItemId: 'fun',
            amount: { kind: 'rest' },
            topUpFromAnySource: false,
          },
          pair('rent', 40_000),
          {
            targetItemId: 'save',
            amount: { kind: 'percent', bps: 5_000, of: 'remaining' },
            topUpFromAnySource: false,
          },
        ],
      }),
    ],
    plan: { envelopes, bills: [], goals: [], horizon: 0, incomeDays },
    stance: 'conservative',
    overrides: { dayCents: {} },
  });
  assert.deepEqual(
    shares.lines.slice(0, 3).map((item) => [item.itemId, item.cents]),
    [
      ['rent', 40_000],
      ['save', 30_000],
      ['fun', 30_000],
    ],
    '50% of what is left is taken at its turn and the rest takes what remains',
  );

  // Properties over random pairings.
  const random = makeRandom(11);
  const ids = ['rent', 'taxes', 'save', 'fun'];
  Array.from({ length: 200 }).forEach(() => {
    const pairings = ids
      .filter(() => random() < 0.5)
      .map((id) => pair(id, Math.floor(random() * 160_000), random() < 0.2));
    const choices = Object.fromEntries(
      pairings
        .filter(() => random() < 0.4)
        .map((item) => [
          `d1:${item.targetItemId}`,
          random() < 0.5 ? ('topUp' as const) : ('leaveShort' as const),
        ]),
    );
    const draft = build(pairings, choices);
    assert.equal(
      total(draft),
      150_000,
      'lines, held money and free to spend equal the day money',
    );
    assert.ok(
      draft.lines.every((item) => item.cents >= 0 && item.shortBy >= 0),
    );
    assert.ok(
      draft.lines.every(
        (item) =>
          item.paidBy.reduce((sum, part) => sum + part.cents, 0) === item.cents,
      ),
      'paidBy adds to each line',
    );
    assert.deepEqual(
      build(shuffled(pairings, random), choices, shuffled(envelopes, random)),
      draft,
      'shuffled input gives the same draft',
    );
    const mustLines = (value: typeof draft) =>
      value.lines
        .filter((item) => item.tier === 'must' && item.pairing === null)
        .map((item) => [item.lineId, item.cents]);
    const shouldHolds = draft.lines.filter(
      (item) => item.tier === 'should' && item.pairing?.state === 'held',
    );
    if (shouldHolds.length > 0) {
      const withoutShouldHolds = build(pairings, {
        ...choices,
        ...Object.fromEntries(
          shouldHolds.map((item) => [item.lineId, 'leaveShort' as const]),
        ),
      });
      assert.deepEqual(
        mustLines(draft),
        mustLines(withoutShouldHolds),
        'a hold on a Should never changes what a Must gets',
      );
    }
    draft.lines
      .filter((item) => item.pairing?.state === 'held')
      .forEach((item) => {
        const lower = draft.lines.filter(
          (other) =>
            other.pairing === null &&
            (other.tier === 'want' ||
              (item.tier === 'must' && other.tier === 'should')),
        );
        assert.ok(
          lower.reduce((sum, other) => sum + other.cents, 0) +
            draft.heldCents +
            draft.freeToSpend.cents <=
            150_000,
          'nothing lower is funded from held money',
        );
      });
  });
}

// The planning stance picks the end of every range; an item's own stance replaces the plan's.
{
  const exact = (cents: number): MoneyRange => ({
    lowCents: cents,
    highCents: cents,
  });
  const STANCE_LIST = ['conservative', 'middle', 'optimistic'] as const;
  const on = utc(2026, 12, 4);
  const horizon = on + 60 * DAY_MS;
  const rangeIncome = { lowCents: 100_000, highCents: 160_000 };
  const rangeBill = { lowCents: 30_000, highCents: 42_000 };
  const dayOf = (
    id: string,
    amount: MoneyRange,
    stanceOverride: (typeof STANCE_LIST)[number] | null = null,
  ) => ({
    dayKey: toDayKey(id, on),
    sourceId: 'src',
    on,
    amount,
    stanceOverride,
  });
  const billOf = (
    itemId: string,
    amount: MoneyRange,
    stanceOverride: (typeof STANCE_LIST)[number] | null = null,
  ): DraftBillInput => ({
    itemId,
    createdAt: 1,
    priority: 'should',
    orderIndex: 1,
    amount,
    stanceOverride,
    schedule: { kind: 'once', anchor: on + 3 * DAY_MS, monthDays: [] },
    ending: NEVER,
    fundedBy: { kind: 'suggested' },
  });
  const tenPercent: DraftInput['plan']['envelopes'][number] = {
    itemId: 'tithe',
    createdAt: 1,
    priority: 'must',
    orderIndex: 1,
    funding: {
      amount: { kind: 'percent', bps: 1_000, of: 'dayMoney' },
      cadence: { kind: 'everyIncomeDay' },
    },
  };
  const draftAt = (
    stance: (typeof STANCE_LIST)[number],
    day: ReturnType<typeof dayOf>,
    bills: DraftBillInput[],
  ) =>
    buildDraft({
      days: [day],
      plan: {
        envelopes: [tenPercent],
        bills,
        goals: [],
        horizon,
        incomeDays: [
          {
            dayKey: day.dayKey,
            on,
            amount: day.amount,
            stanceOverride: day.stanceOverride,
          },
        ],
      },
      stance,
      overrides: { dayCents: {} },
    });
  const billTotal = (draft: ReturnType<typeof draftAt>) =>
    draft.lines.find((entry) => entry.itemId === 'rent')?.bill?.totalCents;

  assert.equal(pick('conservative', rangeIncome, 'income'), 100_000);
  assert.equal(pick('optimistic', rangeIncome, 'income'), 160_000);
  assert.equal(pick('conservative', rangeBill, 'expense'), 42_000);
  assert.equal(pick('optimistic', rangeBill, 'expense'), 30_000);
  assert.equal(
    pick('middle', { lowCents: 1, highCents: 2 }, 'income'),
    1,
    'the middle rounds down to whole cents',
  );

  const ranged = STANCE_LIST.map((stance) =>
    draftAt(stance, dayOf('pay', rangeIncome), [billOf('rent', rangeBill)]),
  );
  assert.deepEqual(
    ranged.map((draft) => draft.moneyCents),
    [100_000, 130_000, 160_000],
    'day money is low, middle, high under conservative, middle, optimistic',
  );
  assert.deepEqual(
    ranged.map(billTotal),
    [42_000, 36_000, 30_000],
    'a bill is planned at the opposite end',
  );
  assert.deepEqual(
    ranged.map(
      (draft) => draft.lines.find((entry) => entry.itemId === 'tithe')?.cents,
    ),
    [10_000, 13_000, 16_000],
    'a share of the day follows the picked day money',
  );
  assert.equal(
    new Set(ranged.map((draft) => JSON.stringify(draft))).size,
    3,
    'switching the stance changes every draft that uses a range',
  );

  const flat = STANCE_LIST.map((stance) =>
    draftAt(stance, dayOf('pay', exact(120_000)), [
      billOf('rent', exact(36_000)),
    ]),
  );
  assert.deepEqual(
    flat[1],
    flat[0],
    'a draft with no range ignores the stance (middle)',
  );
  assert.deepEqual(
    flat[2],
    flat[0],
    'a draft with no range ignores the stance (optimistic)',
  );

  const overridden = draftAt(
    'conservative',
    dayOf('pay', rangeIncome, 'optimistic'),
    [billOf('rent', rangeBill, 'optimistic')],
  );
  assert.equal(
    overridden.moneyCents,
    160_000,
    'a pay line plans at its own end',
  );
  assert.equal(billTotal(overridden), 30_000, 'a bill plans at its own end');
  assert.equal(
    overridden.lines.find((entry) => entry.itemId === 'rent')?.bill?.ranged
      ?.stance,
    'optimistic',
    'the line names the stance that picked its total',
  );
  assert.deepEqual(
    draftAt('conservative', dayOf('pay', rangeIncome, null), [
      billOf('rent', rangeBill, null),
    ]),
    ranged[0],
    'no override follows the plan',
  );

  assert.deepEqual(
    [undefined, null, '', 'bogus', 'Conservative'].map(readStance),
    Array.from({ length: 5 }, () => 'conservative'),
    'a missing or unknown stance reads as conservative',
  );
  assert.equal(effectiveStance('middle', undefined), 'middle');
  assert.equal(effectiveStance('middle', 'optimistic'), 'optimistic');
  assert.deepEqual(
    draftAt(readStance('bogus'), dayOf('pay', rangeIncome), [
      billOf('rent', rangeBill),
    ]),
    ranged[0],
    'a legacy plan plans conservatively',
  );
}

// Confirming a day.
{
  const today = utc(2026, 11, 1);
  const on = today + 3 * DAY_MS;
  const dayKey = toDayKey('pay', on);
  const exact = (cents: number) => ({ kind: 'exact' as const, cents });
  const envelope = (itemId: string, cents: number) => ({
    itemId,
    createdAt: 1_000,
    priority: 'must' as const,
    orderIndex: 1,
    funding: {
      amount: exact(cents),
      cadence: { kind: 'everyIncomeDay' as const },
    },
  });
  const draft = buildDraft({
    days: [
      {
        dayKey,
        sourceId: 's1',
        on,
        amount: { lowCents: 100_000, highCents: 100_000 },
      },
    ],
    plan: {
      envelopes: [envelope('rent', 40_000), envelope('food', 20_000)],
      bills: [],
      goals: [],
      horizon: 0,
      incomeDays: [{ dayKey, on }],
    },
    stance: 'conservative',
    overrides: { dayCents: {} },
  });
  const names = {
    rent: { name: 'Rent', emoji: null },
    food: { name: 'Food', emoji: '🛒' },
  };
  const input = {
    draft,
    names,
    stance: 'conservative' as const,
    fingerprint: 'f',
    note: null,
  };

  assert.equal(draft.freeToSpend.cents, 40_000);
  assert.equal(
    getFreeAfterArrival(draft, 100_000),
    40_000,
    'as expected leaves free to spend alone',
  );
  assert.equal(
    getFreeAfterArrival(draft, 112_500),
    52_500,
    'extra goes to free to spend',
  );
  assert.equal(
    getFreeAfterArrival(draft, 70_000),
    10_000,
    'a shortfall comes out of free to spend',
  );
  assert.equal(
    getFreeAfterArrival(draft, 60_000),
    0,
    'the least arrival leaves nothing free',
  );

  const same = buildRecords({ ...input, arrivedCents: 100_000 });
  assert.deepEqual(
    same.confirmed.differences,
    [],
    'as expected records no difference',
  );
  assert.deepEqual(
    same.proposed.lines,
    same.confirmed.lines,
    'the confirmed lines are the proposed ones',
  );
  assert.deepEqual(
    same.proposed.lines.map((line) => [
      line.itemId,
      line.name,
      line.cents,
      line.paidBy,
    ]),
    [
      ['food', 'Food', 20_000, [{ dayId: dayKey, cents: 20_000 }]],
      ['rent', 'Rent', 40_000, [{ dayId: dayKey, cents: 40_000 }]],
    ],
    'a line keeps its name and which day paid for it',
  );
  const more = buildRecords({
    ...input,
    arrivedCents: 112_500,
    note: 'Overtime',
  });
  assert.deepEqual(
    more.confirmed.differences,
    [
      {
        kind: 'amount',
        plannedCents: 100_000,
        actualCents: 112_500,
        note: 'Overtime',
      },
    ],
    'a different amount is one difference with its note',
  );
  assert.equal(
    more.proposed.freeToSpendCents,
    40_000,
    'the proposed draft is kept as it stood',
  );
  assert.equal(more.proposed.expectedCents, 100_000);
  assert.equal(more.confirmed.freeToSpendCents, 52_500);
  assert.equal(more.confirmed.arrivedCents, 112_500);

  const held = {
    ...draft,
    lines: draft.lines.map((line, index) =>
      index === 0
        ? { ...line, pairing: { state: 'held' as const, heldCents: 0 } }
        : line,
    ),
  };
  assert.equal(countUnresolvedHolds(draft), 0);
  assert.equal(countUnresolvedHolds(held), 1, 'a held line blocks confirming');
  assert.equal(
    countUnresolvedHolds({
      ...draft,
      lines: draft.lines.map((line) => ({
        ...line,
        pairing: { state: 'leftShort' as const, heldCents: 0 },
      })),
    }),
    0,
    'a chosen line does not block',
  );

  // Adjusting lines at confirmation.
  {
    const lines = same.proposed.lines;
    const food = lines.find((l) => l.itemId === 'food')!;
    const rent = lines.find((l) => l.itemId === 'rent')!;
    const extra = buildRecords({
      ...input,
      arrivedCents: 110_000,
      note: 'Bonus',
      edits: { [food.lineId]: 25_000, [rent.lineId]: 45_000 },
      lineNotes: { [food.lineId]: 'Stock up' },
    });
    assert.deepEqual(
      extra.confirmed.differences.map((d) =>
        d.kind === 'line'
          ? [d.kind, d.itemId, d.plannedCents, d.actualCents, d.note]
          : [d.kind, d.plannedCents, d.actualCents, d.note],
      ),
      [
        ['amount', 100_000, 110_000, 'Bonus'],
        ['line', 'food', 20_000, 25_000, 'Stock up'],
        ['line', 'rent', 40_000, 45_000, null],
      ],
      'exactly the changed lines are differences, with their notes',
    );
    assert.equal(
      sumLines(extra.confirmed.lines) + extra.confirmed.freeToSpendCents,
      110_000,
      'lines and free to spend add to the amount',
    );
    assert.equal(extra.confirmed.freeToSpendCents, 40_000);
    assert.deepEqual(
      extra.proposed.lines,
      lines,
      'the proposal keeps the draft lines',
    );
    assert.deepEqual(
      sumConfirmedByItem([
        {
          id: 'x',
          dayId: dayKey,
          createdAt: 1,
          kind: 'confirmed',
          payload: extra.confirmed,
        },
      ]),
      { food: 25_000, rent: 45_000 },
      'what a line was given counts toward its goal or envelope once',
    );
    const unchanged = buildRecords({
      ...input,
      arrivedCents: 100_000,
      edits: { [food.lineId]: 20_000 },
    });
    assert.deepEqual(
      unchanged.confirmed.differences,
      [],
      'an edit equal to the draft is no difference',
    );
    const lowered = applyLineEdits(lines, { [food.lineId]: 5_000 }, dayKey);
    const loweredFood = lowered.find((l) => l.itemId === 'food')!;
    assert.equal(
      loweredFood.shortBy,
      15_000,
      'a line cut below its demand is short by the rest',
    );
    assert.equal(
      loweredFood.paidBy.reduce((sum, p) => sum + p.cents, 0),
      5_000,
      'the days that paid for a line add to its amount',
    );
    const toBill = applyLineEdits(lines, { [food.lineId]: 0 }, dayKey).find(
      (l) => l.itemId === 'food',
    )!;
    assert.deepEqual(toBill.paidBy, [], 'a line at zero has no paying day');

    // A shortfall deeper than free to spend is taken from the lowest priority first.
    const mixed = [
      { ...rent, lineId: 'a', cents: 30_000, tier: 'must' as const },
      { ...rent, lineId: 'b', cents: 10_000, tier: 'want' as const },
      { ...rent, lineId: 'c', cents: 15_000, tier: 'should' as const },
      { ...rent, lineId: 'd', cents: 5_000, tier: 'want' as const },
    ];
    assert.deepEqual(suggestShortfall(mixed, 0), {});
    assert.deepEqual(
      suggestShortfall(mixed, 12_000),
      { d: 0, b: 3_000 },
      'later of the lowest tier first, never below zero',
    );
    const big = suggestShortfall(mixed, 40_000);
    assert.deepEqual(big, { d: 0, b: 0, c: 0, a: 20_000 });
    assert.equal(
      getRemainder(60_000 - 40_000, applyLineEdits(mixed, big, dayKey)),
      0,
      'a suggested shortfall leaves nothing negative',
    );
    // Every shuffle of the lines gives the same amounts per line.
    const shuffled = [mixed[2], mixed[0], mixed[3], mixed[1]];
    assert.deepEqual(
      suggestShortfall(shuffled, 12_000),
      { b: 0, d: 3_000 },
      'a lower tier is always taken before a higher one, whatever the order',
    );
    const lineSums = [0, 1_000, 33_333, 59_999, 60_000].map((need) => {
      const edits = suggestShortfall(mixed, need);
      const applied = applyLineEdits(mixed, edits, dayKey);
      return getRemainder(60_000 - need, applied);
    });
    assert.deepEqual(
      lineSums,
      [0, 0, 0, 0, 0],
      'taking exactly the shortfall leaves free to spend at zero',
    );
    assert.deepEqual(
      getLineDifferences(lines, lines, {}),
      [],
      'identical lines have no differences',
    );
  }

  // Confirmed lines count toward a goal's held money, from the confirmed record only.
  const record = (
    dayId: string,
    kind: 'proposed' | 'confirmed',
    lines: { itemId: string; cents: number }[],
  ): OpenRecord => {
    const payload = {
      ...same.confirmed,
      lines: lines.map((line) => ({ ...same.confirmed.lines[0], ...line })),
    } as ConfirmedSealed;
    return {
      id: `${dayId}_${kind}`,
      dayId,
      kind,
      createdAt: 1,
      payload,
    } as OpenRecord;
  };
  const records = [
    record('a', 'proposed', [{ itemId: 'goal', cents: 999 }]),
    record('a', 'confirmed', [
      { itemId: 'goal', cents: 15_000 },
      { itemId: 'food', cents: 20_000 },
    ]),
    record('b', 'confirmed', [{ itemId: 'goal', cents: 15_000 }]),
  ];
  assert.deepEqual(
    sumConfirmedByItem(records),
    { goal: 30_000, food: 20_000 },
    'held money adds the confirmed records and ignores the proposed ones',
  );
  assert.deepEqual(sumConfirmedByItem([]), {});

  const goalDays = [0, 14, 28, 42].map((offset) => {
    const dayOn = on + offset * DAY_MS;
    return { dayKey: toDayKey('pay', dayOn), on: dayOn, moneyCents: 100_000 };
  });
  const cushion = {
    targetCents: 60_000,
    heldCents: 0,
    funding: {
      amount: exact(15_000),
      cadence: { kind: 'everyIncomeDay' as const },
    },
  };
  assert.equal(
    planGoalContributions(cushion, goalDays).reduce(
      (sum, part) => sum + part.cents,
      0,
    ),
    60_000,
    'an unfunded goal asks for its whole target',
  );
  assert.deepEqual(
    planGoalContributions(
      { ...cushion, heldCents: 30_000 },
      goalDays.slice(2),
    ).map((part) => part.cents),
    [15_000, 15_000],
    'two confirmed contributions leave two to ask for',
  );
  assert.deepEqual(
    planGoalContributions({ ...cushion, heldCents: 60_000 }, goalDays),
    [],
    'a goal confirmed up to its target is not asked for again',
  );
  assert.equal(
    planGoalContributions({ ...cushion, heldCents: 75_000 }, goalDays).length,
    0,
    'held above the target asks for nothing',
  );

  // What the person set for a day is named the same whatever order it was written in.
  assert.equal(
    hashOverride({
      pairings: null,
      holdResolutions: { a: 'topUp', b: 'leaveShort' },
    }),
    hashOverride({
      pairings: null,
      holdResolutions: { b: 'leaveShort', a: 'topUp' },
    }),
    'hold order does not change the name',
  );
  assert.notEqual(
    hashOverride({ pairings: null, holdResolutions: { a: 'topUp' } }),
    hashOverride({ pairings: null, holdResolutions: { a: 'leaveShort' } }),
    'a different choice changes the name',
  );
  assert.notEqual(
    hashOverride({ pairings: null, holdResolutions: {} }),
    hashOverride({ pairings: [], holdResolutions: {} }),
    'no set of its own differs from an empty set',
  );

  // Days that passed without being confirmed are found by looking back from a date.
  const payLine: PlanItemDoc = {
    id: 'pay',
    kind: 'payLine',
    parentId: null,
    createdAt: 1,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
    becameItemId: null,
  };
  const payVersion: OpenVersion = {
    id: 'pay-v1',
    itemId: 'pay',
    kind: 'payLine',
    createdAt: 1,
    effectiveFrom: today - 100 * DAY_MS,
    effectiveUntil: null,
    changeId: 'c1',
    payload: {
      name: 'Paycheck',
      schedule: { kind: 'weekly', anchor: today - 20 * DAY_MS, monthDays: [] },
      amount: { lowCents: 100_000, highCents: 100_000 },
      ending: NEVER,
      stanceOverride: null,
      isKeptFree: null,
      hourly: null,
      accountId: null,
      pairings: [],
    },
  };
  const ahead = buildComingDays([payLine], [payVersion], today);
  const lookback = buildComingDays(
    [payLine],
    [payVersion],
    today,
    today - 14 * DAY_MS,
  );
  assert.ok(
    ahead.every((entry) => entry.on >= today),
    'coming days start today',
  );
  assert.deepEqual(
    stamps(
      lookback.filter((entry) => entry.on < today).map((entry) => entry.on),
    ),
    stamps([today - 13 * DAY_MS, today - 6 * DAY_MS]),
    'looking back finds the days that passed inside the window',
  );
  assert.deepEqual(
    lookback.filter((entry) => entry.on >= today),
    ahead,
    'looking back changes nothing ahead',
  );
  assert.equal(
    describeDay([payVersion], {
      payLineId: 'pay',
      sourceId: null,
      expectedOn: today - 90 * DAY_MS,
    })?.payLineName,
    'Paycheck',
    'a day that has a document is described from the plan',
  );
  assert.equal(
    describeDay([payVersion], {
      payLineId: 'gone',
      sourceId: null,
      expectedOn: today,
    }),
    null,
    'a day whose pay line is gone is not described',
  );
}

// Bill progress: confirmed days and marks paid decide what a bill still asks for.
{
  const income = (stamp: number) => ({
    dayKey: `pay_${toDayStamp(stamp)}`,
    on: stamp,
  });
  const nov10 = utc(2026, 11, 10);
  const nov17 = utc(2026, 11, 17);
  const nov24 = utc(2026, 11, 24);
  const dec1 = utc(2026, 12, 1);
  const horizon = utc(2027, 3, 1);
  const rent = (over: Partial<DraftBillInput> = {}): DraftBillInput => ({
    itemId: 'rent',
    createdAt: 1,
    priority: 'must',
    orderIndex: 1,
    amount: { lowCents: 120_000, highCents: 120_000 },
    schedule: { kind: 'once', anchor: dec1, monthDays: [] },
    ending: NEVER,
    fundedBy: { kind: 'suggested' },
    ...over,
  });
  const funded = (on: number, cents: number) => ({
    dayKey: `pay_${toDayStamp(on)}`,
    on,
    cents,
  });
  const paidMark = (dueOn: number, over = {}) => ({
    moveId: getPaidMoveId('rent', dueOn, 0),
    dueOn,
    amountCents: 120_000,
    paidOn: nov10,
    fromFreeCents: 0,
    cardId: null,
    ...over,
  });
  const sum = (parts: { cents: number }[]) =>
    parts.reduce((total, part) => total + part.cents, 0);

  const untouched = planBillPayments(
    rent(),
    [income(nov10), income(nov17), income(nov24)],
    horizon,
  )[0];
  assert.deepEqual(
    untouched.parts.map((part) => part.cents),
    [40_000, 40_000, 40_000],
    'with nothing confirmed a bill spreads over every coming day',
  );
  assert.equal(untouched.fundedCents, 0);
  assert.equal(untouched.paid, null);

  const afterFirst = planBillPayments(
    rent({ progress: { funded: [funded(nov10, 40_000)], paid: [] } }),
    [income(nov17), income(nov24)],
    horizon,
  )[0];
  assert.deepEqual(
    afterFirst.parts.map((part) => part.cents),
    [40_000, 40_000],
    'a day already confirmed is not asked for again',
  );
  assert.equal(afterFirst.fundedCents, 40_000);
  assert.equal(
    afterFirst.fundedDays + afterFirst.parts.length,
    3,
    'a 3-day bill reads 1 of 3 after the first confirmed day',
  );
  assert.equal(afterFirst.fundedDays, 1);
  assert.equal(
    afterFirst.fundedCents + sum(afterFirst.parts),
    afterFirst.totalCents,
    'what is set aside plus what is still asked is the bill',
  );

  const half = planBillPayments(
    rent({ progress: { funded: [funded(nov10, 60_000)], paid: [] } }),
    [income(nov24)],
    horizon,
  )[0];
  assert.deepEqual(
    half.parts.map((part) => part.cents),
    [60_000],
    'a half-funded bill asks only for the other half',
  );
  const stranded = planBillPayments(
    rent({ progress: { funded: [funded(nov10, 60_000)], paid: [] } }),
    [],
    horizon,
  )[0];
  assert.ok(
    stranded.parts.length === 0 && stranded.fundedCents < stranded.totalCents,
    'a half-funded bill with no income day left waits',
  );

  const over = planBillPayments(
    rent({ progress: { funded: [funded(nov10, 150_000)], paid: [] } }),
    [income(nov17)],
    horizon,
  )[0];
  assert.deepEqual(
    over.parts.map((part) => part.cents),
    [0],
    'a bill set aside in full asks nothing more',
  );

  const varying = planBillPayments(
    rent({
      amount: { lowCents: 100_000, highCents: 120_000 },
      stanceOverride: 'optimistic',
      progress: { funded: [funded(nov10, 120_000)], paid: [] },
    }),
    [],
    horizon,
    'conservative',
    { today: nov10 },
  )[0];
  assert.deepEqual(
    [varying.totalCents, varying.heldNowCents, varying.heldMostCents],
    [100_000, 100_000, 120_000],
    'a bill that varies, planned low but holding more, can put all it holds toward what it came to',
  );

  const lateDay = planBillPayments(
    rent({
      progress: { funded: [funded(utc(2026, 12, 3), 50_000)], paid: [] },
    }),
    [income(nov17)],
    horizon,
  )[0];
  assert.equal(
    lateDay.fundedCents,
    0,
    'a day after the due date funds a later payment, not this one',
  );

  const paidAhead = planBillPayments(
    rent({
      progress: { funded: [funded(nov10, 40_000)], paid: [paidMark(dec1)] },
    }),
    [income(nov17), income(nov24)],
    horizon,
  )[0];
  assert.equal(paidAhead.parts.length, 0, 'a bill paid ahead asks nothing');
  assert.equal(paidAhead.paid?.dueOn, dec1);
  assert.deepEqual(
    buildDemands(
      [
        {
          ...income(nov17),
          sourceId: null,
          amount: { lowCents: 1, highCents: 1 },
        },
      ],
      [income(nov17), income(nov24)],
      [],
      [rent({ progress: { funded: [], paid: [paidMark(dec1)] } })],
      horizon,
    ),
    [],
    'a paid bill makes no demand on any later day',
  );

  const monthlyRent = rent({
    schedule: { kind: 'monthly', anchor: dec1, monthDays: [1] },
  });
  const days = [
    income(nov24),
    income(utc(2026, 12, 15)),
    income(utc(2027, 1, 1)),
  ];
  const before = planBillPayments(monthlyRent, days, horizon);
  const paidOne = planBillPayments(
    { ...monthlyRent, progress: { funded: [], paid: [paidMark(dec1)] } },
    days,
    horizon,
  );
  assert.deepEqual(
    paidOne[1],
    { ...before[1], paid: null },
    'paying one payment leaves the next one as it was',
  );
  assert.equal(paidOne[0].paid?.moveId, 'paid_rent_20261201');

  const chosen = planBillPayments(
    rent({
      fundedBy: { kind: 'chosen', dayKeys: days.map((entry) => entry.dayKey) },
      progress: { funded: [funded(nov10, 30_000)], paid: [] },
    }),
    days,
    horizon,
  )[0];
  assert.equal(
    sum(chosen.parts),
    90_000,
    'chosen days share only what is left of the bill',
  );

  // Moves: the ids, the undo and the second mark.
  assert.equal(getPaidMoveId('rent', dec1, 0), 'paid_rent_20261201');
  assert.equal(getPaidMoveId('rent', dec1, 1), 'paid_rent_20261201_2');
  assert.equal(
    getUndoMoveId('paid_rent_20261201'),
    'unpaid_paid_rent_20261201',
  );
  const move = (
    id: string,
    over: { reversesMoveId?: string | null } = {},
  ): OpenMove => ({
    id,
    kind: 'billPaid',
    date: dec1,
    refId: 'rent',
    reversesMoveId: null,
    createdAt: 1,
    payload: { amountCents: 120_000, paidOn: nov10, fromFreeCents: 20_000 },
    ...over,
  });
  const mark = move('paid_rent_20261201');
  const undo = move('unpaid_paid_rent_20261201', {
    reversesMoveId: mark.id,
  });
  assert.deepEqual(
    collectPaid([mark]).rent.map((entry) => entry.fromFreeCents),
    [20_000],
    'a mark is a paid payment and keeps what came from Free to Spend',
  );
  assert.deepEqual(collectPaid([mark, undo]), {}, 'an undone mark is not paid');
  assert.equal(countMarks([mark, undo], 'rent', dec1), 1);
  const second = move(
    getPaidMoveId('rent', dec1, countMarks([mark, undo], 'rent', dec1)),
  );
  assert.equal(second.id, 'paid_rent_20261201_2');
  assert.deepEqual(
    collectPaid([mark, undo, second]).rent.map((entry) => entry.moveId),
    ['paid_rent_20261201_2'],
    'marking again after an undo is a new move beside the reversal',
  );
  assert.equal(
    countMarks([mark], 'rent', utc(2027, 1, 1)),
    0,
    'marks are counted for their own payment',
  );

  // Funded so far comes from confirmed records only.
  const record = (dayId: string, cents: number): OpenRecord => ({
    id: `${dayId}_confirmed`,
    dayId,
    createdAt: 1,
    kind: 'confirmed',
    payload: {
      fingerprint: 'x',
      stance: 'conservative',
      arrivedCents: 100_000,
      expectedCents: 100_000,
      freeToSpendCents: 0,
      differences: [],
      lines: [
        {
          lineId: `${dayId}:rent`,
          itemId: 'rent',
          name: 'Rent',
          emoji: null,
          tier: 'must',
          demandCents: cents,
          cents,
          shortBy: 0,
          paidBy: [],
          costId: null,
          costName: null,
          repaysFree: false,
        },
      ],
    },
  });
  const records = [record('pay_a', 40_000), record('pay_b', 20_000)];
  assert.deepEqual(
    collectFunded(records, new Map([['pay_a', nov10]])).rent,
    [{ dayKey: 'pay_a', on: nov10, cents: 40_000 }],
    'a record whose day is not known is left out',
  );
}

// Corrections: the latest one no later correction supersedes is the day's split; the original stays.
{
  const line = (itemId: string, cents: number) => ({
    lineId: `d:${itemId}`,
    itemId,
    name: itemId,
    emoji: null,
    tier: 'must' as const,
    demandCents: cents,
    cents,
    shortBy: 0,
    paidBy: [{ dayId: 'd', cents }],
    costId: null,
    costName: null,
    repaysFree: false,
  });
  const confirmed: OpenRecord = {
    id: 'd_confirmed',
    dayId: 'd',
    createdAt: 1,
    kind: 'confirmed',
    payload: {
      fingerprint: 'x',
      stance: 'conservative',
      arrivedCents: 100_000,
      expectedCents: 100_000,
      freeToSpendCents: 30_000,
      differences: [],
      lines: [line('goal', 40_000), line('rent', 30_000)],
    },
  };
  const base = getEffectiveSplit([confirmed]);
  assert.ok(base, 'a confirmed day has a split');
  const sealedOf = (
    from: NonNullable<typeof base>,
    edits: Record<string, number>,
    arrived = from.arrivedCents,
  ) =>
    buildCorrection({ base: from, arrivedCents: arrived, edits, note: null });
  const correct = (
    id: string,
    supersedesId: string,
    createdAt: number,
    payload: ReturnType<typeof sealedOf>,
  ): OpenRecord => ({
    id,
    dayId: 'd',
    createdAt,
    kind: 'correction',
    supersedesId,
    payload,
  });

  const first = sealedOf(base, { 'd:goal': 25_000 });
  assert.equal(
    first.arrivedCents - first.lines.reduce((sum, l) => sum + l.cents, 0),
    first.freeToSpendCents,
    'a correction still adds up to the amount that arrived',
  );
  assert.equal(
    first.freeToSpendCents,
    45_000,
    'lowering a line raises Free to Spend',
  );
  assert.deepEqual(
    first.changes.map((c) => [c.lineId, c.beforeCents, c.afterCents]),
    [['d:goal', 40_000, 25_000]],
    'only the changed line is listed',
  );
  const c1 = correct('d_confirmed_corrected', 'd_confirmed', 2, first);
  assert.equal(
    sumConfirmedByItem([confirmed, c1]).goal,
    25_000,
    'a correction that lowers a goal line lowers its balance',
  );
  assert.equal(
    sumConfirmedByItem([confirmed, c1]).rent,
    30_000,
    'lines a correction leaves alone keep their amount',
  );

  const onDay = new Map([['d', utc(2027, 1, 10)]]);
  const rentRecords = [
    confirmed,
    correct(
      'd_confirmed_corrected',
      'd_confirmed',
      2,
      sealedOf(base, { 'd:rent': 12_000 }),
    ),
  ];
  assert.equal(
    collectFunded([confirmed], onDay).rent[0].cents,
    30_000,
    'before the correction a bill has what was confirmed',
  );
  assert.equal(
    collectFunded(rentRecords, onDay).rent[0].cents,
    12_000,
    'a correction that changes a bill line changes its funded progress',
  );

  const second = sealedOf(
    toSplit(c1 as Extract<OpenRecord, { kind: 'correction' }>),
    { 'd:goal': 10_000 },
    90_000,
  );
  const c2 = correct(
    'd_confirmed_corrected_corrected',
    'd_confirmed_corrected',
    3,
    second,
  );
  const chain = [c2, confirmed, c1];
  assert.deepEqual(
    getRecordChain(chain).map((r) => r.id),
    ['d_confirmed', 'd_confirmed_corrected', 'd_confirmed_corrected_corrected'],
    'a chain of two corrections resolves oldest to newest whatever order they are read in',
  );
  assert.equal(
    getEffectiveSplit(chain)?.recordId,
    c2.id,
    'the second correction is current',
  );
  assert.equal(getEffectiveSplit(chain)?.arrivedCents, 90_000);
  assert.equal(
    sumConfirmedByItem(chain).goal,
    10_000,
    'balances read the latest correction only',
  );
  assert.equal(
    getEffectiveSplit([
      confirmed,
      c1,
      c2,
      correct('stray', 'nothing', 9, first),
    ])?.recordId,
    c2.id,
    'a correction that replaces nothing on the chain is ignored',
  );
  const rival = correct(
    'rival',
    'd_confirmed',
    5,
    sealedOf(base, { 'd:goal': 1 }),
  );
  assert.equal(
    getEffectiveSplit([rival, c1, confirmed])?.recordId,
    c1.id,
    'two corrections of one record resolve to the earlier, the same on every device',
  );
  assert.equal(getEffectiveSplit([]), null, 'no confirmed record, no split');
  assert.deepEqual(
    getEffectiveSplits([
      confirmed,
      c1,
      { ...confirmed, id: 'e_confirmed', dayId: 'e' },
    ])
      .map((split) => [split.dayId, split.recordId])
      .sort(),
    [
      ['d', c1.id],
      ['e', 'e_confirmed'],
    ],
    'each day has one split',
  );
  assert.equal(getCorrectionId('d_confirmed'), 'd_confirmed_corrected');
  assert.deepEqual(
    keepTicks(['d:goal', 'd:rent', 'gone'], first.changes),
    ['d:rent', 'gone'],
    'a changed line is unticked and other ticks stay',
  );
  assert.deepEqual(
    keepTicks(['d:goal'], sealedOf(base, { 'd:goal': 0 }).changes),
    [],
    'a line corrected down to nothing is unticked',
  );
}

{
  // Starting point and balances: every figure is a sum of the ledger.
  const start = 10 * DAY_MS;
  const startMove = (
    id: string,
    refId: string | null,
    cents: number,
    createdAt: number,
    holding: 'money' | 'goal' | 'bill',
    date = start,
  ): OpenMove => ({
    id,
    kind: 'start',
    date,
    refId,
    reversesMoveId: null,
    createdAt,
    payload: { amountCents: cents, holding },
  });
  const moves: OpenMove[] = [
    startMove('m1', null, 100_000, 1, 'money'),
    startMove('g1', 'goal', 20_000, 1, 'goal'),
    startMove('b1', 'rent', 30_000, 1, 'bill'),
    startMove('m0', null, 5_000, 0, 'money', start - DAY_MS),
  ];
  assert.deepEqual(
    collectStarted(moves, start),
    { money: 100_000, byItem: { goal: 20_000, rent: 30_000 } },
    'the start moves of the start day count',
  );
  assert.deepEqual(
    collectStarted([...moves, startMove('m2', null, 90_000, 2, 'money')], start)
      .money,
    90_000,
    'a later run of the setup replaces an earlier holding',
  );
  assert.deepEqual(collectStarted(moves, null), { money: null, byItem: {} });
  const kinds = { goal: 'goal', rent: 'bill', food: 'envelope' } as const;
  const none = deriveBalances({
    startDate: start,
    moves,
    records: [],
    arrivedOn: new Map(),
    kinds,
  });
  assert.equal(none.moneyOnHandCents, 100_000);
  assert.equal(none.freeToSpendCents, 50_000, 'money less what is assigned');
  assert.deepEqual(getFreeToSpendFigure(none), {
    kind: 'amount',
    cents: 50_000,
  });
  const banked = deriveBalances({
    startDate: start,
    moves,
    records: [],
    arrivedOn: new Map(),
    kinds,
    bankAdjustCents: -12_000,
  });
  assert.equal(
    banked.moneyOnHandCents,
    88_000,
    'a bank adjustment lands in the money on hand',
  );
  assert.equal(
    banked.freeToSpendCents,
    38_000,
    'and in Free to Spend, never in what has a job',
  );
  assert.deepEqual(banked.assignedByItem, none.assignedByItem);
  assert.equal(banked.bankAdjustCents, -12_000);
  assert.equal(none.bankAdjustCents, 0, 'no adjustment when left out');
  const confirmedRecord = {
    id: 'd_confirmed',
    dayId: 'd',
    createdAt: 5,
    kind: 'confirmed' as const,
    payload: {
      fingerprint: 'x',
      stance: 'conservative' as const,
      arrivedCents: 40_000,
      expectedCents: 40_000,
      freeToSpendCents: 5_000,
      differences: [],
      lines: [
        {
          lineId: 'd:goal',
          itemId: 'goal',
          name: 'Goal',
          emoji: null,
          tier: 'should' as const,
          demandCents: 10_000,
          cents: 10_000,
          shortBy: 0,
          paidBy: [],
          costId: null,
          costName: null,
          repaysFree: false,
        },
        {
          lineId: 'd:food',
          itemId: 'food',
          name: 'Food',
          emoji: null,
          tier: 'must' as const,
          demandCents: 25_000,
          cents: 25_000,
          shortBy: 0,
          paidBy: [],
          costId: null,
          costName: null,
          repaysFree: false,
        },
      ],
    },
  };
  const after = deriveBalances({
    startDate: start,
    moves,
    records: [confirmedRecord],
    arrivedOn: new Map([['d', start + DAY_MS]]),
    kinds,
  });
  assert.equal(after.moneyOnHandCents, 140_000);
  assert.equal(after.assignedByItem.goal, 30_000);
  assert.equal(after.assignedByItem.food, 25_000);
  assert.equal(
    after.freeToSpendCents,
    50_000 + 5_000,
    'free to spend is the start free plus what the day left',
  );
  assert.equal(
    after.freeToSpendCents,
    after.moneyOnHandCents -
      after.assignedToBillsCents -
      after.assignedToGoalsCents -
      after.assignedToEnvelopesCents,
    'free to spend is the sum of the ledger',
  );
  assert.equal(
    deriveBalances({
      startDate: start,
      moves,
      records: [confirmedRecord],
      arrivedOn: new Map([['d', start - DAY_MS]]),
      kinds,
    }).moneyOnHandCents,
    100_000,
    'a day that arrived before the starting point is not counted',
  );
  const paid: OpenMove = {
    id: 'paid_rent_1',
    kind: 'billPaid',
    date: start + 5 * DAY_MS,
    refId: 'rent',
    reversesMoveId: null,
    createdAt: 6,
    payload: {
      amountCents: 40_000,
      paidOn: start + DAY_MS,
      fromFreeCents: 10_000,
    },
  };
  const paidBalances = deriveBalances({
    startDate: start,
    moves: [...moves, paid],
    records: [],
    arrivedOn: new Map(),
    kinds,
  });
  assert.equal(
    paidBalances.assignedByItem.rent,
    0,
    'a paid bill uses up its set-aside',
  );
  assert.equal(
    paidBalances.freeToSpendCents,
    40_000,
    'the part beyond what was set aside draws Free to Spend',
  );
  const undo: OpenMove = {
    ...paid,
    id: 'unpaid_paid_rent_1',
    reversesMoveId: 'paid_rent_1',
    createdAt: 7,
  };
  assert.equal(
    deriveBalances({
      startDate: start,
      moves: [...moves, paid, undo],
      records: [],
      arrivedOn: new Map(),
      kinds,
    }).freeToSpendCents,
    50_000,
    'undoing the mark puts it back',
  );
  const over = deriveBalances({
    startDate: start,
    moves: [
      startMove('m', null, 10_000, 1, 'money'),
      startMove('g', 'goal', 20_000, 1, 'goal'),
    ],
    records: [],
    arrivedOn: new Map(),
    kinds,
  });
  assert.deepEqual(
    getFreeToSpendFigure(over),
    { kind: 'over', cents: 10_000 },
    'over-assigned is shown, never blocked',
  );
  assert.deepEqual(
    getFreeToSpendFigure(
      deriveBalances({
        startDate: start,
        moves: [startMove('g', 'goal', 20_000, 1, 'goal')],
        records: [],
        arrivedOn: new Map(),
        kinds,
      }),
    ),
    { kind: 'unknown' },
    'no money on hand is unknown, not zero',
  );
  assert.deepEqual(
    getFreeToSpendFigure(
      deriveBalances({
        startDate: null,
        moves,
        records: [],
        arrivedOn: new Map(),
        kinds,
      }),
    ),
    { kind: 'unknown' },
    'no starting point is unknown',
  );

  // A bill's starting set-aside feeds its payment but is not a funded day.
  const dayKeyStart = [{ dayKey: 'start', on: start, cents: 30_000 }];
  assert.equal(countFundedDays(dayKeyStart), 0);
  const dues = planBillPayments(
    {
      itemId: 'rent',
      createdAt: 0,
      priority: 'must',
      orderIndex: 1,
      amount: { lowCents: 100_000, highCents: 100_000 },
      stanceOverride: null,
      schedule: { kind: 'once', anchor: start + 20 * DAY_MS, monthDays: [] },
      ending: { onDate: null, afterCount: 1 },
      fundedBy: { kind: 'suggested' },
      progress: { funded: dayKeyStart, paid: [] },
    },
    [],
    start + 60 * DAY_MS,
  );
  assert.equal(
    dues[0].fundedCents,
    30_000,
    'the starting amount counts toward the first payment',
  );
  assert.equal(dues[0].fundedDays, 0);
}

// Change an item from a date (Issue 18).
{
  const today = utc(2026, 10, 23);
  const exactRange = (cents: number) => ({ lowCents: cents, highCents: cents });
  const never = { onDate: null, afterCount: null };
  const weekly: Schedule = { kind: 'weekly', anchor: today, monthDays: [] };
  const planItems: PlanItemDoc[] = [
    item('pay', 1, { kind: 'payLine', parentId: 'src' }),
    item('src', 1),
    item('groc', 2, { kind: 'envelope' }),
  ];
  const payload = (cents: number) => ({
    name: 'Groceries',
    emoji: null,
    priority: 'must' as const,
    orderIndex: 1,
    funding: {
      amount: { kind: 'exact' as const, cents },
      cadence: { kind: 'everyIncomeDay' as const },
    },
    groupId: null,
    maxCents: null,
    spillTo: [],
    refillBelow: null,
  });
  const base: OpenVersion[] = [
    {
      id: 'vsrc',
      itemId: 'src',
      kind: 'source',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: { name: 'Acme', pairings: [] },
    },
    {
      id: 'vpay',
      itemId: 'pay',
      kind: 'payLine',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: {
        name: 'Paycheck',
        schedule: weekly,
        amount: exactRange(100_000),
        ending: never,
        stanceOverride: null,
        isKeptFree: null,
        hourly: null,
        accountId: null,
        pairings: [],
      },
    },
    {
      id: 'vgroc',
      itemId: 'groc',
      kind: 'envelope',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: payload(10_000),
    },
  ];
  const from = today + 21 * DAY_MS;
  const inputs = {
    items: planItems,
    versions: base,
    openDays: [],
    stance: 'conservative' as const,
    today,
    heldByItem: {},
    waitingIds: new Set<string>(),
    settledKey: '',
    billProgress: {},
  };
  const virtual = {
    itemId: 'groc',
    kind: 'envelope' as const,
    effectiveFrom: from,
    effectiveUntil: null,
    changeId: 'what-if',
    payload: payload(15_000),
  };
  const preview = previewChange(inputs, { kind: 'version', version: virtual });
  assert.ok(preview.length > 0, 'a raise from a date moves later days');
  assert.ok(
    preview.every((day) => day.on >= from),
    'a change from a date ahead leaves every earlier day alone',
  );
  assert.ok(
    preview.every(
      (day) => day.effect.freeAfterCents === day.effect.freeBeforeCents - 5_000,
    ),
    'each later day gives $50 more to the envelope',
  );
  assert.deepEqual(
    previewChange(inputs, {
      kind: 'version',
      version: { ...virtual, effectiveFrom: today + 400 * DAY_MS },
    }),
    [],
    'a change past the days planned moves nothing',
  );
  assert.ok(
    previewChange(inputs, {
      kind: 'version',
      version: { ...virtual, effectiveFrom: today + 300 * DAY_MS },
    }).length > 0,
    'a change beyond the first days listed is still found',
  );
  assert.equal(
    getChangeSpan(
      { ...INITIAL_FROM_WHEN, choice: 'date', date: '2037-01-01' },
      { today, days: [], presetDayKey: null },
    ).span,
    null,
    'a start more than ten years out is refused here, as the rules do',
  );

  // The previewed effect equals the saved result.
  const saved: OpenVersion = {
    ...virtual,
    id: 'vsaved',
    createdAt: 5,
  } as OpenVersion;
  const layered = layerVersion<OpenVersion>(base, virtual);
  const dayKeys = buildComingDays(planItems, base, today).map(
    (day) => day.dayKey,
  );
  const draftsOf = (versions: OpenVersion[]) =>
    dayKeys.map(
      (dayKey) =>
        computeDraftView(
          planItems,
          versions,
          'conservative',
          [],
          dayKey,
          today,
          {},
          new Set(),
          '',
          {},
        )?.draft,
    );
  assert.deepEqual(
    draftsOf(layered),
    draftsOf([...base, saved]),
    'the preview is the saved result for the same inputs',
  );

  // Two devices: both versions stay and the later one wins, whatever the order.
  const first = {
    ...saved,
    id: 'dev1',
    createdAt: 10,
    payload: payload(12_000),
  };
  const second = {
    ...saved,
    id: 'dev2',
    createdAt: 11,
    payload: payload(14_000),
  };
  const cents = (list: OpenVersion[]) => {
    const found = resolveVersion(list, 'groc', from + 7 * DAY_MS);
    return found?.kind === 'envelope' &&
      found.payload.funding.amount.kind === 'exact'
      ? found.payload.funding.amount.cents
      : null;
  };
  assert.equal(
    cents([...base, first as OpenVersion, second as OpenVersion]),
    14_000,
  );
  assert.equal(
    cents([...base, second as OpenVersion, first as OpenVersion]),
    14_000,
  );
  assert.equal(cents([...base, first as OpenVersion]), 12_000);
  assert.equal(
    resolveVersion([...base, second as OpenVersion], 'groc', today)?.id,
    'vgroc',
    'before the date the earlier version still stands',
  );

  // The next change that has not started.
  assert.equal(
    resolveNextChange([...base, saved], 'groc', today)?.id,
    'vsaved',
  );
  assert.equal(resolveNextChange([...base, saved], 'groc', from), null);
  assert.equal(resolveNextChange(base, 'groc', today), null);
  assert.equal(
    resolveNextChange(base, 'groc', today - 10 * DAY_MS),
    null,
    'an item that has not begun has no change scheduled, only a start',
  );
  assert.equal(
    resolveNextChange(
      [
        ...base,
        {
          ...saved,
          id: 'hidden',
          createdAt: 3,
          effectiveFrom: from + DAY_MS,
        } as OpenVersion,
        {
          ...saved,
          id: 'wins',
          createdAt: 9,
          effectiveFrom: from,
        } as OpenVersion,
      ],
      'groc',
      today,
    )?.id,
    'wins',
  );

  // A schedule that changes from a date: the old one stops the day before.
  const monthly: OpenVersion = {
    id: 'vpay2',
    itemId: 'pay',
    kind: 'payLine',
    createdAt: 2,
    effectiveFrom: from,
    effectiveUntil: null,
    changeId: 'c2',
    payload: {
      name: 'Paycheck',
      schedule: {
        kind: 'monthly',
        anchor: from,
        monthDays: [new Date(from).getUTCDate()],
      },
      amount: exactRange(100_000),
      ending: never,
      stanceOverride: null,
      isKeptFree: null,
      hourly: null,
      accountId: null,
      pairings: [],
    },
  };
  const days = buildComingDays(planItems, [...base, monthly], today);
  assert.deepEqual(
    days.filter((day) => day.on < from).map((day) => day.on),
    [today, today + 7 * DAY_MS, today + 14 * DAY_MS],
    'days before the change keep the weekly schedule',
  );
  const after = days.filter((day) => day.on >= from);
  assert.ok(
    after.length > 0 && after.length <= 14,
    'days from the change are monthly',
  );
  assert.ok(
    after.every(
      (day) =>
        new Date(day.on).getUTCDate() === new Date(from).getUTCDate() ||
        day.on === from,
    ),
    'monthly on the new day',
  );

  // A day that was already described keeps what it had.
  assert.equal(
    describeDay([...base, monthly], {
      payLineId: 'pay',
      sourceId: 'src',
      expectedOn: today + 7 * DAY_MS,
    })?.amount.lowCents,
    100_000,
  );
  assert.equal(
    describeChange(
      payload(10_000) as ItemPayload,
      payload(15_000) as ItemPayload,
      () => 'a card',
    ),
    'Funding $100.00 every income day → $150.00 every income day',
  );
  const legacyLine = {
    name: 'Paycheck',
    schedule: weekly,
    amount: exactRange(100_000),
    ending: never,
  } as unknown as ItemPayload;
  assert.equal(
    describeChange(
      legacyLine,
      {
        ...legacyLine,
        amount: exactRange(120_000),
        pairings: [],
        stanceOverride: null,
      } as ItemPayload,
      () => 'a card',
    ),
    'Amount $1,000.00 → $1,200.00',
    'a pay line written before pairings and ranges existed can be changed',
  );
  assert.equal(
    isSamePayload(
      payload(10_000) as ItemPayload,
      payload(10_000) as ItemPayload,
    ),
    true,
  );
  const spanContext = (presetDayKey: string | null = null) => ({
    today,
    days: buildComingDays(planItems, base, today),
    presetDayKey,
  });
  assert.equal(
    getChangeSpan(
      { ...INITIAL_FROM_WHEN, choice: 'date', date: '2026-10-23' },
      spanContext(),
    ).span,
    null,
    'a date that is not after today is refused',
  );
  assert.deepEqual(
    getChangeSpan(
      { ...INITIAL_FROM_WHEN, choice: 'date', date: '2026-10-24' },
      spanContext(),
    ).span,
    { kind: 'version', effectiveFrom: today + DAY_MS, effectiveUntil: null },
  );
  assert.deepEqual(getChangeSpan(INITIAL_FROM_WHEN, spanContext()).span, {
    kind: 'version',
    effectiveFrom: today,
    effectiveUntil: null,
  });

  // 50 envelopes: the preview of one change over every coming day stays quick.
  const many = Array.from({ length: 50 }, (_, index) => index);
  const manyItems = [
    ...planItems.filter((entry) => entry.kind !== 'envelope'),
    ...many.map((index) =>
      item(`e${index}`, index + 2, { kind: 'envelope' as const }),
    ),
  ];
  const manyVersions: OpenVersion[] = [
    ...base.filter((entry) => entry.kind !== 'envelope'),
    ...many.map((index): OpenVersion => ({
      id: `ve${index}`,
      itemId: `e${index}`,
      kind: 'envelope',
      createdAt: index + 2,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: { ...payload(1_000 + index), name: `Envelope ${index}` },
    })),
  ];
  const startedAt = performance.now();
  const manyPreview = previewChange(
    { ...inputs, items: manyItems, versions: manyVersions },
    {
      kind: 'version',
      version: { ...virtual, itemId: 'e7', payload: payload(5_000) },
    },
  );
  const elapsed = performance.now() - startedAt;
  assert.ok(manyPreview.length > 0);
  assert.ok(
    elapsed < 1_500,
    `50-envelope preview took ${elapsed.toFixed(0)} ms`,
  );
  console.log(
    `runway engine: 50-envelope change preview over ${manyPreview.length} days ${elapsed.toFixed(0)} ms`,
  );
}

// Change for a stretch, for one income day, or end it (Issue 19).
{
  const today = utc(2026, 10, 23);
  const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
  const weekly: Schedule = { kind: 'weekly', anchor: today, monthDays: [] };
  const planItems: PlanItemDoc[] = [
    item('pay', 1, { kind: 'payLine', parentId: 'src' }),
    item('src', 1),
    item('vac', 2, { kind: 'envelope' }),
    item('fun', 3, { kind: 'goal' }),
  ];
  const envelope = (cents: number) => ({
    name: 'Vacation fund',
    emoji: null,
    priority: 'must' as const,
    orderIndex: 1,
    funding: {
      amount: { kind: 'exact' as const, cents },
      cadence: { kind: 'everyIncomeDay' as const },
    },
    groupId: null,
    maxCents: null,
    spillTo: [],
    refillBelow: null,
  });
  const goalPayload = (state?: 'active' | 'paused') =>
    ({
      name: 'Laptop',
      emoji: null,
      priority: 'should' as const,
      orderIndex: 1,
      targetCents: 100_000,
      targetDate: null,
      funding: {
        amount: { kind: 'exact' as const, cents: 5_000 },
        cadence: { kind: 'everyIncomeDay' as const },
      },
      ...(state ? { state } : {}),
    }) as never;
  const make = (
    id: string,
    itemId: string,
    kind: 'envelope' | 'goal',
    createdAt: number,
    payload: unknown,
    over: { effectiveFrom?: number; effectiveUntil?: number | null } = {},
  ): OpenVersion =>
    ({
      id,
      itemId,
      kind,
      createdAt,
      effectiveFrom: over.effectiveFrom ?? today,
      effectiveUntil: over.effectiveUntil ?? null,
      changeId: 'c',
      payload,
    }) as OpenVersion;
  const base: OpenVersion[] = [
    {
      id: 'vsrc',
      itemId: 'src',
      kind: 'source',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: { name: 'Acme', pairings: [] },
    },
    {
      id: 'vpay',
      itemId: 'pay',
      kind: 'payLine',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: {
        name: 'Paycheck',
        schedule: weekly,
        amount: exact(100_000),
        ending: NEVER,
        stanceOverride: null,
        isKeptFree: null,
        hourly: null,
        accountId: null,
        pairings: [],
      },
    },
    make('vvac', 'vac', 'envelope', 2, envelope(30_000)),
  ];
  const coming = buildComingDays(planItems, base, today);
  const dayKeys = coming.map((day) => day.dayKey);
  const draftFor = (
    items: PlanItemDoc[],
    versions: OpenVersion[],
    dayKey: string,
    openDays: never[] = [],
    settledKey = '',
  ) =>
    computeDraftView(
      items,
      versions,
      'conservative',
      openDays,
      dayKey,
      today,
      {},
      new Set(),
      settledKey,
      {},
    );
  const lineOf = (view: ReturnType<typeof draftFor>, itemId: string) =>
    view?.draft.lines.find((line) => line.itemId === itemId) ?? null;

  // A stretch of N income days: the earlier amount returns after it with nothing written, and says so once.
  const end = getStretchEnd(coming, today, 3);
  assert.equal(
    end,
    coming[2].on + DAY_MS,
    'three income days end after the third',
  );
  assert.equal(
    getStretchEnd(coming, today, 0),
    null,
    'a count below one is no stretch',
  );
  assert.equal(
    getStretchEnd(coming.slice(0, 2), today, 3),
    null,
    'a count past the days planned is refused',
  );
  const stretch = make('vstretch', 'vac', 'envelope', 10, envelope(10_000), {
    effectiveUntil: end,
  });
  const stretched = [...base, stretch];
  const cents = (index: number) =>
    lineOf(draftFor(planItems, stretched, dayKeys[index]), 'vac')?.cents;
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(cents),
    [10_000, 10_000, 10_000, 30_000, 30_000],
    'the stretch covers its days and the earlier amount returns on the next',
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4].map(
      (index) =>
        lineOf(draftFor(planItems, stretched, dayKeys[index]), 'vac')?.reason
          .code,
    ),
    ['funded', 'funded', 'funded', 'returns', 'funded'],
    'the first day back at the earlier amount says it returns, once',
  );
  assert.equal(
    describeLineReason(
      lineOf(draftFor(planItems, stretched, dayKeys[3]), 'vac')!,
      {},
      'Vacation fund',
    ),
    'Vacation fund returns to $300.00 this time',
  );
  {
    const vacLine = lineOf(draftFor(planItems, base, dayKeys[1]), 'vac')!;
    const fromMain = {
      ...vacLine,
      paidBy: vacLine.paidBy.map((part) => ({ ...part, sourceId: 'main' })),
    };
    assert.ok(
      describeLineReason(fromMain, { main: 'Main job' }).includes(
        'comes out of Main job',
      ),
      'a line names the source that pays it',
    );
    const said = describeLineReason(
      fromMain,
      { main: 'Main job' },
      'Vacation fund',
      'main',
    );
    assert.ok(
      !said.includes('Main job') && !said.endsWith(','),
      "a line paid by the day's own source leaves it to the screen header",
    );
    assert.ok(
      describeLineReason(
        fromMain,
        { main: 'Main job' },
        'Vacation fund',
        'side',
      ).includes('comes out of Main job'),
      'a line paid by another source still names it',
    );
  }
  assert.equal(
    lineOf(draftFor(planItems, base, dayKeys[3]), 'vac')?.reason.code,
    'funded',
    'an item with no stretch never says it returns',
  );
  assert.deepEqual(
    [...findReturning(stretched, ['vac', 'fun'], coming[3].on, coming[2].on)],
    ['vac'],
  );
  assert.deepEqual(
    [...findReturning(stretched, ['vac'], coming[4].on, coming[3].on)],
    [],
    'it returns only on the first day after the stretch',
  );
  const later = make('vlater', 'vac', 'envelope', 11, envelope(20_000), {
    effectiveFrom: today,
  });
  assert.deepEqual(
    [
      ...findReturning(
        [...stretched, later],
        ['vac'],
        coming[3].on,
        coming[2].on,
      ),
    ],
    [],
    'a later permanent change that wins the whole time leaves nothing to return',
  );

  // Until a date: the last day is included.
  const until = getChangeSpan(
    {
      ...INITIAL_FROM_WHEN,
      choice: 'stretch',
      stretch: 'until',
      until: '2026-11-06',
    },
    { today, days: coming, presetDayKey: null },
  );
  assert.deepEqual(until.span, {
    kind: 'version',
    effectiveFrom: today,
    effectiveUntil: utc(2026, 11, 7),
  });
  assert.equal(
    getChangeSpan(
      {
        ...INITIAL_FROM_WHEN,
        choice: 'stretch',
        stretch: 'until',
        until: '2026-10-22',
      },
      { today, days: coming, presetDayKey: null },
    ).span,
    null,
    'a last day before today is refused',
  );
  assert.equal(
    getChangeSpan(
      {
        ...INITIAL_FROM_WHEN,
        choice: 'stretch',
        stretch: 'count',
        count: '999',
      },
      { today, days: coming, presetDayKey: null },
    ).span,
    null,
  );
  assert.deepEqual(
    getChangeSpan(
      { ...INITIAL_FROM_WHEN, choice: 'stretch', stretch: 'count', count: '3' },
      { today, days: coming, presetDayKey: null },
    ).span,
    { kind: 'version', effectiveFrom: today, effectiveUntil: end },
  );

  // The previewed stretch is the saved one.
  const stretchPreview = previewChange(
    {
      items: planItems,
      versions: base,
      openDays: [],
      stance: 'conservative',
      today,
      heldByItem: {},
      waitingIds: new Set<string>(),
      settledKey: '',
      billProgress: {},
    },
    {
      kind: 'version',
      version: {
        itemId: 'vac',
        kind: 'envelope',
        effectiveFrom: today,
        effectiveUntil: end,
        changeId: 'what-if',
        payload: envelope(10_000),
      },
    },
  );
  assert.deepEqual(
    stretchPreview.map((day) => day.dayKey),
    dayKeys.slice(0, 3),
    'a stretch of three days moves three days and none after',
  );
  assert.ok(
    stretchPreview.every(
      (day) =>
        day.effect.freeAfterCents - day.effect.freeBeforeCents === 20_000,
    ),
  );
  assert.deepEqual(
    stretchPreview.map((day) => day.effect.freeAfterCents),
    dayKeys
      .slice(0, 3)
      .map(
        (key) => draftFor(planItems, stretched, key)?.draft.freeToSpend.cents,
      ),
    'the previewed stretch equals the saved result',
  );

  // One income day only: a day's own payload, no version.
  const target = coming[1];
  const dayOverride = {
    id: target.dayKey,
    payLineId: 'pay',
    sourceId: 'src',
    expectedOn: target.on,
    arrivedOn: null,
    confirmedAt: null,
    status: 'draft' as const,
    doneLineIds: [],
    handDoneLineIds: null,
    handUndoneLineIds: null,
    override: {
      pairings: null,
      holdResolutions: {},
      payloads: { vac: envelope(5_000) },
      billCents: {},
    },
  };
  const withDay = [dayOverride] as never[];
  assert.deepEqual(
    dayKeys
      .slice(0, 4)
      .map(
        (key) => lineOf(draftFor(planItems, base, key, withDay), 'vac')?.cents,
      ),
    [30_000, 5_000, 30_000, 30_000],
    'one income day takes its own amount and its neighbours keep the plan',
  );
  assert.equal(
    lineOf(draftFor(planItems, base, dayKeys[2], withDay), 'vac')?.reason.code,
    'funded',
    'a day-only change does not say the next day returns',
  );
  const legacyDay = [
    { ...dayOverride, override: { pairings: null, holdResolutions: {} } },
  ] as never[];
  assert.equal(
    lineOf(draftFor(planItems, base, target.dayKey, legacyDay), 'vac')?.cents,
    30_000,
    'a day written before payloads existed follows the plan',
  );
  const dayPreview = previewChange(
    {
      items: planItems,
      versions: base,
      openDays: [],
      stance: 'conservative',
      today,
      heldByItem: {},
      waitingIds: new Set<string>(),
      settledKey: '',
      billProgress: {},
    },
    {
      kind: 'day',
      day: {
        dayKey: target.dayKey,
        payLineId: 'pay',
        sourceId: 'src',
        on: target.on,
      },
      itemId: 'vac',
      payload: envelope(5_000),
    },
  );
  assert.deepEqual(
    dayPreview.map((day) => day.dayKey),
    [target.dayKey],
    'a day-only change moves that day and no other',
  );
  assert.equal(
    dayPreview[0].effect.freeAfterCents,
    draftFor(planItems, base, target.dayKey, withDay)?.draft.freeToSpend.cents,
    'the previewed day equals the saved day',
  );
  assert.notEqual(
    hashOverride({
      pairings: null,
      holdResolutions: {},
      payloads: { vac: envelope(5_000) },
    }),
    hashOverride({ pairings: null, holdResolutions: {} }),
    'a day-only payload changes the day fingerprint',
  );
  assert.equal(
    hashOverride({ pairings: null, holdResolutions: {}, payloads: {} }),
    hashOverride({ pairings: null, holdResolutions: {} }),
    'an empty set of payloads is the legacy fingerprint',
  );

  // Confirmed days never move: a settled day is not in any preview.
  const settledPreview = previewChange(
    {
      items: planItems,
      versions: base,
      openDays: [],
      stance: 'conservative',
      today,
      heldByItem: {},
      waitingIds: new Set<string>(),
      settledKey: dayKeys[0],
      billProgress: {},
    },
    { kind: 'end', itemId: 'vac', endedAt: today - DAY_MS },
  );
  assert.ok(
    !settledPreview.some((day) => day.dayKey === dayKeys[0]),
    'a confirmed day is left out of what a change shows',
  );
  assert.ok(settledPreview.length > 0);

  // End at a date: the item counts through that day and is gone the next.
  const endedOn = coming[2].on;
  const endedItems = planItems.map((entry) =>
    entry.id === 'vac' ? { ...entry, endedAt: endedOn } : entry,
  );
  assert.deepEqual(
    [0, 2, 3].map(
      (index) =>
        lineOf(draftFor(endedItems, base, dayKeys[index]), 'vac')?.cents ??
        null,
    ),
    [30_000, 30_000, null],
    'an ended envelope funds through its last day and not after',
  );
  assert.equal(
    resolveVersion(base, 'vac', coming[5].on)?.id,
    'vvac',
    'its versions still resolve for any date',
  );
  const endPreview = previewChange(
    {
      items: planItems,
      versions: base,
      openDays: [],
      stance: 'conservative',
      today,
      heldByItem: {},
      waitingIds: new Set<string>(),
      settledKey: '',
      billProgress: {},
    },
    { kind: 'end', itemId: 'vac', endedAt: endedOn },
  );
  assert.ok(endPreview.every((day) => day.on > endedOn));
  assert.deepEqual(
    endPreview.slice(0, 3).map((day) => day.effect.freeAfterCents),
    dayKeys
      .slice(3, 6)
      .map((key) => draftFor(endedItems, base, key)?.draft.freeToSpend.cents),
    'the previewed ending equals the saved one',
  );
  const endedPayLine = planItems.map((entry) =>
    entry.id === 'pay' ? { ...entry, endedAt: coming[3].on } : entry,
  );
  assert.equal(
    buildComingDays(endedPayLine, base, today).at(-1)?.on,
    coming[3].on,
    'an ended pay line has no income days after its last',
  );

  // Archive: gone from today on, still resolved for the days before it.
  const archived = planItems.map((entry) =>
    entry.id === 'vac' ? { ...entry, archivedAt: today } : entry,
  );
  assert.equal(
    resolve(
      archived.filter((e) => e.id === 'vac'),
      base.filter((v) => v.itemId === 'vac'),
      today,
    ).length,
    0,
    'an archived envelope is off the lists from today',
  );
  assert.equal(
    resolve(
      archived
        .filter((e) => e.id === 'vac')
        .map((e) => ({ ...e, archivedAt: today + 2 * DAY_MS })),
      base.filter((v) => v.itemId === 'vac'),
      today + DAY_MS,
    ).length,
    1,
    'an archived envelope still resolves for earlier days',
  );
  assert.equal(
    lineOf(draftFor(archived, base, dayKeys[0]), 'vac'),
    null,
    'the coming drafts no longer fund it',
  );
  const record = {
    id: 'r1',
    dayId: 'pay_20261016',
    createdAt: 1,
    kind: 'confirmed' as const,
    payload: {
      fingerprint: 'f',
      stance: 'conservative' as const,
      arrivedCents: 100_000,
      expectedCents: 100_000,
      freeToSpendCents: 70_000,
      differences: [],
      lines: [
        {
          lineId: 'pay_20261016:vac',
          itemId: 'vac',
          name: 'Vacation fund',
          emoji: null,
          tier: 'must' as const,
          demandCents: 30_000,
          cents: 30_000,
          shortBy: 0,
          paidBy: [],
          costId: null,
          costName: null,
          repaysFree: false,
        },
      ],
    },
  };
  assert.deepEqual(
    sumConfirmedByItem([record]),
    { vac: 30_000 },
    'what a confirmed day gave an archived item still counts',
  );
  const archivePreview = previewChange(
    {
      items: planItems,
      versions: base,
      openDays: [],
      stance: 'conservative',
      today,
      heldByItem: {},
      waitingIds: new Set<string>(),
      settledKey: '',
      billProgress: {},
    },
    { kind: 'archive', itemId: 'vac', archivedAt: today },
  );
  assert.deepEqual(
    archivePreview.map((day) => day.effect.freeAfterCents),
    archivePreview.map((day) => day.effect.freeBeforeCents + 30_000),
    'archiving shows each coming day giving its money back to Free to Spend',
  );

  // Pause and resume a goal: a paused goal demands nothing, a legacy one is active.
  const goalBase = [...base, make('vfun', 'fun', 'goal', 3, goalPayload())];
  assert.equal(
    lineOf(draftFor(planItems, goalBase, dayKeys[0]), 'fun')?.cents,
    5_000,
    'a goal written before states existed is active',
  );
  const paused = [
    ...goalBase,
    make('vpause', 'fun', 'goal', 20, goalPayload('paused')),
  ];
  assert.equal(
    lineOf(draftFor(planItems, paused, dayKeys[0]), 'fun'),
    null,
    'a paused goal gets nothing',
  );
  const resumed = [
    ...paused,
    make('vresume', 'fun', 'goal', 21, goalPayload('active'), {
      effectiveFrom: coming[2].on,
    }),
  ];
  assert.deepEqual(
    [1, 2].map(
      (index) =>
        lineOf(draftFor(planItems, resumed, dayKeys[index]), 'fun')?.cents ??
        null,
    ),
    [null, 5_000],
    'resuming gives it money again from its date',
  );
  const pausePreview = previewChange(
    {
      items: planItems,
      versions: goalBase,
      openDays: [],
      stance: 'conservative',
      today,
      heldByItem: {},
      waitingIds: new Set<string>(),
      settledKey: '',
      billProgress: {},
    },
    {
      kind: 'version',
      version: {
        itemId: 'fun',
        kind: 'goal',
        effectiveFrom: today,
        effectiveUntil: null,
        changeId: 'what-if',
        payload: goalPayload('paused'),
      },
    },
  );
  assert.ok(
    pausePreview.every(
      (day) => day.effect.freeAfterCents - day.effect.freeBeforeCents === 5_000,
    ) && pausePreview.length > 0,
    'pausing shows $50 returning to Free to Spend on each day',
  );

  // A pay line's ending, reached.
  const threeTimes = { onDate: null, afterCount: 3 };
  const isNever = () => false;
  assert.equal(
    findReachedEnding(weekly, threeTimes, today + 14 * DAY_MS, isNever),
    null,
    'the last income day is today and not confirmed yet',
  );
  assert.equal(
    findReachedEnding(weekly, threeTimes, today + 14 * DAY_MS, () => true),
    today + 14 * DAY_MS,
    'confirming the last income day reaches the ending',
  );
  assert.equal(
    findReachedEnding(weekly, threeTimes, today + 15 * DAY_MS, isNever),
    today + 14 * DAY_MS,
    'the first load after the last income day reaches it',
  );
  assert.equal(
    findReachedEnding(weekly, threeTimes, today + 7 * DAY_MS, () => true),
    null,
    'income days still to come mean it has not ended',
  );
  assert.equal(
    findReachedEnding(weekly, NEVER, today + 900 * DAY_MS, isNever),
    null,
  );
  assert.equal(
    findReachedEnding(
      weekly,
      { onDate: today + 10 * DAY_MS, afterCount: null },
      today + 11 * DAY_MS,
      isNever,
    ),
    today + 7 * DAY_MS,
    'an end date ends it on its last income day before the date',
  );
  assert.equal(
    findReachedEnding(
      { ...weekly, kind: 'once' },
      NEVER,
      today + DAY_MS,
      isNever,
    ),
    today,
    'a one-time pay line ends after its day',
  );
  // A bill ended before its next due date plans nothing for that date.
  const rentItems: PlanItemDoc[] = [
    ...planItems,
    item('rent', 4, { kind: 'bill' }),
  ];
  const rent = {
    id: 'vrent',
    itemId: 'rent',
    kind: 'bill',
    createdAt: 4,
    effectiveFrom: today,
    effectiveUntil: null,
    changeId: 'c',
    payload: {
      name: 'Rent',
      emoji: null,
      priority: 'must',
      orderIndex: 1,
      amount: exact(50_000),
      timing: {
        kind: 'date',
        schedule: {
          kind: 'monthly',
          anchor: today + 14 * DAY_MS,
          monthDays: [6],
        },
      },
      ending: NEVER,
      fundedBy: { kind: 'suggested' },
      stanceOverride: null,
    },
  } as unknown as OpenVersion;
  const rentLine = (items: PlanItemDoc[]) =>
    lineOf(draftFor(items, [...base, rent], dayKeys[0]), 'rent')?.cents ?? null;
  assert.ok((rentLine(rentItems) ?? 0) > 0, 'a live bill is funded');
  assert.equal(
    rentLine(
      rentItems.map((entry) =>
        entry.id === 'rent' ? { ...entry, endedAt: today } : entry,
      ),
    ),
    null,
    'a bill ended before its next due date is not funded for it',
  );
  assert.deepEqual(capEnding(NEVER, null), NEVER);
  assert.deepEqual(
    capEnding({ onDate: today + DAY_MS, afterCount: 2 }, today),
    {
      onDate: today,
      afterCount: 2,
    },
  );

  // The sweep leaves a pay line alone while a later version is scheduled.
  const sweepItems: PlanItemDoc[] = [item('p2', 1, { kind: 'payLine' })];
  const sweepVersion = (
    id: string,
    effectiveFrom: number,
    afterCount: number | null,
  ) =>
    ({
      id,
      itemId: 'p2',
      kind: 'payLine',
      createdAt: 1,
      effectiveFrom,
      effectiveUntil: null,
      changeId: 'c',
      payload: {
        name: 'Gig',
        schedule: {
          kind: 'weekly',
          anchor: today - 21 * DAY_MS,
          monthDays: [],
        },
        amount: exact(10_000),
        ending: { onDate: null, afterCount },
        stanceOverride: null,
        pairings: [],
      },
    }) as unknown as OpenVersion;
  const sweepKey = (versions: OpenVersion[]) =>
    listReachedEndings(sweepItems, versions, [], today).length;
  assert.notEqual(
    sweepKey([sweepVersion('s1', today - 30 * DAY_MS, 2)]),
    0,
    'a reached ending is swept',
  );
  assert.equal(
    sweepKey([
      sweepVersion('s1', today - 30 * DAY_MS, 2),
      sweepVersion('s2', today + 30 * DAY_MS, null),
    ]),
    0,
    'a scheduled later version means it has not ended',
  );

  // A stretch or an ending reaches no further than ten years ahead.
  assert.equal(
    getChangeSpan(
      {
        ...INITIAL_FROM_WHEN,
        choice: 'stretch',
        stretch: 'until',
        until: '2060-01-01',
      },
      { today, days: coming, presetDayKey: null },
    ).span,
    null,
    'a last day past the ten years the rules allow is refused',
  );
}

// Horizon cost lines on the effects card and the short note (Issue 82).
{
  const today = utc(2026, 10, 23);
  const exactRange = (cents: number) => ({ lowCents: cents, highCents: cents });
  const never = { onDate: null, afterCount: null };
  const weekly: Schedule = { kind: 'weekly', anchor: today, monthDays: [] };
  const dueOn = today + 24 * DAY_MS;
  const planItems: PlanItemDoc[] = [
    item('pay', 1, { kind: 'payLine', parentId: 'src' }),
    item('src', 1),
  ];
  const base: OpenVersion[] = [
    {
      id: 'vsrc',
      itemId: 'src',
      kind: 'source',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: { name: 'Acme', pairings: [] },
    },
    {
      id: 'vpay',
      itemId: 'pay',
      kind: 'payLine',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: {
        name: 'Paycheck',
        schedule: weekly,
        amount: exactRange(10_000),
        ending: never,
        stanceOverride: null,
        isKeptFree: null,
        hourly: null,
        accountId: null,
        pairings: [],
      },
    },
  ];
  const inputs = {
    items: planItems,
    versions: base,
    openDays: [],
    stance: 'conservative' as const,
    today,
    heldByItem: {},
    waitingIds: new Set<string>(),
    settledKey: '',
    billProgress: {},
  };
  const surgery = (
    priority: 'must' | 'should',
    extraCosts: {
      id: string;
      name: string;
      cents: number;
      dueOn: number;
    }[] = [],
  ) => ({
    kind: 'addItem' as const,
    item: item('surgery', 2, { kind: 'horizon' }),
    version: {
      itemId: 'surgery',
      kind: 'horizon' as const,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'what-if',
      payload: {
        name: "Miso's surgery",
        emoji: null,
        happensOn: dueOn,
        happensUntil: null,
        priority,
        orderIndex: 1,
        rest: { kind: 'pays' as const },
        note: null,
        state: 'open' as const,
        stateOn: null,
        stateMoney: null,
        goalId: null,
        links: [],
        costs: [
          {
            id: 'surg',
            name: 'Surgery',
            amount: exactRange(60_000),
            schedule: { kind: 'once' as const, anchor: dueOn, monthDays: [] },
            ending: never,
            isOutside: false,
            pricedOn: null,
            endsAfter: null,
            becameBillId: null,
            becameBillOn: null,
            priority: null,
            note: null,
            hasNoDate: false,
          },
          ...extraCosts.map((extra) => ({
            id: extra.id,
            name: extra.name,
            amount: exactRange(extra.cents),
            schedule: {
              kind: 'once' as const,
              anchor: extra.dueOn,
              monthDays: [],
            },
            ending: never,
            isOutside: false,
            pricedOn: null,
            endsAfter: null,
            becameBillId: null,
            becameBillOn: null,
            priority: null,
            note: null,
            hasNoDate: false,
          })),
        ],
      },
    },
    heldCents: 0,
  });
  const should = previewItemShorts(inputs, surgery('should'), 'surgery');
  assert.ok(should.payCount >= 3, 'every pay before the cost has a share');
  assert.ok(should.shorts.length > 0, 'a pay too small for its share is short');
  assert.ok(
    should.roomCount <= should.payCount,
    'the pays with room are some of the pays asked',
  );
  assert.ok(
    should.askedCents - should.carriedCents >=
      should.shorts.reduce((sum, entry) => sum + entry.cents, 0),
    'what stays short is at least what the rows say they are short',
  );
  const lastPay = previewChange(inputs, surgery('should'))
    .map((day) => day.on)
    .filter((on) => on < dueOn)
    .pop();
  assert.ok(
    lastPay !== undefined &&
      should.shorts.every((entry) => entry.on !== lastPay),
    "the short on the last pay before the due date is the lookahead's, so the note leaves it out",
  );
  // A second cost due between two pays is flagged by the lookahead on the earlier pay: left out of the shorts, still counted in the totals.
  const vetDue = today + 10 * DAY_MS;
  const two = previewItemShorts(
    inputs,
    surgery('should', [
      { id: 'vet', name: 'Vet', cents: 200_000, dueOn: vetDue },
    ]),
    'surgery',
  );
  assert.equal(
    two.askedCents,
    should.askedCents + 200_000,
    'the flagged cost is still asked of the pays, so the note counts every cost',
  );
  assert.ok(
    two.askedCents - two.carriedCents >
      two.shorts.reduce((sum, entry) => sum + entry.cents, 0),
    'and the flagged short is in what stays short but not in the shorts the lookahead already warns about',
  );
  const must = previewItemShorts(inputs, surgery('must'), 'surgery');
  assert.deepEqual(
    must.shorts,
    [],
    "a Must's shortfall is warned about by the lookahead, so the note counts none",
  );

  const effect = previewChange(inputs, surgery('should'))[0]?.effect;
  assert.ok(effect, 'the new cost moves the first pay');
  assert.ok(
    effect.lines.every((line) => line.key === 'surgery:cost:surg'),
    'a cost line keys the card by its cost, not by its item',
  );
  assert.ok(
    effect.lines.every((line) => line.itemId === 'surgery'),
    'and still names its item',
  );
}

// Lookahead: how far the plan holds (Issue 21).
{
  const today = utc(2026, 10, 23);
  const horizon = addUtcMonths(today, 12);
  const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
  const never = { onDate: null, afterCount: null };
  const emptyDraft = (lines: LookaheadDraft['draft']['lines'] = []) =>
    ({
      days: [],
      moneyCents: 0,
      lines,
      heldCents: 0,
      freeToSpend: { cents: 0, bySource: [] },
    }) as LookaheadDraft['draft'];
  const day = (on: number, key = `pay:${on}`): ComingDay => ({
    dayKey: key,
    payLineId: 'pay',
    sourceId: 'src',
    on,
    sourceName: 'Acme',
    payLineName: 'Paycheck',
    amount: exact(100_000),
    stanceOverride: null,
  });
  const run = (
    days: ReturnType<typeof day>[],
    over: Partial<Parameters<typeof lookahead>[0]> = {},
  ) =>
    lookahead({
      today,
      horizon,
      days,
      bills: [],
      payments: {},
      draftOf: () => ({ draft: emptyDraft(), names: {} }),
      ...over,
    });

  // Horizon edges: with no problem the plan holds to the horizon, or to the last income day when income ends.
  const weekly = Array.from({ length: 53 }, (_, i) =>
    day(today + i * 7 * DAY_MS),
  );
  assert.equal(
    run(weekly.filter((entry) => entry.on <= horizon)).holdsThrough,
    horizon,
    'a plan with nothing wrong holds to the horizon',
  );
  const endsEarly = run(weekly.slice(0, 10));
  assert.equal(endsEarly.incomeEndsOn, today + 9 * 7 * DAY_MS);
  assert.equal(
    endsEarly.holdsThrough,
    today + 9 * 7 * DAY_MS,
    'income that ends stops the plan at its last day',
  );
  assert.equal(
    run(weekly.slice(0, 51)).incomeEndsOn,
    null,
    'a last income day near the horizon is not an ending',
  );
  assert.equal(run([]).problems.length, 0);
  assert.equal(run([]).hasBills, false);

  // Horizon in the lookahead: a `later` shortfall is listed, never a problem; outside costs raise nothing; a fronted payment warns only when Free to Spend falls below zero on its due date.
  {
    const once = (id: string, name: string, cents: number, anchor: number) => ({
      id,
      name,
      amount: exact(cents),
      schedule: { kind: 'once' as const, anchor, monthDays: [] },
      ending: never,
      isOutside: false,
      pricedOn: null,
      endsAfter: null,
      becameBillId: null,
      becameBillOn: null,
      priority: null,
      note: null,
      hasNoDate: false,
    });
    const dec19 = today + 57 * DAY_MS;
    const wedding = {
      id: 'wedding',
      name: "Sam's wedding",
      rest: { kind: 'later' as const },
      costs: [once('venue', 'Venue', 143_000, dec19)],
      heldCents: 120_000,
    };
    const weeks = weekly.slice(0, 10);
    const bare = run(weeks);
    const withShort = run(weeks, { horizonItems: [wedding] });
    assert.deepEqual(withShort.horizonShort, [
      {
        kind: 'later',
        itemId: 'wedding',
        name: "Sam's wedding",
        dueOn: dec19,
        shortCents: 23_000,
      },
    ]);
    assert.equal(withShort.holdsThrough, bare.holdsThrough);
    assert.deepEqual(withShort.problems, bare.problems);
    assert.deepEqual(bare.horizonShort, []);
    assert.deepEqual(
      run(weeks, {
        horizonItems: [{ ...wedding, heldCents: 143_000 }],
      }).horizonShort,
      [],
      'a covered payment raises nothing',
    );

    assert.deepEqual(
      run(weeks, {
        horizonItems: [
          { ...wedding, rest: { kind: 'outside' as const } },
          {
            ...wedding,
            id: 'w2',
            rest: { kind: 'pays' as const },
            heldCents: 143_000,
          },
          {
            ...wedding,
            id: 'w3',
            costs: [{ ...wedding.costs[0], isOutside: true }],
          },
        ],
      }).horizonShort,
      [],
      'outside items, outside costs and covered pays items add nothing',
    );

    const pick = weekly[5];
    const movers = {
      id: 'movers',
      name: 'Movers',
      rest: { kind: 'onePay' as const, dayKey: pick.dayKey },
      costs: [once('movers', 'Movers', 60_000, today + 20 * DAY_MS)],
      heldCents: 0,
    };
    const freeEach = (cents: number) => () => ({
      draft: {
        ...emptyDraft(),
        freeToSpend: { cents, bySource: [] },
      },
      names: {},
    });
    const fronted = (freeNow: number | null, over = {}, each = 10_000) =>
      run(weekly.slice(0, 10), {
        horizonItems: [movers],
        freeToSpendCents: freeNow,
        draftOf: freeEach(each),
        ...over,
      });
    assert.deepEqual(fronted(25_000).horizonShort, [
      {
        kind: 'fronted',
        itemId: 'movers',
        name: 'Movers',
        dueOn: today + 20 * DAY_MS,
        shortCents: 5_000,
        payOn: pick.on,
      },
    ]);
    assert.deepEqual(
      fronted(35_000).horizonShort,
      [],
      'three pays by the due date lift Free to Spend to the cost',
    );
    assert.deepEqual(
      fronted(30_000, {}, 10_000).horizonShort,
      [],
      'exactly zero left is not below zero',
    );
    assert.equal(fronted(-1, {}, 100_000).horizonShort.length, 0);
    assert.equal(fronted(null).horizonShort.length, 0);
    assert.equal(
      fronted(0, { freeToSpendCents: undefined }).horizonShort.length,
      0,
    );
    assert.equal(
      fronted(0, {
        horizonItems: [
          {
            ...movers,
            paid: [{ costId: 'movers', dueOn: today + 20 * DAY_MS }],
          },
        ],
      }).horizonShort.length,
      0,
      'a payment already marked paid asks nothing',
    );
    assert.equal(
      fronted(0, { horizonItems: [{ ...movers, heldCents: 60_000 }] })
        .horizonShort.length,
      0,
      'a payment its own money covers is not fronted',
    );
    assert.deepEqual(
      fronted(0, {
        horizonItems: [
          { ...movers, rest: { kind: 'onePay' as const, dayKey: 'gone' } },
        ],
      }).horizonShort.map((short) => short.kind),
      ['pays'],
      'a pick that is not coming fronts nothing, and its payment is still short',
    );
    assert.equal(
      fronted(0, {
        horizonItems: [
          { ...movers, costs: [{ ...movers.costs[0], isOutside: true }] },
        ],
      }).horizonShort.length,
      0,
      'an outside cost is never fronted',
    );
    const payShort = fronted(25_000, {
      draftOf: (onDay: ComingDay) => ({
        draft: {
          ...emptyDraft(
            onDay.dayKey === pick.dayKey
              ? ([
                  {
                    lineId: 'movers',
                    itemId: 'movers',
                    cents: 10_000,
                    shortBy: 50_000,
                    tier: 'should',
                    bill: null,
                    pairing: null,
                    costId: 'movers',
                    repaysFree: false,
                    cost: { costId: 'movers', dueOn: today + 20 * DAY_MS },
                  },
                ] as unknown as LookaheadDraft['draft']['lines'])
              : [],
          ),
          freeToSpend: { cents: 10_000, bySource: [] },
        },
        names: {},
      }),
    });
    assert.deepEqual(
      [
        payShort.horizonShort.map(({ kind, itemId, shortCents, dueOn }) => [
          kind,
          itemId,
          shortCents,
          dueOn,
        ]),
        payShort.problems.filter(
          (problem) => problem.kind === 'short' && problem.costId === 'movers',
        ).length,
        payShort.shortDays.map((day) => day.dayKey)[0],
      ],
      [[['pays', 'movers', 50_000, today + 20 * DAY_MS]], 1, pick.dayKey],
      'a cost its picked pay is already short on warns once',
    );
    assert.equal(
      fronted(0).holdsThrough,
      run(weekly.slice(0, 10)).holdsThrough,
      'a fronted warning never moves how far the plan holds',
    );
  }

  const payment = (dueOn: number, parts: number, fundedCents = 0) =>
    ({
      dueOn,
      payOn: dueOn,
      totalCents: 1_000,
      fundedCents,
      fundedDays: 0,
      ranged: null,
      paid: null,
      parts: Array.from({ length: parts }, () => ({
        day: day(today),
        cents: 1_000 / parts,
      })),
    }) as never;
  const billsOf = (...ids: string[]) =>
    ids.map((id) => ({ id, name: id, since: 0, isUndated: false }));

  // A bill with no income day before it is due warns, naming the bill and the date.
  const noIncome = run(weekly.slice(0, 3), {
    bills: billsOf('rent', 'car'),
    payments: {
      rent: [payment(today + 40 * DAY_MS, 0)],
      car: [payment(today + 5 * DAY_MS, 2)],
    },
  });
  assert.deepEqual(
    noIncome.problems.map((problem) => [problem.kind, problem.on]),
    [['noIncome', today + 40 * DAY_MS]],
  );
  assert.equal(
    noIncome.holdsThrough,
    today + 39 * DAY_MS,
    'the plan holds through the day before a bill with no income',
  );
  // A payment its pays do not carry in full is reported, with the reason.
  const shortPayment = (over: Record<string, unknown>, parts: number) =>
    ({ ...(payment(today + 40 * DAY_MS, parts) as object), ...over }) as never;
  const reasonOf = (
    payments: ReturnType<typeof shortPayment>[],
    isPick = false,
  ) =>
    run(weekly.slice(0, 3), {
      bills: [{ id: 'rent', name: 'rent', since: 0, isUndated: false, isPick }],
      payments: { rent: payments },
    }).problems.map((problem) =>
      problem.kind === 'noIncome'
        ? [problem.reason, problem.shortBy]
        : [problem.kind],
    );
  assert.deepEqual(
    reasonOf([shortPayment({ parts: [{ day: day(today), cents: 250 }] }, 1)]),
    [['short', 1_000]],
    'pays that carry less than the payment needs are reported as short, by what the walk funds',
  );
  assert.deepEqual(
    reasonOf([
      shortPayment(
        { parts: [{ day: day(today), cents: 250 }], fundedCents: 750 },
        1,
      ),
    ]),
    [],
    'what confirmed days already set aside counts',
  );
  assert.deepEqual(
    reasonOf([shortPayment({}, 0)], true),
    [['noPick', 1_000]],
    'a named pay that does not come before it is due says so',
  );
  assert.deepEqual(
    reasonOf([shortPayment({}, 0)]),
    [['noIncome', 1_000]],
    'no pay at all keeps its reason',
  );
  assert.equal(
    describeProblemShort({
      kind: 'noIncome',
      on: today + 40 * DAY_MS,
      billId: 'rent',
      name: 'Rent',
      reason: 'short',
      shortBy: 75_000,
    }).startsWith('The plan leaves Rent $750'),
    true,
    'a short payment is worded as the plan leaving the bill short',
  );
  assert.equal(
    run(weekly.slice(0, 3), {
      bills: billsOf('rent'),
      payments: { rent: [payment(today + 40 * DAY_MS, 0, 1_000)] },
    }).problems.length,
    0,
    'a payment set aside in full needs no income day',
  );
  assert.equal(
    run(weekly.slice(0, 3), {
      bills: billsOf('rent'),
      payments: { rent: [payment(horizon, 0)] },
    }).problems.length,
    1,
    'a payment due on the horizon is checked',
  );
  assert.equal(
    run(weekly.slice(0, 3), {
      bills: billsOf('rent'),
      payments: { rent: [payment(horizon + DAY_MS, 0)] },
    }).problems.length,
    0,
    'a payment past the horizon is not',
  );

  // A bill with no due date is listed for a person to date, and never stops the plan.
  const undatedLook = run(weekly.slice(0, 3), {
    bills: [
      ...billsOf('car'),
      { id: 'rent', name: 'Rent', since: 0, isUndated: true },
    ],
    payments: { car: [payment(today + 5 * DAY_MS, 2)] },
  });
  assert.deepEqual(undatedLook.undated, [{ billId: 'rent', name: 'Rent' }]);
  assert.equal(undatedLook.problems.length, 0, 'an undated bill is no problem');
  assert.equal(
    undatedLook.holdsThrough,
    run(weekly.slice(0, 3), { bills: billsOf('car'), payments: {} })
      .holdsThrough,
    'an undated bill does not shorten how far the plan holds',
  );

  // A bill due today or past due is a to-do, never a problem; one before the bill began, or paid, is nowhere.
  const overdue = run(weekly.slice(0, 3), {
    bills: billsOf('rent'),
    payments: {
      rent: [payment(today - 3 * DAY_MS, 0), payment(today + 9 * DAY_MS, 2)],
    },
  });
  assert.equal(overdue.problems.length, 0, 'an overdue bill is no problem');
  assert.deepEqual(overdue.due, [
    {
      billId: 'rent',
      name: 'rent',
      dueOn: today - 3 * DAY_MS,
      payOn: today - 3 * DAY_MS,
      isOverdue: true,
      laterDueOn: [],
    },
  ]);
  assert.notEqual(
    overdue.holdsThrough,
    null,
    'an overdue bill does not stop the plan',
  );
  const dueToday = run(weekly.slice(0, 3), {
    bills: billsOf('rent'),
    payments: { rent: [payment(today, 0)] },
  });
  assert.equal(
    dueToday.problems.length,
    0,
    'a bill due today has no income problem',
  );
  assert.deepEqual(dueToday.due, [
    {
      billId: 'rent',
      name: 'rent',
      dueOn: today,
      payOn: today,
      isOverdue: false,
      laterDueOn: [],
    },
  ]);
  assert.deepEqual(
    run(weekly.slice(0, 3), {
      bills: billsOf('rent'),
      payments: {
        rent: [
          payment(today - 14 * DAY_MS, 0),
          payment(today - 7 * DAY_MS, 0),
          payment(today, 0),
        ],
      },
    }).due,
    [
      {
        billId: 'rent',
        name: 'rent',
        dueOn: today - 14 * DAY_MS,
        payOn: today - 14 * DAY_MS,
        isOverdue: true,
        laterDueOn: [today - 7 * DAY_MS, today],
      },
    ],
    'a bill missed more than once shows its oldest payment and lists the later due dates',
  );
  assert.deepEqual(
    run(weekly.slice(0, 3), {
      bills: billsOf('rent', 'car', 'gym'),
      payments: {
        rent: [payment(today - 3 * DAY_MS, 0)],
        car: [payment(today - 3 * DAY_MS, 0)],
        gym: [payment(today - 9 * DAY_MS, 0)],
      },
    }).due.map((entry) => entry.name),
    ['gym', 'car', 'rent'],
    'bills due the same day are listed by name',
  );
  assert.equal(
    run(weekly.slice(0, 3), {
      bills: billsOf('rent'),
      payments: { rent: [payment(today + DAY_MS, 0)] },
    }).due.length,
    0,
    'a bill due tomorrow is not to pay yet',
  );
  assert.equal(
    run(weekly.slice(0, 3), {
      bills: billsOf('rent'),
      payments: { rent: [payment(today + DAY_MS, 0)] },
    }).problems.length,
    1,
    'a bill due tomorrow with no income still warns',
  );
  assert.equal(
    run(weekly.slice(0, 3), {
      bills: [{ id: 'rent', name: 'rent', since: today, isUndated: false }],
      payments: { rent: [payment(today - 3 * DAY_MS, 0)] },
    }).due.length,
    0,
    'a due date before the bill was tracked is not to pay',
  );
  const paidLook = run(weekly.slice(0, 3), {
    bills: billsOf('rent'),
    payments: {
      rent: [
        {
          ...(payment(today - 3 * DAY_MS, 0) as object),
          paid: { moveId: 'm' },
        } as never,
      ],
    },
  });
  assert.equal(paidLook.problems.length, 0, 'a bill marked paid is no problem');
  assert.equal(paidLook.due.length, 0, 'a bill marked paid is not to pay');

  // The walk carries what each day gave a bill into the next, and names the item that runs short.
  const seen: number[] = [];
  const line = (shortBy: number, tier: 'must' | 'want' = 'must') =>
    ({
      lineId: 'x',
      dayKey: 'x',
      itemId: 'rent',
      tier,
      bill: { dueOn: today + 3 * DAY_MS, totalCents: 1_000, ranged: null },
      cents: 400,
      shortBy,
    }) as never;
  const chained = run(
    [day(today), day(today + 7 * DAY_MS), day(today + 14 * DAY_MS)],
    {
      draftOf: (entry, carry) => {
        seen.push(
          (carry.funded.rent ?? []).reduce((sum, f) => sum + f.cents, 0),
        );
        return {
          draft: emptyDraft([line(entry.on === today + 14 * DAY_MS ? 250 : 0)]),
          names: { rent: { name: 'Rent' } },
        };
      },
    },
  );
  assert.deepEqual(
    seen,
    [0, 400, 800],
    'each day starts from what the days before set aside',
  );
  assert.equal(chained.problems.length, 1);
  assert.equal(chained.problems[0].kind, 'short');
  assert.equal(chained.problems[0].name, 'Rent');
  assert.equal(
    chained.holdsThrough,
    today + 7 * DAY_MS,
    'holds through the last income day before the first short one',
  );
  assert.equal(
    run([day(today)], {
      draftOf: () => ({ draft: emptyDraft([line(100, 'want')]), names: {} }),
    }).problems.length,
    1,
    'a bill due before the next income day that is not set aside in full is a gap, whatever its priority',
  );
  assert.equal(
    run([day(today), day(today + 2 * DAY_MS)], {
      draftOf: (entry) => ({
        draft: emptyDraft(
          entry.on === today
            ? [
                {
                  ...(line(100, 'want') as object),
                  bill: {
                    dueOn: today + 20 * DAY_MS,
                    totalCents: 1,
                    ranged: null,
                  },
                } as never,
              ]
            : [],
        ),
        names: {},
      }),
    }).problems.length,
    0,
    'a short Want bill due after the next income day is not yet a gap',
  );

  // Every short line on an income day is its own problem, soonest first, ties by priority, and the count agrees with the list.
  const shortLine = (
    itemId: string,
    tier: 'must' | 'should' | 'want',
    shortBy: number,
  ) =>
    ({
      lineId: itemId,
      dayKey: 'x',
      itemId,
      tier,
      bill: { dueOn: today + DAY_MS, totalCents: 1_000, ranged: null },
      cents: 0,
      shortBy,
    }) as never;
  const shortNames = {
    rent: { name: 'Rent' },
    groc: { name: 'Groceries' },
    gas: { name: 'Gas' },
  };
  const shortsOn = (lines: ReturnType<typeof shortLine>[]) =>
    run([day(today), day(today + 7 * DAY_MS)], {
      draftOf: (entry) => ({
        draft: emptyDraft(entry.on === today ? lines : []),
        names: shortNames,
      }),
    });
  const one = shortsOn([shortLine('groc', 'must', 4_000)]);
  assert.deepEqual(
    one.problems.map((problem) => problem.kind === 'short' && problem.name),
    ['Groceries'],
    'one short line is one problem',
  );
  const two = shortsOn([
    shortLine('groc', 'should', 4_000),
    shortLine('rent', 'must', 3_000),
  ]);
  assert.deepEqual(
    two.problems.map((problem) => problem.kind === 'short' && problem.name),
    ['Rent', 'Groceries'],
    'two short lines on one day are two problems, the higher priority first',
  );
  const three = shortsOn([
    shortLine('gas', 'must', 1_000),
    shortLine('groc', 'must', 4_000),
    shortLine('rent', 'should', 3_000),
  ]);
  assert.deepEqual(
    three.problems.map((problem) => problem.kind === 'short' && problem.name),
    ['Gas', 'Groceries', 'Rent'],
    'three short lines are three problems, ties by priority then name',
  );
  assert.equal(
    three.problems.length,
    3,
    'the summary count and the list are the same number',
  );
  assert.equal(
    three.holdsThrough,
    null,
    'a plan short on its first day holds through nothing',
  );
  assert.equal(
    Object.keys(three.shortByDay).length,
    1,
    'a day with three short lines has one first line',
  );

  // A change that starts in two months shows early, and leaves every earlier draft alone.
  const planItems: PlanItemDoc[] = [
    item('pay', 1, { kind: 'payLine', parentId: 'src' }),
    item('src', 1),
    item('groc', 2, { kind: 'envelope' }),
  ];
  const envelope = (
    id: string,
    itemId: string,
    from: number,
    cents: number,
    until: number | null = null,
  ) =>
    ({
      id,
      itemId,
      kind: 'envelope',
      createdAt: 1,
      effectiveFrom: from,
      effectiveUntil: until,
      changeId: 'c',
      payload: {
        name: itemId,
        emoji: null,
        priority: 'must',
        orderIndex: 1,
        funding: {
          amount: { kind: 'exact', cents },
          cadence: { kind: 'everyIncomeDay' },
        },
      },
    }) as unknown as OpenVersion;
  const baseVersions: OpenVersion[] = [
    {
      id: 'vsrc',
      itemId: 'src',
      kind: 'source',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: { name: 'Acme', pairings: [] },
    } as unknown as OpenVersion,
    {
      id: 'vpay',
      itemId: 'pay',
      kind: 'payLine',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: {
        name: 'Paycheck',
        accountId: null,
        schedule: { kind: 'weekly', anchor: today, monthDays: [] },
        amount: exact(100_000),
        ending: never,
        stanceOverride: null,
        pairings: [],
      },
    } as unknown as OpenVersion,
    envelope('vg', 'groc', today, 90_000),
  ];
  const lookaheadOf = (
    items: PlanItemDoc[],
    versions: OpenVersion[],
    billProgress: Record<string, never> = {},
  ) => {
    const comingDays = buildComingDays(items, versions, today);
    const bills = items
      .filter((entry) => entry.kind === 'bill')
      .map((entry) => ({
        item: entry,
        version: versions.find((v) => v.itemId === entry.id) as never,
      })) as never[];
    const payments = Object.fromEntries(
      bills.map(({ item: entry, version: v }: never) => {
        const payload = (v as { payload: never }).payload as {
          priority: 'must';
          orderIndex: number;
          amount: { lowCents: number; highCents: number };
          timing: { schedule: never };
          ending: typeof never;
          fundedBy: { kind: 'suggested' };
        };
        return [
          (entry as PlanItemDoc).id,
          planBillPayments(
            {
              itemId: (entry as PlanItemDoc).id,
              createdAt: 1,
              priority: payload.priority,
              orderIndex: payload.orderIndex,
              amount: payload.amount,
              schedule: payload.timing.schedule,
              ending: payload.ending,
              fundedBy: payload.fundedBy,
              progress: billProgress[(entry as PlanItemDoc).id],
            },
            comingDays,
            horizon,
            'conservative',
          ),
        ];
      }),
    );
    return computeLookahead(
      { items, versions, openDays: [] },
      {
        stance: 'conservative',
        today,
        heldByItem: {},
        waitingIds: new Set<string>(),
        settledKey: '',
        billProgress,
        startDate: null,
        recentFrom: today - 180 * DAY_MS,
        comingDays,
        bills: bills.map(({ item: entry, version: v }: never) => ({
          item: entry,
          version: v,
        })) as never,
        payments,
      },
    );
  };
  const steady = lookaheadOf(planItems, baseVersions);
  assert.equal(steady.problems.length, 0);
  assert.equal(
    steady.holdsThrough,
    horizon,
    'a steady plan holds to the horizon',
  );
  const raiseOn = today + 60 * DAY_MS;
  const raised = lookaheadOf(planItems, [
    envelope('vg', 'groc', today, 90_000, raiseOn - DAY_MS),
    envelope('vg2', 'groc', raiseOn, 120_000),
    ...baseVersions.filter((entry) => entry.kind !== 'envelope'),
  ]);
  assert.equal(
    raised.problems.length > 0,
    true,
    'a change in two months shows now',
  );
  assert.equal(raised.problems[0].kind, 'short');
  assert.equal(
    raised.problems[0].on >= raiseOn,
    true,
    'and starts on or after its date',
  );
  assert.equal(
    raised.holdsThrough !== null && raised.holdsThrough < raiseOn,
    true,
    'the plan holds through the income day before it',
  );
  assert.equal(
    Object.keys(raised.shortByDay).every((key) =>
      raised.problems.some(
        (problem) =>
          problem.on >= raiseOn &&
          'dayKey' in problem &&
          problem.dayKey === key,
      ),
    ),
    true,
  );
  const draftOnDay = (versions: OpenVersion[], dayKey: string) =>
    computeDraftView(
      planItems,
      versions,
      'conservative',
      [],
      dayKey,
      today,
      {},
      new Set(),
      '',
      {},
    )?.draft;
  const allDays = buildComingDays(planItems, baseVersions, today);
  const before = allDays.filter((entry) => entry.on < raiseOn).at(-1);
  assert.deepEqual(
    draftOnDay(
      [
        envelope('vg', 'groc', today, 90_000, raiseOn - DAY_MS),
        envelope('vg2', 'groc', raiseOn, 120_000),
        ...baseVersions.filter((entry) => entry.kind !== 'envelope'),
      ],
      before?.dayKey ?? '',
    ),
    draftOnDay(baseVersions, before?.dayKey ?? ''),
    'a draft before the change date is the same with or without it',
  );

  // A bill due the 5th with income on the 1st and 8th: the 1st funds it, so there is no warning; with only the 8th there is.
  const rentVersion = (anchor: number) =>
    ({
      id: 'vrent',
      itemId: 'rent',
      kind: 'bill',
      createdAt: 4,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: {
        name: 'Rent',
        emoji: null,
        priority: 'must',
        orderIndex: 1,
        amount: exact(50_000),
        timing: {
          kind: 'date',
          schedule: { kind: 'once', anchor, monthDays: [] },
        },
        ending: { onDate: null, afterCount: 1 },
        fundedBy: { kind: 'suggested' },
        stanceOverride: null,
      },
    }) as unknown as OpenVersion;
  const twiceMonthly = (monthDays: number[]) =>
    ({
      ...(baseVersions[1] as object),
      payload: {
        ...(baseVersions[1] as unknown as { payload: object }).payload,
        schedule: { kind: 'twiceMonthly', anchor: today, monthDays },
      },
    }) as unknown as OpenVersion;
  const rentItems = [...planItems, item('rent', 4, { kind: 'bill' })];
  const nov5 = utc(2026, 11, 5);
  const withFirst = lookaheadOf(rentItems, [
    baseVersions[0],
    twiceMonthly([1, 8]),
    baseVersions[2],
    rentVersion(nov5),
  ]);
  assert.equal(
    withFirst.problems.some((problem) => problem.kind === 'noIncome'),
    false,
    'the 1st can fund a bill due the 5th',
  );
  const onlyEighth = lookaheadOf(rentItems, [
    baseVersions[0],
    twiceMonthly([8]),
    baseVersions[2],
    rentVersion(utc(2026, 11, 5)),
  ]);
  assert.equal(
    onlyEighth.problems.some(
      (problem) => problem.kind === 'noIncome' && problem.on === nov5,
    ),
    true,
    'with income only on the 8th, nothing before the 5th can fund it',
  );

  // The stance cushion adds the difference between the planned figure and the middle of each range.
  const rangeDay = (on: number, low: number, high: number, sourceId: string) =>
    ({
      ...(day(on) as object),
      sourceId,
      amount: { lowCents: low, highCents: high },
    }) as never;
  const cushion = getStanceCushion(
    'conservative',
    today,
    [
      rangeDay(today + 3 * DAY_MS, 100_000, 120_000, 's1'),
      rangeDay(today + 5 * DAY_MS, 50_000, 60_000, 's2'),
      rangeDay(today + 90 * DAY_MS, 50_000, 60_000, 's3'),
    ],
    {
      b1: [
        {
          dueOn: today + 4 * DAY_MS,
          payOn: today + 4 * DAY_MS,
          totalCents: 20_000,
          ranged: {
            range: { lowCents: 10_000, highCents: 20_000 },
            stance: 'conservative',
            isOwnStance: false,
          },
          paid: null,
        },
      ] as never,
    },
  );
  assert.deepEqual(cushion, {
    cents: 10_000 + 5_000 + 5_000,
    sourceCount: 2,
    billCount: 1,
  });
  assert.equal(
    getStanceCushion('middle', today, [rangeDay(today, 1, 3, 's')], {}),
    null,
    'a middle stance holds nothing back',
  );

  // 50 envelopes and 10 bills over a year of weekly income.
  const manyItems: PlanItemDoc[] = [
    ...planItems.filter((entry) => entry.kind !== 'envelope'),
    ...Array.from({ length: 50 }, (_, i) =>
      item(`e${i}`, i + 2, { kind: 'envelope' }),
    ),
  ];
  const manyVersions: OpenVersion[] = [
    ...baseVersions.filter((entry) => entry.kind !== 'envelope'),
    ...Array.from({ length: 50 }, (_, i) =>
      envelope(`ve${i}`, `e${i}`, today, 1_000 + i),
    ),
  ];
  const timings = Array.from({ length: 5 }, () => {
    const started = performance.now();
    lookaheadOf(manyItems, manyVersions);
    return performance.now() - started;
  }).sort((a, b) => a - b);
  assert.ok(timings[2] < 1_500, `50-envelope lookahead median ${timings[2]}ms`);
  console.log(
    `runway engine: 50-envelope lookahead over ${buildComingDays(manyItems, manyVersions, today).length} days median ${timings[2].toFixed(0)} ms, worst ${timings[4].toFixed(0)} ms`,
  );

  const calendarVersions: OpenVersion[] = [
    ...baseVersions.filter((entry) => entry.kind !== 'envelope'),
    ...Array.from(
      { length: 50 },
      (_, i): OpenVersion =>
        ({
          id: `vc${i}`,
          itemId: `e${i}`,
          kind: 'envelope',
          createdAt: i + 2,
          effectiveFrom: today,
          effectiveUntil: null,
          changeId: 'c',
          payload: {
            name: `Envelope ${i}`,
            emoji: null,
            priority: 'must',
            orderIndex: i,
            funding: {
              amount: { kind: 'exact', cents: 20_000 + i },
              cadence: {
                kind: 'calendar',
                period: i < 25 ? 'monthly' : 'weekly',
                startsOn: today - 3 * DAY_MS,
              },
            },
          },
        }) as unknown as OpenVersion,
    ),
  ];
  const calendarTimings = Array.from({ length: 5 }, () => {
    const started = performance.now();
    lookaheadOf(manyItems, calendarVersions);
    return performance.now() - started;
  }).sort((a, b) => a - b);
  assert.ok(
    calendarTimings[2] < Math.max(5000, timings[2] * 4),
    `25 monthly and 25 weekly calendar envelopes: lookahead median ${calendarTimings[2]}ms against ${timings[2]}ms for every-income-day rules`,
  );
  console.log(
    `runway engine: 25 monthly and 25 weekly calendar envelopes, lookahead over ${buildComingDays(manyItems, calendarVersions, today).length} days median ${calendarTimings[2].toFixed(0)} ms, worst ${calendarTimings[4].toFixed(0)} ms (every-income-day rules ${timings[2].toFixed(0)} ms)`,
  );

  const fiveYearsAgo = today - 1_826 * DAY_MS;
  const longBills = Array.from({ length: 60 }, (_, i) =>
    item(`lb${i}`, fiveYearsAgo + i, { kind: 'bill' }),
  );
  const longBillVersions = longBills.map(
    (entry, i) =>
      ({
        id: `v${entry.id}`,
        itemId: entry.id,
        kind: 'bill',
        createdAt: fiveYearsAgo + i,
        effectiveFrom: fiveYearsAgo,
        effectiveUntil: null,
        changeId: 'c',
        payload: {
          name: `Bill ${i}`,
          emoji: null,
          priority: 'must',
          orderIndex: i,
          amount: exact(1_500 + i * 700),
          timing: {
            kind: 'date',
            schedule: {
              kind: 'monthly',
              anchor: utc(2021, 10, 1 + (i % 28)),
              monthDays: [1 + (i % 28)],
            },
          },
          ending: never,
          fundedBy: { kind: 'suggested' },
          stanceOverride: null,
        },
      }) as unknown as OpenVersion,
  );
  const longItems = [...manyItems, ...longBills];
  const longVersions = [...manyVersions, ...longBillVersions];
  const longTimings = Array.from({ length: 3 }, () => {
    const started = performance.now();
    lookaheadOf(longItems, longVersions);
    return performance.now() - started;
  }).sort((a, b) => a - b);
  assert.ok(
    longTimings[1] < 250,
    `50 envelopes and 60 bills of five years: lookahead median ${longTimings[1]}ms`,
  );
  console.log(
    `runway engine: 50 envelopes and 60 five-year bills, lookahead over ${buildComingDays(longItems, longVersions, today).length} days median ${longTimings[1].toFixed(0)} ms, worst ${longTimings[2].toFixed(0)} ms`,
  );

  const longDays = buildComingDays(longItems, longVersions, today);
  const referencePayments = (
    bill: Parameters<typeof planBillPayments>[0],
    days: typeof longDays,
  ) => {
    const dues = occurrences(
      bill.schedule,
      bill.ending,
      bill.schedule.anchor ?? 0,
      horizon,
    );
    return dues.map((dueOn, index) => {
      const previous = index === 0 ? -Infinity : dues[index - 1];
      const window = days.filter(
        (entry) => entry.on > previous && entry.on <= dueOn,
      );
      const total = bill.amount.highCents;
      const share = window.length === 0 ? 0 : Math.ceil(total / window.length);
      return { dueOn, window: window.map((entry) => entry.dayKey), share };
    });
  };
  const sample = longBillVersions.slice(0, 12).map((entry) => {
    const payload = (entry as unknown as { payload: never }).payload as {
      priority: 'must';
      orderIndex: number;
      amount: { lowCents: number; highCents: number };
      timing: { schedule: never };
    };
    return {
      itemId: entry.itemId,
      createdAt: 1,
      priority: payload.priority,
      orderIndex: payload.orderIndex,
      amount: payload.amount,
      schedule: payload.timing.schedule,
      ending: never,
      fundedBy: { kind: 'suggested' as const },
    };
  });
  sample.forEach((bill) => {
    const planned = planBillPayments(bill, longDays, horizon).map(
      (payment) => ({
        dueOn: payment.dueOn,
        window: payment.parts.map((part) => part.day.dayKey),
        share: payment.parts[0]?.cents ?? 0,
      }),
    );
    const expected = referencePayments(bill, longDays);
    assert.deepEqual(
      planned.map(({ dueOn, window }) => ({ dueOn, window })),
      expected.map(({ dueOn, window }) => ({ dueOn, window })),
      'each payment is funded by the income days after the previous one through its due date, however far back the bill began',
    );
    assert.deepEqual(
      planned.map((entry) => entry.share),
      expected.map((entry) => entry.share),
      'and the first day of a window takes its ceiling share',
    );
  });
  sample.forEach((bill) => {
    const funded = (payments: ReturnType<typeof planBillPayments>) =>
      payments.filter((payment) => payment.parts.length > 0);
    assert.deepEqual(
      funded(
        planBillPayments(bill, longDays, horizon, 'conservative', {
          firstDayOn: longDays[0].on,
        }),
      ),
      funded(planBillPayments(bill, longDays, horizon)),
      'starting at the first income day leaves every funded payment as it was',
    );
  });
  const shuffled = [...longDays].reverse();
  assert.deepEqual(
    planBillPayments(sample[0], shuffled, horizon).map(
      (payment) => payment.parts.length,
    ),
    planBillPayments(sample[0], longDays, horizon).map(
      (payment) => payment.parts.length,
    ),
    'days given in another order fund the same windows',
  );
}

{
  // Tracking: moving up and down repeatedly leaves one period per stretch and never overlaps.
  const day = (n: number) => Date.UTC(2026, 0, 1) + n * 86_400_000;
  assert.equal(getLevel([]), 'plan', 'a plan with no periods is at Plan');
  const up = startTrackingPeriod([], day(0));
  assert.ok('periods' in up);
  assert.equal(getLevel(up.periods), 'track');
  assert.ok(
    'error' in startTrackingPeriod(up.periods, day(1)),
    'a stale second move up is refused',
  );
  assert.ok(
    'error' in stopTrackingPeriod([], day(1)),
    'a stale move down is refused',
  );
  assert.ok(
    'error' in stopTrackingPeriod(up.periods, day(-1)),
    'tracking cannot stop before it started',
  );
  const down = stopTrackingPeriod(up.periods, day(10));
  assert.ok('periods' in down);
  assert.equal(getLevel(down.periods), 'plan');
  assert.equal(getEarliestTrackingStart(down.periods), day(11));
  assert.ok(
    'error' in startTrackingPeriod(down.periods, day(10)),
    'the day tracking stopped is not in a new period',
  );
  const again = startTrackingPeriod(down.periods, day(11));
  assert.ok('periods' in again);
  const loop = Array.from({ length: 6 }).reduce<{
    day: number;
    periods: TrackingPeriod[];
  }>(
    (state) => {
      const opened = startTrackingPeriod(state.periods, state.day);
      assert.ok('periods' in opened);
      const closed = stopTrackingPeriod(
        opened.periods,
        state.day + 3 * 86_400_000,
      );
      assert.ok('periods' in closed);
      return { day: state.day + 4 * 86_400_000, periods: closed.periods };
    },
    { day: day(0), periods: [] },
  );
  {
    // Link down to Track and up again keeps the one period; unlinking is refused when no bank is linked.
    const linked = linkTrackingPeriod(up.periods, day(2));
    assert.ok('periods' in linked);
    assert.equal(getLevel(linked.periods), 'link');
    const unlinked = unlinkTrackingPeriod(linked.periods);
    assert.ok('periods' in unlinked);
    assert.equal(getLevel(unlinked.periods), 'track');
    assert.equal(unlinked.periods.length, 1, 'the period is kept');
    assert.equal(unlinked.periods[0].from, up.periods[0].from);
    assert.ok(
      'error' in unlinkTrackingPeriod(unlinked.periods),
      'a stale second unlink is refused',
    );
    assert.ok(
      'error' in unlinkTrackingPeriod([]),
      'Plan has nothing to unlink',
    );
    const relinked = linkTrackingPeriod(unlinked.periods, day(5));
    assert.ok('periods' in relinked);
    assert.equal(getLevel(relinked.periods), 'link', 'a later link works');
  }
  assert.equal(loop.periods.length, 6, 'one period per stretch');
  assert.ok(
    loop.periods.every(
      (period, index) =>
        period.to !== null &&
        period.from <= period.to &&
        (index === 0 || period.from > (loop.periods[index - 1].to ?? 0)),
    ),
    'periods never overlap',
  );
  {
    // Starting tracking on a day money arrived or a bill was paid counts neither twice.
    const d = (n: number) => Date.UTC(2026, 9, 1) + n * 86_400_000;
    const move = (
      kind: 'start' | 'billPaid',
      refId: string | null,
      amountCents: number,
      createdAt: number,
      payload: object = {},
    ) =>
      ({
        id: `${kind}_${refId}_${createdAt}`,
        kind,
        date: d(0),
        refId,
        reversesMoveId: null,
        createdAt,
        payload: { amountCents, holding: 'envelope', ...payload },
      }) as unknown as OpenMove;
    const record = {
      id: 'r',
      dayId: 'day1',
      kind: 'confirmed',
      createdAt: 1,
      payload: {
        arrivedCents: 100_000,
        lines: [{ itemId: 'g', cents: 30_000 }],
      },
    } as unknown as OpenRecord;
    const input = {
      startDate: d(0),
      moves: [move('start', null, 100_000, 1), move('start', 'g', 0, 1)],
      records: [record],
      arrivedOn: new Map([['day1', d(19)]]),
      kinds: { g: 'envelope' as const },
    };
    const now = deriveBalances(input);
    assert.equal(now.moneyOnHandCents, 200_000);
    const before = deriveBalancesBefore(input, d(19));
    assert.equal(
      before.moneyOnHandCents,
      100_000,
      'a day that arrives on the start day is not in the base',
    );
    assert.equal(before.assignedByItem.g, 0);
    const tracked = deriveBalances({
      ...input,
      startDate: d(19),
      moves: [
        ...input.moves,
        move('start', null, before.moneyOnHandCents, 2),
        move('start', 'g', before.assignedByItem.g, 2),
      ].map((m, i) => (i >= 2 ? { ...m, date: d(19) } : m)),
    });
    assert.equal(
      tracked.moneyOnHandCents,
      now.moneyOnHandCents,
      "starting tracking today keeps today's figures",
    );
    assert.equal(tracked.assignedByItem.g, now.assignedByItem.g);
    assert.equal(
      deriveBalancesBefore(input, d(20)).moneyOnHandCents,
      200_000,
      'a later start keeps what arrived before it',
    );
  }
  assert.equal(getLevelWords('plan').envelopeFigure, 'assigned');
  assert.equal(getLevelWords('track').envelopeFigure, 'left');
}

// Purchases (Issue 24): left and over, the split and the refund.
{
  const start = Date.UTC(2026, 9, 1);
  const day = (n: number) => start + n * 86_400_000;
  const startMove = (
    id: string,
    refId: string | null,
    cents: number,
    holding: 'money' | 'envelope',
  ) =>
    ({
      id,
      kind: 'start',
      date: start,
      refId,
      reversesMoveId: null,
      createdAt: 1,
      payload: { amountCents: cents, holding },
    }) as unknown as OpenMove;
  const purchase = (
    id: string,
    on: number,
    lines: { envelopeId: string | null; cents: number }[],
    refundOfId: string | null = null,
  ): OpenPurchase => {
    const chosen = toChosenLines(lines);
    return {
      id,
      date: on,
      source: 'manual',
      status: null,
      accountId: null,
      notSameAs: null,
      incomeDayId: null,
      assignedBy: null,
      pairedWithId: null,
      pairKind: null,
      cardPaymentMoveId: null,
      tickedDayKey: null,
      emailEventId: null,
      emailWaiting: null,
      emailWaitUntil: null,
      wasPending: null,
      category: null,
      ruleId: null,
      needsHome: false,
      createdAt: on,
      updatedAt: on,
      amountCents: sumPurchaseLines(chosen),
      merchant: null,
      label: null,
      note: null,
      lines: chosen,
      refundOfId,
      link: null,
      receiptText: null,
      expenseId: null,
    };
  };
  const base = {
    startDate: start,
    moves: [
      startMove('m', null, 100_000, 'money'),
      startMove('f', 'food', 10_000, 'envelope'),
      startMove('g', 'gifts', 5_000, 'envelope'),
    ],
    records: [],
    arrivedOn: new Map<string, number>(),
    kinds: { food: 'envelope', gifts: 'envelope' } as const,
  };
  const before = deriveBalances(base);
  assert.equal(before.assignedByItem.food, 10_000);
  assert.equal(before.freeToSpendCents, 85_000);

  const over = deriveBalances({
    ...base,
    purchases: [
      purchase('p1', day(1), [{ envelopeId: 'food', cents: 12_000 }]),
    ],
  });
  assert.equal(
    over.assignedByItem.food,
    -2_000,
    '$120 against $100 left is $20 over',
  );
  assert.deepEqual(describeEnvelopeFigure('track', over.assignedByItem.food), {
    value: '\u2212$20.00',
    word: 'over',
  });
  assert.deepEqual(describeEnvelopeFigure('track', 3_100), {
    value: '$31.00',
    word: 'left',
  });
  assert.equal(describeEnvelopeFigure('plan', 10_000).word, 'assigned');
  assert.equal(
    over.freeToSpendCents,
    before.freeToSpendCents - 2_000,
    'Free to Spend falls by exactly the overspend',
  );
  assert.equal(over.spentCents, 12_000);
  assert.equal(
    over.assignedToEnvelopesCents,
    5_000,
    'an envelope that is over holds nothing',
  );

  const within = deriveBalances({
    ...base,
    purchases: [purchase('p2', day(1), [{ envelopeId: 'food', cents: 4_000 }])],
  });
  assert.equal(within.assignedByItem.food, 6_000);
  assert.equal(
    within.freeToSpendCents,
    before.freeToSpendCents,
    'spending inside an envelope leaves Free to Spend alone',
  );

  const overAgain = deriveBalances({
    ...base,
    purchases: [
      purchase('p1', day(1), [{ envelopeId: 'food', cents: 12_000 }]),
      purchase('p3', day(2), [{ envelopeId: 'food', cents: 500 }]),
    ],
  });
  assert.equal(overAgain.assignedByItem.food, -2_500);
  assert.equal(
    overAgain.freeToSpendCents,
    before.freeToSpendCents - 2_500,
    'spending from an envelope that is already over draws Free to Spend by all of it',
  );

  const refunded = deriveBalances({
    ...base,
    purchases: [
      purchase('p1', day(1), [{ envelopeId: 'food', cents: 12_000 }]),
      purchase('r1', day(2), [{ envelopeId: 'food', cents: -3_000 }], 'p1'),
    ],
  });
  assert.equal(refunded.assignedByItem.food, 1_000);
  assert.equal(
    refunded.freeToSpendCents,
    before.freeToSpendCents,
    'a refund after an overspend restores Free to Spend with no extra step',
  );

  const toFree = deriveBalances({
    ...base,
    purchases: [purchase('r2', day(1), [{ envelopeId: null, cents: -2_000 }])],
  });
  assert.equal(toFree.freeToSpendCents, before.freeToSpendCents + 2_000);
  assert.equal(toFree.assignedByItem.food, 10_000);

  const early = purchase('p0', start - 86_400_000, [
    { envelopeId: 'food', cents: 9_000 },
  ]);
  assert.equal(
    deriveBalances({ ...base, purchases: [early] }).assignedByItem.food,
    10_000,
    'a purchase from before the starting point is not counted',
  );
  assert.equal(
    deriveBalancesBefore(
      {
        ...base,
        purchases: [
          purchase('p4', day(3), [{ envelopeId: 'food', cents: 1_000 }]),
        ],
      },
      day(3),
    ).assignedByItem.food,
    10_000,
    'figures as of a day leave out purchases from that day on',
  );

  const effect = getLineEffect(10_000, 12_000);
  assert.deepEqual(effect, {
    afterCents: -2_000,
    overCents: 2_000,
    freeDropCents: 2_000,
  });
  assert.deepEqual(getLineEffect(-1_000, 500), {
    afterCents: -1_500,
    overCents: 1_500,
    freeDropCents: 500,
  });
  assert.equal(getLineEffect(5_000, 3_000).freeDropCents, 0);
  assert.equal(getLineEffect(-2_000, -3_000).freeDropCents, -2_000);
  assert.deepEqual(
    getPurchaseEffect(
      toChosenLines([
        { envelopeId: 'food', cents: 12_000 },
        { envelopeId: 'gifts', cents: 1_000 },
      ]),
      { food: 10_000, gifts: 5_000 },
    ),
    { freeDropCents: 2_000, over: [{ envelopeId: 'food', overCents: 2_000 }] },
  );

  assert.equal(
    getPurchaseEffect(toChosenLines([{ envelopeId: null, cents: -500 }]), {})
      .freeDropCents,
    -500,
    'a refund to Free to Spend raises it by all of it',
  );
  assert.equal(
    getPurchaseEffect(toChosenLines([{ envelopeId: null, cents: 700 }]), {})
      .freeDropCents,
    700,
  );

  assert.deepEqual(splitEvenly(10_000, ['a', 'b', 'c']), [3_334, 3_333, 3_333]);
  assert.deepEqual(
    splitEvenly(10_000, ['c', 'a', 'b']),
    [3_333, 3_334, 3_333],
    'the odd cent goes to the lowest id, not the first row',
  );
  assert.equal(
    splitEvenly(10_000, ['a', 'b', 'c']).reduce((a, b) => a + b, 0),
    10_000,
  );
  assert.deepEqual(splitEvenly(1, ['a', 'b']), [1, 0]);
  assert.deepEqual(
    splitEvenly(-10_000, ['a', 'b', 'c']),
    [-3_334, -3_333, -3_333],
  );

  const target = purchase('t', day(1), [
    { envelopeId: 'food', cents: 6_000 },
    { envelopeId: 'gifts', cents: 4_000 },
  ]);
  const everyone = () => true;
  const back = getRefundLines(2_000, target, everyone);
  assert.deepEqual(
    back.kind === 'lines' ? back.lines.map((l) => l.cents) : null,
    [-1_200, -800],
  );
  const odd = purchase('o', day(1), [
    { envelopeId: 'a', cents: 3_334 },
    { envelopeId: 'b', cents: 3_333 },
    { envelopeId: 'c', cents: 3_333 },
  ]);
  const oddBack = getRefundLines(5_001, odd, everyone);
  assert.equal(oddBack.kind, 'lines');
  assert.equal(
    oddBack.kind === 'lines' ? sumPurchaseLines(oddBack.lines) : 0,
    -5_001,
    'a split refund returns exactly the amount refunded',
  );
  assert.equal(
    getRefundLines(2_000, target, (id) => id !== 'gifts').kind,
    'pick',
    'a refund of a purchase from an archived envelope asks where it goes',
  );
  assert.equal(
    getRefundLines(
      2_000,
      purchase('n', day(1), [{ envelopeId: null, cents: 0 }]),
      everyone,
    ).kind,
    'pick',
    'a purchase with no envelope lines asks where the refund goes',
  );
  assert.equal(
    getRefundableCents(target, [
      target,
      purchase(
        'r',
        day(2),
        [
          { envelopeId: 'food', cents: -1_200 },
          { envelopeId: 'gifts', cents: -800 },
        ],
        't',
      ),
    ]),
    8_000,
    'refunds already made come off what can still be refunded',
  );

  {
    // Many small refunds follow what each envelope still has to get back, never one envelope's share twice.
    const pair = purchase('pair', day(1), [
      { envelopeId: 'a', cents: 1 },
      { envelopeId: 'b', cents: 1 },
    ]);
    const first = getRefundLines(1, pair, everyone, [pair]);
    assert.deepEqual(
      first.kind === 'lines'
        ? first.lines.map((l) => [l.envelopeId, l.cents])
        : null,
      [['a', -1]],
    );
    const second = getRefundLines(1, pair, everyone, [
      pair,
      purchase('r1', day(2), first.kind === 'lines' ? first.lines : [], 'pair'),
    ]);
    assert.deepEqual(
      second.kind === 'lines'
        ? second.lines.map((l) => [l.envelopeId, l.cents])
        : null,
      [['b', -1]],
      'the second cent goes to the envelope that has had nothing back',
    );
  }

  {
    // One envelope in two lines (a chosen B and a spill B) is refunded as one envelope, never twice.
    const spilled = {
      ...purchase('sp', day(1), [{ envelopeId: 'b', cents: 10_000 }]),
      lines: [
        { envelopeId: 'a', cents: 0, via: 'chosen' as const },
        { envelopeId: 'b', cents: 3_000, via: 'spill' as const },
        { envelopeId: 'b', cents: 7_000, via: 'chosen' as const },
      ],
    };
    const refundOf = (earlier: OpenPurchase['lines'][], cents: number) =>
      getRefundLines(
        cents,
        spilled,
        everyone,
        ([spilled] as OpenPurchase[]).concat(
          earlier.map((lines, at) => ({
            ...purchase(`r${at}`, day(2), [], 'sp'),
            lines,
          })),
        ),
      );
    const one = refundOf([], 5_000);
    const oneLines = one.kind === 'lines' ? one.lines : [];
    assert.deepEqual(
      oneLines.map((l) => [l.envelopeId, l.cents]),
      [
        ['b', -1_500],
        ['b', -3_500],
      ],
    );
    const two = refundOf([oneLines], 5_000);
    const twoLines = two.kind === 'lines' ? two.lines : [];
    assert.equal(sumPurchaseLines(twoLines), -5_000);
    assert.deepEqual(
      twoLines.map((l) => [l.envelopeId, l.cents]),
      [
        ['b', -1_500],
        ['b', -3_500],
      ],
      'two refunds together return each line once, never more than it took',
    );
    assert.equal(sumPurchaseLines([...oneLines, ...twoLines]), -10_000);
  }

  const periods: TrackingPeriod[] = [
    { from: day(0), to: day(9), linkedFrom: null },
    { from: day(20), to: null, linkedFrom: null },
  ];
  assert.equal(
    getCountedFrom(periods),
    day(20),
    'figures count from the open stretch',
  );
  assert.equal(
    getCountedFrom([{ from: day(0), to: day(9), linkedFrom: null }]),
    null,
  );
  assert.equal(isInTrackingPeriods(periods, day(9)), true);
  assert.equal(isInTrackingPeriods(periods, day(10)), false);
  assert.equal(isInTrackingPeriods(periods, day(40)), true);
  assert.equal(isInTrackingPeriods([], day(1)), false);
}

{
  const chosen = (envelopeId: string, cents: number) => ({
    envelopeId,
    cents,
    via: 'chosen' as const,
  });
  const sum = (lines: readonly { cents: number }[]) =>
    lines.reduce((total, line) => total + line.cents, 0);
  const left = { groceries: 1_000, pets: 1_500, general: 4_000, bare: 0 };
  const chains = { groceries: ['pets', 'general'] };

  const over = resolveSpill([chosen('groceries', 4_000)], left, chains);
  assert.deepEqual(over, [
    chosen('groceries', 1_000),
    { envelopeId: 'pets', cents: 1_500, via: 'spill' },
    { envelopeId: 'general', cents: 1_500, via: 'spill' },
  ]);
  assert.equal(sum(over), 4_000, 'the lines add to the purchase');

  const thirty = resolveSpill(
    [chosen('groceries', 4_000)],
    { ...left, groceries: 1_000, pets: 2_000, general: 500 },
    chains,
  );
  assert.deepEqual(thirty, [
    chosen('groceries', 1_000),
    { envelopeId: 'pets', cents: 2_000, via: 'spill' },
    { envelopeId: 'general', cents: 500, via: 'spill' },
    { envelopeId: null, cents: 500, via: 'spill' },
  ]);
  assert.equal(sum(thirty), 4_000);

  assert.deepEqual(
    resolveSpill([chosen('groceries', 800)], left, chains),
    [chosen('groceries', 800)],
    'what the envelope covers does not spill',
  );
  const empty = resolveSpill(
    [chosen('groceries', 500)],
    { ...left, groceries: -200 },
    chains,
  );
  assert.deepEqual(
    empty,
    [chosen('groceries', 0), { envelopeId: 'pets', cents: 500, via: 'spill' }],
    'an envelope that is already over contributes nothing, never a negative',
  );

  const refund = [chosen('groceries', -3_000)];
  assert.deepEqual(resolveSpill(refund, left, chains), refund);
  const freeLine = [{ envelopeId: null, cents: 3_000, via: 'free' as const }];
  assert.deepEqual(resolveSpill(freeLine, left, chains), freeLine);
  const noChain = [chosen('pets', 9_000)];
  assert.deepEqual(resolveSpill(noChain, left, chains), noChain);

  const odd = resolveSpill([chosen('groceries', 3_000)], left, {
    groceries: ['groceries', 'pets', 'pets', 'ghost', 'general'],
  });
  assert.deepEqual(
    odd,
    [
      chosen('groceries', 1_000),
      { envelopeId: 'pets', cents: 1_500, via: 'spill' },
      { envelopeId: 'general', cents: 500, via: 'spill' },
    ],
    'itself, repeats and unknown ids are skipped',
  );

  const split = resolveSpill(
    [chosen('groceries', 2_000), chosen('pets', 1_000)],
    left,
    chains,
  );
  assert.deepEqual(
    split,
    [
      chosen('groceries', 1_000),
      { envelopeId: 'pets', cents: 500, via: 'spill' },
      { envelopeId: 'general', cents: 500, via: 'spill' },
      chosen('pets', 1_000),
    ],
    'left is consumed across the lines of one purchase',
  );

  assert.deepEqual(unspill(over), [chosen('groceries', 4_000)]);
  assert.deepEqual(unspill(thirty), [chosen('groceries', 4_000)]);
  assert.deepEqual(unspill(split), [
    chosen('groceries', 2_000),
    chosen('pets', 1_000),
  ]);
  assert.deepEqual(
    unspill(resolveSpill(unspill(over), left, chains)),
    unspill(over),
  );

  const many = Array.from({ length: 14 }, (_, index) => `e${index}`);
  const wide = resolveSpill(
    [chosen('groceries', 100_000)],
    { groceries: 0, ...Object.fromEntries(many.map((id) => [id, 100])) },
    { groceries: many },
  );
  assert.equal(wide.length, 12, 'the line cap holds');
  assert.equal(sum(wide), 100_000);
  assert.deepEqual(wide[11], {
    envelopeId: null,
    cents: 100_000 - 10 * 100,
    via: 'spill',
  });

  const envelopes = [
    { id: 'groceries', priority: 'should' as const, leftCents: 1_000 },
    { id: 'pets', priority: 'want' as const, leftCents: 1_500 },
    { id: 'general', priority: 'must' as const, leftCents: 4_000 },
  ];
  const chained = checkAmount('groceries', 4_000, envelopes, 800, [
    'pets',
    'general',
  ]);
  assert.deepEqual(chained, {
    kind: 'over',
    overCents: 3_000,
    isChain: true,
    sources: [
      { envelopeId: 'pets', takeCents: 1_500, leftAfterCents: 0 },
      { envelopeId: 'general', takeCents: 1_500, leftAfterCents: 2_500 },
    ],
    uncoveredCents: 0,
  });
  const chainedFree = checkAmount('groceries', 9_000, envelopes, 800, ['pets']);
  assert.deepEqual(chainedFree, {
    kind: 'over',
    overCents: 8_000,
    isChain: true,
    sources: [
      { envelopeId: 'pets', takeCents: 1_500, leftAfterCents: 0 },
      { envelopeId: null, takeCents: 800, leftAfterCents: 0 },
    ],
    uncoveredCents: 5_700,
  });
  assert.deepEqual(
    checkAmount('groceries', 4_000, envelopes, 800, []),
    checkAmount('groceries', 4_000, envelopes, 800),
    'without a chain, nothing changes',
  );
  assert.deepEqual(checkAmount('groceries', 500, envelopes, 800, ['pets']), {
    kind: 'fits',
    leftAfterCents: 500,
  });
  const overDrawn = checkAmount(
    'groceries',
    500,
    envelopes.map((e) =>
      e.id === 'groceries' ? { ...e, leftCents: -200 } : e,
    ),
    0,
    ['pets'],
  );
  assert.equal(overDrawn.kind, 'over');
  if (overDrawn.kind === 'over') {
    assert.equal(
      overDrawn.overCents,
      500,
      'an envelope already over has no money of its own to count',
    );
    assert.equal(
      overDrawn.sources.reduce((sum, source) => sum + source.takeCents, 0) +
        overDrawn.uncoveredCents,
      overDrawn.overCents,
    );
  }
}

{
  const envelopes = [
    { id: 'dining', priority: 'should' as const, leftCents: 3_000 },
    { id: 'fun', priority: 'want' as const, leftCents: 1_000 },
    { id: 'gifts', priority: 'want' as const, leftCents: 500 },
    { id: 'rent', priority: 'must' as const, leftCents: 90_000 },
    { id: 'empty', priority: 'want' as const, leftCents: 0 },
    { id: 'over', priority: 'want' as const, leftCents: -400 },
  ];
  assert.deepEqual(checkAmount('dining', 1_200, envelopes), {
    kind: 'fits',
    leftAfterCents: 1_800,
  });
  assert.deepEqual(checkAmount('dining', 3_000, envelopes), {
    kind: 'fits',
    leftAfterCents: 0,
  });
  assert.deepEqual(
    checkAmount('dining', 4_200, envelopes),
    {
      kind: 'over',
      overCents: 1_200,
      sources: [
        { envelopeId: 'fun', takeCents: 1_000, leftAfterCents: 0 },
        { envelopeId: 'gifts', takeCents: 200, leftAfterCents: 300 },
      ],
      uncoveredCents: 0,
    },
    'lowest priority first, in list order, taking only what covers it',
  );
  const big = checkAmount('dining', 200_000, envelopes);
  assert.equal(big.kind, 'over');
  if (big.kind === 'over') {
    assert.deepEqual(
      big.sources.map((source) => source.envelopeId),
      ['fun', 'gifts', 'rent'],
      'an empty or over envelope is never a source, a Must comes last',
    );
    assert.equal(
      big.sources.reduce((sum, source) => sum + source.takeCents, 0) +
        big.uncoveredCents,
      big.overCents,
      'what the sources give and what is left over add up to the overage',
    );
  }
  const withFree = checkAmount('dining', 4_200, envelopes, 700);
  assert.deepEqual(
    withFree,
    {
      kind: 'over',
      overCents: 1_200,
      sources: [
        { envelopeId: null, takeCents: 700, leftAfterCents: 0 },
        { envelopeId: 'fun', takeCents: 500, leftAfterCents: 500 },
      ],
      uncoveredCents: 0,
    },
    'Free to Spend, when it holds money, is the first source and the envelopes cover the rest',
  );
  const coveredByFree = checkAmount('dining', 4_200, envelopes, 5_000);
  assert.ok(
    coveredByFree.kind === 'over' &&
      coveredByFree.sources.length === 1 &&
      coveredByFree.sources[0].envelopeId === null &&
      coveredByFree.sources[0].leftAfterCents === 3_800,
    'Free to Spend alone covers an overage it can hold',
  );
  assert.deepEqual(
    checkAmount('dining', 4_200, envelopes, -300),
    checkAmount('dining', 4_200, envelopes),
    'Free to Spend that is over-assigned is never a source',
  );
  const alreadyOver = checkAmount('over', 100, envelopes);
  assert.equal(alreadyOver.kind === 'over' && alreadyOver.overCents, 500);
  const words = describeAmountCheck(
    checkAmount('dining', 4_200, envelopes),
    'Dining',
    (id) => id,
  );
  assert.equal(words.headline, 'Dining would be $12.00 over.');
  assert.equal(words.sources[0], 'fun could give $10.00, leaving $0.00.');

  const dayMs = 86_400_000;
  const before = {
    id: 'p',
    date: dayMs,
    source: 'manual' as const,
    status: null,
    accountId: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    emailEventId: null,
    emailWaiting: null,
    emailWaitUntil: null,
    wasPending: null,
    category: null,
    ruleId: null,
    needsHome: false,
    createdAt: 1,
    updatedAt: 1,
    amountCents: 4_000,
    merchant: 'Safeway',
    label: null,
    note: null,
    refundOfId: null,
    paidByCardId: null,
    link: null,
    receiptText: null,
    expenseId: null,
    lines: [{ envelopeId: 'dining', cents: 4_000, via: 'chosen' as const }],
  };
  assert.equal(
    describePurchaseEdit(
      before,
      { ...before, link: 'https://example.com/o', expenseId: 'g' },
      (id) => id,
      () => 'a card',
      (id) => (id === 'g' ? 'Chicago trip' : 'Sam'),
    ),
    'Purchase changed: Safeway, link; added to Chicago trip.',
  );
  assert.equal(
    describePurchaseEdit(
      before,
      { ...before, receiptText: 'Milk  $3.00' },
      (id) => id,
      () => 'a card',
      () => 'Sam',
    ),
    'Purchase changed: Safeway, items.',
  );
  assert.equal(
    describePurchaseEdit(
      { ...before, expenseId: 'g' },
      { ...before, expenseId: null },
      (id) => id,
      () => 'a card',
      (id) => (id === 'g' ? 'Chicago trip' : 'Sam'),
    ),
    'Purchase changed: Safeway, taken out of Chicago trip.',
  );
  {
    const on = Date.UTC(2024, 10, 23);
    const sent = {
      ...before,
      id: 'p',
      date: on,
      merchant: 'Petco, Inc',
      amountCents: 4_393,
    } as unknown as Parameters<typeof describePurchaseRemoval>[0];
    const lines = [
      { envelopeId: 'Pet Care', cents: 4_393, via: 'chosen' as const },
    ];
    const name = (id: string) => id;
    assert.deepEqual(splitAtShortfall('pets', 4393, 2393), [
      { envelopeId: 'pets', cents: 2000, via: 'chosen' },
      { envelopeId: null, cents: 2393, via: 'chosen' },
    ]);
    assert.deepEqual(splitAtShortfall('pets', 4393, 4393), [
      { envelopeId: null, cents: 4393, via: 'chosen' },
    ]);
    assert.deepEqual(splitAtShortfall('pets', 4393, 0), [
      { envelopeId: 'pets', cents: 4393, via: 'chosen' },
    ]);
    assert.deepEqual(
      moveShortToFree(
        [{ envelopeId: 'pets', cents: 4393, via: 'chosen' }],
        'pets',
        2393,
      ),
      [
        { envelopeId: 'pets', cents: 2000, via: 'chosen' },
        { envelopeId: null, cents: 2393, via: 'chosen' },
      ],
    );
    assert.deepEqual(
      moveShortToFree(
        [
          { envelopeId: 'pets', cents: 1000, via: 'chosen' },
          { envelopeId: null, cents: 500, via: 'chosen' },
          { envelopeId: 'pets', cents: 300, via: 'spill' },
        ],
        'pets',
        800,
      ),
      [
        { envelopeId: 'pets', cents: 500, via: 'chosen' },
        { envelopeId: null, cents: 1300, via: 'chosen' },
      ],
      'takes from the latest line on the envelope first and joins the Free to Spend line',
    );
    const read = (summary: string) => readPurchaseChange(summary);
    const base = {
      title: 'Petco, Inc',
      amount: '$43.93',
      date: 'Nov\u00a023rd,\u00a02024',
      rule: null,
      extra: '',
    };
    assert.deepEqual(read(describePurchaseAssigned(sent, lines, name)), {
      ...base,
      action: 'Sent to Pet Care',
    });
    assert.deepEqual(
      read(describeRulePlaced(sent, lines, name, 'Petco goes to Pet Care')),
      { ...base, action: 'Sent to Pet Care', rule: 'Petco goes to Pet Care' },
    );
    assert.deepEqual(read(describePurchaseAssigned(sent, [], name)), {
      ...base,
      action: 'Left out of spending',
    });
    assert.deepEqual(read(describePurchaseRemoval(sent, name)), {
      ...base,
      action: 'Removed',
    });
    assert.deepEqual(read(describePurchaseKeptFree(sent, name)), {
      ...base,
      action: 'Kept in Free to Spend',
    });
    assert.deepEqual(read(describePurchaseReturned(sent, name)), {
      ...base,
      action: 'Put back in Needs a home',
    });
    assert.equal(
      read(describePurchaseHistory(sent, name))?.title,
      'Petco, Inc',
    );
    assert.deepEqual(
      read('Purchase changed: Safeway, taken out of Chicago trip.'),
      {
        action: 'Changed taken out of Chicago trip',
        title: 'Safeway',
        amount: '',
        date: '',
        rule: null,
        extra: '',
      },
    );
    assert.equal(
      read('Rule made: Petco goes to Pet Care.'),
      null,
      'a sentence that is not a purchase reads as itself',
    );
  }
  assert.equal(
    describePurchaseEdit(
      before,
      {
        ...before,
        amountCents: 5_500,
        lines: [{ envelopeId: 'dining', cents: 5_500, via: 'chosen' }],
      },
      (id) => id,
      () => 'a card',
      () => 'a group',
    ),
    'Purchase changed: Safeway, amount $40.00 to $55.00.',
  );
  assert.match(
    describePurchaseRemoval(before, (id) => id),
    /^Purchase removed: Safeway, \$40\.00 on /,
  );
}

{
  // A sealed reader opens each payload once, so a snapshot that changes one document opens one.
  const encryption = {
    appId: 'runway' as const,
    keyId: 'check',
    keyVersion: 1,
    key: 'ab'.repeat(32),
  };
  const first = await sealJson({ name: 'Rent' }, encryption);
  const second = await sealJson({ name: 'Rent' }, encryption);
  const read = createSealedReader(encryption, openJson);
  const [again, once, other] = await Promise.all([
    read<{ name: string }>(first),
    read<{ name: string }>(first),
    read<{ name: string }>(second),
  ]);
  assert.equal(again, once, 'the same sealed payload is opened once');
  assert.notEqual(again, other, 'a payload sealed again is opened on its own');
  assert.equal(other.name, 'Rent');
}

{
  // Closings (Issue 28): a closing plus the ledger since gives the figures of the whole ledger, for every month.
  const random = makeRandom(28);
  const startDate = utc(2020, 3, 17);
  const monthOf = toMonthKey;
  const billIds = Array.from({ length: 14 }, (_, index) => `bill${index}`);
  const envelopeIds = Array.from({ length: 6 }, (_, index) => `env${index}`);
  const goalIds = ['goalA', 'goalB', 'goalC'];
  const kinds = {
    ...Object.fromEntries(billIds.map((id) => [id, 'bill' as const])),
    ...Object.fromEntries(envelopeIds.map((id) => [id, 'envelope' as const])),
    ...Object.fromEntries(goalIds.map((id) => [id, 'goal' as const])),
  };
  const line = (dayId: string, itemId: string, cents: number) => ({
    lineId: `${dayId}:${itemId}`,
    itemId,
    name: itemId,
    emoji: null,
    tier: 'should' as const,
    demandCents: cents,
    cents,
    shortBy: 0,
    paidBy: [],
    costId: null,
    costName: null,
    repaysFree: false,
  });
  const pickCents = (max: number) => 100 + Math.floor(random() * max);

  const payDays = Array.from({ length: 5 * 26 + 4 }, (_, index) => ({
    id: `pay_${index}`,
    expectedOn: startDate - 3 * DAY_MS + index * 14 * DAY_MS,
  })).concat(
    Array.from({ length: 62 }, (_, index) => ({
      id: `retainer_${index}`,
      expectedOn: utc(2020, 3 + index, 5),
    })),
  );
  const makeDay = (day: { id: string; expectedOn: number }, index: number) => {
    const delay = index % 7 === 0 ? 4 * DAY_MS : 0;
    return {
      ...day,
      arrivedOn: day.expectedOn + delay,
    };
  };
  const days = payDays.map(makeDay);
  const first = (day: { id: string }) => `${day.id}_confirmed`;
  const mkRecord = (
    day: { id: string },
    kind: 'confirmed' | 'correction',
    arrivedCents: number,
    lines: ReturnType<typeof line>[],
    createdAt: number,
    supersedesId?: string,
  ): OpenRecord =>
    ({
      id: kind === 'confirmed' ? first(day) : `${supersedesId}_corrected`,
      dayId: day.id,
      createdAt,
      kind,
      ...(supersedesId ? { supersedesId } : {}),
      payload: {
        fingerprint: 'x',
        stance: 'conservative',
        arrivedCents,
        expectedCents: arrivedCents,
        freeToSpendCents: 0,
        differences: [],
        lines,
        before: { arrivedCents, freeToSpendCents: 0 },
        changes: [],
        note: null,
      },
    }) as unknown as OpenRecord;
  const records = days.flatMap((day, index) => {
    const lines = [
      ...envelopeIds.map((id) => line(day.id, id, pickCents(8_000))),
      ...goalIds.map((id) => line(day.id, id, pickCents(3_000))),
      ...billIds
        .filter((_, billIndex) => (billIndex + index) % 3 === 0)
        .map((id) => line(day.id, id, pickCents(12_000))),
    ];
    const arrived = 200_000 + pickCents(100_000);
    const confirmed = mkRecord(day, 'confirmed', arrived, lines, index * 10);
    if (index % 9 !== 0) return [confirmed];
    const corrected = mkRecord(
      day,
      'correction',
      arrived + 1_000,
      lines.map((entry, position) =>
        position % 2 === 0 ? { ...entry, cents: entry.cents + 250 } : entry,
      ),
      index * 10 + 1,
      first(day),
    );
    const again =
      index % 18 === 0
        ? [
            mkRecord(
              day,
              'correction',
              arrived - 500,
              lines.slice(1),
              index * 10 + 2,
              corrected.id,
            ),
          ]
        : [];
    return [confirmed, corrected, ...again];
  });
  const mkMove = (
    id: string,
    kind: 'billPaid' | 'start' | 'transfer',
    date: number,
    refId: string | null,
    reversesMoveId: string | null,
    payload: object,
    createdAt: number,
  ) =>
    ({
      id,
      kind,
      date,
      refId,
      reversesMoveId,
      createdAt,
      payload,
    }) as unknown as OpenMove;
  const dues = billIds.flatMap((billId, billIndex) =>
    Array.from({ length: 62 }, (_, month) => ({
      billId,
      dueOn: utc(2020, 3 + month, 1 + ((billIndex * 5) % 28)),
      month,
    })),
  );
  const paidMoves = dues.flatMap(({ billId, dueOn, month }, index) => {
    if (month % 11 === 5) return [];
    const paidOn =
      dueOn + (index % 5 === 0 ? 40 * DAY_MS : -(index % 4) * DAY_MS);
    const mark = (marks: number) => getPaidMoveId(billId, dueOn, marks);
    const payload = {
      amountCents: 5_000 + index,
      paidOn,
      fromFreeCents: index % 3 === 0 ? 700 : 0,
    };
    const paid = mkMove(
      mark(0),
      'billPaid',
      dueOn,
      billId,
      null,
      payload,
      index,
    );
    if (index % 13 !== 0) return [paid];
    const undone = mkMove(
      getUndoMoveId(mark(0)),
      'billPaid',
      dueOn,
      billId,
      mark(0),
      payload,
      index + 1,
    );
    const again =
      index % 26 === 0
        ? [
            mkMove(
              mark(1),
              'billPaid',
              dueOn,
              billId,
              null,
              { ...payload, amountCents: 6_100 },
              index + 2,
            ),
          ]
        : [];
    return [paid, undone, ...again];
  });
  const startMoves = [
    mkMove(
      'start_money_1',
      'start',
      startDate,
      null,
      null,
      { amountCents: 900_000, holding: 'money' },
      1,
    ),
    mkMove(
      'start_money_0',
      'start',
      startDate,
      null,
      null,
      { amountCents: 100, holding: 'money' },
      0,
    ),
    ...envelopeIds
      .slice(0, 3)
      .map((id, index) =>
        mkMove(
          `start_${id}`,
          'start',
          startDate,
          id,
          null,
          { amountCents: 10_000 * (index + 1), holding: 'envelope' },
          1,
        ),
      ),
    mkMove(
      'start_goalA',
      'start',
      startDate,
      'goalA',
      null,
      { amountCents: 40_000, holding: 'goal' },
      1,
    ),
    ...billIds
      .slice(0, 4)
      .map((id, index) =>
        mkMove(
          `start_${id}`,
          'start',
          startDate,
          id,
          null,
          { amountCents: 2_000 * (index + 1), holding: 'bill' },
          1,
        ),
      ),
  ];
  const transferMoves = Array.from({ length: 48 }, (_, index) => {
    const on = startDate + (index - 2) * 37 * DAY_MS;
    const fromId = envelopeIds[index % 3];
    const toId =
      index % 3 === 0
        ? null
        : index % 3 === 1
          ? goalIds[0]
          : envelopeIds[(index + 1) % 3];
    const payload = { fromId, toId, cents: 100 + index * 7, note: null };
    const made = mkMove(
      `move_${index}`,
      'transfer',
      on,
      fromId,
      null,
      payload,
      index,
    );
    return index % 5 === 0
      ? [
          made,
          mkMove(
            `unmove_${index}`,
            'transfer',
            on,
            fromId,
            made.id,
            payload,
            index + 1,
          ),
        ]
      : [made];
  }).flat();
  const moves = [...startMoves, ...paidMoves, ...transferMoves];
  const spendDays = Array.from(
    { length: 1_800 },
    (_, index) =>
      startDate - 20 * DAY_MS + Math.floor((index * 1_830) / 1_800) * DAY_MS,
  );
  const purchases: OpenPurchase[] = spendDays.map((date, index) => {
    const isRefund = index % 17 === 0;
    const cents = pickCents(6_000) * (isRefund ? -1 : 1);
    const envelopeId = envelopeIds[index % envelopeIds.length];
    const lines =
      index % 31 === 0
        ? []
        : index % 11 === 0
          ? [
              {
                envelopeId,
                cents: Math.ceil(cents / 2),
                via: 'chosen' as const,
              },
              {
                envelopeId: null,
                cents: cents - Math.ceil(cents / 2),
                via: 'free' as const,
              },
            ]
          : [
              {
                envelopeId: index % 23 === 0 ? null : envelopeId,
                cents,
                via: 'chosen' as const,
              },
            ];
    return {
      id: `p${index}`,
      date,
      source: 'manual',
      status: null,
      accountId: null,
      notSameAs: null,
      incomeDayId: null,
      assignedBy: null,
      pairedWithId: null,
      pairKind: null,
      cardPaymentMoveId: null,
      tickedDayKey: null,
      emailEventId: null,
      emailWaiting: null,
      emailWaitUntil: null,
      wasPending: null,
      category: null,
      ruleId: null,
      needsHome: false,
      createdAt: date,
      updatedAt: date,
      amountCents: cents,
      merchant: null,
      label: null,
      note: null,
      lines,
      refundOfId: null,
      link: null,
      receiptText: null,
      expenseId: null,
    };
  });

  const firstMonth = monthOf(startDate);
  const lastMonth = monthOf(
    Math.max(...days.map((day) => day.expectedOn), purchases.at(-1)!.date),
  );
  const allMonths = listMonths(firstMonth, lastMonth);
  assert.ok(allMonths.length >= 60, 'the plan spans five years');

  const recordsByDay = records.reduce<Map<string, OpenRecord[]>>(
    (acc, record) =>
      acc.set(record.dayId, [...(acc.get(record.dayId) ?? []), record]),
    new Map(),
  );
  const entriesOf = (
    ledger: { days: typeof days; moves: OpenMove[]; purchases: OpenPurchase[] },
    inMonth: (month: string) => boolean,
    start = startDate,
  ): ClosingEntries => {
    const monthDays = ledger.days.filter((day) =>
      inMonth(monthOf(day.expectedOn)),
    );
    return {
      startDate: start,
      days: monthDays,
      records: monthDays.flatMap((day) => recordsByDay.get(day.id) ?? []),
      moves: ledger.moves.filter(
        (move) =>
          (move.kind === 'billPaid' || move.kind === 'transfer') &&
          inMonth(monthOf(move.date)),
      ),
      purchases: ledger.purchases.filter((purchase) =>
        inMonth(monthOf(purchase.date)),
      ),
      billIds: new Set(billIds),
    };
  };
  const ledger = { days, moves, purchases };
  const readMonth =
    (source: typeof ledger, start = startDate) =>
    async (month: string) =>
      entriesOf(source, (candidate) => candidate === month, start);
  const closings = await buildClosings(allMonths, null, readMonth(ledger));
  assert.equal(closings.length, allMonths.length);

  const arrivedOn = new Map(days.map((day) => [day.id, day.arrivedOn]));
  const expectedOn = new Map(days.map((day) => [day.id, day.expectedOn]));
  const sinceStart = (list: OpenRecord[]) =>
    list.filter((record) => (arrivedOn.get(record.dayId) ?? 0) >= startDate);
  const normalizeProgress = (progress: ReturnType<typeof deriveBillProgress>) =>
    Object.fromEntries(
      Object.entries(progress)
        .filter(([id]) => kinds[id as keyof typeof kinds] === 'bill')
        .map(
          ([id, entry]) =>
            [
              id,
              {
                funded: entry.funded
                  .map(
                    (funded) =>
                      `${funded.dayKey === 'start' ? 's' : 'd'}:${funded.on}:${funded.cents}`,
                  )
                  .sort(),
                paid: entry.paid
                  .map(
                    (paid) =>
                      `${paid.moveId}:${paid.dueOn}:${paid.amountCents}:${paid.paidOn}:${paid.fromFreeCents}`,
                  )
                  .sort(),
              },
            ] as const,
        )
        .filter(([, entry]) => entry.funded.length + entry.paid.length > 0),
    );
  const figuresOf = (
    base: ClosingState | null,
    after: string | null,
    isTracking: boolean,
  ) => {
    const isLive = (month: string) => after === null || month > after;
    const live = entriesOf(ledger, isLive);
    const liveRecords = [...live.records];
    const liveMoves = moves.filter(
      (move) => move.kind === 'start' || isLive(monthOf(move.date)),
    );
    const balances = deriveBalances({
      startDate,
      moves: liveMoves,
      records: liveRecords,
      arrivedOn,
      kinds,
      purchases: isTracking ? live.purchases : [],
      closing: base === null ? null : isTracking ? base : withoutSpending(base),
    });
    const liveSince = sinceStart(liveRecords);
    return {
      balances,
      held: deriveHeldByItem(liveSince, liveMoves, startDate, base),
      progress: normalizeProgress(
        deriveBillProgress(liveSince, expectedOn, liveMoves, startDate, base),
      ),
    };
  };
  const full = {
    track: figuresOf(null, null, true),
    plan: figuresOf(null, null, false),
  };
  assert.ok(
    full.track.balances.paidCents > 0 && full.track.balances.spentCents !== 0,
  );
  assert.notEqual(
    full.track.balances.assignedByItem.goalA,
    deriveBalances({
      startDate,
      moves: moves.filter((move) => move.kind !== 'transfer'),
      records,
      arrivedOn,
      kinds,
      purchases,
    }).assignedByItem.goalA,
    'the plan has moves of money to carry',
  );
  assert.ok(
    Object.values(full.track.progress).some((entry) => entry.paid.length > 1),
    'the plan has paid payments to carry',
  );

  {
    const last = closings.at(-1)!;
    const withParts = {
      ...last,
      costPaid: {
        ...last.costPaid,
        partsItem: [
          {
            costId: 'gear',
            dueOn: last.startDate,
            amountCents: 24_000,
            paidOn: last.startDate,
            fromFreeCents: 0,
            mark: 'purchase' as const,
            purchaseId: 'p1',
            moveId: 'm1',
            fromGoalCents: 0,
            goalId: null,
            isPart: true,
            closesParts: false,
          },
          {
            costId: 'gear',
            dueOn: last.startDate,
            amountCents: 0,
            paidOn: last.startDate,
            fromFreeCents: 0,
            mark: 'item' as const,
            purchaseId: null,
            moveId: 'm2',
            fromGoalCents: 0,
            goalId: null,
            isPart: false,
            closesParts: true,
          },
        ],
      },
    };
    assert.deepEqual(
      decodeClosing(last.month, encodeClosing(withParts)).costPaid.partsItem,
      withParts.costPaid.partsItem,
      'a closing keeps which marks are parts and which one said that’s everything',
    );
  }

  closings.forEach((state, index) => {
    const month = allMonths[index];
    assert.deepEqual(
      decodeClosing(month, encodeClosing(state)),
      state,
      `${month}: a sealed closing reads back the same`,
    );
    const track = figuresOf(state, month, true);
    assert.deepEqual(
      track.balances,
      full.track.balances,
      `${month}: balances match the whole ledger`,
    );
    assert.deepEqual(
      track.held,
      full.track.held,
      `${month}: goal holdings match`,
    );
    assert.deepEqual(
      track.progress,
      full.track.progress,
      `${month}: bill progress matches`,
    );
    const plan = figuresOf(state, month, false);
    assert.deepEqual(
      plan.balances,
      full.plan.balances,
      `${month}: balances match at Plan`,
    );
  });

  // A write into an old month is picked up by rebuilding from that month on, on the closing before it.
  const edited = purchases.map((purchase, index) =>
    index === 700
      ? {
          ...purchase,
          amountCents: purchase.amountCents + 12_345,
          lines: [
            { ...purchase.lines[0], cents: purchase.lines[0].cents + 12_345 },
          ],
        }
      : purchase,
  );
  const editedAt = monthOf(purchases[700].date);
  const changedLedger = { days, moves, purchases: edited };
  const onlyEdited = (ledgerToBuild: typeof ledger) => ledgerToBuild;
  const fromScratch = await buildClosings(
    allMonths,
    null,
    readMonth(onlyEdited(changedLedger)),
  );
  const editedIndex = allMonths.indexOf(editedAt);
  assert.deepEqual(
    closings[editedIndex - 1],
    fromScratch[editedIndex - 1],
    'closings before the edited month are untouched',
  );
  assert.notDeepEqual(
    closings[editedIndex],
    fromScratch[editedIndex],
    'the edited month changes its closing',
  );
  const rebuilt = await buildClosings(
    allMonths.slice(editedIndex),
    closings[editedIndex - 1],
    readMonth(changedLedger),
  );
  assert.deepEqual(
    [...closings.slice(0, editedIndex), ...rebuilt],
    fromScratch,
    'a rebuild from the dirty month equals one from the start',
  );
  assert.equal(
    fromScratch.at(-1)!.spentCents - closings.at(-1)!.spentCents,
    12_345,
    'the edit reaches every later closing',
  );

  // A closing counted from one starting day never continues from another.
  assert.throws(() =>
    buildClosing(
      allMonths[1],
      closings[0],
      entriesOf(ledger, (m) => m === allMonths[1], startDate + DAY_MS),
    ),
  );
  const movedStart = startDate + 100 * DAY_MS;
  assert.deepEqual(
    getValidClosing({
      startDate: movedStart,
      dirtyFrom: null,
      closing: closings[3],
    }),
    null,
    'a closing from another starting day is not used',
  );
  assert.equal(
    getValidClosing({
      startDate,
      dirtyFrom: allMonths[3],
      closing: closings[3],
    }),
    null,
    'a closing from the dirty month on is stale',
  );
  assert.equal(
    getValidClosing({
      startDate,
      dirtyFrom: allMonths[3],
      closing: closings[2],
    }),
    closings[2],
    'one before it still applies',
  );
  assert.equal(CLOSED_DAY_KEY, 'closed');
  assert.ok(
    JSON.stringify(encodeClosing(closings.at(-1)!)).length < 400_000,
    'the last closing of five years is far under the 1 MiB document limit',
  );

  // Months.
  assert.equal(getNextMonth('2025-12'), '2026-01');
  assert.equal(getPreviousMonth('2026-01'), '2025-12');
  assert.deepEqual(listMonths('2025-11', '2026-02'), [
    '2025-11',
    '2025-12',
    '2026-01',
    '2026-02',
  ]);
  assert.deepEqual(listMonths('2026-02', '2026-01'), []);
  assert.deepEqual(
    getHistoryRange('2026-05', utc(2026, 7, 1)),
    {
      from: utc(2026, 5, 1),
      to: utc(2026, 6, 1),
      key: `${utc(2026, 5, 1)}:${utc(2026, 6, 1)}`,
    },
    'an earlier month is read whole',
  );
  assert.equal(
    getHistoryRange('2026-06', utc(2026, 6, 10)).to,
    utc(2026, 6, 10),
    'the month the recent window starts in stops where it begins',
  );
  assert.deepEqual(
    listHistoryMonths(utc(2026, 3, 20), utc(2026, 6, 10)),
    ['2026-06', '2026-05', '2026-04', '2026-03'],
    'every month from the start to the recent window, newest first',
  );
  assert.deepEqual(listHistoryMonths(null, utc(2026, 6, 10)), []);
  assert.equal(
    getDayKeyMonth('seed-income-paycheck_20260920'),
    '2026-09',
    'a link to an older day names the month to read',
  );
  assert.equal(getDayKeyMonth('not-a-day'), null);
  assert.equal(getMonthStart('2026-02'), utc(2026, 2, 1));
  assert.equal(
    getLastClosableMonth(utc(2026, 11, 15)),
    '2026-09',
    'a month closes 15 days after it ends',
  );
  assert.equal(getLastClosableMonth(utc(2026, 11, 16)), '2026-10');
  assert.equal(
    getLastClosableMonth(utc(2026, 1, 3)),
    '2025-11',
    'across a year',
  );

  // What a writer marks dirty.
  const today = utc(2026, 11, 20);
  assert.deepEqual(
    getDirtyFrom(null, [utc(2026, 11, 3)], today),
    { dirtyFrom: null, isTouched: false },
    'this month is never closed',
  );
  assert.deepEqual(getDirtyFrom(null, [utc(2026, 8, 3)], today), {
    dirtyFrom: '2026-08',
    isTouched: true,
  });
  assert.deepEqual(
    getDirtyFrom('2026-06', [utc(2026, 8, 3)], today),
    { dirtyFrom: '2026-06', isTouched: true },
    'an earlier dirty month stays, and the write still counts as touching',
  );
  assert.deepEqual(
    getDirtyFrom('2026-09', [utc(2026, 8, 3), utc(2026, 5, 1)], today),
    { dirtyFrom: '2026-05', isTouched: true },
    'a move between months marks both',
  );
  assert.deepEqual(getDirtyFrom(null, [utc(2026, 10, 30)], utc(2026, 11, 13)), {
    dirtyFrom: null,
    isTouched: false,
  });
  assert.deepEqual(
    getDirtyFrom(null, [utc(2026, 10, 30)], utc(2026, 11, 14)),
    { dirtyFrom: '2026-10', isTouched: true },
    'two days before a month closes, a write already marks it',
  );

  // When the history is ready, and from where the recent window reads.
  const nov20 = utc(2026, 11, 20);
  const sample = (month: string, start = utc(2026, 1, 10)): ClosingState => ({
    ...closings[0],
    month,
    startDate: start,
  });
  const ready = getHistory({
    startDate: utc(2026, 1, 10),
    dirtyFrom: null,
    closing: sample('2026-10'),
    today: nov20,
    hasFailed: false,
  });
  assert.deepEqual(
    ready.status === 'ready' && ready.from,
    utc(2026, 11, 1),
    'the window starts the month after the closing',
  );
  const lagging = getHistory({
    startDate: utc(2026, 1, 10),
    dirtyFrom: null,
    closing: sample('2026-09'),
    today: nov20,
    hasFailed: false,
  });
  assert.equal(
    lagging.status,
    'ready',
    'a closing one month behind is used as it is',
  );
  assert.deepEqual(
    lagging.status === 'ready' && lagging.from,
    utc(2026, 10, 1),
  );
  const behind = getHistory({
    startDate: utc(2026, 1, 10),
    dirtyFrom: null,
    closing: sample('2026-07'),
    today: nov20,
    hasFailed: false,
  });
  assert.equal(behind.status, 'building', 'two months behind rebuilds');
  assert.deepEqual(
    behind.status === 'building' && getRebuildRange(behind.need),
    { from: '2026-08', to: '2026-10' },
  );
  const dirty = getHistory({
    startDate: utc(2026, 1, 10),
    dirtyFrom: '2026-05',
    closing: sample('2026-04'),
    today: nov20,
    hasFailed: false,
  });
  assert.equal(dirty.status, 'building');
  assert.deepEqual(dirty.status === 'building' && getRebuildRange(dirty.need), {
    from: '2026-05',
    to: '2026-10',
  });
  const none = getHistory({
    startDate: utc(2026, 1, 10),
    dirtyFrom: null,
    closing: null,
    today: nov20,
    hasFailed: false,
  });
  assert.deepEqual(
    none.status === 'building' && getRebuildRange(none.need),
    { from: '2026-01', to: '2026-10' },
    'a plan with no closing builds from its first month',
  );
  const young = getHistory({
    startDate: utc(2026, 11, 2),
    dirtyFrom: null,
    closing: null,
    today: nov20,
    hasFailed: false,
  });
  assert.equal(
    young.status,
    'ready',
    'a plan with nothing closed yet needs no closing',
  );
  assert.deepEqual(
    young.status === 'ready' && young.from,
    nov20 - 180 * DAY_MS,
    'and reads the usual 180 days',
  );
  assert.equal(
    getHistory({
      startDate: null,
      dirtyFrom: null,
      closing: null,
      today: nov20,
      hasFailed: false,
    }).status,
    'ready',
    'a plan with no starting day needs no closing',
  );
  const failedWith = getHistory({
    startDate: utc(2026, 1, 10),
    dirtyFrom: '2026-05',
    closing: sample('2026-04'),
    today: nov20,
    hasFailed: true,
  });
  assert.equal(
    failedWith.status,
    'ready',
    'a rebuild that failed still reads the newest valid closing',
  );
  assert.deepEqual(
    failedWith.status === 'ready' && failedWith.from,
    utc(2026, 5, 1),
  );
  assert.equal(
    getHistory({
      startDate: utc(2026, 1, 10),
      dirtyFrom: null,
      closing: null,
      today: nov20,
      hasFailed: true,
    }).status,
    'failed',
  );
  const cleared = getHistory({
    startDate: utc(2026, 11, 2),
    dirtyFrom: '2026-06',
    closing: null,
    today: nov20,
    hasFailed: false,
  });
  assert.equal(
    cleared.status,
    'building',
    'a dirty plan with nothing to close still clears its mark',
  );
  assert.equal(
    cleared.status === 'building' && getRebuildRange(cleared.need),
    null,
  );
}

{
  // Closings: money that arrives, and a payment that is made, after the month it belongs to still count once.
  const startDate = utc(2024, 7, 3);
  const lineFor = (dayId: string, itemId: string, cents: number) => ({
    lineId: `${dayId}:${itemId}`,
    itemId,
    name: itemId,
    emoji: null,
    tier: 'should' as const,
    demandCents: cents,
    cents,
    shortBy: 0,
    paidBy: [],
    costId: null,
    costName: null,
    repaysFree: false,
  });
  const dayRows = [
    {
      id: 'before',
      expectedOn: utc(2024, 6, 30),
      arrivedOn: utc(2024, 7, 4),
      cents: 5_000,
      itemId: 'billA',
    },
    {
      id: 'middle',
      expectedOn: utc(2024, 7, 15),
      arrivedOn: utc(2024, 7, 15),
      cents: 6_000,
      itemId: 'envA',
    },
    {
      id: 'late',
      expectedOn: utc(2024, 7, 31),
      arrivedOn: utc(2024, 8, 2),
      cents: 7_000,
      itemId: 'envA',
    },
    {
      id: 'early',
      expectedOn: utc(2024, 6, 20),
      arrivedOn: utc(2024, 6, 20),
      cents: 9_000,
      itemId: 'envA',
    },
  ];
  const records = dayRows.map(
    (day) =>
      ({
        id: `${day.id}_confirmed`,
        dayId: day.id,
        createdAt: 1,
        kind: 'confirmed',
        payload: {
          fingerprint: 'x',
          stance: 'conservative',
          arrivedCents: day.cents + 100,
          expectedCents: day.cents + 100,
          freeToSpendCents: 100,
          differences: [],
          lines: [lineFor(day.id, day.itemId, day.cents)],
          before: { arrivedCents: day.cents + 100, freeToSpendCents: 100 },
          changes: [],
          note: null,
        },
      }) as unknown as OpenRecord,
  );
  const mk = (
    id: string,
    kind: 'start' | 'billPaid',
    date: number,
    refId: string | null,
    payload: object,
  ) =>
    ({
      id,
      kind,
      date,
      refId,
      reversesMoveId: null,
      createdAt: 1,
      payload,
    }) as unknown as OpenMove;
  const moves = [
    mk('start_money', 'start', startDate, null, {
      amountCents: 100_000,
      holding: 'money',
    }),
    mk(
      getPaidMoveId('billA', utc(2024, 6, 28), 0),
      'billPaid',
      utc(2024, 6, 28),
      'billA',
      { amountCents: 3_000, paidOn: utc(2024, 7, 5), fromFreeCents: 0 },
    ),
    mk(
      getPaidMoveId('billA', utc(2024, 7, 28), 0),
      'billPaid',
      utc(2024, 7, 28),
      'billA',
      { amountCents: 4_000, paidOn: utc(2024, 8, 3), fromFreeCents: 500 },
    ),
  ];
  const kinds = { billA: 'bill', envA: 'envelope' } as const;
  const monthOf = toMonthKey;
  const entriesIn = (isIn: (month: string) => boolean): ClosingEntries => {
    const monthDays = dayRows.filter((day) => isIn(monthOf(day.expectedOn)));
    return {
      startDate,
      days: monthDays,
      records: records.filter((record) =>
        monthDays.some((day) => day.id === record.dayId),
      ),
      moves: moves.filter(
        (move) => move.kind === 'billPaid' && isIn(monthOf(move.date)),
      ),
      purchases: [],
      billIds: new Set(['billA']),
    };
  };
  const [july] = await buildClosings(['2024-07'], null, async (month) =>
    entriesIn((candidate) => candidate === month),
  );
  const arrivedOn = new Map(dayRows.map((day) => [day.id, day.arrivedOn]));
  const wholeInput = {
    startDate,
    moves,
    records,
    arrivedOn,
    kinds: { ...kinds },
    purchases: [],
  };
  assert.deepEqual(
    deriveBalances({
      ...wholeInput,
      moves: moves.filter((m) => m.kind === 'start'),
      records: [],
      closing: july,
    }),
    deriveBalances(wholeInput),
    'a day expected before the starting month, a late day and both late payments are in the first closing',
  );
  assert.equal(
    july.late.length,
    1,
    'only the day that arrived after July is late',
  );
  const sameKeys = (balances: ReturnType<typeof deriveBalances>) => ({
    ...balances,
    assignedByItem: Object.fromEntries(
      Object.entries(balances.assignedByItem).filter(
        ([, cents]) => cents !== 0,
      ),
    ),
  });
  [utc(2024, 8, 1), utc(2024, 8, 2), utc(2024, 8, 3), utc(2024, 8, 4)].forEach(
    (day) => {
      assert.deepEqual(
        sameKeys(
          deriveBalancesBefore(
            {
              ...wholeInput,
              moves: moves.filter((m) => m.kind === 'start'),
              records: [],
              closing: july,
            },
            day,
          ),
        ),
        sameKeys(deriveBalancesBefore(wholeInput, day)),
        `${new Date(day).toISOString().slice(0, 10)}: the figures as of a day just after the closing leave out what arrived and was paid on or after it`,
      );
    },
  );
}

{
  const look = (
    holdsThrough: number | null,
    problems: Lookahead['problems'] = [],
  ): Lookahead => ({
    hasBills: true,
    holdsThrough,
    problems,
    shortByDay: {},
    firstShortDay: null,
    shortDays: [],
    incomeEndsOn: null,
    due: [],
    dueCosts: [],
    undated: [],
    horizonShort: [],
    steps: [],
  });
  const short = (on: number, name: string, shortBy: number) =>
    ({
      kind: 'short',
      on,
      dayKey: `k${on}`,
      itemId: name,
      costId: null,
      name,
      shortBy,
      isBill: true,
      tier: 'must',
    }) as const;
  const day = utc(2026, 10, 29);
  const rentShort = short(utc(2026, 10, 30), 'Rent', 22000);
  assert.equal(
    isSameLookahead(
      look(day, [rentShort]),
      look(day, [rentShort, short(utc(2026, 11, 2), 'Car', 5000)]),
    ),
    false,
    'a change that makes a second item short is not the same plan',
  );
  const twoShorts = sortProblems([
    short(utc(2026, 11, 2), 'Car', 5000),
    rentShort,
    short(utc(2026, 10, 30), 'Gas', 100),
  ]);
  assert.deepEqual(
    twoShorts.map((problem) => problem.name),
    ['Gas', 'Rent', 'Car'],
    'problems sort by date, then name, the one order everywhere',
  );
  assert.ok(
    describeHoldsChange(
      look(day, [rentShort]),
      look(day, [
        rentShort,
        short(utc(2026, 11, 2), 'Car', 5000),
        short(utc(2026, 11, 3), 'Gas', 100),
      ]),
    )?.includes('1 more item needs a look'),
    'the sentence names the first problem the change causes and counts the other new ones',
  );
  assert.ok(
    !describeHoldsChange(
      look(day, [rentShort]),
      look(day, [rentShort, short(utc(2026, 11, 2), 'Car', 5000)]),
    )?.includes('Rent'),
    'a problem the plan already had is never named as caused by the change',
  );
  const noted = describeHoldsBlocks(
    look(day, [rentShort]),
    look(day, [rentShort, short(utc(2026, 11, 7), 'Phone', 29600)]),
    false,
    {
      [`k${utc(2026, 11, 7)}`]: 'Freelance payment is one-time and brings $120',
    },
  );
  assert.ok(
    noted[0]?.text.includes(
      'Phone $296.00 short on Nov\u00a07th: Freelance payment is one-time and brings $120.',
    ),
    'a short pay that is one-time says why',
  );
  assert.ok(
    describeHoldsChange(
      look(day, []),
      look(day, [rentShort, short(utc(2026, 11, 2), 'Car', 5000)]),
    )?.includes('1 more item needs a look'),
    'the sentence counts the other problems the change creates',
  );
  const onlyCar = describeHoldsChange(
    look(day, [rentShort]),
    look(day, [rentShort, short(utc(2026, 11, 2), 'Car', 5000)]),
  );
  assert.ok(
    onlyCar?.includes('Car') && !onlyCar.includes('more item'),
    "a problem the plan already had is not counted as the change's",
  );
  const text = describeHoldsChange(
    look(day, [short(utc(2026, 10, 30), 'Rent', 22000)]),
    look(day, [short(utc(2026, 10, 30), 'Car', 5000)]),
  );
  assert.ok(
    text?.startsWith('With this change') &&
      !text.includes('holds through') &&
      !text.includes('instead of'),
    'a change that leaves the same last day but a new first problem says only the problem, never that the plan holds through a day',
  );
  assert.ok(
    describeHoldsChange(look(day), look(utc(2026, 11, 12)))?.startsWith(
      'Your plan still covers every bill',
    ),
    'a plan clear before and after says it still covers every bill, never a date that needs its year',
  );
  assert.ok(
    describeHoldsChange(look(day, [rentShort]), look(day))?.startsWith(
      'With this change your plan covers every bill',
    ),
    'a change that clears the last problem says the plan now covers every bill',
  );
  assert.equal(
    describeHoldsBlocks(look(day, [rentShort]), look(day, [rentShort]))[0]
      ?.tone,
    'info',
    'a change that leaves a problem as it was says so without the success colour',
  );
  assert.equal(
    describeHoldsBlocks(look(day, [rentShort]), look(day, [rentShort]))[0]
      ?.standingItemId,
    'Rent',
    'a standing shortfall carries its item, so a note about another item never hides it',
  );
  const eve = rentShort.on - 86_400_000;
  assert.equal(
    describeCoverage(look(day, [{ ...rentShort, isBill: false }]), eve).text,
    'Short tomorrow',
    'the headline counts the first problem from today',
  );
  assert.deepEqual(
    [
      describeCoverage(look(day, [rentShort]), eve).isClear,
      describeCoverage(look(day, [rentShort]), eve, [
        { openDueOn: rentShort.on },
      ]).text,
    ],
    [true, 'Short tomorrow'],
    'a pay’s short share of a bill counts only when the bill itself is short',
  );
  assert.equal(
    describeCoverage(look(day), day).text,
    'Every bill is covered for 12 months',
    'a clear plan reads as a span from today',
  );
}

// A pay's share of a bill: the preview is the day screens' own drafts, one-time pays are left out of a named pay, and a Paid from edit keeps later versions.
{
  const today = utc(2026, 10, 23);
  const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
  const never = { onDate: null, afterCount: null };
  const item = (
    id: string,
    kind: PlanItemDoc['kind'],
    parentId: string | null = null,
  ): PlanItemDoc => ({
    id,
    kind,
    parentId,
    createdAt: 1,
    endedAt: null,
    archivedAt: null,
    heldReleasedOn: null,
    becameItemId: null,
  });
  const version = (
    id: string,
    itemId: string,
    kind: OpenVersion['kind'],
    payload: unknown,
    effectiveFrom = today,
    effectiveUntil: number | null = null,
  ) =>
    ({
      id,
      itemId,
      kind,
      createdAt: 1,
      effectiveFrom,
      effectiveUntil,
      changeId: 'c',
      payload,
    }) as unknown as OpenVersion;
  const weekly: Schedule = { kind: 'weekly', anchor: today, monthDays: [] };
  const free = today + 5 * DAY_MS;
  const dueOn = today + 30 * DAY_MS;
  const rentPayload = (fundedBy: BillFundedBy, cents = 100_000) => ({
    name: 'Rent',
    emoji: null,
    priority: 'must',
    orderIndex: 1,
    amount: exact(cents),
    timing: {
      kind: 'date',
      schedule: { kind: 'once', anchor: dueOn, monthDays: [] },
    },
    ending: never,
    fundedBy,
    stanceOverride: null,
    groupId: null,
  });
  const planItems = [
    item('src', 'source'),
    item('pay', 'payLine', 'src'),
    item('free', 'payLine', 'src'),
    item('rent', 'bill'),
  ];
  const versions = [
    version('vsrc', 'src', 'source', { name: 'Acme', pairings: [] }),
    version('vpay', 'pay', 'payLine', {
      name: 'Paycheck',
      schedule: weekly,
      amount: exact(100_000),
      ending: never,
      stanceOverride: null,
      pairings: [],
    }),
    version('vfree', 'free', 'payLine', {
      name: 'Freelance',
      schedule: { kind: 'once', anchor: free, monthDays: [] },
      amount: exact(30_000),
      ending: never,
      stanceOverride: null,
      pairings: [
        {
          targetItemId: 'rent',
          amount: { kind: 'exact', cents: 30_000 },
          topUpFromAnySource: false,
        },
      ],
    }),
    version('vrent', 'rent', 'bill', rentPayload({ kind: 'suggested' })),
  ];
  const inputs = {
    items: planItems,
    versions,
    openDays: [] as never[],
    stance: 'conservative' as const,
    today,
    heldByItem: {},
    waitingIds: new Set<string>(),
    settledKey: '',
    billProgress: {},
  };
  const coming = buildComingDays(planItems, versions, today);
  const target = coming.find((day) => day.payLineId === 'pay' && day.on > free);
  assert.ok(target, 'there is a repeating pay after the one-time one');
  const shown = previewBillShareView(inputs, {
    kind: 'dayBill',
    day: target,
    billId: 'rent',
    cents: 0,
  });
  assert.ok(shown, 'a pay in the payment window has a preview');
  const layered = [
    {
      id: target.dayKey,
      payLineId: 'pay',
      sourceId: 'src',
      expectedOn: target.on,
      arrivedOn: null,
      confirmedAt: null,
      status: 'draft',
      doneLineIds: [],
      handDoneLineIds: null,
      handUndoneLineIds: null,
      override: {
        pairings: null,
        holdResolutions: {},
        payloads: {},
        billCents: { rent: 0 },
      },
    },
  ] as never[];
  const rentCents = (openDays: never[], dayKey: string) =>
    computeDraftView(
      planItems,
      versions,
      'conservative',
      openDays,
      dayKey,
      today,
      {},
      new Set(),
      '',
      {},
    )?.draft.lines.find((line) => line.itemId === 'rent')?.cents ?? 0;
  assert.ok(
    shown.rows.every(
      (row) =>
        row.beforeCents === rentCents([], row.dayKey) &&
        row.afterCents === rentCents(layered, row.dayKey),
    ),
    'every preview row is the bill line the day screen draws, before and after',
  );
  assert.ok(
    !shown.rows.some((row) => row.dayKey === toDayKey('free', free)),
    'a pay that pays the bill first does not change and is not listed',
  );
  assert.equal(
    rentCents(layered, target.dayKey),
    0,
    'the pinned pay puts in nothing',
  );

  const freeDay = toDayKey('free', free);
  const pinnedFree = [
    {
      id: freeDay,
      payLineId: 'free',
      sourceId: 'src',
      expectedOn: free,
      arrivedOn: null,
      confirmedAt: null,
      status: 'draft',
      doneLineIds: [],
      handDoneLineIds: null,
      handUndoneLineIds: null,
      override: {
        pairings: null,
        holdResolutions: {},
        payloads: {},
        billCents: { rent: 5_000 },
      },
    },
  ] as never[];
  assert.equal(
    rentCents([], freeDay),
    30_000,
    'a pay that pays the bill first puts in what the pairing says',
  );
  assert.equal(
    rentCents(pinnedFree, freeDay),
    5_000,
    "a pay's own figure for the bill replaces what it pays first",
  );

  // A named pay and the pay before it's due never use a one-time pay.
  const winDays = coming.filter((day) => day.on <= dueOn);
  const oneTime = new Set(['free']);
  const lastOne = planBillPayments(
    {
      itemId: 'rent',
      createdAt: 1,
      priority: 'must',
      orderIndex: 1,
      amount: exact(100_000),
      ending: never,
      schedule: { kind: 'once', anchor: dueOn, monthDays: [] },
      fundedBy: { kind: 'lastBefore' },
      oneTimePayLineIds: oneTime,
    },
    winDays,
    dueOn,
  )[0];
  assert.ok(
    lastOne.parts.every((part) => part.day.dayKey.startsWith('pay_')),
    'the pay before it is due is a repeating pay',
  );

  // A Paid from edit keeps a later version and its end.
  const later = today + 40 * DAY_MS;
  const stretchVersions = [
    version(
      'v1',
      'rent',
      'bill',
      rentPayload({ kind: 'suggested' }),
      today,
      later,
    ),
    version(
      'v2',
      'rent',
      'bill',
      rentPayload({ kind: 'suggested' }, 130_000),
      later,
      later + 60 * DAY_MS,
    ),
  ] as never[];
  const stretches = withFundedBy(
    getVersionStretches(stretchVersions, 'rent', today) as never[],
    { kind: 'lastBefore' },
  ) as unknown as {
    payload: { amount: { lowCents: number }; fundedBy: { kind: string } };
    effectiveUntil: number | null;
  }[];
  assert.deepEqual(
    stretches.map((stretch) => [
      stretch.payload.amount.lowCents,
      stretch.payload.fundedBy.kind,
      stretch.effectiveUntil,
    ]),
    [
      [100_000, 'lastBefore', later],
      [130_000, 'lastBefore', later + 60 * DAY_MS],
    ],
    'Paid from changes in every stretch and the later raise and its end stay',
  );
}

// Calendar funding: a period's amount is shared out over the income days that fall in it.
{
  type Period = Parameters<typeof spreadCalendarAmount>[0]['period'];
  type Pay = { dayKey: string; on: number; sourceId?: string | null };
  const spread = (
    period: Period,
    cents: number,
    days: Pay[],
    options: { startsOn?: number | null; prior?: Pay[] } = {},
  ) => [
    ...spreadCalendarAmount(
      { period, cents, startsOn: options.startsOn ?? null },
      days,
      options.prior ?? [],
    ).entries(),
  ];
  const pay = (key: string, on: number): Pay => ({ dayKey: key, on });

  assert.deepEqual(
    spread('monthly', 60_000, [
      pay('a', utc(2026, 6, 5)),
      pay('b', utc(2026, 6, 19)),
    ]),
    [
      ['a', 30_000],
      ['b', 30_000],
    ],
    'a monthly amount over two paydays asks half of each',
  );
  assert.deepEqual(
    spread('monthly', 60_000, [
      pay('a', utc(2026, 1, 2)),
      pay('b', utc(2026, 1, 16)),
      pay('c', utc(2026, 1, 30)),
    ]),
    [
      ['a', 20_000],
      ['b', 20_000],
      ['c', 20_000],
    ],
    'three paydays in a month split it three ways',
  );
  assert.deepEqual(
    spread('monthly', 60_001, [
      pay('c', utc(2026, 1, 30)),
      pay('a', utc(2026, 1, 2)),
      pay('b', utc(2026, 1, 16)),
    ]).sort(),
    [
      ['a', 20_001],
      ['b', 20_000],
      ['c', 20_000],
    ],
    'the odd cent goes to the lowest id, whatever order the days arrive in',
  );
  assert.deepEqual(
    spread('monthly', 60_000, [
      pay('a', utc(2026, 1, 15)),
      pay('b', utc(2026, 3, 10)),
    ]),
    [
      ['a', 60_000],
      ['b', 120_000],
    ],
    'a month with no payday passes its amount to the next payday',
  );
  assert.deepEqual(
    spread('weekly', 10_000, [
      pay('a', utc(2026, 1, 2)),
      pay('b', utc(2026, 1, 16)),
      pay('c', utc(2026, 1, 30)),
    ]),
    [
      ['a', 10_000],
      ['b', 20_000],
      ['c', 20_000],
    ],
    'a weekly amount over a biweekly payday asks two weeks of it each time after the first',
  );
  assert.deepEqual(
    spread('every2Weeks', 50_000, [
      pay('a', utc(2026, 1, 2)),
      pay('b', utc(2026, 1, 16)),
      pay('c', utc(2026, 1, 30)),
    ]),
    [
      ['a', 50_000],
      ['b', 50_000],
      ['c', 50_000],
    ],
    'a two-week amount over a biweekly payday asks the whole amount each time',
  );
  assert.deepEqual(
    spread('yearly', 120_000, [
      pay('a', utc(2026, 6, 5)),
      pay('b', utc(2026, 12, 4)),
      pay('c', utc(2027, 1, 1)),
    ]),
    [
      ['a', 60_000],
      ['b', 60_000],
      ['c', 120_000],
    ],
    'a yearly amount is shared over the paydays of its calendar year',
  );
  assert.deepEqual(
    spread('twiceMonthly', 30_000, [
      pay('a', utc(2026, 6, 15)),
      pay('b', utc(2026, 6, 16)),
      pay('c', utc(2026, 6, 30)),
    ]),
    [
      ['a', 30_000],
      ['b', 15_000],
      ['c', 15_000],
    ],
    'twice a month splits at the 15th and the 16th',
  );
  assert.deepEqual(
    spread(
      'monthly',
      60_000,
      [
        pay('a', utc(2026, 6, 5)),
        pay('b', utc(2026, 6, 19)),
        pay('c', utc(2026, 7, 3)),
        pay('d', utc(2026, 7, 17)),
      ],
      { startsOn: utc(2026, 6, 10) },
    ),
    [
      ['b', 60_000],
      ['c', 30_000],
      ['d', 30_000],
    ],
    'a rule that starts mid-period asks its whole amount of the days left and leaves earlier days alone',
  );
  assert.deepEqual(
    spread('monthly', 60_000, [pay('b', utc(2026, 6, 19))], {
      prior: [pay('a', utc(2026, 6, 5))],
    }),
    [['b', 30_000]],
    'an earlier payday of the period takes its share first',
  );

  const zone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  const march1 = utc(2026, 3, 1);
  assert.notEqual(
    getPeriodIndex('monthly', march1),
    getPeriodIndex('monthly', march1 - DAY_MS),
    'a date-only first of the month is in its own month west of UTC',
  );
  assert.equal(getPeriodStart('monthly', utc(2026, 3, 20)), march1);
  assert.equal(getPeriodIndex('yearly', utc(2027, 1, 1)), 2027);
  assert.equal(getPeriodStart('weekly', utc(2026, 1, 2)), utc(2025, 12, 29));
  assert.equal(
    getPeriodIndex('twiceMonthly', utc(2026, 6, 15)) + 1,
    getPeriodIndex('twiceMonthly', utc(2026, 6, 16)),
    'the 15th and the 16th are different halves west of UTC',
  );
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;

  const calendarRule = (
    cents: number,
    period: Period = 'monthly',
    sourceId?: string,
  ): FundingRule => ({
    amount: { kind: 'exact', cents },
    cadence: { kind: 'calendar', period, startsOn: null },
    ...(sourceId === undefined ? {} : { sourceId }),
  });
  const pays = [
    { dayKey: 'k1', on: utc(2026, 6, 5), sourceId: 'src-a' },
    { dayKey: 'k2', on: utc(2026, 6, 19), sourceId: 'src-b' },
  ];
  const plannedDays = pays.map((p) => ({
    ...p,
    amount: { lowCents: 100_000, highCents: 100_000 },
  }));
  const envelopeOf = (funding: FundingRule) => ({
    itemId: 'rent',
    createdAt: 1,
    priority: 'must' as const,
    orderIndex: 1,
    funding,
  });
  assert.deepEqual(
    buildDemands(plannedDays, pays, [envelopeOf(calendarRule(60_000))]).map(
      (d) => [d.dayKey, d.cents, d.cadence, d.ask.kind],
    ),
    [
      ['k1', 30_000, 'monthly', 'exact'],
      ['k2', 30_000, 'monthly', 'exact'],
    ],
    'a monthly envelope asks its share on each payday and says which cadence it is',
  );
  assert.deepEqual(
    buildDemands(plannedDays, pays, [
      envelopeOf(calendarRule(60_000, 'monthly', 'src-a')),
    ]).map((d) => [d.dayKey, d.cents]),
    [['k1', 60_000]],
    "a rule that names a source counts only that source's pays",
  );
  assert.deepEqual(
    buildDemands(plannedDays, pays, [
      envelopeOf({
        amount: { kind: 'exact', cents: 5_000 },
        cadence: { kind: 'everyIncomeDay' },
      }),
    ]).map((d) => [d.dayKey, d.cents, d.cadence]),
    [
      ['k1', 5_000, 'everyIncomeDay'],
      ['k2', 5_000, 'everyIncomeDay'],
    ],
    'a rule written before calendar cadences asks per income day as it did',
  );

  const goalDays = [
    ['k1', utc(2026, 6, 5)],
    ['k2', utc(2026, 6, 19)],
    ['k3', utc(2026, 7, 3)],
  ].map(([dayKey, on]) => ({
    dayKey: String(dayKey),
    on: Number(on),
    moneyCents: 100_000,
    sourceId: null,
    amount: { lowCents: 100_000, highCents: 100_000 },
  }));
  assert.deepEqual(
    planGoalContributions(
      { targetCents: 70_000, heldCents: 0, funding: calendarRule(60_000) },
      goalDays,
    ).map((part) => [part.day.dayKey, part.cents]),
    [
      ['k1', 30_000],
      ['k2', 30_000],
      ['k3', 10_000],
    ],
    'a calendar goal stops at its target',
  );
  const idle = {
    targetCents: 70_000,
    targetDate: utc(2026, 8, 1),
    heldCents: 0,
    funding: {
      amount: { kind: 'exact', cents: 0 },
      cadence: { kind: 'none' },
    } as FundingRule,
  };
  assert.deepEqual(
    planGoalContributions(idle, goalDays),
    [],
    'a goal that is not being added to asks nothing',
  );
  const idlePace = getPace(idle, goalDays);
  assert.equal(idlePace.state, null, 'it has no pace state');
  assert.equal(idlePace.reachedOn, null, 'and never reaches its target');
  assert.deepEqual(
    buildDemands(goalDays, goalDays, [], [], 0, [
      { ...idle, itemId: 'g', createdAt: 1, priority: 'should', orderIndex: 1 },
    ]),
    [],
    'and the draft has no line for it',
  );
  const calendarPace = getPace(
    { ...idle, funding: calendarRule(60_000) },
    goalDays.slice(1),
    [goalDays[0]],
  );
  assert.equal(
    calendarPace.plannedByDateCents,
    70_000,
    'a calendar goal counts an earlier payday of the period when it works out the pace',
  );
  const lateStart: FundingRule = {
    amount: { kind: 'exact', cents: 60_000 },
    cadence: {
      kind: 'calendar',
      period: 'monthly',
      startsOn: utc(2026, 11, 10),
    },
  };
  const novDays = [
    { dayKey: 'n1', on: utc(2026, 11, 1) },
    { dayKey: 'n2', on: utc(2026, 11, 20) },
  ].map((entry) => ({
    ...entry,
    moneyCents: 100_000,
    sourceId: null,
    amount: { lowCents: 100_000, highCents: 100_000 },
  }));
  assert.deepEqual(
    buildDemands(novDays, novDays, [envelopeOf(lateStart)]).map((d) => [
      d.dayKey,
      d.cents,
    ]),
    [
      ['n1', 0],
      ['n2', 60_000],
    ],
    'an income day before a calendar rule starts asks nothing, not the full amount',
  );
  assert.deepEqual(
    planGoalContributions(
      { targetCents: 90_000, heldCents: 0, funding: lateStart },
      novDays,
    ).map((part) => [part.day.dayKey, part.cents]),
    [['n2', 60_000]],
    'and a goal on that rule adds nothing on it',
  );
  const farDays = [
    { dayKey: 'f0', on: utc(2026, 1, 5) },
    { dayKey: 'f1', on: utc(2026, 1, 5) + 1_500 * 7 * DAY_MS },
  ];
  const farSpread = spreadCalendarAmount(
    { period: 'weekly', startsOn: null, cents: 10_000 },
    farDays,
  );
  assert.deepEqual(
    farDays.map((day) => farSpread.get(day.dayKey)),
    [10_000, 15_000_000],
    'a span of 1,500 periods is walked to its last day, not cut at 1,200, and the empty periods pass their amounts on',
  );
  assert.equal(describeFunding(calendarRule(60_000)), '$600.00 a month');
  assert.equal(
    describeFunding(idle.funding, [], 'goal'),
    'not saving for it yet',
  );
  assert.equal(describeFunding(idle.funding), 'nothing goes in for now');
  assert.equal(
    describeFunding({
      amount: { kind: 'exact', cents: 5_000 },
      cadence: { kind: 'everyIncomeDay' },
    }),
    '$50.00 every income day',
    'a legacy rule reads as it did',
  );
}

// B1 (round 7): a correction, a schedule move and a pairing to an item that went away.
{
  const start = Date.UTC(2026, 0, 1);
  const on = (days: number) => start + days * DAY_MS;
  const kinds = { rent: 'bill' } as const;
  const startMoney: OpenMove = {
    id: 'start_money',
    kind: 'start',
    date: start,
    refId: null,
    reversesMoveId: null,
    createdAt: 1,
    payload: { amountCents: 0, holding: 'money' },
  };
  const rentLine = (dayId: string, cents: number) => ({
    lineId: dayId + ':rent',
    itemId: 'rent',
    name: 'Rent',
    emoji: null,
    tier: 'must' as const,
    demandCents: cents,
    cents,
    shortBy: 0,
    paidBy: [],
    costId: null,
    costName: null,
    repaysFree: false,
  });
  const confirmedDay = (dayId: string, arrived: number, rent: number) =>
    ({
      id: dayId + '_confirmed',
      dayId,
      createdAt: 2,
      kind: 'confirmed',
      payload: {
        fingerprint: 'x',
        stance: 'conservative',
        arrivedCents: arrived,
        expectedCents: arrived,
        freeToSpendCents: arrived - rent,
        differences: [],
        lines: [rentLine(dayId, rent)],
      },
    }) satisfies OpenRecord;
  const corrected = (dayId: string, arrived: number, rent: number) =>
    ({
      id: dayId + '_confirmed_corrected',
      dayId,
      createdAt: 9,
      kind: 'correction',
      supersedesId: dayId + '_confirmed',
      payload: {
        ...buildCorrection({
          base: toSplit(confirmedDay(dayId, arrived, 100_000)),
          arrivedCents: arrived,
          edits: { [dayId + ':rent']: rent },
          note: null,
        }),
      },
    }) satisfies OpenRecord;
  const paidMove = (
    id: string,
    dueOn: number,
    paidOn: number,
    fromFreeCents: number,
  ): OpenMove => ({
    id,
    kind: 'billPaid',
    date: dueOn,
    refId: 'rent',
    reversesMoveId: null,
    createdAt: 5,
    payload: { amountCents: 100_000, paidOn, fromFreeCents },
  });
  const days = new Map([
    ['d1', on(1)],
    ['d2', on(10)],
  ]);
  const balancesOf = (records: OpenRecord[], moves: OpenMove[]) =>
    deriveBalances({
      startDate: start,
      moves: [startMoney, ...moves],
      records,
      arrivedOn: days,
      expectedOn: days,
      kinds,
    });
  const paid1 = paidMove('paid_rent_1', on(5), on(2), 0);
  const before = balancesOf([confirmedDay('d1', 150_000, 100_000)], [paid1]);
  assert.equal(
    before.freeToSpendCents,
    50_000,
    'B1: paying the rent leaves the day’s leftover',
  );
  const records = [
    confirmedDay('d1', 150_000, 100_000),
    corrected('d1', 150_000, 60_000),
  ];
  const after = balancesOf(records, [paid1]);
  assert.equal(
    after.assignedToBillsCents,
    0,
    'B1: lowering the rent line of a paid payment never leaves the bill holding less than nothing',
  );
  assert.equal(
    after.freeToSpendCents,
    50_000,
    'B1: the cut paid part of the rent from Free to Spend, so Free to Spend is what the money left after the payment, not up by the cut',
  );
  assert.equal(
    after.freeToSpendCents,
    after.moneyOnHandCents - after.assignedToBillsCents,
    'B1: and Free to Spend is still money on hand less what is held',
  );
  const progress = deriveBillProgress(
    records,
    days,
    [startMoney, paid1],
    start,
    null,
  );
  assert.deepEqual(
    progress.rent.paid.map((payment) => payment.fromFreeCents),
    [40_000],
    'B1: the paid mark says the $400 the correction took off came from Free to Spend',
  );
  const twoDays = [...records, confirmedDay('d2', 150_000, 50_000)];
  assert.equal(
    balancesOf(twoDays, [paid1]).assignedToBillsCents,
    50_000,
    'B1: what a later day sets aside for the next payment stays held, not used to cover the earlier cut',
  );
  const paid2 = paidMove('paid_rent_2', on(35), on(30), 50_000);
  assert.equal(
    balancesOf(twoDays, [paid1, paid2]).assignedToBillsCents,
    0,
    'B1: and the next payment uses it up',
  );
  assert.equal(
    balancesOf(
      [confirmedDay('d1', 150_000, 100_000), corrected('d1', 150_000, 120_000)],
      [paid1],
    ).assignedToBillsCents,
    20_000,
    'B1: raising the line of a paid payment holds the extra for the bill',
  );
  const closed = buildClosing('2026-01', null, {
    startDate: start,
    days: [{ id: 'd1', expectedOn: on(1), arrivedOn: on(1) }],
    records,
    moves: [paid1],
    purchases: [],
    billIds: new Set(['rent']),
  });
  const fromClosing = deriveBalances({
    startDate: start,
    moves: [startMoney],
    records: [],
    arrivedOn: new Map(),
    kinds,
    closing: closed,
  });
  assert.deepEqual(
    [fromClosing.freeToSpendCents, fromClosing.assignedToBillsCents],
    [after.freeToSpendCents, after.assignedToBillsCents],
    'B1: a closing over the corrected day and the payment gives the same figures as the ledger',
  );
}

// B1 (round 7): a moved schedule keeps what was paid and what the person chose for a day.
{
  const monthlyOn = (anchor: number): Schedule => ({
    kind: 'monthly',
    anchor,
    monthDays: [new Date(anchor).getUTCDate()],
  });
  const incomeDays = Array.from({ length: 6 }, (_, index) => ({
    dayKey: 'pay_' + index,
    on: utc(2026, 10, 25) + index * 14 * DAY_MS,
  }));
  const paidNov1 = {
    moveId: 'paid_rent_20261101',
    dueOn: utc(2026, 11, 1),
    amountCents: 100_000,
    paidOn: utc(2026, 10, 28),
    fromFreeCents: 0,
    cardId: null,
  };
  const paidOct1 = {
    moveId: 'paid_rent_20261001',
    dueOn: utc(2026, 10, 1),
    amountCents: 100_000,
    paidOn: utc(2026, 10, 1),
    fromFreeCents: 0,
    cardId: null,
  };
  const rentOn = (anchor: number): DraftBillInput => ({
    itemId: 'rent',
    createdAt: 1,
    priority: 'must',
    orderIndex: 1,
    amount: { lowCents: 100_000, highCents: 100_000 },
    stanceOverride: null,
    schedule: monthlyOn(anchor),
    ending: NEVER,
    fundedBy: { kind: 'suggested' },
    progress: { funded: [], paid: [paidOct1, paidNov1] },
  });
  const paidDues = (anchor: number) =>
    planBillPayments(rentOn(anchor), incomeDays, utc(2027, 2, 1))
      .filter((payment) => payment.paid !== null)
      .map((payment) => [toDayStamp(payment.dueOn), payment.paid?.moveId]);
  assert.deepEqual(
    paidDues(utc(2026, 10, 1)),
    [
      ['20261001', 'paid_rent_20261001'],
      ['20261101', 'paid_rent_20261101'],
    ],
    'B1: a paid payment reads paid on its own due date',
  );
  assert.deepEqual(
    paidDues(utc(2026, 10, 5)),
    [
      ['20261005', 'paid_rent_20261001'],
      ['20261105', 'paid_rent_20261101'],
    ],
    'B1: moving the due date from the 1st to the 5th keeps each paid mark on its payment',
  );
  assert.deepEqual(
    paidDues(utc(2026, 10, 28)),
    [['20261028', 'paid_rent_20261101']],
    'B1: moving it to the 28th takes the Nov 1st mark to Oct 28th, the payment it became, and never marks a payment nobody paid',
  );
  assert.deepEqual(
    [
      ...matchMovedDates(
        [utc(2026, 1, 1), utc(2026, 2, 1)],
        [utc(2026, 5, 1), utc(2026, 6, 1)],
      ),
    ],
    [],
    'B1: a date far from every new one moves nowhere',
  );
  assert.deepEqual(
    [...matchMovedDates([utc(2026, 11, 20)], [utc(2026, 11, 22)])],
    [[utc(2026, 11, 20), utc(2026, 11, 22)]],
    'B1: a one-time date moved two days follows to its new date',
  );
  assert.deepEqual(
    [...matchMovedDates([utc(2026, 9, 1)], [utc(2026, 11, 22)])],
    [],
    'B1: but not from months away',
  );

  const comingOf = (dates: number[]): ComingDay[] =>
    dates.map((on) => ({
      dayKey: toDayKey('job', on),
      payLineId: 'job',
      sourceId: 'src',
      on,
      sourceName: 'Job',
      payLineName: 'Job',
      amount: { lowCents: 100_000, highCents: 100_000 },
      stanceOverride: null,
    }));
  const biweeklyFrom = (first: number) =>
    Array.from({ length: 4 }, (_, index) => first + index * 14 * DAY_MS);
  const before = comingOf(biweeklyFrom(utc(2026, 11, 6)));
  const after = comingOf(biweeklyFrom(utc(2026, 11, 7)));
  const ownDay = (
    on: number,
    status: OpenDay['status'] = 'draft',
  ): OpenDay => ({
    id: toDayKey('job', on),
    payLineId: 'job',
    sourceId: 'src',
    expectedOn: on,
    arrivedOn: null,
    confirmedAt: null,
    status,
    doneLineIds: [],
    handDoneLineIds: [],
    handUndoneLineIds: [],
    moveNotes: {},
    override: {
      pairings: null,
      holdResolutions: { rent: 'leaveShort' },
      payloads: {},
      billCents: {},
      horizonCents: null,
    },
  });
  const carry = planOverrideCarry([ownDay(utc(2026, 11, 20))], before, after);
  assert.deepEqual(
    carry.carried.map((entry) => [entry.from.id, entry.to.dayKey]),
    [[toDayKey('job', utc(2026, 11, 20)), toDayKey('job', utc(2026, 11, 21))]],
    'B1: a day the person changed moves its choices with it when its payday moves a day',
  );
  assert.deepEqual(carry.stranded, [], 'B1: and nothing is left behind');
  const monthlyAfter = comingOf([utc(2026, 12, 15)]);
  const lost = planOverrideCarry(
    [ownDay(utc(2026, 11, 20))],
    before,
    monthlyAfter,
  );
  assert.deepEqual(
    lost.stranded.map((day) => day.id),
    [toDayKey('job', utc(2026, 11, 20))],
    'B1: a day with no new date near it is listed as left behind, not dropped without a word',
  );
  assert.deepEqual(
    planOverrideCarry([ownDay(utc(2026, 11, 20))], before, before),
    { carried: [], stranded: [] },
    'B1: a change that keeps the dates moves nothing',
  );
}

// B1 (round 7): a pairing never sends a target more than it still needs.
{
  const on = utc(2026, 11, 6);
  const payday = (pairings: DraftDayInput['pairings']): DraftDayInput => ({
    dayKey: 'job_20261106',
    sourceId: 'src',
    on,
    amount: { lowCents: 200_000, highCents: 200_000 },
    pairings,
  });
  const goal = (heldCents: number): DraftGoalInput => ({
    itemId: 'trip',
    createdAt: 1,
    priority: 'should',
    orderIndex: 1,
    funding: {
      amount: { kind: 'exact', cents: 0 },
      cadence: { kind: 'everyIncomeDay' },
    },
    targetCents: 100_000,
    heldCents,
  });
  const rent = (paid: boolean): DraftBillInput => ({
    itemId: 'rent',
    createdAt: 1,
    priority: 'must',
    orderIndex: 1,
    amount: { lowCents: 120_000, highCents: 120_000 },
    stanceOverride: null,
    schedule: { kind: 'monthly', anchor: utc(2026, 11, 15), monthDays: [15] },
    ending: NEVER,
    fundedBy: { kind: 'suggested' },
    progress: {
      funded: [{ dayKey: 'old', on: utc(2026, 10, 25), cents: 30_000 }],
      paid: paid
        ? [
            {
              moveId: 'paid_rent_20261115',
              dueOn: utc(2026, 11, 15),
              amountCents: 120_000,
              paidOn: utc(2026, 11, 1),
              fromFreeCents: 90_000,
              cardId: null,
            },
          ]
        : [],
    },
  });
  const draftWith = (
    pairing: Pairing,
    goals: DraftGoalInput[],
    bills: DraftBillInput[],
  ) =>
    buildDraft({
      days: [payday({ day: null, payLine: [pairing], source: [] })],
      plan: {
        envelopes: [],
        bills,
        goals,
        horizon: utc(2027, 6, 1),
        incomeDays: [{ dayKey: 'job_20261106', on, moneyCents: 200_000 }],
      },
      stance: 'conservative',
      overrides: { dayCents: {} },
    });
  const toTrip: Pairing = {
    targetItemId: 'trip',
    amount: { kind: 'exact', cents: 50_000 },
    topUpFromAnySource: false,
  };
  const lineOf = (draft: ReturnType<typeof buildDraft>, itemId: string) =>
    draft.lines.find((line) => line.itemId === itemId)?.cents ?? 0;
  const nearly = draftWith(toTrip, [goal(80_000)], []);
  assert.equal(
    lineOf(nearly, 'trip'),
    20_000,
    'B1: a $500 pairing to a goal $200 from its target sends $200',
  );
  assert.equal(
    nearly.freeToSpend.cents,
    180_000,
    'B1: and the rest of the pay stays with the day',
  );
  assert.equal(
    lineOf(draftWith(toTrip, [goal(100_000)], []), 'trip'),
    0,
    'B1: a goal at its target gets nothing from a pairing',
  );
  const toRent: Pairing = {
    targetItemId: 'rent',
    amount: { kind: 'exact', cents: 150_000 },
    topUpFromAnySource: false,
  };
  assert.equal(
    lineOf(draftWith(toRent, [], [rent(false)]), 'rent'),
    90_000,
    'B1: a pairing to a bill sends what its next payment still needs, not more',
  );
  assert.equal(
    lineOf(draftWith(toRent, [], [rent(true)]), 'rent'),
    0,
    'B1: a pairing to a bill already marked paid sends nothing',
  );
  assert.equal(
    lineOf(
      draftWith({ ...toTrip, amount: { kind: 'rest' } }, [goal(80_000)], []),
      'trip',
    ),
    20_000,
    'B1: a pairing that takes the rest stops at what the goal needs',
  );
}

// B1 (round 7): money held for an item that stopped for good is Free to Spend again.
{
  const start = utc(2026, 1, 1);
  const startOf = (
    id: string,
    refId: string | null,
    cents: number,
    holding: 'money' | 'goal' | 'bill',
  ): OpenMove => ({
    id,
    kind: 'start',
    date: start,
    refId,
    reversesMoveId: null,
    createdAt: 1,
    payload: { amountCents: cents, holding },
  });
  const input = {
    startDate: start,
    moves: [
      startOf('m', null, 100_000, 'money'),
      startOf('g', 'trip', 30_000, 'goal'),
      startOf('b', 'rent', 20_000, 'bill'),
    ],
    records: [],
    arrivedOn: new Map<string, number>(),
    kinds: { trip: 'goal', rent: 'bill' } as const,
  };
  assert.equal(
    deriveBalances(input).freeToSpendCents,
    50_000,
    'B1: a goal and a bill hold their money',
  );
  const archived = deriveBalances({
    ...input,
    releasedFrom: { trip: utc(2026, 3, 1) },
    asOf: utc(2026, 3, 1),
  });
  assert.deepEqual(
    [
      archived.freeToSpendCents,
      archived.assignedToGoalsCents,
      archived.assignedByItem.trip,
    ],
    [80_000, 0, 30_000],
    'B1: from the day a goal is archived its $300 is Free to Spend, and the goal still shows what it held',
  );
  assert.equal(
    deriveBalances({
      ...input,
      releasedFrom: { rent: utc(2026, 3, 2) },
      asOf: utc(2026, 3, 1),
    }).freeToSpendCents,
    50_000,
    'B1: a bill that ends after today still holds its money until the day after its last day',
  );
  assert.equal(
    deriveBalancesBefore(
      {
        ...input,
        releasedFrom: { trip: utc(2026, 3, 1) },
        asOf: utc(2026, 4, 1),
      },
      utc(2026, 2, 1),
    ).freeToSpendCents,
    50_000,
    'B1: a figure as of a day before the archive still counts the goal as holding it',
  );
}

// Cards (Issue 50): a reserve per card, bills paid by card, and paying a card off.
{
  const start = Date.UTC(2026, 9, 1);
  const day = (n: number) => start + n * 86_400_000;
  const move = (
    id: string,
    kind: OpenMove['kind'],
    on: number,
    refId: string | null,
    payload: object,
    reversesMoveId: string | null = null,
  ) =>
    ({
      id,
      kind,
      date: on,
      refId,
      reversesMoveId,
      createdAt: on,
      payload,
    }) as unknown as OpenMove;
  const purchase = (
    id: string,
    on: number,
    envelopeId: string,
    cents: number,
    paidByCardId: string | null,
  ): OpenPurchase => ({
    id,
    date: on,
    source: 'manual',
    status: null,
    accountId: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    emailEventId: null,
    emailWaiting: null,
    emailWaitUntil: null,
    wasPending: null,
    category: null,
    ruleId: null,
    needsHome: false,
    createdAt: on,
    updatedAt: on,
    amountCents: cents,
    merchant: null,
    label: null,
    note: null,
    lines: toChosenLines([{ envelopeId, cents }]),
    refundOfId: null,
    paidByCardId,
    link: null,
    receiptText: null,
    expenseId: null,
  });
  const starts = [
    move('s-money', 'start', start, null, {
      amountCents: 100_000,
      holding: 'money',
    }),
    move('s-food', 'start', start, 'food', {
      amountCents: 10_000,
      holding: 'envelope',
    }),
    move('s-rent', 'start', start, 'rent', {
      amountCents: 8_000,
      holding: 'bill',
    }),
    move('s-venture', 'start', start, 'venture', {
      amountCents: 2_500,
      holding: 'card',
    }),
  ];
  const kinds = {
    food: 'envelope',
    rent: 'bill',
    venture: 'card',
    freedom: 'card',
  } as const;
  const base = {
    startDate: start,
    moves: starts,
    records: [],
    arrivedOn: new Map<string, number>(),
    kinds,
  };
  const before = deriveBalances(base);
  assert.equal(
    before.reserveByCard.venture,
    2_500,
    'what the card owed at the start',
  );
  assert.equal(before.moneyOnHandCents, 100_000);
  assert.equal(
    before.freeToSpendCents,
    100_000 - 10_000 - 8_000 - 2_500,
    'what a card owes is spoken for',
  );
  assert.equal(
    before.assignedByItem.venture,
    undefined,
    'a card is not an envelope',
  );

  const charged = deriveBalances({
    ...base,
    purchases: [purchase('p1', day(2), 'food', 4_000, 'venture')],
  });
  assert.equal(
    charged.assignedByItem.food,
    6_000,
    'the envelope goes down as in cash',
  );
  assert.equal(
    charged.reserveByCard.venture,
    6_500,
    'and the card waits for it',
  );
  assert.equal(
    charged.moneyOnHandCents,
    100_000,
    'a card purchase leaves the cash where it is',
  );
  assert.equal(
    charged.freeToSpendCents,
    before.freeToSpendCents,
    'a card purchase is not counted twice in Free to Spend',
  );
  const cash = deriveBalances({
    ...base,
    purchases: [purchase('p1', day(2), 'food', 4_000, null)],
  });
  assert.equal(
    cash.freeToSpendCents,
    charged.freeToSpendCents,
    'paid by card or in cash, Free to Spend is the same',
  );

  const over = deriveBalances({
    ...base,
    purchases: [purchase('p1', day(2), 'food', 13_000, 'venture')],
  });
  assert.equal(
    over.freeToSpendCents,
    before.freeToSpendCents - 3_000,
    'an overspend on a card draws Free to Spend by the overspend, as in cash',
  );

  const payoff = move('pay1', 'cardPayment', day(5), 'venture', {
    amountCents: 6_500,
  });
  const paid = deriveBalances({
    ...base,
    moves: [...starts, payoff],
    purchases: [purchase('p1', day(2), 'food', 4_000, 'venture')],
  });
  assert.equal(paid.reserveByCard.venture, 0);
  assert.equal(
    paid.moneyOnHandCents,
    93_500,
    'paying the card spends the cash',
  );
  assert.equal(
    paid.freeToSpendCents,
    charged.freeToSpendCents,
    'paying a card off leaves Free to Spend where it was',
  );

  const overpaid = deriveBalances({
    ...base,
    moves: [
      ...starts,
      move('pay2', 'cardPayment', day(5), 'venture', { amountCents: 8_000 }),
    ],
    purchases: [purchase('p1', day(2), 'food', 4_000, 'venture')],
  });
  assert.equal(overpaid.reserveByCard.venture, -1_500);
  assert.equal(
    overpaid.assignedToCardsCents,
    0,
    'an overpaid card counts as zero',
  );
  assert.equal(
    overpaid.freeToSpendCents,
    charged.freeToSpendCents - 1_500,
    'paying more than a card waits for comes out of Free to Spend',
  );

  const undone = deriveBalances({
    ...base,
    moves: [
      ...starts,
      payoff,
      move(
        'unpay1',
        'cardPayment',
        day(5),
        'venture',
        { amountCents: 6_500 },
        'pay1',
      ),
    ],
    purchases: [purchase('p1', day(2), 'food', 4_000, 'venture')],
  });
  assert.deepEqual(undone, charged, 'an undone payment is as if never made');

  const billOnCard = deriveBalances({
    ...base,
    moves: [
      ...starts,
      move('paid_rent', 'billPaid', day(1), 'rent', {
        amountCents: 8_000,
        paidOn: day(1),
        fromFreeCents: 0,
        cardId: 'freedom',
      }),
    ],
  });
  assert.equal(billOnCard.assignedByItem.rent, 0, 'the bill is paid');
  assert.equal(
    billOnCard.reserveByCard.freedom,
    8_000,
    'and its card waits for it',
  );
  assert.equal(billOnCard.moneyOnHandCents, 100_000, 'the cash stays put');
  assert.equal(billOnCard.freeToSpendCents, before.freeToSpendCents);

  assert.equal(
    deriveBalancesBefore(
      { ...base, moves: [...starts, payoff], purchases: [] },
      day(5),
    ).reserveByCard.venture,
    2_500,
    'a payment on or after the day is not counted before it',
  );

  // A closing over the month gives the same figures as the replay.
  const ledger = {
    moves: [...starts, payoff],
    purchases: [purchase('p1', day(2), 'food', 4_000, 'venture')],
  };
  const closed = decodeClosing(
    toMonthKey(start),
    encodeClosing(
      buildClosing(toMonthKey(start), null, {
        startDate: start,
        days: [],
        records: [],
        ...ledger,
        billIds: new Set(['rent']),
      }),
    ),
  );
  assert.deepEqual(
    deriveBalances({ ...base, moves: starts, closing: closed }),
    deriveBalances({ ...base, ...ledger }),
    'cards: a closing equals the replay',
  );
  // Where is your money now? adds what cards owe (read at Track) to the money read at the current level.
  const lineUp = (moves: OpenMove[]) => {
    const plan = deriveBalances({ ...base, moves, isCountingCards: false });
    const track = deriveBalances({ ...base, moves });
    return (
      plan.moneyOnHandCents +
      plan.uncountedCardCashCents -
      plan.assignedToBillsCents -
      plan.assignedToEnvelopesCents -
      plan.assignedToGoalsCents -
      track.assignedToCardsCents
    );
  };
  const rentOnCard = move('paid_rent_2', 'billPaid', day(1), 'rent', {
    amountCents: 8_000,
    paidOn: day(1),
    fromFreeCents: 0,
    cardId: 'freedom',
  });
  [
    [...starts, rentOnCard],
    [
      ...starts,
      rentOnCard,
      move('payf', 'cardPayment', day(3), 'freedom', { amountCents: 5_000 }),
    ],
  ].forEach((moves, index) => {
    assert.equal(
      lineUp(moves),
      deriveBalances({ ...base, moves }).freeToSpendCents,
      `a line-up at Plan starts from the Free to Spend tracking would show (${index + 1})`,
    );
  });

  const closedBill = decodeClosing(
    toMonthKey(start),
    encodeClosing(
      buildClosing(toMonthKey(start), null, {
        startDate: start,
        days: [],
        records: [],
        moves: [rentOnCard],
        purchases: [],
        billIds: new Set(['rent']),
      }),
    ),
  );
  const fromClosing = deriveBalances({
    ...base,
    closing: withoutSpending(closedBill),
    isCountingCards: false,
  });
  assert.equal(
    fromClosing.moneyOnHandCents + fromClosing.uncountedCardCashCents,
    deriveBalances({ ...base, moves: [...starts, rentOnCard] })
      .moneyOnHandCents,
    'a bill charged to a card in a closed month still comes back at Plan',
  );

  const atPlan = (moves: OpenMove[]) =>
    deriveBalances({
      ...base,
      moves,
      closing: withoutSpending(closed),
      isCountingCards: false,
    });
  assert.deepEqual(
    atPlan(starts).reserveByCard,
    {},
    'cards are part of tracking: at Plan nothing waits on one',
  );
  assert.equal(
    atPlan([...starts, payoff]).freeToSpendCents,
    atPlan(starts).freeToSpendCents,
    'a card payment does not move Free to Spend at Plan either',
  );
  assert.equal(
    deriveBalances({ ...base, isCountingCards: false }).freeToSpendCents,
    100_000 - 10_000 - 8_000,
    'at Plan what a card owed at the start is left out',
  );
}

// Cards round 2: due days and a card's history.
{
  const card = (id: string, dueDay: number | null) => ({
    id,
    issuer: 'Chase',
    name: null,
    dueDay,
    createdAt: 1,
    updatedAt: 1,
    archivedAt: null,
    linkId: null,
  });
  const d = (y: number, m: number, day: number) => Date.UTC(y, m - 1, day);
  assert.equal(
    getNextDueOn(31, d(2027, 2, 10)),
    d(2027, 2, 28),
    'the 31st in February is its last day',
  );
  assert.equal(
    getNextDueOn(14, d(2026, 11, 14)),
    d(2026, 11, 14),
    'due today is today',
  );
  assert.equal(getNextDueOn(14, d(2026, 11, 15)), d(2026, 12, 14));
  assert.equal(
    getNextDueOn(5, d(2026, 12, 20)),
    d(2027, 1, 5),
    'past the day in December is next January',
  );
  assert.equal(getNextDueOn(null, d(2026, 11, 15)), null);
  const today = d(2026, 11, 1);
  const due = getDueCards(
    [card('a', 8), card('b', 9), card('c', 3), card('d', null), card('e', 2)],
    { a: 1_000, b: 500, c: 200, d: 900, e: 0 },
    [],
    today,
    7,
    today,
  );
  assert.deepEqual(
    due.map((entry) => [entry.card.id, entry.inDays]),
    [
      ['c', 2],
      ['a', 7],
    ],
    'due within 7 days with money waiting, soonest first; 8 days out, no due day and nothing waiting are left out',
  );

  // The bank's statement decides the minimum and the due day.
  const statement = (
    patch: Partial<OpenCardStatement> = {},
  ): OpenCardStatement => ({
    id: 'v',
    asOf: 1,
    minimumCents: 3_500,
    statementCents: 41_200,
    statementOn: d(2026, 10, 24),
    dueOn: d(2026, 11, 14),
    lastPaymentCents: null,
    lastPaymentOn: null,
    ...patch,
  });
  const NOV_14 = d(2026, 11, 14);
  assert.equal(getMinimumDue(statement(), NOV_14), 3_500);
  assert.equal(getMinimumDue(null, NOV_14), null, 'no statement, no minimum');
  assert.equal(getMinimumDue(statement({ minimumCents: null }), NOV_14), null);
  assert.equal(getMinimumDue(statement({ minimumCents: 0 }), NOV_14), null);
  assert.equal(getMinimumDue(statement({ dueOn: null }), NOV_14), null);
  assert.equal(
    getMinimumDue(
      statement({ lastPaymentCents: 3_500, lastPaymentOn: d(2026, 10, 24) }),
      NOV_14,
    ),
    null,
    'a payment of the minimum on the statement day is already paid',
  );
  assert.equal(
    getMinimumDue(
      statement({ lastPaymentCents: 3_499, lastPaymentOn: d(2026, 11, 1) }),
      NOV_14,
    ),
    3_500,
    'a payment under the minimum leaves it due',
  );
  assert.equal(
    getMinimumDue(
      statement({ lastPaymentCents: 90_000, lastPaymentOn: d(2026, 10, 23) }),
      NOV_14,
    ),
    3_500,
    'a payment before the statement was issued is for the one before',
  );
  assert.equal(
    getMinimumDue(statement(), d(2026, 12, 14)),
    null,
    'a statement for last due day says nothing about the next one',
  );
  assert.equal(getMinimumDue(statement(), null), null, 'no due day shown');
  assert.equal(getBankDueDay(statement()), 14);
  assert.equal(getBankDueDay(statement({ dueOn: null })), null);
  assert.equal(getBankDueDay(null), null);

  // Past due sticks until a full or minimum payment, or until the next due day is within 7 days.
  const venture = card('v', 14);
  const state = (
    on: number,
    payments: { on: number; covers: 'full' | 'minimum' | 'part' }[] = [],
    waiting = 5_000,
  ) => getCardDueState(venture, waiting, payments, on, 7, d(2026, 9, 1));
  assert.equal(getPrevDueOn(14, d(2026, 11, 14)), d(2026, 11, 14));
  assert.equal(getPrevDueOn(31, d(2026, 3, 30)), d(2026, 2, 28));
  assert.equal(getPrevDueOn(20, d(2026, 1, 5)), d(2025, 12, 20));
  assert.equal(state(d(2026, 11, 10))?.inDays, 4, 'due in 4 days warns');
  assert.equal(
    state(d(2026, 11, 6), [{ on: d(2026, 10, 1), covers: 'full' }]),
    null,
    'due in 8 days, with the last due day paid for, does not',
  );
  assert.deepEqual(
    [state(d(2026, 11, 19))?.isPastDue, state(d(2026, 11, 19))?.dueOn],
    [true, d(2026, 11, 14)],
    'five days past due and unpaid still warns',
  );
  assert.equal(
    state(d(2026, 11, 19), [{ on: d(2026, 11, 16), covers: 'minimum' }]),
    null,
    'the minimum paid clears it',
  );
  assert.equal(
    state(d(2026, 11, 19), [{ on: d(2026, 11, 16), covers: 'part' }])
      ?.isPastDue,
    true,
    'part of it leaves it up',
  );
  assert.equal(
    state(d(2026, 11, 10), [
      { on: d(2026, 10, 10), covers: 'minimum' },
      { on: d(2026, 10, 20), covers: 'full' },
    ]),
    null,
    'paid on time, then again: the second covers the next due day',
  );
  assert.equal(
    state(d(2026, 11, 19), [{ on: d(2026, 11, 16), covers: 'minimum' }], 5_000),
    null,
    'an old unpaid month never soaks up a new payment',
  );
  assert.equal(
    state(d(2026, 11, 10), [{ on: d(2026, 10, 20), covers: 'minimum' }])?.dueOn,
    d(2026, 11, 14),
    'one minimum pays for one due day: a late October minimum leaves November due',
  );
  assert.equal(
    state(d(2026, 11, 10), [{ on: d(2026, 10, 20), covers: 'full' }]),
    null,
    'paid in full after the last due day pays for every due day still open',
  );
  const rolled = state(d(2026, 12, 9));
  assert.deepEqual(
    [rolled?.dueOn, rolled?.isPastDue, rolled?.rolledFrom],
    [d(2026, 12, 14), false, d(2026, 11, 14)],
    'unpaid, the warning moves to the next due day and says which one was missed',
  );
  assert.equal(
    state(d(2026, 11, 19), [], 0),
    null,
    'nothing waiting, nothing to warn',
  );
  assert.equal(
    getCardDueState(venture, 5_000, [], d(2026, 11, 19), 7, d(2026, 11, 15)),
    null,
    'a due day before the card was added never warns',
  );
  const runs = withOwedAfter(
    [
      {
        kind: 'payment',
        id: 'p3',
        on: 3,
        cents: 100,
        isTakenBack: true,
        covers: 'full',
      },
      {
        kind: 'payment',
        id: 'p2',
        on: 2,
        cents: 300,
        isTakenBack: false,
        covers: 'minimum',
      },
      { kind: 'bill', id: 'b1', on: 1, cents: 800, billId: 'rent' },
    ],
    1_000,
  );
  assert.deepEqual(
    runs.map((row) => row.owedAfterCents),
    [1_000, 1_000, 1_300],
    'owed after each entry, worked back from today; a taken-back payment moves nothing',
  );

  const pay = (id: string, cents: number, reverses: string | null = null) =>
    ({
      id,
      kind: 'cardPayment',
      date: d(2026, 11, 3),
      refId: 'a',
      reversesMoveId: reverses,
      createdAt: 1,
      payload: { amountCents: cents },
    }) as unknown as OpenMove;
  const billOn = {
    id: 'paid_rent',
    kind: 'billPaid',
    date: d(2026, 11, 1),
    refId: 'rent',
    reversesMoveId: null,
    createdAt: 1,
    payload: {
      amountCents: 800,
      paidOn: d(2026, 11, 2),
      fromFreeCents: 0,
      cardId: 'a',
    },
  } as unknown as OpenMove;
  const bought = {
    id: 'p1',
    date: d(2026, 11, 4),
    source: 'manual',
    status: null,
    accountId: null,
    needsHome: false,
    createdAt: 1,
    updatedAt: 1,
    amountCents: 400,
    merchant: null,
    label: null,
    note: null,
    lines: toChosenLines([{ envelopeId: 'food', cents: 400 }]),
    refundOfId: null,
    paidByCardId: 'a',
    pairedWithId: null,
  } as OpenPurchase;
  const history = collectCardHistory(
    'a',
    [bought, { ...bought, id: 'p2', paidByCardId: null }],
    [billOn, pay('pay1', 300), pay('pay2', 100), pay('unpay2', 100, 'pay2')],
  );
  assert.deepEqual(
    history.map((entry) =>
      entry.kind === 'payment' ? [entry.id, entry.isTakenBack] : [entry.id],
    ),
    [['p1'], ['pay2', true], ['pay1', false], ['paid_rent']],
    'newest first: its purchases, its payments (one taken back), the bill charged to it; cash purchases and undo moves are not entries',
  );
}

// A bank charge and a purchase typed by hand for it are one purchase: one clear match merges, anything less clear asks.
{
  const day = 86_400_000;
  const base = 20_000 * day;
  const make = (
    id: string,
    isBank: boolean,
    amountCents: number,
    dayOffset: number,
    extra: Partial<OpenPurchase> = {},
  ): OpenPurchase => ({
    id,
    date: base + dayOffset * day,
    source: isBank ? 'link' : 'manual',
    status: isBank ? 'posted' : null,
    accountId: isBank ? 'checking' : null,
    needsHome: isBank,
    expenseId: null,
    createdAt: base + dayOffset * day,
    updatedAt: base + dayOffset * day,
    amountCents,
    merchant: 'Shell',
    label: null,
    note: null,
    lines: [
      {
        envelopeId: isBank ? null : 'gas',
        cents: amountCents,
        via: isBank ? 'free' : 'chosen',
      },
    ],
    refundOfId: null,
    paidByCardId: null,
    link: null,
    receiptText: null,
    costRef: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    emailEventId: null,
    emailWaiting: null,
    emailWaitUntil: null,
    wasPending: null,
    category: null,
    ruleId: null,
    ...extra,
  });

  const single = findPurchaseMatches(
    [make('b1', true, 4_000, 0)],
    [make('t1', false, 4_000, -2)],
  );
  assert.deepEqual(
    [...single.clear],
    [['b1', 't1']],
    'one typed purchase at the same amount within three days merges',
  );
  assert.equal(single.offers.size, 0, 'a clear match is not also offered');

  const equal = findPurchaseMatches(
    [make('b1', true, 4_000, 0)],
    [make('t1', false, 4_000, -1), make('t2', false, 4_000, 1)],
  );
  assert.equal(
    equal.clear.size,
    0,
    'two equal candidates never merge on their own',
  );
  assert.deepEqual(
    equal.offers.get('b1'),
    ['t1', 't2'],
    'both equal candidates are offered, nearest first',
  );
  const reversed = findPurchaseMatches(
    [make('b1', true, 4_000, 0)],
    [make('t2', false, 4_000, 1), make('t1', false, 4_000, -1)],
  );
  assert.deepEqual(
    reversed.offers.get('b1'),
    equal.offers.get('b1'),
    'the same input in any order gives the same offer',
  );

  const twoBanks = findPurchaseMatches(
    [make('b1', true, 4_000, 0), make('b2', true, 4_000, 1)],
    [make('t1', false, 4_000, 0)],
  );
  assert.equal(
    twoBanks.clear.size,
    0,
    'one typed purchase two bank charges could be merges with neither',
  );
  assert.deepEqual(
    [twoBanks.offers.get('b1'), twoBanks.offers.get('b2')],
    [['t1'], ['t1']],
    'and is offered on both',
  );

  const tipped = findPurchaseMatches(
    [make('b1', true, 4_800, 0)],
    [make('t1', false, 4_000, 0)],
  );
  assert.equal(
    tipped.clear.size,
    0,
    'a different amount never merges on its own',
  );
  assert.deepEqual(tipped.offers.get('b1'), ['t1'], 'a near amount is offered');

  const apart = findPurchaseMatches(
    [make('b1', true, 4_000, 0)],
    [
      make('far', false, 4_000, -4),
      make('card', false, 4_000, 0, { paidByCardId: 'venture' }),
      make('declined', false, 4_000, 0, { notSameAs: ['b1'] }),
      make('wide', false, 9_000, 0),
    ],
  );
  assert.equal(
    apart.clear.size + apart.offers.size,
    0,
    'four days apart, another card, a declined pair and a far amount are never matched',
  );

  const costTyped = findPurchaseMatches(
    [make('b1', true, 4_000, 0)],
    [
      make('cost', false, 4_000, -1, {
        costRef: { itemId: 'h', costId: 'c', dueOn: base },
      }),
    ],
  );
  assert.equal(
    costTyped.clear.get('b1'),
    'cost',
    'a typed purchase that pays a cost waits for its bank charge and matches it',
  );

  const onCard = findPurchaseMatches(
    [make('b1', true, 4_000, 0, { paidByCardId: 'venture', accountId: null })],
    [make('t1', false, 4_000, 0, { paidByCardId: 'venture' })],
  );
  assert.deepEqual(
    [...onCard.clear],
    [['b1', 't1']],
    'a card charge matches a purchase typed on that card',
  );

  const refunded = findPurchaseMatches(
    [make('b1', true, 4_000, 0)],
    [
      make('t1', false, 4_000, 0),
      make('r1', false, -1_000, 1, { refundOfId: 't1' }),
    ],
  );
  assert.equal(
    refunded.clear.size + refunded.offers.size,
    0,
    'a purchase something refunds stays as it is',
  );

  const filed = findPurchaseMatches(
    [
      make('b1', true, 4_000, 0, { needsHome: false }),
      make('in', true, -4_000, 0),
    ],
    [make('t1', false, 4_000, 0)],
  );
  assert.equal(
    filed.clear.size + filed.offers.size,
    0,
    'only charges still waiting in Needs a home are matched',
  );
}

// A posted deposit and the income day it is: the candidate, amount and choice rules, and when the deposit asks.
{
  const day = 86_400_000;
  const base = 20_000 * day;
  const deposit = (
    id: string,
    cents: number,
    dayOffset: number,
    extra: Partial<OpenPurchase> = {},
  ): OpenPurchase => ({
    id,
    date: base + dayOffset * day,
    source: 'link',
    status: 'posted',
    accountId: 'checking',
    needsHome: true,
    expenseId: null,
    createdAt: 1,
    updatedAt: 1,
    amountCents: -cents,
    merchant: 'Payroll',
    label: null,
    note: null,
    lines: [],
    refundOfId: null,
    paidByCardId: null,
    link: null,
    receiptText: null,
    costRef: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    emailEventId: null,
    emailWaiting: null,
    emailWaitUntil: null,
    wasPending: null,
    category: null,
    ruleId: null,
    ...extra,
  });
  const payDay = (
    dayKey: string,
    expectedOffset: number,
    lowCents: number,
    highCents = lowCents,
    arrivedOffset: number | null = null,
    payLineId = 'line_a',
  ): DepositDay => ({
    dayKey,
    expectedOn: base + expectedOffset * day,
    arrivedOn: arrivedOffset === null ? null : base + arrivedOffset * day,
    amount: { lowCents, highCents },
    payLineId,
  });

  const one = findDepositDays(
    [deposit('d1', 100_000, 0)],
    [payDay('pay_a', 1, 100_000)],
    [],
  );
  assert.deepEqual(
    [...one.clear],
    [['d1', 'pay_a']],
    'a deposit at the expected amount, a day away, links to that day',
  );

  const share = (cents: number) =>
    findDepositDays(
      [deposit('d1', cents, 0)],
      [payDay('pay_a', 0, 100_000)],
      [],
    );
  assert.equal(share(115_000).clear.size, 1, 'exactly 15% over still matches');
  assert.equal(share(85_000).clear.size, 1, 'exactly 15% under still matches');
  assert.equal(share(115_001).clear.size, 0, 'past 15% over asks');
  assert.equal(share(84_999).clear.size, 0, 'past 15% under asks');
  assert.deepEqual(
    share(130_000).offers.get('d1'),
    ['pay_a'],
    'a deposit past 15% is still offered the day to pick by hand',
  );
  assert.equal(
    share(150_000).offers.get('d1')?.length,
    1,
    'a deposit half the pay away is still offered',
  );
  assert.equal(
    share(150_001).offers.size,
    0,
    'a deposit more than half the pay away is never offered that day',
  );
  const fitFirst = findDepositDays(
    [deposit('d1', 15_000, 5)],
    [payDay('pay_near', 4, 25_000), payDay('pay_range', 9, 12_000, 18_000)],
    [],
  );
  assert.deepEqual(
    fitFirst.offers.get('d1'),
    ['pay_range', 'pay_near'],
    'a day the amount fits is offered before a nearer one it does not',
  );

  const ranged = (cents: number) =>
    findDepositDays(
      [deposit('d1', cents, 0)],
      [payDay('pay_a', 0, 90_000, 110_000)],
      [],
    );
  assert.equal(ranged(110_000).clear.size, 1, 'the top of a range matches');
  assert.equal(ranged(90_000).clear.size, 1, 'the bottom of a range matches');
  assert.equal(
    ranged(111_000).clear.size,
    0,
    'a range takes no 15% slack: just above it asks',
  );

  const nearer = findDepositDays(
    [deposit('d1', 100_000, 0)],
    [payDay('far', 3, 100_000), payDay('near', -1, 100_000)],
    [],
  );
  assert.deepEqual(
    [...nearer.clear],
    [['d1', 'near']],
    'the nearest date wins',
  );
  const closer = findDepositDays(
    [deposit('d1', 100_000, 0)],
    [payDay('off', 1, 105_000), payDay('exact', 1, 100_000)],
    [],
  );
  assert.deepEqual(
    [...closer.clear],
    [['d1', 'exact']],
    'on the same date the closest amount wins',
  );
  const earlier = findDepositDays(
    [deposit('d1', 100_000, 0)],
    [payDay('late', 2, 100_000, 100_000, 1), payDay('early', 1, 100_000)],
    [],
  );
  assert.deepEqual(
    [...earlier.clear],
    [['d1', 'early']],
    'the date a day arrived on is the one compared, then the earliest expected day wins',
  );
  const arrived = findDepositDays(
    [deposit('d1', 100_000, 0)],
    [payDay('late', 3, 100_000, 100_000, 0)],
    [],
  );
  assert.equal(
    arrived.clear.size,
    1,
    'a day that arrived on the deposit’s date matches though it was expected later',
  );

  const tie = findDepositDays(
    [deposit('d1', 100_000, 0)],
    [payDay('pay_a', -1, 100_000), payDay('pay_b', -1, 100_000)],
    [],
  );
  assert.equal(tie.clear.size, 0, 'two equal candidates ask');
  assert.deepEqual(
    tie.offers.get('d1'),
    ['pay_a', 'pay_b'],
    'and are both offered, nearest first',
  );

  const apart = findDepositDays(
    [deposit('d1', 100_000, 14)],
    [payDay('pay_a', 0, 100_000)],
    [],
  );
  assert.equal(apart.clear.size, 0, 'a deposit two weeks from its day asks');
  assert.deepEqual(
    apart.offers.get('d1'),
    ['pay_a'],
    'and is offered the day within two weeks',
  );
  const lost = findDepositDays(
    [deposit('d1', 100_000, 30)],
    [payDay('pay_a', 0, 100_000)],
    [],
  );
  assert.equal(
    lost.clear.size + lost.offers.size,
    0,
    'a deposit a month from any day is neither linked nor offered one',
  );

  const pending = findDepositDays(
    [deposit('d1', 100_000, 0, { status: 'pending' })],
    [payDay('pay_a', 0, 100_000)],
    [],
  );
  assert.equal(
    pending.clear.size + pending.offers.size,
    0,
    'a pending deposit never matches',
  );

  const confirmed = findDepositDays(
    [deposit('d1', 103_000, 1)],
    [payDay('pay_a', 0, 100_000, 100_000, 0)],
    [],
  );
  assert.deepEqual(
    [...confirmed.clear],
    [['d1', 'pay_a']],
    'a deposit that posts after its day was confirmed links to it, compared with what was confirmed',
  );

  const contested = findDepositDays(
    [deposit('d1', 100_000, 0), deposit('d2', 100_000, 0)],
    [payDay('pay_a', 0, 100_000)],
    [],
  );
  assert.equal(
    contested.clear.size,
    0,
    'two deposits never take one day: neither does, and each is offered it',
  );
  assert.deepEqual(
    [contested.offers.get('d1'), contested.offers.get('d2')],
    [['pay_a'], ['pay_a']],
    'each asking deposit sees the contested day',
  );
  const split = findDepositDays(
    [deposit('d1', 100_000, 0), deposit('d2', 200_000, 0)],
    [payDay('pay_a', 0, 100_000), payDay('pay_b', 0, 200_000)],
    [],
  );
  assert.deepEqual(
    [...split.clear].sort(),
    [
      ['d1', 'pay_a'],
      ['d2', 'pay_b'],
    ],
    'two deposits that each fit their own day both link',
  );

  const linked = findDepositDays(
    [deposit('d2', 100_000, 0)],
    [payDay('pay_a', 0, 100_000)],
    [deposit('d1', 100_000, 0, { needsHome: false, incomeDayId: 'pay_a' })],
  );
  assert.equal(
    linked.clear.size + linked.offers.size,
    0,
    'a day another purchase is linked to is not a candidate',
  );

  const declined = findDepositDays(
    [deposit('d1', 100_000, 0, { assignedBy: 'person' })],
    [payDay('pay_a', 0, 100_000)],
    [],
  );
  assert.deepEqual(
    [declined.clear.size, declined.offers.get('d1')],
    [0, ['pay_a']],
    'a deposit the person sent back is never linked by a pass, only offered',
  );

  const unfit = findDepositDays(
    [
      deposit('out', -100_000, 0),
      deposit('manual', 100_000, 0, { source: 'manual', accountId: null }),
      deposit('home', 100_000, 0, { needsHome: false }),
    ],
    [payDay('pay_a', 0, 100_000)],
    [],
  );
  assert.equal(
    unfit.clear.size + unfit.offers.size,
    0,
    'only posted money in from a linked account waiting in Needs a home is matched',
  );

  // Money a pending transfer out may account for leaves the day to the deposit that is free.
  const besideHeld = findDepositDays(
    [
      deposit('pay', 100_000, 0),
      deposit('held', 100_000, 0, { accountId: 'savings' }),
    ],
    [payDay('pay_a', 0, 100_000)],
    [
      deposit('out', -100_000, 0, {
        status: 'pending',
        needsHome: false,
      }),
    ],
  );
  assert.deepEqual([...besideHeld.clear], [['pay', 'pay_a']]);
  assert.equal(besideHeld.offers.has('held'), false);

  const days = [
    payDay('pay_a', -1, 100_000),
    payDay('pay_b', 1, 100_000),
    payDay('pay_c', 2, 95_000),
    payDay('pay_d', 20, 100_000),
  ];
  const deposits = [
    deposit('d1', 100_000, 0),
    deposit('d2', 95_000, 2),
    deposit('d3', 100_000, 21),
  ];
  const forward = findDepositDays(deposits, days, []);
  const backward = findDepositDays(
    [...deposits].reverse(),
    [...days].reverse(),
    [],
  );
  assert.deepEqual(
    [[...forward.clear].sort(), [...forward.offers].sort()],
    [[...backward.clear].sort(), [...backward.offers].sort()],
    'the same deposits and days in any order give the same links and offers',
  );
  const checkRememberedPayers = () => {
    const payroll = [{ merchantKey: 'payroll', payLineId: 'line_a' }];
    const raised = (payers: typeof payroll) =>
      findDepositDays(
        [deposit('d1', 130_000, 0)],
        [payDay('pay_a', 0, 100_000)],
        [],
        payers,
      );
    assert.equal(raised([]).clear.size, 0, 'a raise past 15% asks by default');
    assert.deepEqual(
      [...raised(payroll).clear],
      [['d1', 'pay_a']],
      'a raise from a payer the person linked before is accepted',
    );
    assert.equal(
      raised([{ merchantKey: 'acme', payLineId: 'line_a' }]).clear.size,
      0,
      'a different payer, or an unknown one, is not accepted',
    );
    assert.equal(
      raised([{ merchantKey: 'payroll', payLineId: 'line_b' }]).clear.size,
      0,
      'a payer remembered for another pay line does not settle this line',
    );
    assert.equal(
      findDepositDays(
        [deposit('d1', 160_000, 0)],
        [payDay('pay_a', 0, 100_000)],
        [],
        payroll,
      ).clear.size,
      0,
      'a remembered payer is still never matched more than half the pay away',
    );
    const sameDay = [
      payDay('pay_a', 0, 100_000, 100_000, null, 'line_a'),
      payDay('pay_b', 0, 100_000, 100_000, null, 'line_b'),
    ];
    assert.equal(
      findDepositDays([deposit('d1', 100_000, 0)], sameDay, []).clear.size,
      0,
      'two days that fit equally ask',
    );
    assert.deepEqual(
      [
        ...findDepositDays([deposit('d1', 100_000, 0)], sameDay, [], payroll)
          .clear,
      ],
      [['d1', 'pay_a']],
      'a single day of the payer’s pay line breaks the tie',
    );
    assert.equal(
      findDepositDays(
        [deposit('d1', 100_000, 0)],
        [
          payDay('pay_a', 0, 100_000, 100_000, null, 'line_a'),
          payDay('pay_c', 0, 100_000, 100_000, null, 'line_a'),
        ],
        [],
        payroll,
      ).clear.size,
      0,
      'two days of the payer’s own line still ask',
    );
    assert.equal(
      findDepositDays(
        [deposit('d1', 130_000, 0)],
        [payDay('pay_a', 4, 100_000)],
        [],
        payroll,
      ).clear.size,
      0,
      'a remembered payer never widens the three-day window',
    );
    assert.equal(
      findDepositDays(
        [deposit('d1', 130_000, 0, { assignedBy: 'person' })],
        [payDay('pay_a', 0, 100_000)],
        [],
        payroll,
      ).clear.size,
      0,
      'a deposit the person sent back is never linked on its own',
    );
    assert.equal(
      findDepositDays(
        [deposit('d1', 130_000, 0), deposit('d2', 130_000, 1)],
        [payDay('pay_a', 0, 100_000)],
        [],
        payroll,
      ).clear.size,
      0,
      'a day two deposits pick by memory is clear for neither',
    );
    assert.equal(
      findDepositDays(
        [deposit('d1', 130_000, 0)],
        [payDay('pay_a', 0, 100_000)],
        [
          deposit('held', 100_000, 0, {
            incomeDayId: 'pay_a',
            needsHome: false,
          }),
        ],
        payroll,
      ).clear.size,
      0,
      'a day with a deposit already linked is never matched by memory',
    );
    const tiedDeposits = [deposit('d1', 100_000, 0), deposit('d2', 130_000, 1)];
    const tiedDays = [
      ...sameDay,
      payDay('pay_d', 2, 100_000, 100_000, null, 'line_a'),
    ];
    assert.deepEqual(
      [
        [...findDepositDays(tiedDeposits, tiedDays, [], payroll).clear].sort(),
        [...findDepositDays(tiedDeposits, tiedDays, [], payroll).offers].sort(),
      ],
      [
        [
          ...findDepositDays(
            [...tiedDeposits].reverse(),
            [...tiedDays].reverse(),
            [],
            [...payroll].reverse(),
          ).clear,
        ].sort(),
        [
          ...findDepositDays(
            [...tiedDeposits].reverse(),
            [...tiedDays].reverse(),
            [],
            [...payroll].reverse(),
          ).offers,
        ].sort(),
      ],
      'with a remembered payer the result still does not depend on input order',
    );
  };
  checkRememberedPayers();
}

// Money out of one linked account and the same money in to another account or a card: when it is a move between the person's own accounts, and when it asks.
{
  const day = 86_400_000;
  const base = 20_000 * day;
  const side = (
    id: string,
    cents: number,
    dayOffset: number,
    extra: Partial<OpenPurchase> = {},
  ): OpenPurchase => ({
    id,
    date: base + dayOffset * day,
    source: 'link',
    status: 'posted',
    accountId: cents > 0 ? 'checking' : 'savings',
    needsHome: true,
    expenseId: null,
    createdAt: 1,
    updatedAt: 1,
    amountCents: cents,
    merchant: null,
    label: null,
    note: null,
    lines: cents > 0 ? [{ envelopeId: null, cents, via: 'free' }] : [],
    refundOfId: null,
    paidByCardId: null,
    link: null,
    receiptText: null,
    costRef: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    emailEventId: null,
    emailWaiting: null,
    emailWaitUntil: null,
    wasPending: null,
    category: null,
    ruleId: null,
    ...extra,
  });
  const onCard = { accountId: null, paidByCardId: 'venture' };
  const none = (matches: ReturnType<typeof findAccountPairs>) =>
    matches.clear.size + matches.offers.size;

  (
    [
      ['Venture X - Credit Holder XXXXXXX3153', 'Venture X'],
      ['Savings (…4321)', 'Savings'],
      ['Freedom x1234', 'Freedom'],
      ['Boxx 1234 Savings', 'Boxx 1234 Savings'],
      ['Plus - Account Owner', 'Plus - Account Owner'],
      ['T-Mobile Card', 'T-Mobile Card'],
      ['Venture X 2024', 'Venture X 2024'],
      ['Card X 500', 'Card X 500'],
      ['Money Market .05 Plus', 'Money Market .05 Plus'],
      ['Checking .... 1234', 'Checking'],
      ['Total Checking ...5678 - Joint Owner', 'Total Checking'],
      ['Card ••3153', 'Card'],
      ['Gold XX-1234', 'Gold'],
    ] as const
  ).forEach(([name, cleaned]) =>
    assert.equal(cleanBankName(name), cleaned, `bank name ${name}`),
  );
  const cardPay = side('pay', 45_524, 0, {
    category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT',
  });
  assert.equal(
    isBankMove(cardPay),
    true,
    'a waiting charge the bank calls a card payment is a move, not spending',
  );
  assert.equal(
    isBankMove({ ...cardPay, needsHome: false }),
    false,
    'once the person places it, it is spending again',
  );
  assert.equal(
    isBankMove({ ...cardPay, pairedWithId: 'in' }),
    false,
    'a paired side is already an account move',
  );
  assert.equal(
    isBankMove({ ...cardPay, assignedBy: 'person' }),
    false,
    'a side the person unpaired goes back to Needs a home, not back to waiting',
  );
  assert.equal(
    isBankMove({ ...cardPay, source: 'manual' }),
    false,
    'a purchase typed by hand is never judged by a bank category',
  );
  assert.equal(
    isBankMove(
      side('zelle', 4_000, 0, { category: 'TRANSFER_OUT_OTHER_TRANSFER_OUT' }),
    ),
    false,
    'money sent to a person still counts as spending',
  );
  assert.equal(
    isBankMove(side('atm', 6_000, 0, { category: 'TRANSFER_OUT_WITHDRAWAL' })),
    false,
    'a cash withdrawal still counts as spending',
  );

  const checkRefunds = () => {
    const kohls = (
      id: string,
      cents: number,
      dayOffset: number,
      extra: Partial<OpenPurchase> = {},
    ) =>
      side(id, cents, dayOffset, { merchant: "Kohl's", ...onCard, ...extra });
    const clothes = {
      envelopeId: 'clothes',
      cents: 6_000,
      via: 'chosen' as const,
    };
    const cardRefund = kohls('back', -4_894, 9);
    assert.equal(
      isRefundLike(cardRefund),
      true,
      'a credit on a card the bank does not call a payment is a refund',
    );
    assert.equal(
      isRefundLike(cardPay),
      false,
      'a card payment is never a refund',
    );
    assert.equal(
      isRefundLike(side('pay', -200_000, 0)),
      false,
      'a bank deposit with no purchase is not a refund',
    );
    assert.equal(
      findRefundOriginal(cardRefund, [cardRefund, kohls('buy', 6_000, 0)]),
      null,
      'a refund of a Free to Spend purchase asks nothing',
    );
    assert.equal(
      findRefundOriginal(cardRefund, [
        cardRefund,
        kohls('buy', 6_000, 0, { needsHome: false, lines: [clothes] }),
      ])?.id,
      'buy',
      'a refund of a purchase that went to an envelope finds it',
    );
    assert.equal(
      findRefundOriginal(cardRefund, [
        cardRefund,
        kohls('buy', 6_000, 0, { lines: [clothes] }),
        kohls('was', -2_000, 2, { refundOfId: 'buy' }),
      ]),
      null,
      'a purchase already refunded below the amount is not it',
    );
    assert.equal(
      findRefundOriginal(cardRefund, [
        cardRefund,
        kohls('buy', 6_000, 0, { lines: [clothes], merchant: 'Target' }),
        kohls('late', 6_000, 10, { lines: [clothes] }),
        kohls('old', 6_000, -200, { lines: [clothes] }),
      ]),
      null,
      'another merchant, a later purchase or one past the lookback is not it',
    );
    assert.equal(
      findRefundOriginal(
        kohls('back', -4_894, 9, { merchant: 'KOHLS #1234' }),
        [kohls('buy', 6_000, 0, { lines: [clothes] })],
      )?.id,
      'buy',
      'a store number or an apostrophe does not hide the same store',
    );
    assert.equal(
      isSameStore('TARGET T-0456', 'Target'),
      true,
      'a bank suffix is the same store',
    );
    assert.equal(
      isSameStore('Applebees', 'Apple') ||
        isSameStore('Venmo cash out', 'Venmo'),
      false,
      'a longer word names another merchant',
    );
    assert.equal(
      findRefundOriginal(
        kohls('back', -4_894, 9, { category: 'TRANSFER_IN_ACCOUNT_TRANSFER' }),
        [kohls('buy', 6_000, 0, { lines: [clothes] })],
      ),
      null,
      'money the bank calls a move in is never asked as a refund',
    );
    assert.equal(
      findRefundOriginal(cardRefund, [
        kohls('buy', 6_000, 0, { lines: [clothes], status: 'pending' }),
      ]),
      null,
      'a pending charge is never the one-tap original',
    );
    assert.equal(
      isSameStore('Ta', 'Target'),
      false,
      'two letters name no store',
    );
    assert.equal(
      isRefundCandidate(kohls('pend', 6_000, 0, { status: 'pending' })),
      false,
      'a pending charge is never what a refund returns',
    );
    assert.equal(
      isRefundCandidate(
        side('move', 25_000, 0, { category: 'TRANSFER_OUT_ACCOUNT_TRANSFER' }),
      ),
      false,
      'a move between accounts is never what a refund returns',
    );
  };
  checkRefunds();

  const transfer = findAccountPairs([
    side('out', 25_000, 0),
    side('in', -25_000, 1),
  ]);
  assert.deepEqual(
    [...transfer.clear],
    [['out', { inId: 'in', kind: 'transfer' }]],
    'the same amount out of one account and into another, a day apart, is a transfer',
  );
  assert.equal(transfer.offers.size, 0, 'a clear pair is offered nothing');

  const payment = findAccountPairs([
    side('out', 48_000, 0),
    side('in', -48_000, 2, onCard),
  ]);
  assert.deepEqual(
    [...payment.clear],
    [['out', { inId: 'in', kind: 'cardPayment' }]],
    'the same amount out of an account and into a card is a card payment',
  );

  const checkCardAndPending = () => {
    const cardFlag = { category: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' };
    const cardOut = side('out', 30_000, 0, cardFlag);
    const cardIn = side('inCard', -30_000, 1, { ...onCard, ...cardFlag });
    const deposit = side('inSavings', -30_000, 1);
    const cardWins = findAccountPairs([cardOut, cardIn, deposit]);
    assert.deepEqual(
      [...cardWins.clear],
      [['out', { inId: 'inCard', kind: 'cardPayment' }]],
      'a card payment both sides of which the bank flags is paired though a same-amount deposit exists',
    );
    assert.deepEqual(
      [...findAccountPairs([deposit, cardIn, cardOut].reverse()).clear],
      [...cardWins.clear],
      'the card tie-break does not depend on input order',
    );
    assert.deepEqual(
      cardWins.offers.get('inSavings'),
      undefined,
      'the deposit is offered nothing once the card payment is paired',
    );
    const twoCards = findAccountPairs([
      cardOut,
      cardIn,
      { ...cardIn, id: 'inCard2', paidByCardId: 'sapphire' },
    ]);
    assert.equal(twoCards.clear.size, 0, 'two card candidates still ask');
    assert.equal(
      twoCards.offers.get('out')?.length,
      2,
      'both card candidates are offered',
    );
    assert.equal(
      findAccountPairs([cardOut, { ...cardIn, category: null }, deposit]).clear
        .size,
      0,
      'a card side the bank does not flag is not settled by the card rule',
    );

    const pendingOut = side('pendingOut', 20_000, 0, { status: 'pending' });
    const postedIn = side('postedIn', -20_000, 1);
    assert.equal(
      findAccountPairs([pendingOut, postedIn]).clear.size +
        findAccountPairs([pendingOut, postedIn], true).offers.size,
      0,
      'a pending purchase never appears in clear or offers',
    );
    assert.deepEqual(
      [...findPendingMoveHolds([postedIn, pendingOut])],
      [['postedIn', 'pendingOut']],
      'a posted money in waits for a pending money out of the same amount',
    );
    assert.deepEqual(
      [...findPendingMoveHolds([pendingOut, postedIn])],
      [...findPendingMoveHolds([postedIn, pendingOut])],
      'the hold does not depend on input order',
    );
    assert.equal(
      findPendingMoveHolds([{ ...pendingOut, accountId: 'savings' }, postedIn])
        .size,
      0,
      'a pending money out of the same account is not the other side',
    );
    assert.equal(
      findPendingMoveHolds([{ ...pendingOut, amountCents: 20_100 }, postedIn])
        .size,
      0,
      'a different amount is not held',
    );
    assert.equal(
      findPendingMoveHolds([{ ...pendingOut, date: base + 6 * day }, postedIn])
        .size,
      0,
      'a pending money out more than three days away is not held',
    );
    assert.equal(
      findPendingMoveHolds([
        { ...pendingOut, paidByCardId: 'venture', accountId: null },
        postedIn,
      ]).size,
      0,
      'a pending charge on a card is not money out of an account',
    );
    assert.equal(
      findPendingMoveHolds([pendingOut, { ...postedIn, status: 'pending' }])
        .size,
      0,
      'a pending money in is not held, it is on its way itself',
    );
  };
  checkCardAndPending();

  const equalCandidates = [
    side('out', 25_000, 0),
    side('inA', -25_000, 1),
    side('inB', -25_000, 1, { accountId: 'brokerage' }),
  ];
  const forward = findAccountPairs(equalCandidates);
  const backward = findAccountPairs([...equalCandidates].reverse());
  assert.equal(
    forward.clear.size,
    0,
    'two equal candidates are never paired on their own',
  );
  assert.deepEqual(
    forward.offers.get('out'),
    [
      { otherId: 'inA', kind: 'transfer' },
      { otherId: 'inB', kind: 'transfer' },
    ],
    'the money out is offered both, nearest day then id',
  );
  assert.deepEqual(
    forward.offers.get('inA'),
    [{ otherId: 'out', kind: 'transfer' }],
    'each candidate is offered the money out',
  );
  assert.deepEqual(
    [[...forward.clear].sort(), [...forward.offers].sort()],
    [[...backward.clear].sort(), [...backward.offers].sort()],
    'the same purchases in any order give the same pairs and offers',
  );

  const shared = findAccountPairs([
    side('outA', 25_000, 0),
    side('outB', 25_000, 0, { accountId: 'brokerage' }),
    side('in', -25_000, 0, { accountId: 'savings' }),
  ]);
  assert.equal(
    shared.clear.size,
    0,
    'a money in two moneys out could be the other side of is not paired',
  );
  assert.deepEqual(
    [shared.offers.get('outA')?.length, shared.offers.get('in')?.length],
    [1, 2],
    'both sides of an ambiguous pair are offered',
  );

  assert.equal(
    none(
      findAccountPairs([
        side('out', 25_000, 0, { status: 'pending' }),
        side('in', -25_000, 0),
      ]),
    ),
    0,
    'a pending purchase never pairs',
  );
  assert.equal(
    none(
      findAccountPairs([
        side('out', 25_000, 0),
        side('in', -25_000, 0, { accountId: 'checking' }),
      ]),
    ),
    0,
    'money out and in on the same account never pairs',
  );
  assert.equal(
    none(
      findAccountPairs([
        side('out', 25_000, 0, onCard),
        side('in', -25_000, 0),
      ]),
    ),
    0,
    'money out on a card with money in on an account never pairs',
  );
  assert.equal(
    none(findAccountPairs([side('out', 25_000, 0), side('in', -25_000, 4)])),
    0,
    'four days apart never pairs',
  );
  assert.equal(
    findAccountPairs([side('out', 25_000, 0), side('in', -25_000, 3)]).clear
      .size,
    1,
    'three days apart still pairs',
  );
  assert.equal(
    none(findAccountPairs([side('out', 25_000, 0), side('in', -24_900, 0)])),
    0,
    'a different amount never pairs',
  );
  assert.equal(
    none(
      findAccountPairs([
        side('out', 25_000, 0, { assignedBy: 'person' }),
        side('in', -25_000, 0),
      ]),
    ),
    0,
    'a purchase the person already answered is not paired again',
  );
  assert.equal(
    none(
      findAccountPairs([
        side('out', 25_000, 0, { pairedWithId: 'other', pairKind: 'transfer' }),
        side('in', -25_000, 0),
        side('manual', -25_000, 0, { source: 'manual', accountId: null }),
        side('linked', -25_000, 0, { incomeDayId: 'pay_a' }),
      ]),
    ),
    0,
    'a purchase already paired, typed by hand or linked to a pay day never pairs',
  );

  const answered = [
    side('out', 25_000, 0, { assignedBy: 'person' }),
    side('in', -25_000, 1, { assignedBy: 'person' }),
  ];
  assert.equal(
    none(findAccountPairs(answered)),
    0,
    'a send-back stops the automatic pass',
  );
  const asOffers = findAccountPairs(answered, true);
  assert.deepEqual(
    asOffers.offers.get('out'),
    [{ otherId: 'in', kind: 'transfer' }],
    'a send-back never stops the offer: the person can pair them again',
  );
  assert.deepEqual(
    asOffers.offers.get('in'),
    [{ otherId: 'out', kind: 'transfer' }],
    'the offer goes both ways',
  );
  assert.equal(
    findAccountPairs([side('out', 25_000, 0), side('in', -25_000, 1)], true)
      .offers.size,
    2,
    'a clear pair is offered too when asked for offers',
  );

  const checkRememberedRoutes = () => {
    const toSavings = {
      kind: 'route' as const,
      fromAccountId: 'checking',
      toAccountId: 'savings',
      toCardId: null,
    };
    const toBrokerage = { ...toSavings, toAccountId: 'brokerage' };
    const toVenture = { ...toSavings, toAccountId: null, toCardId: 'venture' };
    const brokerageIn = side('inB', -25_000, 1, { accountId: 'brokerage' });
    const twoIns = [
      side('out', 25_000, 0),
      side('inA', -25_000, 1),
      brokerageIn,
    ];
    const oneRemembered = findAccountPairs(twoIns, false, [toSavings]);
    assert.deepEqual(
      [...oneRemembered.clear],
      [['out', { inId: 'inA', kind: 'transfer' }]],
      'of two candidates, the one on a remembered route is paired on its own',
    );
    assert.deepEqual(
      [...findAccountPairs([...twoIns].reverse(), false, [toSavings]).clear],
      [...oneRemembered.clear],
      'the remembered route settles it in any input order',
    );
    assert.equal(
      findAccountPairs(twoIns, false, [toSavings, toBrokerage]).clear.size,
      0,
      'two remembered routes leave it asking',
    );
    assert.equal(
      findAccountPairs(twoIns, false, []).clear.size,
      0,
      'no remembered route leaves it asking',
    );
    assert.equal(
      findAccountPairs(twoIns, false, [
        { ...toSavings, fromAccountId: 'other' },
      ]).clear.size,
      0,
      'a route from another account leaves it asking',
    );
    assert.deepEqual(
      findAccountPairs(twoIns, false, [toSavings, toBrokerage]).offers.get(
        'out',
      ),
      [
        { otherId: 'inA', kind: 'transfer' },
        { otherId: 'inB', kind: 'transfer' },
      ],
      'an unsettled pair is still offered both',
    );
    const twoOuts = [
      side('outA', 25_000, 0),
      side('outB', 25_000, 0, { accountId: 'brokerage' }),
      side('in', -25_000, 0),
    ];
    assert.deepEqual(
      [...findAccountPairs(twoOuts, false, [toSavings]).clear],
      [['outA', { inId: 'in', kind: 'transfer' }]],
      'of two moneys out, the one on a remembered route claims the money in',
    );
    assert.equal(
      findAccountPairs(twoOuts, false, [
        toSavings,
        { ...toSavings, fromAccountId: 'brokerage' },
      ]).clear.size,
      0,
      'two moneys out that both claim one money in by route get neither',
    );
    const cardOrAccount = [
      side('out', 48_000, 0),
      side('inCard', -48_000, 1, onCard),
      side('inAccount', -48_000, 1),
    ];
    assert.deepEqual(
      [...findAccountPairs(cardOrAccount, false, [toVenture]).clear],
      [['out', { inId: 'inCard', kind: 'cardPayment' }]],
      'a remembered card payment settles a card against an account',
    );
    assert.equal(
      findAccountPairs(cardOrAccount, false, [toVenture, toSavings]).clear.size,
      0,
      'a remembered card and a remembered account leave it asking',
    );
    assert.equal(
      none(
        findAccountPairs(
          [side('out', 25_000, 0), side('in', -24_900, 0)],
          false,
          [toSavings],
        ),
      ) +
        none(
          findAccountPairs(
            [side('out', 25_000, 0), side('in', -25_000, 4)],
            false,
            [toSavings],
          ),
        ),
      0,
      'a remembered route never pairs a different amount or four days apart',
    );
    const cardOut = { accountId: null, paidByCardId: 'sapphire' };
    assert.equal(
      none(
        findAccountPairs(
          [
            side('out', 25_000, 0, cardOut),
            side('in', -25_000, 0, onCard),
            side('in2', -25_000, 0),
          ],
          false,
          [toVenture, toSavings, { ...toSavings, fromAccountId: 'sapphire' }],
        ),
      ),
      0,
      'money out of a card never pairs, to a card or an account, remembered or not',
    );
    assert.equal(
      none(
        findAccountPairs(
          [
            side('out', 25_000, 0, {
              accountId: 'checking',
              paidByCardId: 'sapphire',
            }),
            side('in', -25_000, 0, onCard),
          ],
          true,
          [toVenture],
        ),
      ),
      0,
      'a card charge with an account still never pairs as an offer',
    );
  };
  checkRememberedRoutes();
  const heldTo = (
    id: string,
    other: string,
    cents: number,
    extra: Partial<OpenPurchase> = {},
  ) =>
    side(id, cents, 0, {
      needsHome: false,
      pairedWithId: other,
      pairKind: 'transfer',
      ...extra,
    });
  const lostIds = (list: OpenPurchase[], readFrom = 0) =>
    findLostPairs(list, readFrom)
      .map((purchase) => purchase.id)
      .sort();
  assert.deepEqual(
    lostIds([heldTo('out', 'in', 25_000), heldTo('in', 'out', -25_000)]),
    [],
    'a pair that still points at each other and cancels is intact',
  );
  assert.deepEqual(
    lostIds([heldTo('out', 'in', 25_000), heldTo('in', 'out', -24_900)]),
    ['in', 'out'],
    'a pair whose amounts no longer cancel (the bank repriced a side) is lost, both sides',
  );
  assert.deepEqual(
    lostIds([heldTo('out', 'in', 25_000), heldTo('in', 'else', -25_000)]),
    ['in', 'out'],
    'a side that points elsewhere loses both',
  );
  assert.deepEqual(
    lostIds([
      heldTo('in', 'out', -48_000, {
        paidByCardId: 'venture',
        accountId: null,
        cardPaymentMoveId: 'pay_venture_1',
      }),
    ]),
    ['in'],
    'a card side whose partner is gone is lost, carrying the payment move it must reverse',
  );
  assert.equal(
    findLostPairs(
      [heldTo('in', 'out', -48_000, { cardPaymentMoveId: 'pay_venture_1' })],
      base + 30 * day,
    ).length,
    0,
    'a partner older than what has been read is not judged gone',
  );

  const start = Date.UTC(2026, 9, 1);
  const balanceBase = {
    startDate: start,
    moves: [
      {
        id: 's-money',
        kind: 'start',
        date: start,
        refId: null,
        reversesMoveId: null,
        createdAt: start,
        payload: { amountCents: 100_000, holding: 'money' },
      } as unknown as OpenMove,
    ],
    records: [],
    arrivedOn: new Map<string, number>(),
    kinds: { card: 'card' } as const,
  };
  const dated = (purchase: OpenPurchase): OpenPurchase => ({
    ...purchase,
    date: start + day,
  });
  const out = dated(side('out', 25_000, 0));
  const into = dated(side('in', -25_000, 0));
  const before = deriveBalances(balanceBase);
  const waiting = deriveBalances({
    ...balanceBase,
    purchases: [out, into],
  });
  assert.equal(
    waiting.freeToSpendCents,
    before.freeToSpendCents - 25_000,
    'the money out waiting in Needs a home still counts against Free to Spend',
  );
  const paired = deriveBalances({
    ...balanceBase,
    purchases: [
      {
        ...out,
        lines: [],
        needsHome: false,
        pairedWithId: 'in',
        pairKind: 'transfer',
      },
      {
        ...into,
        lines: [],
        needsHome: false,
        pairedWithId: 'out',
        pairKind: 'transfer',
      },
    ],
  });
  assert.deepEqual(
    [
      paired.moneyOnHandCents,
      paired.freeToSpendCents,
      paired.spentCents,
      paired.assignedByItem,
    ],
    [
      before.moneyOnHandCents,
      before.freeToSpendCents,
      before.spentCents,
      before.assignedByItem,
    ],
    'a transfer between two accounts leaves money on hand and Free to Spend unchanged and lands in no envelope',
  );
}

// A purchase with no lines (money in waiting in Needs a home, or one left out of spending) moves no money and charges no card.
{
  const start = Date.UTC(2026, 9, 1);
  const base = {
    startDate: start,
    moves: [
      {
        id: 's-money',
        kind: 'start',
        date: start,
        refId: null,
        reversesMoveId: null,
        createdAt: start,
        payload: { amountCents: 100_000, holding: 'money' },
      } as unknown as OpenMove,
    ],
    records: [],
    arrivedOn: new Map<string, number>(),
    kinds: { card: 'card' } as const,
  };
  const purchase = (
    id: string,
    amountCents: number,
    lines: OpenPurchase['lines'],
    paidByCardId: string | null = null,
  ) =>
    ({
      id,
      date: start + 86_400_000,
      source: 'link',
      status: 'posted',
      accountId: 'checking',
      needsHome: lines.length > 0,
      createdAt: 1,
      updatedAt: 1,
      amountCents,
      merchant: null,
      label: null,
      note: null,
      lines,
      refundOfId: null,
      paidByCardId,
      link: null,
      receiptText: null,
      expenseId: null,
    }) as OpenPurchase;
  const before = deriveBalances(base);
  const waitingCharge = deriveBalances({
    ...base,
    purchases: [
      purchase('p1', 4_000, [{ envelopeId: null, cents: 4_000, via: 'free' }]),
    ],
  });
  assert.equal(
    waitingCharge.freeToSpendCents,
    before.freeToSpendCents - 4_000,
    'a waiting charge counts against Free to Spend',
  );
  const lineless = deriveBalances({
    ...base,
    purchases: [
      purchase('deposit', -200_000, []),
      purchase('leftOut', 4_000, []),
      purchase('leftOutCard', 2_500, [], 'card'),
    ],
  });
  assert.deepEqual(
    [lineless.freeToSpendCents, lineless.moneyOnHandCents, lineless.spentCents],
    [before.freeToSpendCents, before.moneyOnHandCents, before.spentCents],
    'waiting money in and a left-out charge, on an account or a card, change no figure',
  );
}

// Moving what is left in an envelope: a transfer changes which bucket holds the money, never how much there is.
{
  const start = Date.UTC(2026, 9, 1);
  const day = (n: number) => start + n * 86_400_000;
  const move = (
    id: string,
    kind: 'start' | 'transfer',
    on: number,
    refId: string | null,
    payload: object,
    reversesMoveId: string | null = null,
  ) =>
    ({
      id,
      kind,
      date: on,
      refId,
      reversesMoveId,
      createdAt: on,
      payload,
    }) as unknown as OpenMove;
  const move1 = (
    id: string,
    on: number,
    fromId: string | null,
    toId: string | null,
    cents: number,
    reverses: string | null = null,
    isOutside = false,
  ) =>
    move(
      id,
      'transfer',
      on,
      fromId,
      { fromId, toId, cents, note: null, isOutside },
      reverses,
    );
  const starts = [
    move('s-money', 'start', start, null, {
      amountCents: 100_000,
      holding: 'money',
    }),
    move('s-food', 'start', start, 'food', {
      amountCents: 10_000,
      holding: 'envelope',
    }),
    move('s-fun', 'start', start, 'fun', {
      amountCents: 2_000,
      holding: 'envelope',
    }),
    move('s-trip', 'start', start, 'trip', {
      amountCents: 30_000,
      holding: 'goal',
    }),
  ];
  const kinds = { food: 'envelope', fun: 'envelope', trip: 'goal' } as const;
  const base = {
    startDate: start,
    moves: starts,
    records: [],
    arrivedOn: new Map<string, number>(),
    kinds,
  };
  const before = deriveBalances(base);
  const held = (b: typeof before) =>
    b.assignedToEnvelopesCents + b.assignedToGoalsCents + b.freeToSpendCents;
  const withMoves = (...moved: OpenMove[]) =>
    deriveBalances({ ...base, moves: [...starts, ...moved] });

  const toEnvelope = withMoves(move1('t1', day(3), 'food', 'fun', 4_200));
  assert.deepEqual(
    [toEnvelope.assignedByItem.food, toEnvelope.assignedByItem.fun],
    [5_800, 6_200],
    'a move to an envelope takes it from one and gives it to the other',
  );
  const toGoal = withMoves(move1('t2', day(3), 'food', 'trip', 10_000));
  assert.deepEqual(
    [toGoal.assignedByItem.food, toGoal.assignedByItem.trip],
    [0, 40_000],
    'a move to a goal adds to what the goal holds',
  );
  const toFree = withMoves(move1('t3', day(3), 'food', null, 4_000));
  assert.equal(toFree.assignedByItem.food, 6_000);
  assert.equal(
    toFree.freeToSpendCents,
    before.freeToSpendCents + 4_000,
    'a move to Free to Spend raises it by exactly the amount',
  );
  const fromFree = withMoves(move1('t4', day(3), null, 'fun', 3_000));
  assert.equal(fromFree.assignedByItem.fun, 5_000);
  assert.equal(
    fromFree.freeToSpendCents,
    before.freeToSpendCents - 3_000,
    'a move from Free to Spend lowers it by exactly the amount',
  );
  assert.deepEqual(
    withMoves(
      move1('t4', day(3), null, 'fun', 3_000),
      move1('ut4', day(3), null, 'fun', 3_000, 't4'),
    ),
    before,
    'a move from Free to Spend can be taken back',
  );
  assert.deepEqual(
    deriveBalancesBefore(
      { ...base, moves: [...starts, move1('t4', day(3), null, 'fun', 3_000)] },
      day(3),
    ).assignedByItem,
    before.assignedByItem,
    'the figures at the start of a day leave out a move from Free to Spend',
  );
  [toEnvelope, toGoal, toFree, fromFree].forEach((after) => {
    assert.equal(
      after.moneyOnHandCents,
      before.moneyOnHandCents,
      'no move changes the money on hand',
    );
    assert.equal(
      held(after),
      held(before),
      'envelopes, goals and Free to Spend still add up to the same money',
    );
  });
  assert.equal(
    deriveHeldByItem(
      [],
      [...starts, move1('t2', day(3), 'food', 'trip', 10_000)],
      start,
      null,
    ).trip,
    40_000,
    'a goal holds what was moved into it',
  );

  const undone = withMoves(
    move1('t1', day(3), 'food', 'fun', 4_200),
    move1('ut1', day(3), 'food', 'fun', 4_200, 't1'),
  );
  assert.deepEqual(undone, before, 'a reversed move counts as nothing');

  const dropped = deriveBalancesBefore(
    { ...base, moves: [...starts, move1('t1', day(3), 'food', 'fun', 4_200)] },
    day(3),
  );
  assert.deepEqual(
    dropped.assignedByItem,
    before.assignedByItem,
    'the figures at the start of a day leave out a move made that day',
  );
  const kept = deriveBalancesBefore(
    { ...base, moves: [...starts, move1('t1', day(3), 'food', 'fun', 4_200)] },
    day(4),
  );
  assert.equal(kept.assignedByItem.fun, 6_200, 'and keep an earlier one');

  const early = withMoves(
    move1('t0', start - 86_400_000, 'food', 'fun', 4_200),
  );
  assert.deepEqual(
    early,
    before,
    'a move dated before the start counts nowhere',
  );

  const moved = [
    move1('t1', day(3), 'food', 'fun', 4_200),
    move1('t2', day(9), 'food', 'trip', 1_000),
    move1('t3', day(10), 'fun', null, 500),
    move1('ut3', day(10), 'fun', null, 500, 't3'),
  ];
  const whole = deriveBalances({ ...base, moves: [...starts, ...moved] });
  const month = toMonthKey(start);
  const closed = buildClosing(month, null, {
    startDate: start,
    days: [],
    records: [],
    moves: moved,
    purchases: [],
    billIds: new Set(),
  });
  assert.deepEqual(
    closed.transfers.map((entry) => entry.moveId),
    ['t1', 't2'],
    'a closing keeps each transfer not undone, with its day',
  );
  assert.deepEqual(
    deriveBalances({ ...base, moves: starts, closing: closed }),
    whole,
    'a transfer dated in a closed month equals the unclosed result',
  );
  assert.deepEqual(
    deriveBalances({
      ...base,
      moves: starts,
      closing: withoutSpending(closed),
    }),
    whole,
    'and stays when spending is left out',
  );
  assert.deepEqual(
    decodeClosing(month, encodeClosing(closed)),
    closed,
    'and reads back sealed',
  );
  const input = { ...base, moves: [...starts, ...moved] };
  const closedInput = { ...base, moves: starts, closing: closed };
  [day(3), day(5), day(9), day(10), day(11)].forEach((on) => {
    assert.deepEqual(
      deriveBalancesBefore(closedInput, on),
      deriveBalancesBefore(input, on),
      'a closed transfer is left out of a figure as of a day on or before it, like a live one',
    );
  });
  assert.equal(
    deriveBalancesBefore(closedInput, day(3)).assignedByItem.fun,
    before.assignedByItem.fun,
    'before a closed transfer nothing has moved',
  );
  assert.equal(
    deriveBalancesBefore(closedInput, day(4)).assignedByItem.fun,
    6_200,
    'after it the move counts',
  );

  // Money from or to outside the plan changes the money on hand along with the envelope.
  const outsideIn = withMoves(
    move1('o1', day(3), null, 'fun', 3_000, null, true),
  );
  assert.equal(outsideIn.assignedByItem.fun, 5_000);
  assert.equal(
    outsideIn.moneyOnHandCents,
    before.moneyOnHandCents + 3_000,
    'money from outside raises the money on hand',
  );
  assert.equal(
    outsideIn.freeToSpendCents,
    before.freeToSpendCents,
    'and leaves Free to Spend as it was',
  );
  const outsideIntoGoal = withMoves(
    move1('o3', day(3), null, 'trip', 5_000, null, true),
  );
  assert.equal(
    outsideIntoGoal.assignedByItem.trip,
    before.assignedByItem.trip + 5_000,
    'money from outside raises what a goal holds',
  );
  assert.equal(
    outsideIntoGoal.assignedToGoalsCents,
    before.assignedToGoalsCents + 5_000,
  );
  assert.equal(
    outsideIntoGoal.moneyOnHandCents,
    before.moneyOnHandCents + 5_000,
    'and the money on hand with it',
  );
  assert.equal(
    outsideIntoGoal.freeToSpendCents,
    before.freeToSpendCents,
    'and leaves Free to Spend as it was',
  );
  const outsideOutOfGoal = withMoves(
    move1('o4', day(3), 'trip', null, 7_000, null, true),
  );
  assert.equal(
    outsideOutOfGoal.assignedByItem.trip,
    before.assignedByItem.trip - 7_000,
  );
  assert.equal(
    outsideOutOfGoal.freeToSpendCents,
    before.freeToSpendCents,
    'a goal that gave money to outside leaves Free to Spend as it was',
  );
  const outsideOut = withMoves(
    move1('o2', day(3), 'food', null, 4_000, null, true),
  );
  assert.equal(outsideOut.assignedByItem.food, 6_000);
  assert.equal(
    outsideOut.moneyOnHandCents,
    before.moneyOnHandCents - 4_000,
    'money that left the plan lowers the money on hand',
  );
  assert.equal(
    outsideOut.freeToSpendCents,
    before.freeToSpendCents,
    'and leaves Free to Spend as it was',
  );
  assert.deepEqual(
    withMoves(
      move1('o1', day(3), null, 'fun', 3_000, null, true),
      move1('uo1', day(3), null, 'fun', 3_000, 'o1', true),
    ),
    before,
    'an outside move can be taken back',
  );
  assert.equal(
    deriveBalancesBefore(
      {
        ...base,
        moves: [...starts, move1('o1', day(3), null, 'fun', 3_000, null, true)],
      },
      day(3),
    ).moneyOnHandCents,
    before.moneyOnHandCents,
    'the figures at the start of a day leave out an outside move made that day',
  );
  const outsideMoves = [
    move1('o1', day(3), null, 'fun', 3_000, null, true),
    move1('o2', day(4), 'food', null, 4_000, null, true),
    move1('o3', day(5), null, 'trip', 700, null, true),
    move1('uo3', day(5), null, 'trip', 700, 'o3', true),
  ];
  const outsideClosed = buildClosing(month, null, {
    startDate: start,
    days: [],
    records: [],
    moves: outsideMoves,
    purchases: [],
    billIds: new Set(),
  });
  assert.deepEqual(
    deriveBalances({ ...base, moves: starts, closing: outsideClosed }),
    deriveBalances({ ...base, moves: [...starts, ...outsideMoves] }),
    'an outside move dated in a closed month equals the unclosed result',
  );
  assert.deepEqual(
    decodeClosing(month, encodeClosing(outsideClosed)),
    outsideClosed,
    'and reads back sealed with its flag',
  );
  assert.equal(
    deriveBalances({ ...base, moves: starts, closing: outsideClosed })
      .moneyOnHandCents,
    before.moneyOnHandCents - 1_000,
    'the closing counts the outside money on hand',
  );

  const overspent = deriveBalances({
    ...base,
    moves: starts,
    purchases: [
      {
        id: 'p1',
        date: day(2),
        amountCents: 5_000,
        lines: toChosenLines([{ envelopeId: 'fun', cents: 5_000 }]),
        paidByCardId: null,
      } as OpenPurchase,
    ],
  });
  const covered = deriveBalances({
    ...base,
    moves: [...starts, move1('c1', day(3), 'food', 'fun', 3_000)],
    purchases: [
      {
        id: 'p1',
        date: day(2),
        amountCents: 5_000,
        lines: toChosenLines([{ envelopeId: 'fun', cents: 5_000 }]),
        paidByCardId: null,
      } as OpenPurchase,
    ],
  });
  assert.equal(overspent.assignedByItem.fun, -3_000, 'fun is over by 30.00');
  assert.equal(
    covered.freeToSpendCents - overspent.freeToSpendCents,
    3_000,
    'moving into an overspent envelope raises Free to Spend by exactly the overspend it covers',
  );
  assert.equal(
    covered.moneyOnHandCents,
    overspent.moneyOnHandCents,
    'and leaves money on hand as it was',
  );
}

// The card a purchase from an envelope usually goes on.
{
  const on = (
    id: string,
    day: number,
    envelopeId: string,
    card: string | null,
  ) =>
    ({
      id,
      date: Date.UTC(2026, 9, day),
      amountCents: 1_000,
      lines: toChosenLines([{ envelopeId, cents: 1_000 }]),
      paidByCardId: card,
    }) as OpenPurchase;
  const bought = [
    on('g1', 1, 'food', 'a'),
    on('g2', 2, 'food', 'a'),
    on('g3', 3, 'food', 'b'),
    on('d1', 4, 'dining', null),
    on('d2', 5, 'dining', 'b'),
  ];
  assert.equal(
    getUsualCardId('food', bought, ['a', 'b']),
    'a',
    'most used card',
  );
  assert.equal(
    getUsualCardId('dining', bought, ['a', 'b']),
    'b',
    'a tie goes to the most recent',
  );
  assert.equal(
    getUsualCardId('dining', bought.slice(0, 4), ['a', 'b']),
    null,
    'cash is a usual choice too',
  );
  assert.equal(
    getUsualCardId('food', bought, ['b']),
    undefined,
    'an archived usual card suggests nothing',
  );
  assert.equal(
    getUsualCardId('rent', bought, ['a', 'b']),
    undefined,
    'no purchases, no suggestion',
  );
  assert.equal(
    getUsualCardId('food', [{ ...bought[0], amountCents: -1_000 }], ['a']),
    undefined,
    'refunds are not purchases to go by',
  );
}

{
  const reading: ReceiptReading = {
    merchant: 'Corner Cafe',
    kind: 'RESTAURANT',
    address: null,
    date: null,
    time: null,
    currency: 'USD',
    lines: [
      { name: 'Latte', quantity: 2, unitPriceCents: 450, priceCents: 900 },
      { name: 'Bagel', quantity: 1, unitPriceCents: 350, priceCents: 350 },
    ],
    unpricedLineCount: 0,
    subtotalCents: 1_250,
    taxCents: 100,
    feesCents: 200,
    discountCents: 300,
    tipCents: 150,
    suggestedTips: [],
    totalCents: 1_400,
  };
  assert.equal(
    formatReceiptItems(reading),
    'Latte ×2  $9.00\nBagel  $3.50\nSubtotal  $12.50\nTax  $1.00\nFees  $2.00\nDiscount  -$3.00\nTip  $1.50\nTotal  $14.00',
    'items then Subtotal, Tax, Fees, Discount (negative), Tip and Total',
  );
  assert.equal(
    formatReceiptItems({ ...reading, currency: 'EUR' })?.split('\n')[0],
    'Latte ×2  EUR 9.00',
    'another currency is written with its code, never a $',
  );
  assert.ok(
    !formatReceiptItems({ ...reading, currency: 'EUR' })?.includes('$'),
    'no dollar sign on a euro receipt',
  );
  assert.equal(
    formatReceiptItems({ ...reading, currency: 'EUR' })?.split('\n')[5],
    'Discount  -EUR 3.00',
  );
  const many = {
    ...reading,
    lines: Array.from({ length: 80 }, (_, index) => ({
      name: `Item number ${index} with a fairly long name here`,
      quantity: 1,
      unitPriceCents: 100,
      priceCents: 100,
    })),
  };
  const capped = formatReceiptItems(many) ?? '';
  const cappedRows = capped.split('\n');
  assert.ok(capped.length <= 2_000, 'the cap holds');
  assert.ok(cappedRows.at(-1)?.startsWith('Total  '), 'the total always fits');
  assert.match(
    cappedRows.at(-7) ?? '',
    /^…and \d+ more items$/,
    'a cut list says how many items were left out',
  );
  assert.equal(
    countReceiptItems(capped),
    80,
    'kept items plus the ones left out count all 80',
  );
  assert.equal(
    formatReceiptItems({
      ...reading,
      lines: [],
      subtotalCents: null,
      taxCents: null,
      feesCents: null,
      discountCents: null,
      tipCents: null,
      totalCents: null,
    }),
    null,
  );
  assert.deepEqual(splitReceiptRow('Latte ×2  $9.00'), {
    name: 'Latte ×2',
    price: '$9.00',
  });
  assert.deepEqual(splitReceiptRow('Just a name'), {
    name: 'Just a name',
    price: null,
  });
  const outcome = {
    hasTotal: true,
    hasStore: true,
    hasDay: true,
    itemCount: 9,
    foreignCurrency: null,
    isTotalMissing: false,
    isDayRefused: false,
    keptAmount: false,
    keptStore: false,
  };
  assert.equal(
    describeReceiptRead(outcome),
    'Read the total, the store, the day and 9 items. Check them before you add it.',
  );
  assert.equal(
    describeReceiptRead({
      ...outcome,
      hasTotal: false,
      hasDay: false,
      isTotalMissing: true,
    }),
    'Read the store and 9 items. No total was found, so type the amount.',
  );
  assert.equal(
    describeReceiptRead({
      ...outcome,
      hasTotal: false,
      foreignCurrency: 'EUR',
    }),
    'Read the store, the day and 9 items. This receipt is in EUR, so type the amount in dollars.',
  );
}

{
  const stretches = [
    {
      payload: { name: 'Rent', cents: 125000 },
      effectiveFrom: 10,
      effectiveUntil: 40,
    },
    {
      payload: { name: 'Rent', cents: 130000 },
      effectiveFrom: 40,
      effectiveUntil: null,
    },
  ];
  assert.deepEqual(
    getChangedKeys(
      { name: 'Rent', cents: 125000 },
      { name: 'Home', cents: 125000 },
    ),
    ['name'],
  );
  assert.deepEqual(
    applyFieldChanges(
      stretches,
      { name: 'Rent', cents: 125000 },
      { name: 'Home', cents: 125000 },
    ),
    [
      {
        payload: { name: 'Home', cents: 125000 },
        effectiveFrom: 10,
        effectiveUntil: 40,
      },
      {
        payload: { name: 'Home', cents: 130000 },
        effectiveFrom: 40,
        effectiveUntil: null,
      },
    ],
    "a rename keeps the later version's own amount",
  );
}

{
  const D = 86_400_000;
  const v = (
    id: string,
    createdAt: number,
    from: number,
    until: number | null,
    name: string,
    cents: number,
  ) => ({
    id,
    itemId: 'x',
    createdAt,
    effectiveFrom: from,
    effectiveUntil: until,
    payload: { name, cents },
  });
  const versions = [
    v('base', 1, 0, null, 'Rent', 125000),
    v('raise', 2, 60 * D, null, 'Rent', 130000),
  ];
  const rent = { name: 'Rent', cents: 125000 };

  const single = planStretches(
    versions,
    'x',
    { effectiveFrom: 70 * D, effectiveUntil: null },
    { name: 'Rent', cents: 130000 },
    { name: 'Home', cents: 130000 },
  );
  assert.deepEqual(
    single.written,
    [
      {
        payload: { name: 'Home', cents: 130000 },
        effectiveFrom: 70 * D,
        effectiveUntil: null,
      },
    ],
    'a change from a day inside the last version is one stretch, still written as a stretch',
  );

  const rename = planStretches(
    versions,
    'x',
    { effectiveFrom: 10 * D, effectiveUntil: null },
    rent,
    { name: 'Home', cents: 125000 },
  );
  assert.deepEqual(
    rename.written.map(({ payload }) => payload),
    [
      { name: 'Home', cents: 125000 },
      { name: 'Home', cents: 130000 },
    ],
    'a rename keeps the later raise',
  );
  assert.equal(rename.replaced.length, 0, 'a rename replaces nothing');

  const amount = planStretches(
    versions,
    'x',
    { effectiveFrom: 10 * D, effectiveUntil: null },
    rent,
    { name: 'Rent', cents: 140000 },
  );
  assert.deepEqual(
    amount.written.map(({ payload }) => payload.cents),
    [140000, 140000],
    'an amount edit from now on replaces the scheduled raise of that amount',
  );
  assert.deepEqual(
    amount.replaced.map(({ effectiveFrom, before, after }) => [
      effectiveFrom,
      before.cents,
      after.cents,
    ]),
    [[60 * D, 125000, 130000]],
    'and says which change it replaces',
  );

  const window = planStretches(
    versions,
    'x',
    { effectiveFrom: 50 * D, effectiveUntil: 70 * D },
    rent,
    { name: 'Home', cents: 125000 },
  );
  assert.deepEqual(
    window.written,
    [
      {
        payload: { name: 'Home', cents: 125000 },
        effectiveFrom: 50 * D,
        effectiveUntil: 60 * D,
      },
      {
        payload: { name: 'Home', cents: 130000 },
        effectiveFrom: 60 * D,
        effectiveUntil: 70 * D,
      },
    ],
    'a temporary window over a later version is clipped to the window and keeps the later amount',
  );
  assert.equal(window.replaced.length, 0);

  const windowOver = planStretches(
    versions,
    'x',
    { effectiveFrom: 50 * D, effectiveUntil: 70 * D },
    rent,
    { name: 'Rent', cents: 127000 },
  );
  assert.deepEqual(
    windowOver.replaced.map(
      ({ effectiveFrom, effectiveUntil, before, after }) => [
        effectiveFrom,
        effectiveUntil,
        before.cents,
        after.cents,
      ],
    ),
    [[60 * D, null, 125000, 130000]],
    'a temporary change over a scheduled change of the same field names the one it overwrites',
  );

  const bounded = [
    v('base', 1, 0, null, 'Rent', 100),
    v('temp', 2, 20 * D, 30 * D, 'Rent', 200),
  ];
  const permanent = planStretches(
    bounded,
    'x',
    { effectiveFrom: 10 * D, effectiveUntil: null },
    { name: 'Rent', cents: 100 },
    { name: 'Rent', cents: 150 },
  );
  assert.deepEqual(
    permanent.replaced.map(({ effectiveFrom, effectiveUntil }) => [
      effectiveFrom,
      effectiveUntil,
    ]),
    [[20 * D, 30 * D]],
    'the return to what held before a temporary change is part of its entry, not a change of its own',
  );

  const fromReturn = planStretches(
    bounded,
    'x',
    { effectiveFrom: 30 * D, effectiveUntil: null },
    { name: 'Rent', cents: 100 },
    { name: 'Rent', cents: 150 },
  );
  assert.deepEqual(
    fromReturn.replaced.map(
      ({ effectiveFrom, effectiveUntil, before, after }) => [
        effectiveFrom,
        effectiveUntil,
        before.cents,
        after.cents,
      ],
    ),
    [[30 * D, null, 200, 100]],
    'a change dated from the day a temporary change ends says it replaces that return',
  );
  const insideTemp = planStretches(
    bounded,
    'x',
    { effectiveFrom: 25 * D, effectiveUntil: null },
    { name: 'Rent', cents: 200 },
    { name: 'Rent', cents: 150 },
  );
  assert.deepEqual(
    insideTemp.replaced.map(({ effectiveFrom }) => effectiveFrom),
    [30 * D],
    'a change from inside a temporary change lists the return once',
  );

  assert.deepEqual(
    getChangedKeys(
      { a: 1, b: { x: 1, y: null } },
      { b: { y: undefined, x: 1 }, a: 1, c: null },
    ),
    [],
    'key order and null against missing do not count as a change',
  );
  assert.equal(
    isSameValue({ a: [1, { b: 2, c: 3 }] }, { a: [1, { c: 3, b: 2 }] }),
    true,
  );
}

{
  const base = {
    name: 'Rent',
    emoji: null,
    priority: 'must' as const,
    orderIndex: 1,
  };
  const bill = {
    ...base,
    amount: { kind: 'exact', cents: 125000 },
    timing: {
      kind: 'date',
      schedule: { kind: 'monthly', anchor: 0, monthDays: [1] },
    },
    ending: { onDate: null, afterCount: null },
    fundedBy: { kind: 'suggested' },
    stanceOverride: null,
    groupId: null,
    paidByCardId: null,
  } as unknown as ItemPayload;
  const envelope = {
    ...base,
    funding: {
      amount: { kind: 'exact', cents: 5000 },
      cadence: { kind: 'everyIncomeDay' },
    },
    maxCents: null,
    spillTo: [],
    refillBelow: null,
    groupId: null,
  } as unknown as ItemPayload;
  const goal = {
    ...base,
    targetCents: 20000,
    targetDate: null,
    funding: {
      amount: { kind: 'exact', cents: 5000 },
      cadence: { kind: 'everyIncomeDay' },
    },
    state: 'active',
  } as unknown as ItemPayload;
  const payLine = {
    name: 'Paycheck',
    amount: { kind: 'exact', cents: 300000 },
    schedule: { kind: 'weekly', anchor: 0, monthDays: [] },
  } as unknown as ItemPayload;
  [bill, envelope, goal, payLine].forEach((payload) => {
    assert.equal(
      isMoneylessChange(payload, {
        ...payload,
        name: 'Renamed',
      } as ItemPayload),
      true,
      'a rename moves nothing for every kind',
    );
    assert.equal(
      isMoneylessChange(payload, {
        ...payload,
        emoji: '🏠',
        name: 'Renamed',
      } as ItemPayload),
      true,
    );
    assert.equal(
      isMoneylessChange(payload, { ...payload } as ItemPayload),
      false,
      'no difference is not a change',
    );
  });
  assert.equal(
    isMoneylessChange(bill, {
      ...bill,
      name: 'Home',
      amount: { kind: 'exact', cents: 130000 },
    } as unknown as ItemPayload),
    false,
    'a name and an amount together still move money',
  );
  assert.equal(
    isMoneylessChange(payLine, {
      ...payLine,
      schedule: { kind: 'weekly', anchor: 7, monthDays: [] },
    } as unknown as ItemPayload),
    false,
    'a pay day moves money',
  );
  assert.equal(
    isMoneylessChange(
      envelope,
      JSON.parse(
        JSON.stringify({ ...envelope, name: 'X' }, [
          'groupId',
          'maxCents',
          'funding',
          'cadence',
          'kind',
          'amount',
          'cents',
          'name',
          'emoji',
          'priority',
          'orderIndex',
        ]),
      ) as ItemPayload,
    ),
    true,
    'key order never makes a rename look like more',
  );
}

{
  const water = {
    kind: 'noIncome' as const,
    on: 1_000,
    billId: 'water',
    name: 'Water',
    reason: 'noIncome' as const,
    shortBy: 0,
  };
  const rent = { ...water, billId: 'rent', name: 'Rent', on: 2_000 };
  const look = (problems: (typeof water)[]) => ({
    hasBills: true,
    holdsThrough: 5_000,
    problems,
    shortByDay: {},
    firstShortDay: null,
    shortDays: [],
    incomeEndsOn: null,
    undated: [],
    horizonShort: [],
    steps: [],
    due: [],
    dueCosts: [],
  });
  assert.equal(
    describeHoldsBlocks(look([water]), look([water, rent]))
      .filter((block) => block.tone === 'warning')[0]
      ?.text.includes('Rent'),
    true,
    'a warning names the problem the change creates',
  );
  assert.equal(
    describeHoldsBlocks(look([water]), look([water, rent]))
      .filter((block) => block.tone === 'warning')[0]
      ?.text.includes('more'),
    false,
    "and does not count the plan's existing problems",
  );
  assert.equal(
    describeHoldsBlocks(look([water]), {
      ...look([water]),
      holdsThrough: 6_000,
    }).some((block) => block.tone === 'warning'),
    false,
    "a plan's existing problem is not warned about again",
  );
  assert.equal(
    describeHoldsBlocks(look([water]), look([{ ...water, on: 1_500 }])).some(
      (block) => block.tone === 'warning',
    ),
    false,
    'a problem a bill already had, moved to another day, is not created by the change',
  );
  const short = (on: number, shortBy: number) => ({
    kind: 'short' as const,
    on,
    dayKey: `d${on}`,
    itemId: 'rent',
    costId: null as string | null,
    name: 'Rent',
    shortBy,
    isBill: true,
    tier: 'must' as const,
  });
  const created = (
    before: (typeof water | ReturnType<typeof short>)[],
    after: (typeof water | ReturnType<typeof short>)[],
  ) => getCreatedProblems(before, after);
  assert.equal(
    created([short(2_000, 5_000)], [short(1_000, 5_000)]).length,
    1,
    "a shortfall that moves earlier is the change's",
  );
  assert.equal(
    created([short(2_000, 5_000)], [short(2_000, 5_000), short(3_000, 5_000)])
      .length,
    1,
    "an extra day is the change's",
  );
  assert.equal(
    created([short(2_000, 5_000)], [short(2_000, 6_000)])[0]?.grewBy,
    1_000,
    'a bigger shortfall names how much more',
  );
  assert.equal(
    created([short(2_000, 5_000)], [short(2_500, 5_000)]).length,
    0,
    'the same shortfall moved later is old',
  );
  assert.equal(
    created(
      [{ ...short(2_000, 1_000), costId: 'a' }],
      [{ ...short(2_000, 1_000), costId: 'b' }],
    ).length,
    1,
    "two costs of one item are never each other's old shortfall",
  );
  assert.equal(
    created(
      [short(2_000, 500), short(4_000, 100)],
      [short(5_000, 100), short(6_000, 400)],
    ).length,
    0,
    'two shortfalls that each fit an old one are old, whatever order they are matched in',
  );
  assert.equal(
    created([short(4_000, 5_000)], [short(3_000, 5_000)]).length,
    1,
    "a shortfall that moved earlier is the change's",
  );
  assert.equal(
    created([water], [{ ...water, on: 500 }]).length,
    1,
    "a no-income problem on an earlier day is the change's",
  );
}

{
  const from = utc(2026, 11, 1);
  const to = utc(2026, 11, 30);
  const byDay = buildCalendarEntries(
    {
      incomeDays: [
        { dayKey: 'p_20261106', on: utc(2026, 11, 6) },
        { dayKey: 'p_20261201', on: utc(2026, 12, 1) },
      ],
      billPayments: [
        {
          billId: 'rent',
          dueOn: utc(2026, 11, 6),
          payOn: utc(2026, 11, 6),
          totalCents: 150000,
        },
      ],
      cards: [
        { cardId: 'c1', dueDay: 31, since: utc(2026, 1, 1) },
        { cardId: 'c2', dueDay: 12, since: utc(2026, 11, 20) },
      ],
      goals: [
        { goalId: 'g1', targetDate: utc(2026, 11, 6), track: 'behind' },
        { goalId: 'g2', targetDate: null, track: null },
      ],
      planChanges: [],
    },
    from,
    to,
  );
  assert.deepEqual(
    (byDay.get(utc(2026, 11, 6)) ?? []).map((entry) => entry.kind),
    ['income', 'bill', 'goal'],
    'a day lists income, then bills, then goal dates, and only what is in the month',
  );
  assert.deepEqual(
    (byDay.get(utc(2026, 11, 30)) ?? []).map((entry) => entry.kind),
    ['card'],
    'a card due on the 31st lands on the last day of a shorter month, and a card not yet added has no due day',
  );
  assert.equal(
    byDay.has(utc(2026, 12, 1)),
    false,
    'a day outside the range is left out',
  );
}

{
  const expected = [
    '1st',
    '2nd',
    '3rd',
    '4th',
    '5th',
    '6th',
    '7th',
    '8th',
    '9th',
    '10th',
    '11th',
    '12th',
    '13th',
    '14th',
    '15th',
    '16th',
    '17th',
    '18th',
    '19th',
    '20th',
    '21st',
    '22nd',
    '23rd',
    '24th',
    '25th',
    '26th',
    '27th',
    '28th',
    '29th',
    '30th',
    '31st',
  ];
  expected.forEach((word, index) =>
    assert.equal(
      toDayOrdinal(index + 1),
      word,
      `day ${index + 1} reads ${word}`,
    ),
  );
  const thisYear = new Date().getUTCFullYear();
  const feb1 = Date.UTC(thisYear, 1, 1);
  assert.equal(
    formatDateOrdinalUTC(feb1),
    'Feb\u00a01st',
    'a date this year has no year',
  );
  assert.equal(
    formatDateOrdinalUTC(Date.UTC(thisYear + 1, 11, 22)),
    `Dec\u00a022nd,\u00a0${thisYear + 1}`,
    'a date in another year names it',
  );
  assert.equal(
    formatDateOrdinalUTC(Date.UTC(thisYear, 2, 31)),
    'Mar\u00a031st',
    'a date-only value keeps its day for a viewer behind UTC',
  );
  const localNoon = new Date(thisYear, 6, 3, 12).getTime();
  assert.equal(
    formatDateOrdinal(localNoon),
    'Jul\u00a03rd',
    'an instant reads its local day',
  );
}

// Horizon: a one-time cost's payment.
{
  const jan15 = Date.UTC(2027, 0, 15);
  const movers = {
    id: 'movers',
    name: 'Movers',
    amount: { lowCents: 60_000, highCents: 80_000 },
    schedule: { kind: 'once' as const, anchor: jan15, monthDays: [] },
    ending: { onDate: null, afterCount: null },
    isOutside: false,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
  };
  const truck = {
    ...movers,
    id: 'truck',
    name: 'Truck rental',
    amount: { lowCents: 12_000, highCents: 12_000 },
    schedule: { kind: 'once' as const, anchor: jan15 - DAY_MS, monthDays: [] },
  };
  const end = Date.UTC(2027, 11, 31);
  assert.deepEqual(
    listCostPayments(movers, end, 'conservative'),
    [{ costId: 'movers', dueOn: jan15, totalCents: 80_000, paid: null }],
    'a range plans at the high end under the default expense stance',
  );
  assert.equal(
    listCostPayments(movers, end, 'optimistic')[0].totalCents,
    60_000,
    'an optimistic stance plans a cost at its low end',
  );
  assert.equal(
    listCostPayments(movers, end, 'middle')[0].totalCents,
    70_000,
    'the middle stance plans halfway',
  );
  assert.equal(
    listCostPayments(truck, end, 'conservative')[0].totalCents,
    12_000,
    'an exact cost plans at its amount',
  );
  assert.equal(
    listCostPayments(movers, jan15 - DAY_MS, 'conservative').length,
    0,
    'a cost after the horizon is not listed',
  );
  const storage = {
    ...movers,
    id: 'storage',
    name: 'Storage unit',
    amount: { lowCents: 10_000, highCents: 10_000 },
    schedule: {
      kind: 'monthly' as const,
      anchor: Date.UTC(2027, 1, 1),
      monthDays: [1],
    },
  };
  const datesOf = (cost: HorizonCost) =>
    listCostPayments(cost, end, 'conservative').map(({ dueOn }) => dueOn);
  assert.deepEqual(
    datesOf(storage),
    occurrences(storage.schedule, storage.ending, 0, end),
    'a repeating cost pays on the dates a bill with the same schedule does',
  );
  assert.equal(datesOf(storage).length, 11, 'and goes on to the horizon');
  assert.deepEqual(
    datesOf({ ...storage, ending: { onDate: null, afterCount: 3 } }),
    [Date.UTC(2027, 1, 1), Date.UTC(2027, 2, 1), Date.UTC(2027, 3, 1)],
    'an ending after a count stops the payments',
  );
  assert.deepEqual(
    datesOf({
      ...storage,
      ending: { onDate: Date.UTC(2027, 3, 1), afterCount: null },
    }),
    [Date.UTC(2027, 1, 1), Date.UTC(2027, 2, 1), Date.UTC(2027, 3, 1)],
    'an ending on a date keeps that day and stops after it',
  );
  const walked = planHorizon(
    { rest: { kind: 'later' }, costs: [movers, storage] },
    80_000 + 20_000,
    listHorizonPayments([storage, movers], end, 'conservative'),
  );
  assert.deepEqual(
    walked.covers.slice(0, 3).map(({ costId, dueOn }) => [costId, dueOn]),
    [
      ['movers', jan15],
      ['storage', Date.UTC(2027, 1, 1)],
      ['storage', Date.UTC(2027, 2, 1)],
    ],
    'the walk pays Movers, then the storage payments, in date order',
  );
  assert.equal(
    walked.coveredUntil,
    Date.UTC(2027, 3, 1),
    'and the first storage payment the money cannot cover is where it runs out',
  );
  const payments = listHorizonPayments([movers, truck], end, 'conservative');
  assert.deepEqual(
    payments.map(({ costId }) => costId),
    ['truck', 'movers'],
    'payments come in date order whatever order the costs were listed',
  );
  assert.equal(
    sumCostPayments(payments),
    92_000,
    'the planned total adds the stance figures',
  );
  const nb = (text: string) => text.replaceAll(' ', '\u00a0');
  assert.equal(
    formatDateRangeOrdinalUTC(utc(2027, 1, 15), utc(2027, 1, 17)),
    nb('Jan 15th') + ' to 17th,' + nb(' 2027'),
    'two days of one month name the month and year once',
  );
  assert.equal(
    formatDateRangeOrdinalUTC(utc(2027, 1, 30), utc(2027, 2, 2)),
    nb('Jan 30th') + ' to ' + nb('Feb 2nd') + ',' + nb(' 2027'),
    'two months of one year name the year once',
  );
  assert.equal(
    formatDateRangeOrdinalUTC(utc(2027, 12, 30), utc(2028, 1, 2)),
    nb('Dec 30th') +
      ',' +
      nb(' 2027') +
      ' to ' +
      nb('Jan 2nd') +
      ',' +
      nb(' 2028'),
    'two years keep both',
  );
}

// Horizon: the walk over the money held, and what a Horizon item holds in the balances.
{
  const jan15 = Date.UTC(2027, 0, 15);
  const end = Date.UTC(2027, 11, 31);
  const cost = (
    id: string,
    lowCents: number,
    highCents: number,
    dueOn: number,
    isOutside = false,
  ) => ({
    id,
    name: id,
    amount: { lowCents, highCents },
    schedule: { kind: 'once' as const, anchor: dueOn, monthDays: [] },
    ending: { onDate: null, afterCount: null },
    isOutside,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
  });
  const costs = [
    cost('c-movers', 60_000, 80_000, jan15),
    cost('a-deposit', 25_000, 25_000, jan15 - 5 * DAY_MS),
    cost('b-truck', 12_000, 12_000, jan15 - DAY_MS),
  ];
  const later = { rest: { kind: 'later' as const }, costs };
  const paymentsOf = (list: typeof costs) =>
    listHorizonPayments(list, end, 'conservative');

  const walk = planHorizon(later, 40_000, paymentsOf(costs));
  assert.deepEqual(
    walk.covers.map(({ costId, coveredCents }) => [costId, coveredCents]),
    [
      ['a-deposit', 25_000],
      ['b-truck', 12_000],
      ['c-movers', 3_000],
    ],
    'the money pays in due order and the last payment takes what is left',
  );
  assert.equal(
    walk.covers.reduce((sum, { coveredCents }) => sum + coveredCents, 0),
    40_000,
    'the walk never covers more than is held',
  );
  assert.equal(
    walk.coveredUntil,
    jan15,
    'it is covered until the first payment not covered in full',
  );
  assert.deepEqual(
    walk.shortfall,
    {
      costId: 'c-movers',
      paymentCents: 80_000,
      availableCents: 3_000,
      dueOn: jan15,
      shortCents: 77_000,
      totalShortCents: 77_000,
    },
    'a later item names the first payment that lacks money and the total lacking',
  );
  assert.equal(
    planHorizon(later, -500, paymentsOf(costs)).covers.every(
      ({ coveredCents }) => coveredCents === 0,
    ),
    true,
    'money below zero covers nothing',
  );

  const shuffled = [...paymentsOf(costs)].reverse();
  assert.deepEqual(
    planHorizon(later, 40_000, shuffled),
    walk,
    'shuffling the payments changes nothing',
  );
  const sameDay = [
    cost('z', 1_000, 1_000, jan15),
    cost('y', 1_000, 1_000, jan15),
  ];
  assert.deepEqual(
    planHorizon(later, 1_000, paymentsOf(sameDay)).covers.map(
      ({ costId }) => costId,
    ),
    ['y', 'z'],
    'payments on one day are ordered by cost id',
  );

  const covered = planHorizon(later, 200_000, paymentsOf(costs));
  assert.equal(
    covered.coveredUntil,
    null,
    'when everything is covered nothing is short',
  );
  assert.equal(covered.shortfall, null);

  const outside = planHorizon(
    { rest: { kind: 'outside' }, costs },
    0,
    paymentsOf(costs),
  );
  assert.equal(
    outside.shortfall,
    null,
    'an item whose rest is outside the plan never warns',
  );
  assert.notEqual(outside.coveredUntil, null);

  const withOutsideCost = [
    cost('a-deposit', 25_000, 25_000, jan15 - 5 * DAY_MS, true),
    cost('c-movers', 60_000, 80_000, jan15),
  ];
  const skipped = planHorizon(
    { rest: { kind: 'later' }, costs: withOutsideCost },
    80_000,
    paymentsOf(withOutsideCost),
  );
  assert.deepEqual(
    skipped.covers.map(({ costId }) => costId),
    ['c-movers'],
    'a cost paid outside the plan is never covered',
  );
  assert.equal(skipped.shortfall, null, 'and never short');
  assert.equal(
    planHorizon(
      { rest: { kind: 'later' }, costs: withOutsideCost },
      0,
      paymentsOf(withOutsideCost),
    ).shortfall?.totalShortCents,
    80_000,
    'with nothing held only the costs inside the plan are short',
  );

  const read = readHorizon({
    name: 'Moving',
    emoji: null,
    happensOn: jan15,
    happensUntil: null,
    priority: 'should',
    orderIndex: 1,
    note: null,
    costs: [
      {
        id: 'c',
        name: 'Movers',
        amount: { lowCents: 1, highCents: 1 },
        schedule: { kind: 'once', anchor: jan15, monthDays: [] },
        note: null,
      },
    ],
  });
  assert.deepEqual(
    read.rest,
    { kind: 'later' },
    'a version sealed before rest reads as decide later',
  );
  assert.equal(
    read.costs[0].isOutside,
    false,
    'and a cost before isOutside reads as inside the plan',
  );
  assert.deepEqual(
    read.costs[0].ending,
    { onDate: null, afterCount: null },
    'and a cost before ending reads as never ends',
  );

  const start = Date.UTC(2026, 9, 1);
  const startMove = (
    id: string,
    refId: string | null,
    cents: number,
    holding: string,
  ) =>
    ({
      id,
      kind: 'start',
      date: start,
      refId,
      reversesMoveId: null,
      createdAt: start,
      payload: { amountCents: cents, holding },
    }) as unknown as OpenMove;
  const toHorizon = (cents: number) =>
    ({
      id: 'transfer_h',
      kind: 'transfer',
      date: start + DAY_MS,
      refId: 'moving',
      reversesMoveId: null,
      createdAt: start + DAY_MS,
      payload: {
        fromId: null,
        toId: 'moving',
        cents,
        note: null,
        isOutside: false,
      },
    }) as unknown as OpenMove;
  const input = {
    startDate: start,
    moves: [
      startMove('s-money', null, 100_000, 'money'),
      startMove('s-food', 'food', 10_000, 'envelope'),
    ],
    records: [],
    arrivedOn: new Map<string, number>(),
    kinds: { food: 'envelope', moving: 'horizon' } as const,
  };
  const before = deriveBalances(input);
  const after = deriveBalances({
    ...input,
    moves: [...input.moves, toHorizon(80_000)],
  });
  assert.equal(
    after.freeToSpendCents,
    before.freeToSpendCents - 80_000,
    'Free to Spend falls by what was put toward a Horizon item',
  );
  assert.equal(after.assignedToHorizonCents, 80_000);
  assert.equal(after.assignedByItem.moving, 80_000);
  assert.equal(
    after.assignedToEnvelopesCents +
      after.assignedToGoalsCents +
      after.assignedToBillsCents +
      after.assignedToHorizonCents +
      after.freeToSpendCents,
    after.moneyOnHandCents,
    'and everything held plus Free to Spend still adds up to the money on hand',
  );
  assert.equal(
    after.moneyOnHandCents,
    before.moneyOnHandCents,
    'moving money does not change what is on hand',
  );
  const released = deriveBalances({
    ...input,
    moves: [...input.moves, toHorizon(80_000)],
    releasedFrom: { moving: start + 2 * DAY_MS },
    asOf: start + 3 * DAY_MS,
  });
  assert.equal(
    released.assignedToHorizonCents,
    0,
    'a released Horizon item no longer holds money',
  );
  assert.equal(released.freeToSpendCents, before.freeToSpendCents);
  const rebased = deriveBalances({
    ...input,
    startDate: start + 2 * DAY_MS,
    moves: [
      toHorizon(80_000),
      startMove('s2-money', null, 100_000, 'money'),
      startMove('s2-moving', 'moving', 80_000, 'horizon'),
    ].map((move) =>
      move.kind === 'start' ? { ...move, date: start + 2 * DAY_MS } : move,
    ),
  });
  assert.equal(
    rebased.assignedByItem.moving,
    80_000,
    'a start move for a Horizon item holds its money across a new starting day',
  );
  assert.equal(rebased.assignedToHorizonCents, 80_000);
  assert.equal(rebased.freeToSpendCents, 20_000);
}

// Horizon: set the price, remove a cost, and a cost that ends.
{
  const jan15 = utc(2027, 0, 15);
  const feb1 = utc(2027, 1, 1);
  const end = utc(2027, 11, 31);
  const range = (lowCents: number, highCents: number) => ({
    lowCents,
    highCents,
  });
  const cost = (
    id: string,
    amount: ReturnType<typeof range>,
    anchor: number,
    kind: 'once' | 'monthly' = 'once',
  ): HorizonCost => ({
    id,
    name: id,
    amount,
    schedule:
      kind === 'once'
        ? { kind, anchor, monthDays: [] }
        : { kind, anchor, monthDays: [1] },
    ending: { onDate: null, afterCount: null },
    isOutside: false,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
  });
  const movers = cost('movers', range(60_000, 80_000), jan15);
  const storage = cost('storage', range(10_000, 10_000), feb1, 'monthly');
  const moving: HorizonSealed = {
    name: 'Moving',
    emoji: null,
    happensOn: jan15,
    happensUntil: null,
    priority: 'should' as const,
    orderIndex: 1,
    rest: { kind: 'later' as const },
    note: null,
    goalId: null,
    state: 'open' as const,
    stateOn: null,
    stateMoney: null,
    links: [],
    costs: [movers, storage],
  };
  const coveredUntil = (item: HorizonSealed, heldCents: number) =>
    planHorizon(
      item,
      heldCents,
      listHorizonPayments(item.costs, end, 'conservative'),
    ).coveredUntil;
  const heldCents = 90_000;
  const before = coveredUntil(moving, heldCents);
  const lowered = setCostPrice(moving, 'movers', range(60_000, 70_000), jan15);
  const after = coveredUntil(lowered, heldCents);
  assert.ok(
    before !== null && (after === null || after >= before),
    'pricing a range lower never moves coveredUntil earlier',
  );
  const exactPrice = setCostPrice(
    moving,
    'movers',
    range(60_000, 60_000),
    jan15,
  );
  assert.ok(
    (coveredUntil(exactPrice, heldCents) ?? Infinity) >= (before ?? 0),
    'and so does an exact price at the low end',
  );
  assert.deepEqual(
    exactPrice.costs.map(({ pricedOn }) => pricedOn),
    [jan15, null],
    'Set the price stamps the day on that cost only',
  );
  assert.equal(
    exactPrice.costs[0].amount.highCents,
    60_000,
    'and sets its whole amount',
  );

  assert.deepEqual(
    removeCost(moving, 'storage', jan15, false)?.costs.map(({ id }) => id),
    ['movers'],
    'a cost with no paid payment is removed from the next version',
  );
  assert.equal(
    removeCost({ ...moving, costs: [movers] }, 'movers', jan15, false),
    null,
    "removing an item's last cost is refused",
  );
  assert.equal(
    removeCost(moving, 'nope', jan15, false),
    null,
    'and so is removing one the item does not have',
  );
  const ended = removeCost(moving, 'storage', feb1, true);
  assert.equal(
    ended?.costs.find(({ id }) => id === 'storage')?.endsAfter,
    feb1,
    'a cost with a paid payment stays and ends after today',
  );

  const earlyEnd = { ...movers, endsAfter: jan15 - 5 * 86_400_000 };
  const earlyMark: CostPaidEntry = {
    moveId: 'paid_early',
    costId: 'movers',
    dueOn: jan15,
    amountCents: 70_000,
    paidOn: jan15 - 6 * 86_400_000,
    fromFreeCents: 0,
    mark: 'item',
    purchaseId: null,
    fromGoalCents: 0,
    goalId: null,
    isPart: false,
    closesParts: false,
  };
  assert.deepEqual(
    listCostPayments(earlyEnd, jan15 + 90 * 86_400_000, 'conservative', [
      earlyMark,
    ]).map(({ dueOn, paid }) => [dueOn, paid?.moveId ?? null]),
    [[jan15, 'paid_early']],
    'a payment marked paid before the cost ended stays listed, with its mark',
  );
  assert.deepEqual(
    listCostPayments(earlyEnd, jan15 + 90 * 86_400_000, 'conservative'),
    [],
    'and an unpaid one past the end is dropped',
  );

  const onlyEnded = removeCost(
    { ...moving, costs: [movers, { ...storage, endsAfter: jan15 }] },
    'movers',
    jan15,
    false,
  );
  assert.equal(
    onlyEnded,
    null,
    'a cost that already ended is not a live one, so the last live cost stays',
  );
  assert.deepEqual(
    getLiveCosts({ costs: [movers, { ...storage, endsAfter: jan15 }] }).map(
      ({ id }) => id,
    ),
    ['movers'],
    'only costs with no endsAfter are live',
  );
  const restoredAt = restoreCost({ ...moving, costs: [storage] }, movers, 0);
  assert.deepEqual(
    restoredAt?.costs.map(({ id }) => id),
    ['movers', 'storage'],
    'Undo puts a removed cost back at its place',
  );
  assert.equal(
    restoreCost(moving, movers, 0),
    null,
    'and does nothing when the cost is already there',
  );
  const renamed = changeCost(
    { ...moving, costs: [{ ...movers, pricedOn: jan15 }, storage] },
    'movers',
    {
      name: 'Truck',
      schedule: movers.schedule,
      ending: movers.ending,
      isOutside: true,
      priority: null,
      hasNoDate: false,
    },
  );
  assert.equal(
    renamed?.costs[0].name === 'Truck' &&
      renamed.costs[0].isOutside &&
      renamed.costs[0].pricedOn === jan15 &&
      renamed.costs[0].amount.highCents === 80_000,
    true,
    "a cost's Change keeps its live price and day priced",
  );
  assert.equal(
    changeCost(moving, 'nope', {
      name: 'x',
      schedule: movers.schedule,
      ending: movers.ending,
      isOutside: false,
      priority: null,
      hasNoDate: false,
    }),
    null,
    'a cost taken out meanwhile gives no candidate',
  );

  const line = (after: HorizonSealed, before: HorizonSealed = moving) =>
    describeChange(before, after, () => '');
  const catering = cost('catering', range(12_000, 12_000), utc(2027, 11, 2));
  assert.equal(
    line({ ...moving, costs: [movers, storage, catering] }),
    `added catering $120.00, ${formatDateOrdinalUTC(catering.schedule.anchor ?? 0)}`,
    'an added cost reads by name, amount and day',
  );
  assert.equal(
    line(
      { ...moving, costs: [catering, movers, storage] },
      {
        ...moving,
        costs: [movers, storage],
      },
    ),
    `added catering $120.00, ${formatDateOrdinalUTC(catering.schedule.anchor ?? 0)}`,
    'and keeps the costs in their own order, not by id',
  );
  assert.equal(
    line({
      ...moving,
      costs: [
        movers,
        {
          ...storage,
          schedule: { ...storage.schedule, anchor: utc(2027, 1, 15) },
        },
      ],
    }),
    `storage monthly from ${formatDateOrdinalUTC(feb1)} to monthly from ${formatDateOrdinalUTC(utc(2027, 1, 15))}`,
    'a repeat that moves reads by its date words',
  );
  const oneTime = {
    ...moving,
    costs: [movers, cost('truck', range(5_000, 5_000), feb1)],
  };
  assert.equal(
    line(
      {
        ...oneTime,
        costs: [
          movers,
          {
            ...oneTime.costs[1],
            schedule: {
              ...oneTime.costs[1].schedule,
              anchor: utc(2027, 1, 15),
            },
          },
        ],
      },
      oneTime,
    ),
    `truck from ${formatDateOrdinalUTC(feb1)} to ${formatDateOrdinalUTC(utc(2027, 1, 15))}`,
    'a one-time cost that moves reads "from" and "to" its days',
  );
  assert.equal(
    line(setCostPrice(moving, 'movers', range(60_000, 60_000), jan15)),
    'movers $600.00–$800.00 to $600.00',
    'a range going exact keeps its dash, so "to" is only the change',
  );
  assert.equal(
    line(setCostPrice(moving, 'storage', range(10_000, 19_000), jan15)),
    'storage $100.00 to $100.00–$190.00',
    'and so does an exact price becoming a range',
  );

  const stopped = { ...storage, endsAfter: utc(2027, 3, 1) };
  assert.deepEqual(
    listCostPayments(stopped, end, 'conservative').map(({ dueOn }) => dueOn),
    [feb1, utc(2027, 2, 1), utc(2027, 3, 1)],
    'endsAfter stops the payments after that day, and keeps the day itself',
  );
  assert.equal(
    listCostPayments(storage, end, 'conservative').length,
    12,
    'a cost with no endsAfter keeps asking',
  );
  const readOld = readHorizon({
    ...moving,
    costs: [
      {
        id: 'c',
        name: 'Movers',
        amount: range(1, 1),
        schedule: movers.schedule,
        note: null,
      },
    ],
  });
  assert.equal(
    readOld.costs[0].pricedOn === null && readOld.costs[0].endsAfter === null,
    true,
    'a cost sealed before pricedOn and endsAfter reads both as null',
  );
}

// Mark a cost paid: what a mark settles, what balances and closings read, and the outside mark.
{
  const jan1 = utc(2027, 0, 1);
  const jan15 = utc(2027, 0, 15);
  const end = utc(2027, 11, 31);
  const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
  const movers: HorizonCost = {
    id: 'movers',
    name: 'Movers',
    amount: exact(60_000),
    schedule: { kind: 'once', anchor: jan15, monthDays: [] },
    ending: { onDate: null, afterCount: null },
    isOutside: false,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
  };
  const truck: HorizonCost = {
    ...movers,
    id: 'truck',
    name: 'Truck rental',
    amount: exact(30_000),
    isOutside: true,
  };
  const varies: HorizonCost = {
    ...movers,
    amount: { lowCents: 60_000, highCents: 80_000 },
  };
  const moving: HorizonSealed = {
    name: 'Moving',
    emoji: null,
    happensOn: jan15,
    happensUntil: null,
    priority: 'should',
    orderIndex: 1,
    rest: { kind: 'later' },
    note: null,
    goalId: null,
    state: 'open' as const,
    stateOn: null,
    stateMoney: null,
    links: [],
    costs: [movers, truck],
  };
  const entry = (
    id: string,
    costId: string,
    amountCents: number,
    fromFreeCents: number,
    mark: 'item' | 'outside' | 'purchase' = 'item',
  ): CostPaidEntry => ({
    moveId: id,
    costId,
    dueOn: jan15,
    amountCents,
    paidOn: jan15,
    fromFreeCents,
    mark,
    purchaseId: null,
    fromGoalCents: 0,
    goalId: null,
    isPart: false,
    closesParts: false,
  });
  const markMove = (paid: CostPaidEntry): OpenMove => ({
    id: paid.moveId,
    kind: 'costPaid',
    date: paid.dueOn,
    refId: 'moving',
    reversesMoveId: null,
    createdAt: 5,
    payload: {
      costId: paid.costId,
      dueOn: paid.dueOn,
      amountCents: paid.amountCents,
      paidOn: paid.paidOn,
      fromFreeCents: paid.fromFreeCents,
      mark: paid.mark,
      purchaseId: paid.purchaseId,
    },
  });
  const starts: OpenMove[] = [
    {
      id: 's1',
      kind: 'start',
      date: jan1,
      refId: null,
      reversesMoveId: null,
      createdAt: 1,
      payload: { amountCents: 200_000, holding: 'money' },
    },
    {
      id: 's2',
      kind: 'start',
      date: jan1,
      refId: 'moving',
      reversesMoveId: null,
      createdAt: 1,
      payload: { amountCents: 50_000, holding: 'bill' },
    },
  ];
  const balancesWith = (moves: OpenMove[]) =>
    deriveBalances({
      startDate: jan1,
      moves: [...starts, ...moves],
      records: [],
      arrivedOn: new Map(),
      kinds: { moving: 'horizon' },
    });
  const none = balancesWith([]);

  assert.deepEqual(
    settleCostPaid(60_000, 50_000),
    { fromItemCents: 50_000, fromFreeCents: 10_000 },
    'fromFreeCents is the excess over what the item held',
  );
  assert.deepEqual(
    settleCostPaid(40_000, 50_000),
    { fromItemCents: 40_000, fromFreeCents: 0 },
    'less than planned comes wholly from the item',
  );
  assert.deepEqual(
    settleCostPaid(60_000, 50_000, 'outside'),
    { fromItemCents: 0, fromFreeCents: 0 },
    'an outside mark takes nothing from anywhere',
  );
  assert.equal(needsCostAmount(movers), false, 'an exact cost asks nothing');
  assert.equal(needsCostAmount(varies), true, 'a range asks what it came to');

  const itemMark = entry('paid_moving_movers_1', 'movers', 60_000, 10_000);
  const marked = balancesWith([markMove(itemMark)]);
  assert.equal(
    marked.assignedByItem.moving,
    0,
    'a mark uses up what the item held',
  );
  assert.equal(
    marked.freeToSpendCents,
    none.freeToSpendCents - 10_000,
    'and the part beyond it draws Free to Spend',
  );
  assert.equal(
    marked.costPaidByItem.moving,
    60_000,
    'a mark from the item is in Spent',
  );

  assert.equal(
    marked.costFromFreeByItem.moving,
    10_000,
    'the part Free to Spend fronted is kept apart',
  );
  assert.deepEqual(
    getHorizonFigures(0, 60_000, 10_000),
    {
      setAsideCents: 50_000,
      spentCents: 60_000,
      fromFreeCents: 10_000,
      leftCents: 0,
    },
    'set aside counts only what was put in, not the part Free to Spend fronted',
  );
  const overFront = balancesWith([
    markMove(entry('paid_moving_movers_3', 'movers', 30_000, 90_000)),
  ]);
  assert.equal(
    overFront.costFromFreeByItem.moving,
    30_000,
    "a mark's Free to Spend part is clamped to what it came to",
  );

  const lessMark = entry('paid_moving_movers_2', 'movers', 40_000, 0);
  assert.equal(
    balancesWith([markMove(lessMark)]).assignedByItem.moving,
    10_000,
    'less than planned stays in the item',
  );

  const outsideMark = entry(
    'paid_moving_truck_1',
    'truck',
    30_000,
    0,
    'outside',
  );
  const outside = balancesWith([markMove(outsideMark)]);
  assert.equal(
    outside.assignedByItem.moving,
    none.assignedByItem.moving,
    'an outside mark moves nothing from the item',
  );
  assert.equal(
    outside.freeToSpendCents,
    none.freeToSpendCents,
    'and nothing from Free to Spend',
  );
  assert.equal(outside.costPaidByItem.moving ?? 0, 0, 'and is not in Spent');
  assert.equal(
    balancesWith([
      markMove(itemMark),
      {
        ...markMove(itemMark),
        id: 'unpaid_paid_moving_movers_1',
        reversesMoveId: itemMark.moveId,
        createdAt: 6,
      },
    ]).assignedByItem.moving,
    50_000,
    'taking a mark back gives the item its money again',
  );

  const payments = listHorizonPayments(moving.costs, end, 'conservative', [
    itemMark,
  ]);
  const movePayment = payments.find(({ costId }) => costId === 'movers');
  assert.equal(
    movePayment?.paid?.moveId,
    itemMark.moveId,
    'a payment carries the mark that settled it',
  );
  assert.equal(
    planHorizon(moving, 50_000, payments).covers.some(
      ({ costId }) => costId === 'movers',
    ),
    false,
    'a paid payment asks nothing of the plan',
  );
  assert.deepEqual(
    listUnmarkedOutside(moving.costs, end, 'conservative').map(
      ({ costId }) => costId,
    ),
    ['truck'],
    'an unmarked outside cost is what keeps its item from finishing',
  );
  assert.deepEqual(
    listUnmarkedOutside(moving.costs, end, 'conservative', [outsideMark]),
    [],
    'and a marked one no longer does',
  );
  assert.equal(
    sumCostSpent([itemMark, outsideMark]),
    60_000,
    'Spent counts only marks made from the item',
  );

  const closed = buildClosing(toMonthKey(jan1), null, {
    startDate: jan1,
    days: [],
    records: [],
    moves: [...starts, markMove(itemMark)],
    purchases: [],
    billIds: new Set(),
  });
  assert.equal(
    closed.costPaid.moving?.length,
    1,
    'a closing carries the marks of its month',
  );
  const sealed = encodeClosing(closed);
  assert.equal(
    decodeClosing(toMonthKey(jan1), sealed).costPaid.moving?.[0].amountCents,
    60_000,
    'and reads them back',
  );
  const legacy = { ...sealed, costPaid: undefined };
  assert.deepEqual(
    decodeClosing(toMonthKey(jan1), legacy).costPaid,
    {},
    'a closing written before costs could be paid reads costPaid as {}',
  );

  // Add what you paid: a purchase against the item moves the money, and the purchase mark only marks the payment.
  const heldStarts: OpenMove[] = starts.map((move) =>
    move.id === 's2' && move.kind === 'start'
      ? { ...move, payload: { ...move.payload, amountCents: 80_000 } }
      : move,
  );
  const purchaseOf = (id: string, cents: number): OpenPurchase => ({
    id,
    date: jan15,
    source: 'manual',
    status: null,
    accountId: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    emailEventId: null,
    emailWaiting: null,
    emailWaitUntil: null,
    wasPending: null,
    category: null,
    ruleId: null,
    needsHome: false,
    expenseId: null,
    createdAt: 6,
    updatedAt: 6,
    amountCents: cents,
    merchant: null,
    label: null,
    note: null,
    lines: [{ envelopeId: 'moving', cents, via: 'chosen' }],
    refundOfId: null,
    paidByCardId: 'card',
    link: null,
    receiptText: null,
    costRef: { itemId: 'moving', costId: 'movers', dueOn: jan15 },
  });
  const purchaseMark: CostPaidEntry = {
    ...entry('paid_moving_movers_4', 'movers', 60_000, 0, 'purchase'),
    purchaseId: 'p1',
  };
  const edited = getPurchaseMarkFigures(
    purchaseMark,
    { amountCents: 65_000, date: jan15 + DAY_MS },
    5_000,
  );
  assert.deepEqual(
    [edited.amountCents, edited.paidOn, edited.fromFreeCents],
    [65_000, jan15 + DAY_MS, 5_000],
    'an edited purchase shows its own amount, day and the part past what the item held',
  );
  assert.equal(
    getPurchaseMarkFigures(purchaseMark, null, 5_000),
    purchaseMark,
    'a purchase that is not loaded leaves the mark as written',
  );
  const withPurchase = (moves: OpenMove[], purchases: OpenPurchase[]) =>
    deriveBalances({
      startDate: jan1,
      moves: [...heldStarts, ...moves],
      records: [],
      arrivedOn: new Map(),
      kinds: { moving: 'horizon' },
      purchases,
    });
  const untouched = withPurchase([], []);
  const bought = withPurchase([], [purchaseOf('p1', 60_000)]);
  const boughtAndMarked = withPurchase(
    [markMove(purchaseMark)],
    [purchaseOf('p1', 60_000)],
  );
  assert.equal(
    bought.assignedByItem.moving,
    20_000,
    'a purchase against the item lowers what it has left',
  );
  assert.equal(
    boughtAndMarked.assignedByItem.moving,
    bought.assignedByItem.moving,
    'and its mark lowers it no further: the item is charged once, not by the purchase and the mark',
  );
  assert.equal(
    boughtAndMarked.freeToSpendCents,
    untouched.freeToSpendCents,
    'a purchase the item covers leaves Free to Spend as it was',
  );
  assert.equal(
    boughtAndMarked.costPaidByItem.moving,
    60_000,
    'the purchase counts in Spent once',
  );
  assert.deepEqual(
    getHorizonFigures(
      boughtAndMarked.assignedByItem.moving,
      boughtAndMarked.costPaidByItem.moving,
      boughtAndMarked.costFromFreeByItem.moving ?? 0,
    ),
    {
      setAsideCents: 80_000,
      spentCents: 60_000,
      fromFreeCents: 0,
      leftCents: 20_000,
    },
    '$200 left, $800 set aside, $600 spent',
  );
  assert.deepEqual(
    settleCostPaid(60_000, 80_000, 'purchase'),
    { fromItemCents: 0, fromFreeCents: 0 },
    'a purchase mark takes no money of its own',
  );
  const purchasePayments = listHorizonPayments(
    moving.costs,
    end,
    'conservative',
    [purchaseMark],
  );
  assert.equal(
    purchasePayments.find(({ costId }) => costId === 'movers')?.paid?.mark,
    'purchase',
    'a purchase-marked payment settles',
  );
  assert.equal(
    planHorizon(moving, 20_000, purchasePayments).covers.some(
      ({ costId }) => costId === 'movers',
    ),
    false,
    'and asks nothing more of the item',
  );
  const over = withPurchase([], [purchaseOf('p2', 90_000)]);
  assert.equal(
    over.assignedByItem.moving,
    -10_000,
    'a larger purchase is over',
  );
  assert.equal(
    over.assignedToHorizonCents,
    0,
    'an item that is over holds nothing',
  );
  assert.equal(
    over.freeToSpendCents,
    untouched.freeToSpendCents - 10_000,
    'and the rest comes out of Free to Spend',
  );
  assert.equal(over.costFromFreeByItem.moving, 10_000, 'kept apart as fronted');
  assert.equal(
    getHorizonFigures(
      0,
      over.costPaidByItem.moving,
      over.costFromFreeByItem.moving,
    ).setAsideCents,
    80_000,
    'set aside is still only what was put in',
  );
  const takenBack = withPurchase(
    [
      markMove(purchaseMark),
      {
        ...markMove(purchaseMark),
        id: 'unpaid_paid_moving_movers_4',
        reversesMoveId: purchaseMark.moveId,
        createdAt: 7,
      },
    ],
    [],
  );
  assert.equal(
    takenBack.assignedByItem.moving,
    untouched.assignedByItem.moving,
    'removing the purchase and taking its mark back restores the item',
  );
  assert.equal(
    takenBack.costPaidByItem.moving ?? 0,
    0,
    'and takes it out of Spent',
  );
  assert.equal(
    withPurchase([], [purchaseOf('p3', 25_000)]).assignedByItem.moving,
    55_000,
    'a purchase that pays no cost still lowers what the item has left',
  );
  assert.equal(
    describeCostGivesBack('Moving', 60_000, 0, 'purchase'),
    'Moving gets $600.00 back and the purchase is removed from Spend',
    'taking back a purchase mark says the purchase goes',
  );
  assert.equal(
    describeCostGivesBack('Moving', 60_000, 10_000, 'purchase'),
    'Moving gets $500.00 back, $100.00 goes back to Free to Spend and the purchase is removed from Spend',
    'and lists each place that gets money',
  );
  assert.equal(
    describeCostGivesBack('Moving', 60_000, 0, 'item'),
    'Moving gets $600.00 back',
    'a plain mark does not mention a purchase',
  );
  const closedPurchase = buildClosing(toMonthKey(jan1), null, {
    startDate: jan1,
    days: [],
    records: [],
    moves: [...heldStarts, markMove(purchaseMark)],
    purchases: [purchaseOf('p1', 60_000)],
    billIds: new Set(),
  });
  assert.equal(
    closedPurchase.spentByItem.moving,
    60_000,
    'a closing carries the purchase against the item',
  );
  assert.equal(
    deriveBalances({
      startDate: jan1,
      moves: heldStarts,
      records: [],
      arrivedOn: new Map(),
      kinds: { moving: 'horizon' },
      closing: closedPurchase,
    }).assignedByItem.moving,
    20_000,
    'and the balances read from it match',
  );
  void openPurchase(
    {
      id: 'old',
      date: jan15,
      source: 'manual',
      status: null,
      accountId: null,
      dedupeKey: null,
      needsHome: false,
      expenseId: null,
      emailEventId: null,
      emailWaiting: null,
      emailWaitUntil: null,
      wasPending: null,
      createdAt: 1,
      updatedAt: 1,
      sealed: {
        nonce: '',
        value: '',
        keyId: '',
        keyVersion: 1,
        algorithm: 'AES-256-GCM',
      },
    },
    (async () => ({
      amountCents: 100,
      merchant: null,
      label: null,
      note: null,
      lines: [],
      refundOfId: null,
      link: null,
      receiptText: null,
    })) as never,
  ).then((opened) =>
    assert.equal(
      opened.costRef,
      null,
      'an older purchase reads costRef as null',
    ),
  );
}

// Horizon: a repeating cost made a bill.
{
  const end = Date.UTC(2027, 11, 31);
  const storage = {
    id: 'storage',
    name: 'Storage unit',
    amount: { lowCents: 10_000, highCents: 10_000 },
    schedule: {
      kind: 'monthly' as const,
      anchor: Date.UTC(2027, 1, 1),
      monthDays: [1],
    },
    ending: { onDate: null, afterCount: null },
    isOutside: false,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
  };
  const made = {
    ...storage,
    becameBillId: 'bill-1',
    becameBillOn: Date.UTC(2027, 3, 1),
  };
  assert.deepEqual(
    listCostPayments(made, end, 'conservative').map(({ dueOn }) => dueOn),
    [Date.UTC(2027, 1, 1), Date.UTC(2027, 2, 1)],
    'a cost made a bill asks nothing from the bill first due date on',
  );
  assert.equal(
    listCostPayments(storage, end, 'conservative').length,
    11,
    'a cost that is not a bill plans to the horizon',
  );

  const toDay = (stamp: number) => `pay_${toDayStamp(stamp)}`;
  const nov10 = utc(2026, 11, 10);
  const nov17 = utc(2026, 11, 17);
  const nov24 = utc(2026, 11, 24);
  const days = [nov10, nov17, nov24].map((on) => ({ dayKey: toDay(on), on }));
  const bill = (funded: FundedDay[]): DraftBillInput => ({
    itemId: 'bill-1',
    createdAt: 1,
    priority: 'should',
    orderIndex: 1,
    amount: { lowCents: 60_000, highCents: 60_000 },
    schedule: { kind: 'once', anchor: utc(2026, 12, 1), monthDays: [] },
    ending: NEVER,
    fundedBy: { kind: 'suggested' },
    progress: { funded, paid: [] },
  });
  const [moved] = Object.values(
    collectMovedIn([
      {
        moveId: 'move-1',
        on: utc(2026, 11, 1),
        fromId: 'moving',
        toId: 'bill-1',
        cents: 20_000,
        isOutside: false,
      },
    ]),
  );
  const plain = planBillPayments(bill([]), days, utc(2027, 3, 1))[0];
  const withMoved = planBillPayments(bill(moved), days, utc(2027, 3, 1))[0];
  const asked = (parts: { cents: number }[]) =>
    parts.reduce((total, part) => total + part.cents, 0);
  assert.equal(
    asked(plain.parts),
    60_000,
    'a bill with no transfer is unchanged',
  );
  assert.equal(
    asked(withMoved.parts),
    40_000,
    'the bill asks $200 less when $200 moved into it',
  );
  assert.equal(
    withMoved.fundedCents,
    20_000,
    'and reads the $200 as set aside',
  );
  assert.equal(
    withMoved.fundedDays,
    0,
    'money moved in is not a confirmed income day',
  );
}

// Finish, call off and bring back an event, and where its money goes (Issue 88).
{
  const today = utc(2026, 10, 23);
  const exactRange = (cents: number) => ({ lowCents: cents, highCents: cents });
  const never = { onDate: null, afterCount: null };
  const dueOn = today + 24 * DAY_MS;
  const makeCost = (
    id: string,
    cents: number,
    anchor: number,
    kind: 'once' | 'monthly' = 'once',
  ): HorizonCost => ({
    id,
    name: id,
    amount: exactRange(cents),
    schedule:
      kind === 'once'
        ? { kind, anchor, monthDays: [] }
        : { kind, anchor, monthDays: [new Date(anchor).getUTCDate()] },
    ending: never,
    isOutside: false,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
  });
  const movers = makeCost('movers', 60_000, dueOn);
  const storage = makeCost('storage', 10_000, dueOn + 20 * DAY_MS, 'monthly');
  const open: HorizonSealed = {
    name: 'Moving',
    emoji: null,
    happensOn: dueOn,
    happensUntil: null,
    priority: 'should',
    orderIndex: 1,
    rest: { kind: 'pays' },
    note: null,
    goalId: null,
    state: 'open',
    stateOn: null,
    stateMoney: null,
    links: [],
    costs: [movers, storage],
  };
  const paidMovers: CostPaidEntry = {
    moveId: 'paid_movers',
    costId: 'movers',
    dueOn,
    paidOn: dueOn,
    amountCents: 60_000,
    fromFreeCents: 0,
    mark: 'item',
    purchaseId: null,
  } as never;
  const sent = {
    kind: 'free' as const,
    toId: null,
    cents: 80_000,
    moveId: 'transfer_end',
  };
  const calledOff = setHorizonState(open, 'calledOff', today, sent);

  // State and stage.
  assert.equal(
    readHorizon({ ...open, state: undefined, stateOn: undefined } as never)
      .state,
    'open',
    'a version sealed before reads as open',
  );
  assert.deepEqual(
    [calledOff.state, calledOff.stateOn, calledOff.stateMoney],
    ['calledOff', today, sent],
  );
  const reopened = setHorizonState(calledOff, 'open', today, sent);
  assert.deepEqual(
    [reopened.state, reopened.stateOn, reopened.stateMoney],
    ['open', null, null],
    'reopening clears the day and the money',
  );
  assert.equal(getHorizonStage(open, today, 'conservative', []), 'open');
  const settledStorage = { ...storage, endsAfter: dueOn };
  const settledOpen = { ...open, costs: [movers, settledStorage] };
  assert.equal(
    getHorizonStage(settledOpen, today, 'conservative', [paidMovers]),
    'readyToFinish',
    'paid, ended or a bill: ready to finish',
  );
  assert.equal(
    getHorizonStage(settledOpen, today, 'conservative', []),
    'open',
    'an unpaid cost keeps it open, which is what taking back a paid mark does',
  );
  assert.equal(
    getHorizonStage(
      {
        ...open,
        costs: [movers, { ...storage, becameBillId: 'bill_moving_storage' }],
      },
      today,
      'conservative',
      [paidMovers],
    ),
    'readyToFinish',
    'a cost that became a bill is settled',
  );
  assert.equal(
    getHorizonStage(calledOff, today, 'conservative', []),
    'calledOff',
  );
  assert.equal(
    getNextUnpaidPayment([movers], today, 'conservative', [])?.dueOn,
    dueOn,
    'the next unpaid payment is found however far off',
  );
  assert.equal(
    getNextUnpaidPayment([movers], today, 'conservative', [paidMovers]),
    null,
    'nothing unpaid is nothing next',
  );
  assert.equal(getNextVersionId('v', 0), 'v~1');
  assert.equal(getNextVersionId('v~1', 2), 'v~2_2');
  assert.deepEqual(
    listOpenCosts(open, today, 'conservative', [paidMovers]).map(
      ({ id }) => id,
    ),
    ['storage'],
  );
  assert.deepEqual(
    listMadeBills({
      costs: [movers, { ...storage, becameBillId: 'b' }],
    }).map(({ id }) => id),
    ['storage'],
  );

  // A called-off item asks nothing; what is paid stays.
  const horizon = dueOn + 200 * DAY_MS;
  assert.deepEqual(
    listHorizonPayments(
      open.costs,
      horizon,
      'conservative',
      [paidMovers],
      'calledOff',
    ).map(({ costId, paid }) => [costId, paid !== null]),
    [['movers', true]],
    'only the paid payment stays; the unpaid ones stop',
  );
  assert.ok(
    listHorizonPayments(open.costs, horizon, 'conservative', [paidMovers])
      .length > 1,
    'an open item still plans them',
  );

  // The pays an item asks of: nothing once called off, the same as before once brought back.
  const planItems: PlanItemDoc[] = [
    item('pay', 1, { kind: 'payLine', parentId: 'src' }),
    item('src', 1),
    item('moving', 2, { kind: 'horizon' }),
  ];
  const movingVersion = (
    id: string,
    payload: HorizonSealed,
    createdAt: number,
  ): OpenVersion => ({
    id,
    itemId: 'moving',
    kind: 'horizon',
    createdAt,
    effectiveFrom: today,
    effectiveUntil: null,
    changeId: `c_${id}`,
    payload,
  });
  const versions: OpenVersion[] = [
    {
      id: 'vsrc',
      itemId: 'src',
      kind: 'source',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: { name: 'Acme', pairings: [] },
    },
    {
      id: 'vpay',
      itemId: 'pay',
      kind: 'payLine',
      createdAt: 1,
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'c',
      payload: {
        name: 'Paycheck',
        accountId: null,
        schedule: { kind: 'weekly', anchor: today, monthDays: [] },
        amount: exactRange(10_000),
        ending: never,
        stanceOverride: null,
        isKeptFree: null,
        hourly: null,
        pairings: [],
      },
    },
    movingVersion('vm', open, 2),
  ];
  const inputsFor = (
    over: Partial<Parameters<typeof previewItemShorts>[0]> = {},
  ) => ({
    items: planItems,
    versions,
    openDays: [],
    stance: 'conservative' as const,
    today,
    heldByItem: {} as Record<string, number>,
    waitingIds: new Set<string>(),
    settledKey: '',
    billProgress: {},
    ...over,
  });
  const whatIf = (payload: HorizonSealed) => ({
    itemId: 'moving',
    kind: 'horizon' as const,
    effectiveFrom: today,
    effectiveUntil: null,
    changeId: 'what-if',
    payload,
  });
  const asking = previewItemShorts(
    inputsFor(),
    { kind: 'versions', versions: [] },
    'moving',
  );
  assert.ok(asking.askedCents > 0, 'the open event asks the pays for money');
  const off = previewItemShorts(
    inputsFor(),
    { kind: 'version', version: whatIf(calledOff) },
    'moving',
  );
  assert.deepEqual(
    [off.askedCents, off.carriedCents, off.payCount],
    [0, 0, 0],
    'a called-off event asks nothing from today',
  );

  // Free to Spend reconciles for each place the money goes, and the Undo.
  const start = utc(2026, 10, 1);
  const startMove = (
    id: string,
    refId: string | null,
    cents: number,
    holding: string,
  ) =>
    ({
      id,
      kind: 'start',
      date: start,
      refId,
      reversesMoveId: null,
      createdAt: 1,
      payload: { amountCents: cents, holding },
    }) as unknown as OpenMove;
  const transfer = (
    id: string,
    on: number,
    fromId: string | null,
    toId: string | null,
    cents: number,
    reversesMoveId: string | null = null,
    createdAt = 2,
  ) =>
    ({
      id,
      kind: 'transfer',
      date: on,
      refId: fromId ?? toId,
      reversesMoveId,
      createdAt,
      payload: { fromId, toId, cents, note: null, isOutside: false },
    }) as unknown as OpenMove;
  const baseMoves = [
    startMove('s-money', null, 200_000, 'money'),
    startMove('s-food', 'food', 10_000, 'envelope'),
    startMove('s-moving', 'moving', 80_000, 'horizon'),
  ];
  const balancesOf = (extra: OpenMove[]) =>
    deriveBalances({
      startDate: start,
      moves: [...baseMoves, ...extra],
      records: [],
      arrivedOn: new Map(),
      kinds: { food: 'envelope', moving: 'horizon' } as const,
    });
  const held = balancesOf([]);
  assert.equal(held.freeToSpendCents, 110_000);
  const toFree = balancesOf([transfer('t1', today, 'moving', null, 80_000)]);
  assert.equal(toFree.assignedByItem.moving, 0);
  assert.equal(
    toFree.freeToSpendCents,
    held.freeToSpendCents + 80_000,
    'to Free to Spend raises it by what was held',
  );
  const toFood = balancesOf([transfer('t1', today, 'moving', 'food', 80_000)]);
  assert.equal(toFood.assignedByItem.food, 90_000);
  assert.equal(
    toFood.freeToSpendCents,
    held.freeToSpendCents,
    'to an envelope leaves it unchanged',
  );
  assert.equal(
    balancesOf([]).freeToSpendCents,
    held.freeToSpendCents,
    'kept held leaves it unchanged',
  );
  const undone = balancesOf([
    transfer('t1', today, 'moving', null, 80_000),
    transfer('undo_t1', today, 'moving', null, 80_000, 't1', 3),
  ]);
  assert.deepEqual(
    [undone.assignedByItem.moving, undone.freeToSpendCents],
    [80_000, held.freeToSpendCents],
    'the Undo reverses the move',
  );
  const broughtBack = balancesOf([
    transfer('t1', today, 'moving', null, 80_000),
    transfer('t2', today + DAY_MS, null, 'moving', 80_000),
  ]);
  assert.deepEqual(
    [broughtBack.assignedByItem.moving, broughtBack.freeToSpendCents],
    [80_000, held.freeToSpendCents],
    'brought back with its money, it holds what it did',
  );

  // Brought back with its money asks the pays as one never called off; at $0 as one holding nothing.
  const readingFor = (heldCents: number) =>
    previewItemShorts(
      inputsFor({ heldByItem: { moving: heldCents } }),
      { kind: 'versions', versions: [] },
      'moving',
    );
  const backWithMoney = previewItemShorts(
    inputsFor({ heldByItem: { moving: 0 } }),
    {
      kind: 'version',
      version: whatIf(reopened),
      move: { fromId: null, toId: 'moving', cents: 80_000 },
    },
    'moving',
  );
  assert.deepEqual(
    backWithMoney,
    readingFor(80_000),
    'the preview of bringing it back with its money is the plan of an item never called off',
  );
  const backAtZero = previewItemShorts(
    inputsFor({ heldByItem: { moving: 0 } }),
    { kind: 'version', version: whatIf(reopened) },
    'moving',
  );
  assert.deepEqual(backAtZero, readingFor(0), 'at $0 it holds nothing');
  const reopenedVersions = [...versions, movingVersion('vback', reopened, 9)];
  assert.deepEqual(
    previewItemShorts(
      inputsFor({ versions: reopenedVersions, heldByItem: { moving: 80_000 } }),
      { kind: 'versions', versions: [] },
      'moving',
    ),
    backWithMoney,
    "the preview's pays are what the saved item drafts",
  );

  // Money that stayed held, or a place that no longer has it.
  assert.equal(getBringableCents(null, 0), 0);
  assert.equal(
    getBringableCents(
      { kind: 'held', toId: null, cents: 5_000, moveId: null },
      0,
    ),
    0,
    'kept held asks nothing',
  );
  assert.equal(getBringableCents(sent, 200_000), 80_000);
  assert.equal(
    getBringableCents(sent, 30_000),
    30_000,
    'from Free to Spend, no more than it holds',
  );
  assert.equal(
    getBringableCents(sent, -5_000),
    0,
    'and nothing when it is over',
  );
  assert.equal(
    getBringableCents(
      { kind: 'place', toId: 'food', cents: 80_000, moveId: 'm' },
      30_000,
    ),
    30_000,
    'no more than the place still has',
  );
  assert.equal(
    getBringableCents(
      { kind: 'place', toId: 'food', cents: 80_000, moveId: 'm' },
      0,
    ),
    0,
  );

  // Where "everything is settled" stops looking: a cost that ends after the look-ahead keeps the event open.
  const edgeCost = (afterCount: number | null, onDate: number | null) => ({
    ...makeCost('edge', 1_000, today, 'monthly'),
    ending: { onDate, afterCount },
  });
  const stageOf = (cost: HorizonCost, marks: CostPaidEntry[] = []) =>
    getHorizonStage({ ...open, costs: [cost] }, today, 'conservative', marks);
  assert.equal(
    stageOf(edgeCost(122, null)),
    'open',
    'a cost with payments past ten years is not settled',
  );
  assert.equal(
    stageOf(edgeCost(null, utc(2040, 0, 1))),
    'open',
    'an unpaid cost ending in 2040 is open',
  );
  assert.equal(
    stageOf(edgeCost(null, utc(2060, 0, 1))),
    'open',
    'one that ends past the look-ahead is open',
  );
  assert.equal(
    stageOf(makeCost('far', 1_000, utc(2040, 0, 1))),
    'open',
    'a one-time cost past the look-ahead is open',
  );
  assert.equal(
    stageOf(edgeCost(null, null)),
    'open',
    'a cost that repeats with no end never settles',
  );
  assert.deepEqual(
    listEndlessCosts({ costs: [edgeCost(null, null), edgeCost(3, null)] })
      .length,
    1,
    'only the one with no end is endless',
  );

  // A payment whose day passed while the event was off is due now once it is back.
  const stale = {
    ...open,
    costs: [makeCost('late', 5_000, today - 3 * DAY_MS)],
  };
  assert.ok(
    listCostPayments(stale.costs[0], today, 'conservative', []).some(
      (payment) => payment.paid === null && payment.dueOn <= today,
    ),
    'a payment dated before today is due now',
  );
}

{
  const open: TrackingPeriod[] = [
    { from: utc(2026, 1, 1), to: null, linkedFrom: null },
  ];
  const linked = linkTrackingPeriod(open, utc(2026, 2, 1));
  assert.ok('periods' in linked, 'an open period can be linked');
  if ('periods' in linked) {
    assert.equal(getLevel(linked.periods), 'link');
    assert.ok(isTrackingLevel('link') && isTrackingLevel('track'));
    assert.ok(!isTrackingLevel('plan'));
    assert.ok(
      'error' in linkTrackingPeriod(linked.periods, utc(2026, 3, 1)),
      'a plan already at Link is refused',
    );
    const stopped = stopTrackingPeriod(linked.periods, utc(2026, 4, 1));
    assert.ok('periods' in stopped, 'Link can move back to Plan');
    if ('periods' in stopped) assert.equal(getLevel(stopped.periods), 'plan');
  }
  assert.ok('error' in linkTrackingPeriod([], utc(2026, 2, 1)));
}

{
  const bank = (
    id: string,
    name: string,
    lastFour: string | null,
    extra: { linkId?: string | null; archivedAt?: number | null } = {},
  ) => ({
    id,
    bank: name,
    lastFour,
    linkId: extra.linkId ?? null,
    archivedAt: extra.archivedAt ?? null,
  });
  const rows = [
    { providerAccountId: 'p1', kind: 'depository' as const, mask: '1177' },
    { providerAccountId: 'p2', kind: 'depository' as const, mask: '4821' },
    { providerAccountId: 'p3', kind: 'credit' as const, mask: '8841' },
    { providerAccountId: 'p4', kind: 'other' as const, mask: '0042' },
  ];
  const accounts = [
    bank('a', 'Capital One', '4821'),
    bank('b', 'capital  one', '1177'),
  ];
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Capital One',
      rows,
      cards: [bank('c', 'Capital One', '8841')],
      accounts,
      startedFrom: null,
    }),
    [
      { kind: 'existing', target: 'account', id: 'b' },
      { kind: 'existing', target: 'account', id: 'a' },
      { kind: 'existing', target: 'card', id: 'c' },
      { kind: 'skip' },
    ],
    'two checking accounts at one bank are told apart by last four; other is left out',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Capital One',
      rows,
      cards: [bank('c', 'Capital One', '8841', { linkId: 'link-1' })],
      accounts: [bank('a', 'Capital One', '4821', { archivedAt: 5 })],
      startedFrom: null,
    }).map((choice) => choice.kind),
    ['new', 'new', 'new', 'skip'],
    'a linked card and an archived account are never offered',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Capital One',
      rows: [
        { providerAccountId: 'p1', kind: 'depository', mask: '4821' },
        { providerAccountId: 'p2', kind: 'depository', mask: '4821' },
      ],
      cards: [],
      accounts: [bank('a', 'Capital One', '4821')],
      startedFrom: null,
    }),
    [{ kind: 'existing', target: 'account', id: 'a' }, { kind: 'new' }],
    'one account is never preset on two rows',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Chase',
      rows: [{ providerAccountId: 'p1', kind: 'depository', mask: '4821' }],
      cards: [],
      accounts: [bank('a', 'Capital One', '4821')],
      startedFrom: null,
    }),
    [{ kind: 'new' }],
    'the same last four at another bank is not a match',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Capital One',
      rows,
      cards: [],
      accounts,
      startedFrom: { target: 'account', id: 'a' },
    }).slice(0, 2),
    [
      { kind: 'existing', target: 'account', id: 'b' },
      { kind: 'existing', target: 'account', id: 'a' },
    ],
    'the account the flow started from takes the row with its last four',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Capital One',
      rows: [{ providerAccountId: 'p1', kind: 'depository', mask: '9999' }],
      cards: [],
      accounts: [bank('a', 'Capital One', null)],
      startedFrom: { target: 'account', id: 'a' },
    }),
    [{ kind: 'existing', target: 'account', id: 'a' }],
    'the starting account is preset on the first row of its kind when no last four matches',
  );
  const oneRow = [
    { providerAccountId: 'p1', kind: 'depository' as const, mask: '2290' },
  ];
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Chase',
      rows: oneRow,
      cards: [],
      accounts: [bank('a', 'Chase', null)],
      startedFrom: null,
    }),
    [{ kind: 'existing', target: 'account', id: 'a' }],
    'an account at the bank with no last four is preset when no last four matches',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Chase',
      rows: oneRow,
      cards: [],
      accounts: [bank('a', 'Chase', '1111')],
      startedFrom: null,
    }),
    [{ kind: 'existing', target: 'account', id: 'a' }],
    'the only unlinked account of its kind at the bank is preset despite another last four',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Chase',
      rows: oneRow,
      cards: [],
      accounts: [bank('a', 'Chase', '1111'), bank('b', 'Chase', '3333')],
      startedFrom: null,
    }),
    [{ kind: 'new' }],
    'two accounts with other last fours at the bank are not guessed between',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Chase',
      rows: [
        { providerAccountId: 'p1', kind: 'depository', mask: '2290' },
        { providerAccountId: 'p2', kind: 'depository', mask: '6604' },
      ],
      cards: [],
      accounts: [bank('a', 'Chase', null), bank('b', 'Chase', '6604')],
      startedFrom: null,
    }),
    [
      { kind: 'existing', target: 'account', id: 'a' },
      { kind: 'existing', target: 'account', id: 'b' },
    ],
    'a later row with a last four match keeps its account from an earlier fallback',
  );
  assert.deepEqual(
    matchLinkRows({
      institutionName: 'Chase',
      rows: [{ providerAccountId: 'p1', kind: 'credit', mask: '6604' }],
      cards: [bank('c', 'Chase', '8841'), bank('d', 'Chase', null)],
      accounts: [bank('a', 'Chase', null)],
      startedFrom: null,
    }),
    [{ kind: 'existing', target: 'card', id: 'd' }],
    'a card row takes a card without a last four, never an account',
  );
}

// Interest on an account, shared across the goals it holds.
{
  const day = (y: number, m: number, d: number) => Date.UTC(y, m, d);
  assert.equal(
    estimateMonthlyInterest(1_200_000, 410),
    4_100,
    '4.10% of $12,000 a month',
  );
  assert.equal(
    estimateMonthlyInterest(1_200_000, null),
    0,
    'no APY, no interest',
  );
  assert.equal(
    estimateMonthlyInterest(-5_000, 410),
    0,
    'a balance at or below zero earns none',
  );
  assert.equal(
    estimateMonthlyInterest(10_000, 50),
    4,
    'half up: 4.17 rounds down',
  );
  assert.equal(
    estimateMonthlyInterest(15_000, 100),
    13,
    'half up: 12.5 rounds up',
  );

  assert.equal(
    getInterestDay(2026, 10, null),
    day(2026, 10, 30),
    'no day is the last day',
  );
  assert.equal(getInterestDay(2026, 10, 15), day(2026, 10, 15));
  assert.equal(
    getInterestDay(2026, 1, 31),
    day(2026, 1, 28),
    'day 31 in February is the 28th',
  );
  assert.equal(
    getInterestDay(2028, 1, 31),
    day(2028, 1, 29),
    'and the 29th in a leap year',
  );
  assert.equal(
    getInterestDay(2026, 3, 31),
    day(2026, 3, 30),
    'and the 30th in April',
  );

  const base = {
    balanceCents: 1_200_000,
    apyBps: 410,
    interestDay: null,
    isLinked: true,
    year: 2026,
    month: 10,
  };
  const estimate = getMonthInterest({ ...base, readings: [] });
  assert.deepEqual(estimate, {
    cents: 4_100,
    isActual: false,
    on: day(2026, 10, 30),
  });
  const reconciled = getMonthInterest({
    ...base,
    readings: [
      { on: day(2026, 10, 28), cents: 1_195_000 },
      { on: day(2026, 10, 30), cents: 1_199_250 },
    ],
  });
  assert.deepEqual(
    reconciled,
    { cents: 4_250, isActual: true, on: day(2026, 10, 30) },
    'a linked month with readings around the day replaces the estimate',
  );
  assert.equal(
    getMonthInterest({
      ...base,
      isLinked: false,
      readings: [
        { on: day(2026, 10, 28), cents: 1_195_000 },
        { on: day(2026, 10, 30), cents: 1_199_250 },
      ],
    }).isActual,
    false,
    'an account that is not linked keeps the estimate',
  );
  assert.equal(
    getMonthInterest({
      ...base,
      readings: [{ on: day(2026, 10, 30), cents: 1_199_250 }],
    }).isActual,
    false,
    'one reading is not enough',
  );
  assert.equal(
    getMonthInterest({
      ...base,
      readings: [
        { on: day(2026, 10, 28), cents: 1_200_000 },
        { on: day(2026, 10, 30), cents: 1_100_000 },
      ],
    }).cents,
    0,
    'a fall between readings floors at zero',
  );
  assert.equal(
    getMonthInterest({
      ...base,
      readings: [
        { on: day(2026, 7, 15), cents: 500_000 },
        { on: day(2026, 10, 30), cents: 703_000 },
      ],
    }).isActual,
    false,
    'a reading from before last month’s interest day keeps the estimate, so a deposit is never called interest',
  );
  assert.equal(
    getMonthInterest({
      ...base,
      readings: [
        { on: day(2026, 9, 31), cents: 1_195_000 },
        { on: day(2026, 10, 30), cents: 1_199_250 },
      ],
    }).isActual,
    true,
    'a reading on last month’s interest day still counts',
  );
  assert.equal(
    getMonthInterest({ ...base, apyBps: null, readings: [] }).cents,
    0,
  );

  const goals = [
    { id: 'a', heldCents: 100_000 },
    { id: 'b', heldCents: 100_000 },
    { id: 'c', heldCents: 100_000 },
  ];
  const sum = (shared: ReturnType<typeof shareInterest>) =>
    Object.values(shared.byId).reduce((total, cents) => total + cents, 0) +
    shared.restCents;
  [0, 1, 2, 3, 4_100, 4_250, 99_999].forEach((total) => {
    [300_000, 400_000, 250_000, null].forEach((balance) => {
      assert.equal(
        sum(shareInterest(total, goals, balance)),
        total,
        `shares add up: ${total} over ${balance}`,
      );
    });
  });
  const tie = shareInterest(100, goals, 300_000);
  assert.deepEqual(
    tie.byId,
    { a: 34, b: 33, c: 33 },
    'an odd remainder goes to the lowest id on a tie',
  );
  assert.equal(tie.restCents, 0);
  const withRest = shareInterest(1_000, goals, 400_000);
  assert.deepEqual(withRest.byId, { a: 250, b: 250, c: 250 });
  assert.equal(
    withRest.restCents,
    250,
    'the rest of the account takes its share',
  );
  assert.equal(
    shareInterest(500, [], 1_000).restCents,
    500,
    'no goals: all of it is the rest',
  );
  assert.equal(
    sum(shareInterest(500, [{ id: 'a', heldCents: 0 }], null)),
    500,
    'nothing held anywhere still adds up',
  );
  const followed = shareInterest(reconciled.cents, goals, 1_200_000);
  assert.equal(sum(followed), 4_250, 'the shares follow the reconciled figure');
  assert.notEqual(
    followed.byId.a,
    shareInterest(estimate.cents, goals, 1_200_000).byId.a,
  );

  const shownBase = {
    balanceCents: 1_200_000,
    balanceOn: day(2026, 10, 10),
    apyBps: 410,
    interestDay: null,
    isLinked: false,
  };
  assert.deepEqual(
    getUncountedInterest({ ...shownBase, today: day(2026, 10, 30) }),
    { cents: 4_100, on: day(2026, 10, 30) },
    'an unlinked balance has the estimate uncounted once the day has passed',
  );
  assert.deepEqual(
    getUncountedInterest({ ...shownBase, today: day(2026, 11, 2) }),
    { cents: 4_100, on: day(2026, 10, 30) },
    'and keeps it past the 1st until the balance is updated',
  );
  assert.deepEqual(
    getUncountedInterest({ ...shownBase, today: day(2027, 0, 31) }),
    { cents: 12_300, on: day(2027, 0, 31) },
    'one estimate per interest day since the balance',
  );
  assert.equal(
    getUncountedInterest({ ...shownBase, today: day(2026, 10, 29) }),
    null,
  );
  assert.equal(
    getUncountedInterest({
      ...shownBase,
      balanceOn: day(2026, 10, 30),
      today: day(2026, 10, 30),
    }),
    null,
    'a reading on the interest day already holds it',
  );
  assert.equal(
    getUncountedInterest({
      ...shownBase,
      isLinked: true,
      today: day(2026, 10, 30),
    }),
    null,
  );
  assert.equal(
    getUncountedInterest({
      ...shownBase,
      apyBps: null,
      today: day(2026, 10, 30),
    }),
    null,
  );
  assert.equal(
    getMonthInterest({
      ...base,
      readings: [
        { on: day(2026, 10, 28), cents: 1_195_000 },
        { on: day(2026, 10, 30), cents: 1_245_000 },
      ],
    }).isActual,
    false,
    'a rise over twice the estimate is a deposit, so the estimate stays',
  );
}

{
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  const linkedAt = new Date(2026, 10, 5, 21, 30).getTime();
  const isHistory = makeIsLinkHistory(
    [{ id: 'l1', createdAt: linkedAt } as unknown as OpenLink],
    [{ id: 'a1', linkId: 'l1' } as unknown as OpenAccount],
    [{ id: 'c1', linkId: 'l1' } as unknown as OpenCard],
  );
  const bank = (over: Partial<OpenPurchase>) =>
    ({
      source: 'link',
      accountId: 'a1',
      paidByCardId: null,
      createdAt: linkedAt + 60_000,
      date: day('2026-10-20'),
      needsHome: true,
      lines: [],
      pairedWithId: null,
      ...over,
    }) as OpenPurchase;
  assert.equal(
    isHistory(bank({})),
    true,
    'a purchase from before the link day is history',
  );
  assert.equal(
    isHistory(bank({ date: day('2026-11-05') })),
    false,
    'a purchase on the local day of the link still counts',
  );
  assert.equal(
    isHistory(bank({ date: day('2026-11-04') })),
    true,
    'the day before the link, in the local day, is history',
  );
  assert.equal(
    isHistory(bank({ accountId: null, paidByCardId: 'c1' })),
    true,
    "a card charge follows its card's link",
  );
  assert.equal(
    isHistory(bank({ createdAt: linkedAt - 1 })),
    false,
    "a purchase an earlier link brought in is never this link's history",
  );
  assert.equal(
    isHistory(bank({ source: 'manual' })),
    false,
    'a typed purchase is never history',
  );
  assert.equal(
    isHistory(bank({ accountId: 'a-other' })),
    false,
    'an unlinked account has no history',
  );
  assert.equal(
    isStillCounted(bank({ needsHome: false, lines: [] })),
    false,
    'left out counts nowhere',
  );
  assert.equal(
    isStillCounted(bank({ needsHome: false, pairedWithId: 'x' })),
    false,
    'a pair is left alone',
  );
  assert.equal(
    isStillCounted(
      bank({
        needsHome: false,
        lines: [{ envelopeId: 'e', cents: 100, via: 'chosen' }],
      }),
    ),
    true,
    'a placed purchase still counts',
  );
  const leg = (id: string, over: Partial<OpenPurchase>) =>
    bank({
      id,
      status: 'posted',
      assignedBy: null,
      incomeDayId: null,
      amountCents: 5000,
      ...over,
    });
  const transfer = [
    leg('out', { date: day('2026-11-04') }),
    leg('in', { accountId: 'a2', amountCents: -5000, date: day('2026-11-05') }),
  ];
  assert.deepEqual(
    [...getPairSideIds(transfer, day('2026-10-25'))].sort(),
    ['in', 'out'],
    'both sides of a clear transfer across the link day are left to the pairing pass',
  );
  assert.equal(
    getPairSideIds(transfer, day('2026-11-05')).size,
    0,
    'a pair the pairing pass no longer looks at is not held back from history',
  );
  assert.equal(
    getPairSideIds(
      [
        ...transfer,
        leg('in-2', {
          accountId: 'a3',
          amountCents: -5000,
          date: day('2026-11-05'),
        }),
      ],
      day('2026-10-01'),
    ).size,
    0,
    'an unclear pair is not held back from history',
  );
  const placed = (id: string, over: Partial<OpenPurchase> = {}) =>
    bank({
      id,
      needsHome: false,
      assignedBy: 'person',
      status: 'posted',
      amountCents: 4_200,
      lines: [{ envelopeId: 'e', cents: 4_200, via: 'chosen' }],
      ...over,
    });
  const typedTwin = (id: string, over: Partial<OpenPurchase> = {}) =>
    ({
      id,
      source: 'manual',
      needsHome: false,
      paidByCardId: null,
      amountCents: 4_200,
      date: day('2026-10-19'),
      createdAt: linkedAt - 86_400_000,
      lines: [{ envelopeId: 'e', cents: 4_200, via: 'chosen' }],
      refundOfId: null,
      costRef: null,
      notSameAs: null,
      pairedWithId: null,
      ...over,
    }) as OpenPurchase;
  const dupes = (list: OpenPurchase[]) =>
    findHistoryDuplicates(list, isHistory);
  assert.deepEqual(
    [...dupes([placed('p'), typedTwin('t')]).clear],
    [['p', 't']],
    'a history charge placed by hand with one typed twin is merged on its own',
  );
  const unsure = dupes([placed('p'), typedTwin('t1'), typedTwin('t2')]);
  assert.equal(unsure.clear.size, 0, 'two typed candidates are never merged');
  assert.deepEqual(
    unsure.offers.get('p'),
    ['t1', 't2'],
    'two typed candidates are offered',
  );
  const none = (list: OpenPurchase[], why: string) => {
    const found = dupes(list);
    assert.equal(found.clear.size + found.offers.size, 0, why);
  };
  none(
    [placed('p', { assignedBy: 'auto' }), typedTwin('t')],
    'a purchase a rule placed is left to the history sweep',
  );
  none(
    [placed('p'), typedTwin('t', { notSameAs: ['p'] })],
    'a typed purchase said not to be it is never offered',
  );
  none(
    [
      placed('p', { date: day('2026-11-05') }),
      typedTwin('t', { date: day('2026-11-05') }),
    ],
    'a purchase from the link day on is not history',
  );
  assert.deepEqual(
    dupes([placed('p'), typedTwin('t')]).offers.get('p'),
    ['t'],
    'a clear pair is offered too, so a refused merge is still shown',
  );
  const contested = dupes([
    placed('p', { date: day('2026-11-03') }),
    typedTwin('t', { date: day('2026-11-04') }),
    bank({ id: 'w', amountCents: 4_200, date: day('2026-11-05') }),
  ]);
  assert.equal(
    contested.clear.size,
    0,
    'a typed purchase a waiting charge could also be is never merged into history',
  );
  assert.deepEqual(
    [...contested.offers.keys()],
    ['p'],
    'only history purchases are offered from the history check',
  );
}

// Planned changes: the calendar's dots and an income day's "Different this time".
{
  const d = (day: number) => Date.UTC(2026, 10, day);
  const today = d(9);
  const header = (id: string, kind: string, over: object = {}) =>
    ({
      id,
      kind,
      parentId: null,
      createdAt: 1,
      endedAt: null,
      archivedAt: null,
      heldReleasedOn: null,
      becameItemId: null,
      ...over,
    }) as never;
  const bill = (cents: number, name = 'Rent') => ({
    name,
    emoji: null,
    amount: { lowCents: cents, highCents: cents },
  });
  const version = (
    id: string,
    itemId: string,
    kind: string,
    createdAt: number,
    effectiveFrom: number,
    effectiveUntil: number | null,
    payload: object,
  ) =>
    ({
      id,
      itemId,
      kind,
      createdAt,
      effectiveFrom,
      effectiveUntil,
      changeId: 'c',
      payload,
    }) as never;
  const items = [
    header('rent', 'bill'),
    header('gym', 'bill'),
    header('src', 'source'),
    header('pay', 'payLine'),
  ];
  const versions = [
    version('rent1', 'rent', 'bill', 1, d(1), null, bill(125_000)),
    version('rent2', 'rent', 'bill', 5, d(20), null, bill(0)),
    version('gym1', 'gym', 'bill', 1, d(1), null, bill(4_000, 'Gym')),
    version('gym2', 'gym', 'bill', 6, d(9), d(18), bill(0, 'Gym')),
    version('later', 'rent', 'bill', 7, d(28), null, bill(130_000)),
    version('pay1', 'pay', 'payLine', 1, d(30), null, {
      name: 'Pay',
      amount: { lowCents: 100, highCents: 100 },
    }),
  ] as never[];

  const found = listPlanChangeDays(versions, items, today + DAY_MS, d(30));
  assert.deepEqual(
    found.map((change) => [change.on, change.itemId, change.isReturn]),
    [
      [d(18), 'gym', true],
      [d(20), 'rent', false],
      [d(28), 'rent', false],
    ],
    'a change ahead and the day a stretch ends are marked; a first version, and a stretch that started today, are not',
  );
  assert.equal(
    listPlanChangeDays(versions, items, d(19), d(19)).length,
    0,
    'a day with nothing starting or ending has no change',
  );
  assert.equal(
    listPlanChangeDays(
      versions,
      [header('rent', 'bill', { archivedAt: d(10) }), ...items.slice(1)],
      today + DAY_MS,
      d(30),
    ).filter((change) => change.itemId === 'rent').length,
    0,
    'an archived item shows no change',
  );
  assert.equal(
    listPlanChangeDays(
      [version('s', 'rent', 'bill', 9, d(20), null, bill(125_000))].concat(
        versions.filter((entry) => (entry as { id: string }).id === 'rent1'),
      ) as never[],
      items,
      today + DAY_MS,
      d(30),
    ).length,
    0,
    'a version that says the same thing is no change',
  );

  const calendar = buildCalendarEntries(
    {
      incomeDays: [],
      billPayments: [],
      cards: [],
      goals: [],
      planChanges: found,
    },
    d(1),
    d(30),
  );
  assert.deepEqual(
    [...calendar.keys()].sort(),
    [d(18), d(20), d(28)],
    'each change lands on its day as one entry',
  );

  const between = listChangesBetweenIncomeDays(
    versions,
    items,
    d(12),
    d(19),
    'pay',
  );
  assert.deepEqual(
    between.map((change) => [change.itemId, change.isReturn]),
    [['gym', true]],
    'a stretch that ran out between two income days is what is different',
  );
  assert.deepEqual(
    listChangesBetweenIncomeDays(versions, items, d(12), d(15), 'pay').map(
      (change) => change.itemId,
    ),
    [],
    'a stretch still running at both days is nothing new',
  );
  assert.deepEqual(
    listChangesBetweenIncomeDays(versions, items, d(2), d(10), 'pay').map(
      (change) => [change.itemId, change.isReturn],
    ),
    [['gym', false]],
    'a stretch that started between the days is different, from its day',
  );
  assert.equal(
    listChangesBetweenIncomeDays(versions, items, d(12), d(19), 'gym').length,
    0,
    "the pay's own item is left out",
  );

  const zeroDraft = {
    mode: 'exact' as const,
    low: '0.00',
    high: '',
    stance: 'follow' as never,
  };
  assert.equal(parseAmountDraft(zeroDraft), null, 'zero is not a new amount');
  assert.deepEqual(
    parseAmountDraft(zeroDraft, true),
    { lowCents: 0, highCents: 0 },
    'zero is an amount for a pause',
  );
}

// Planned changes linked to an event.
{
  const D = LINK_DAY_MS;
  const t = 20_000 * D;
  const v = (
    id: string,
    itemId: string,
    effectiveFrom: number,
    effectiveUntil: number | null,
    createdAt: number,
    changeId: string,
  ) => ({ id, itemId, effectiveFrom, effectiveUntil, createdAt, changeId });
  const versions = [
    v('r0', 'rent', t - 100 * D, null, 1, 'c0'),
    v('r1', 'rent', t + 10 * D, null, 2, 'c1'),
    v('g0', 'gym', t - 100 * D, null, 3, 'c2'),
    v('g1', 'gym', t + 5 * D, t + 20 * D, 4, 'c3'),
    v('n0', 'new', t + 3 * D, null, 5, 'c4'),
  ];

  // Coming changes: a change, a stretch and its return, nothing for an item that has not begun.
  const rent = listComingChanges(versions, 'rent', t);
  assert.deepEqual(
    rent.map(({ on, version, isReturn }) => [on, version.id, isReturn]),
    [[t + 10 * D, 'r1', false]],
  );
  assert.equal(rent[0].before.id, 'r0');
  const gym = listComingChanges(versions, 'gym', t);
  assert.deepEqual(
    gym.map(({ on, version, isReturn }) => [on, version.id, isReturn]),
    [
      [t + 5 * D, 'g1', false],
      [t + 20 * D, 'g0', true],
    ],
    'a stretch lists its start and the earlier version coming back',
  );
  assert.deepEqual(
    listComingChanges(versions, 'new', t),
    [],
    'a start is not a change',
  );
  assert.deepEqual(listComingChanges(versions, 'rent', t + 11 * D), []);

  // Link spans: a change's start, and the last day of a stretch.
  const rentSpan = getLinkSpan(versions, { changeId: 'c1', itemId: 'rent' });
  assert.deepEqual([rentSpan?.startsOn, rentSpan?.lastDay], [t + 10 * D, null]);
  assert.equal(rentSpan?.before?.id, 'r0');
  const gymSpan = getLinkSpan(versions, { changeId: 'c3', itemId: 'gym' });
  assert.deepEqual(
    [gymSpan?.startsOn, gymSpan?.lastDay],
    [t + 5 * D, t + 19 * D],
  );
  assert.equal(
    getLinkSpan(versions, { changeId: 'nope', itemId: 'gym' }),
    null,
  );
  const sameDay = [
    v('p0', 'pay', t + 3 * D, null, 6, 'c5'),
    v('p1', 'pay', t + 3 * D, t + 17 * D, 7, 'c6'),
  ];
  assert.equal(
    getLinkSpan(sameDay, { changeId: 'c6', itemId: 'pay' })?.before?.id,
    'p0',
    'a change on the first day of an item compares with the version it shadows',
  );
  assert.equal(
    getLinkSpan(sameDay, { changeId: 'c5', itemId: 'pay' })?.before,
    null,
    'a first version has nothing before it',
  );
  assert.equal(
    hasLinkHappened({ startsOn: t + 5 * D, lastDay: t + 19 * D }, t + 10 * D),
    false,
  );
  assert.equal(
    hasLinkHappened({ startsOn: t + 5 * D, lastDay: t + 19 * D }, t + 19 * D),
    false,
    'a stretch is still on its last day',
  );
  assert.equal(
    hasLinkHappened({ startsOn: t + 5 * D, lastDay: t + 19 * D }, t + 20 * D),
    true,
  );
  assert.equal(
    hasLinkHappened({ startsOn: t + 10 * D, lastDay: null }, t + 10 * D),
    true,
  );

  // Links in date order, unresolved last; add replaces, remove lets go.
  const links = [
    { changeId: 'x', itemId: 'rent' },
    { changeId: 'c3', itemId: 'gym' },
    { changeId: 'c1', itemId: 'rent' },
  ];
  assert.deepEqual(
    sortLinksByDate(links, versions).map(({ changeId }) => changeId),
    ['c3', 'c1', 'x'],
  );
  const event = {
    ...readHorizon({
      name: 'Moving',
      emoji: null,
      happensOn: t + 10 * D,
      happensUntil: null,
      priority: 'should',
      orderIndex: 1,
      note: null,
      costs: [],
    } as never),
  };
  assert.deepEqual(event.links, [], 'an event sealed before links has none');
  const linked = addLink(addLink(event, links[2]), links[2]);
  assert.equal(
    linked.links.length,
    1,
    'linking the same change twice keeps one',
  );
  assert.deepEqual(removeLink(linked, 'c1').links, []);

  // A changes-only event is done once every linked change has happened.
  const both = { ...event, links: [links[1], links[2]] };
  assert.equal(
    getChangesOnlyDoneOn(both, versions, t + 10 * D),
    null,
    'the stretch is still running',
  );
  assert.equal(
    getChangesOnlyDoneOn(both, versions, t + 19 * D),
    null,
    'not done on the last day of a stretch',
  );
  assert.equal(
    getChangesOnlyDoneOn(both, versions, t + 20 * D),
    t + 20 * D,
    'done the day the last change is back',
  );
  assert.equal(
    getChangesOnlyDoneOn(event, versions, t + 30 * D),
    null,
    'no links',
  );
  assert.equal(
    getChangesOnlyDoneOn(
      { ...both, costs: [{} as never] },
      versions,
      t + 30 * D,
    ),
    null,
    'an event with costs is never done by its changes',
  );
  assert.equal(
    getChangesOnlyDoneOn({ ...both, state: 'calledOff' }, versions, t + 30 * D),
    null,
    'a called-off event keeps its own state',
  );

  // A dead link: replaced from the same day, or its item stopped before it began.
  const replaced = [...versions, v('r2', 'rent', t + 10 * D, null, 9, 'c9')];
  assert.equal(getLinkSpan(versions, links[2])?.isLive, true);
  assert.equal(
    getLinkSpan(replaced, links[2])?.isLive,
    false,
    'a later change from the same day replaces it',
  );
  const stops = getItemStops([
    { id: 'rent', endedAt: t + 4 * D, archivedAt: null },
    { id: 'gym', endedAt: null, archivedAt: null },
    { id: 'old', endedAt: t + 9 * D, archivedAt: t + 2 * D },
  ]);
  assert.deepEqual(stops, { rent: t + 5 * D, old: t + 2 * D });
  assert.equal(
    getLinkSpan(versions, links[2], stops)?.isLive,
    false,
    'an item that ended first never makes the change',
  );
  assert.equal(
    getLinkSpan(versions, links[1], stops)?.isLive,
    true,
    'an item still running keeps it',
  );
  assert.equal(
    getChangesOnlyDoneOn(both, versions, t + 10 * D, { gym: t + 3 * D }),
    t + 10 * D,
    'a dead link no longer holds the event open',
  );
  assert.equal(
    getChangesOnlyDoneOn({ ...event, links: [links[2]] }, replaced, t + 30 * D),
    null,
    'an event whose only change is dead stays open',
  );

  // Kinds: a change to a running item is a change; a first version is a start.
  assert.equal(rent[0].kind, 'change');
  assert.equal(rent[0].changeId, 'c1');
  assert.equal(
    getLinkSpan(versions, { changeId: 'c1', itemId: 'rent' })?.kind,
    'change',
  );
  assert.equal(
    getLinkSpan(versions, { changeId: 'c4', itemId: 'new' })?.kind,
    'start',
    'a link to an item that begins later is a start',
  );

  // Calling an event off asks only about live links whose change has not started.
  const callOffItems = [
    { id: 'rent', endedAt: null, archivedAt: null },
    { id: 'gym', endedAt: null, archivedAt: null },
    { id: 'new', endedAt: null, archivedAt: null },
  ];
  const callOffLinks = [
    { changeId: 'c1', itemId: 'rent' },
    { changeId: 'c3', itemId: 'gym' },
    { changeId: 'c0', itemId: 'rent' },
    { changeId: 'gone', itemId: 'rent' },
  ];
  assert.deepEqual(
    listCancellableLinks(callOffLinks, versions, callOffItems, t).map(
      ({ link }) => link.changeId,
    ),
    ['c1', 'c3'],
    'a coming change and a coming stretch are asked about; a first version and an unknown change are not',
  );
  assert.deepEqual(
    listCancellableLinks(callOffLinks, versions, callOffItems, t + 5 * D).map(
      ({ link }) => link.changeId,
    ),
    ['c1'],
    'a change that has started is left alone',
  );
  assert.deepEqual(
    listCancellableLinks(callOffLinks, replaced, callOffItems, t).map(
      ({ link }) => link.changeId,
    ),
    ['c3'],
    'a replaced change is dead and not asked about',
  );
  assert.deepEqual(
    listCancellableLinks(
      callOffLinks,
      versions,
      [
        { id: 'rent', endedAt: t + 4 * D, archivedAt: null },
        ...callOffItems.slice(1),
      ],
      t,
    ).map(({ link }) => link.changeId),
    ['c3'],
    'an item that ends first never makes the change',
  );
  assert.deepEqual(
    removeLinks({ ...event, links: callOffLinks }, [
      { changeId: 'c1', itemId: 'rent' },
      { changeId: 'c0', itemId: 'rent' },
      { changeId: 'c3', itemId: 'rent' },
    ]).links,
    [callOffLinks[1], callOffLinks[3]],
    'a link is let go only when its item and change both match',
  );
}

// A link to an item's stop, a start that is a planned change, and cancelling.
{
  const D = LINK_DAY_MS;
  const t = 20_000 * D;
  const v = (
    id: string,
    itemId: string,
    effectiveFrom: number,
    createdAt: number,
    changeId: string,
    kind?: string,
    payload?: object,
  ) => ({
    id,
    itemId,
    effectiveFrom,
    effectiveUntil: null,
    createdAt,
    changeId,
    kind,
    payload,
  });
  const idle = { funding: { cadence: { kind: 'none' } } };
  const funded = { funding: { cadence: { kind: 'everyIncomeDay' } } };
  const versions = [
    v('r0', 'rent', t - 100 * D, 1, 'c0'),
    v('r1', 'rent', t + 10 * D, 2, 'c1'),
    v('e0', 'env', t - 1 * D, 3, 'ce', 'envelope', idle),
    v('e1', 'env', t + 12 * D, 4, 'cs', 'envelope', funded),
    v('g0', 'goal', t, 5, 'cg0', 'goal', funded),
    v('g1', 'goal', t + 6 * D, 6, 'cg1', 'goal', idle),
    v('g2', 'goal', t + 20 * D, 7, 'cg2', 'goal', funded),
    v('b0', 'bill', t, 8, 'cb', 'bill', {
      timing: {
        schedule: {
          kind: 'monthly',
          anchor: t + 9 * D,
          monthDays: [new Date(t + 9 * D).getUTCDate()],
        },
      },
      ending: { onDate: null, afterCount: null },
    }),
  ];
  const stopLink = { changeId: getEndChangeId('rent'), itemId: 'rent' };
  assert.equal(stopLink.changeId, 'ended_rent');

  // A stop resolves from the header: the day after the last day, live while it has it.
  const ends = getItemEnds([
    { id: 'rent', endedAt: t + 30 * D },
    { id: 'goal', endedAt: null },
  ]);
  assert.deepEqual(ends, { rent: t + 31 * D });
  const stop = getLinkSpan(versions, stopLink, {}, ends);
  assert.deepEqual(
    [stop?.kind, stop?.startsOn, stop?.lastDay, stop?.isLive],
    ['stop', t + 31 * D, null, true],
  );
  assert.equal(stop?.version.id, 'r1', 'the version in force on the last day');
  assert.equal(
    getLinkSpan(versions, stopLink),
    null,
    'a stop whose item has no last day (cancelled) resolves to nothing',
  );
  assert.equal(
    getLinkSpan(versions, stopLink, { rent: t + 20 * D }, ends)?.isLive,
    false,
    'an item archived before the stop took effect never reaches it',
  );
  assert.equal(
    getLinkSpan(versions, stopLink, { rent: t + 31 * D }, ends)?.isLive,
    true,
    'the stop is the item stopping, so it is live when that day is also the stop',
  );
  assert.equal(hasLinkHappened(stop!, t + 30 * D), false);
  assert.equal(
    hasLinkHappened(stop!, t + 31 * D),
    true,
    'happened once the day comes',
  );

  // An event of changes whose only link is a stop is done once the item is gone.
  const event = {
    costs: [],
    links: [stopLink],
    state: 'open' as const,
  };
  assert.equal(
    getChangesOnlyDoneOn(event, versions, t + 30 * D, {}, ends),
    null,
  );
  assert.equal(
    getChangesOnlyDoneOn(event, versions, t + 31 * D, {}, ends),
    t + 31 * D,
  );
  assert.equal(
    getChangesOnlyDoneOn(event, versions, t + 40 * D, {}, {}),
    null,
    'a stop that was cancelled no longer holds or finishes the event',
  );
  assert.deepEqual(
    sortLinksByDate(
      [stopLink, { changeId: 'c1', itemId: 'rent' }],
      versions,
      ends,
    ).map(({ changeId }) => changeId),
    ['c1', 'ended_rent'],
    'a stop sorts by its day',
  );

  // Coming changes list a future end as a stop; changes after it and a past end are left out.
  const coming = listComingChanges(versions, 'rent', t, t + 30 * D);
  assert.deepEqual(
    coming.map(({ kind, changeId, on }) => [kind, changeId, on]),
    [
      ['change', 'c1', t + 10 * D],
      ['stop', 'ended_rent', t + 31 * D],
    ],
  );
  assert.deepEqual(
    listComingChanges(versions, 'rent', t, t + 5 * D).map(({ kind }) => kind),
    ['stop'],
    'a change after the last day never happens',
  );
  assert.deepEqual(
    listComingChanges(versions, 'rent', t + 40 * D, t + 30 * D),
    [],
  );

  // A start written as a planned change: lists show the idle first version, the change is a start.
  const envComing = listComingChanges(versions, 'env', t);
  assert.deepEqual(
    envComing.map(({ kind, changeId, on }) => [kind, changeId, on]),
    [['start', 'cs', t + 12 * D]],
  );
  const envSpan = getLinkSpan(versions, { changeId: 'cs', itemId: 'env' });
  assert.deepEqual(
    [envSpan?.kind, envSpan?.startsOn, envSpan?.before?.id],
    ['start', t + 12 * D, 'e0'],
  );
  const goalComing = listComingChanges(versions, 'goal', t);
  assert.deepEqual(
    goalComing.map(({ kind, changeId }) => [kind, changeId]),
    [
      ['change', 'cg1'],
      ['change', 'cg2'],
    ],
    'a goal that was already saving is not starting, whatever it does later',
  );

  // A bill that starts later: the start is its first due day, not the day its version begins.
  const billSpan = getLinkSpan(versions, { changeId: 'cb', itemId: 'bill' });
  assert.deepEqual([billSpan?.kind, billSpan?.startsOn], ['start', t + 9 * D]);

  // Cancelling: only what has not started, and never an item's whole history.
  const rentItem = { id: 'rent', endedAt: null };
  assert.deepEqual(getCancelTarget(versions, rentItem, 'c1', t), {
    kind: 'versions',
    versionIds: ['r1'],
    startsOn: t + 10 * D,
    segments: [
      {
        kind: undefined,
        payload: undefined,
        effectiveFrom: t + 10 * D,
        effectiveUntil: null,
      },
    ],
  });
  assert.equal(
    getCancelTarget(versions, rentItem, 'c1', t + 10 * D),
    null,
    'a change that has started cannot be cancelled',
  );
  assert.equal(
    getCancelTarget(versions, rentItem, 'c0', t),
    null,
    'the first version is the item itself',
  );
  assert.equal(getCancelTarget(versions, rentItem, 'nope', t), null);
  assert.deepEqual(
    getCancelTarget(versions, { id: 'env', endedAt: null }, 'cs', t)?.kind,
    'versions',
    'a later start is cancelled by restoring the idle version over its days',
  );
  assert.deepEqual(
    getCancelTarget(
      versions,
      { id: 'rent', endedAt: t + 30 * D },
      'ended_rent',
      t,
    ),
    { kind: 'stop', startsOn: t + 31 * D },
  );
  assert.equal(
    getCancelTarget(versions, rentItem, 'ended_rent', t),
    null,
    'an item with no last day has no ending to cancel',
  );
  assert.equal(
    getCancelTarget(
      versions,
      { id: 'rent', endedAt: t - 1 * D },
      'ended_rent',
      t,
    ),
    null,
    'an ending whose day has come is not cancelled',
  );
  assert.equal(
    getCancelTarget(versions, { id: 'rent', endedAt: t }, 'ended_rent', t)
      ?.kind,
    'stop',
    'the last day itself is still ahead of the day it takes effect',
  );
  const covered = [
    ...versions,
    {
      ...v('r2', 'rent', t + 10 * D, 9, 'c2'),
      effectiveUntil: t + 15 * D,
    },
  ];
  const coveredTarget = getCancelTarget(covered, rentItem, 'c1', t);
  assert.deepEqual(
    (coveredTarget?.kind === 'versions' ? coveredTarget.segments : []).map(
      ({ effectiveFrom, effectiveUntil }) => [effectiveFrom, effectiveUntil],
    ),
    [[t + 10 * D, null]],
    'a change hidden on its first day by a later stretch still wins after it, so it can be cancelled',
  );
  const alreadyCancelled = [
    ...versions,
    v('rx', 'rent', t + 10 * D, 3, 'cancel_c1'),
  ];
  assert.equal(
    getCancelTarget(alreadyCancelled, rentItem, 'c1', t),
    null,
    'a change already cancelled wins on none of its days',
  );
  assert.equal(canCancelChange({ on: t + 1 * D }, t), true);
  assert.equal(canCancelChange({ on: t }, t), false);
  assert.equal(canCancelChange({ startsOn: t + 1 * D }, t), true);
  assert.equal(
    canCancelChange({ on: t + 5 * D, isReturn: true }, t),
    false,
    'a stretch coming back is not a change of its own',
  );

  // The event that holds a link is found among the loaded events.
  const holders = [
    {
      id: 'a',
      version: { payload: { links: [{ changeId: 'c1', itemId: 'gym' }] } },
    },
    { id: 'b', version: { payload: { links: [stopLink] } } },
  ];
  assert.equal(findLinkHolder(holders, stopLink)?.id, 'b');
  assert.equal(
    findLinkHolder(holders, { changeId: 'c1', itemId: 'rent' }),
    null,
    'a link is the change and the item together',
  );

  // Cancelling writes: new versions restore what held before the change, one ms after it.
  const named = (n: string) => ({ n });
  const history = [
    v('a0', 'eat', t - 50 * D, 1, 'A0', 'envelope', named('base')),
    v('a1', 'eat', t + 30 * D, 2, 'A1', 'envelope', named('jan')),
    v('V', 'eat', t + 10 * D, 5, 'V', 'envelope', named('v')),
  ];
  const eat = { id: 'eat', endedAt: null };
  const target = getCancelTarget(history, eat, 'V', t);
  assert.equal(target?.kind, 'versions');
  const segments = target?.kind === 'versions' ? target.segments : [];
  assert.deepEqual(
    segments.map(({ payload, effectiveFrom, effectiveUntil }) => [
      payload,
      effectiveFrom,
      effectiveUntil,
    ]),
    [
      [named('base'), t + 10 * D, t + 30 * D],
      [named('jan'), t + 30 * D, null],
    ],
    'the older, later-dated change V had overridden comes back with the days before it',
  );
  const restored = [
    ...history,
    ...segments.map((segment, index) => ({
      ...v(
        `x${index}`,
        'eat',
        segment.effectiveFrom,
        6,
        'X',
        'envelope',
        segment.payload as object,
      ),
      effectiveUntil: segment.effectiveUntil,
    })),
  ];
  const at = (on: number, all: typeof restored = restored) =>
    (resolveVersion(all, 'eat', on)?.payload as { n: string }).n;
  assert.deepEqual(
    [at(t + 15 * D), at(t + 29 * D), at(t + 35 * D)],
    ['base', 'base', 'jan'],
    'as if V was never made',
  );
  assert.deepEqual(
    listComingChanges(restored, 'eat', t).map(({ kind, changeId, on }) => [
      kind,
      changeId,
      on,
    ]),
    [['change', 'X', t + 30 * D]],
    'the change V hid shows again as the restored version; the restore on V first day is no change',
  );
  assert.equal(
    getCancelTarget(restored, eat, 'V', t),
    null,
    'a change already cancelled is not offered again',
  );
  assert.equal(
    getLinkSpan(restored, { changeId: 'V', itemId: 'eat' })?.isLive,
    false,
    'the cancelled change reads as not live',
  );
  const later = [
    ...restored,
    v('w', 'eat', t + 20 * D, 8, 'W', 'envelope', named('w')),
  ];
  assert.equal(at(t + 25 * D, later), 'w', 'a later-made change still wins');
  const withLater = [
    ...history,
    v('w', 'eat', t + 20 * D, 8, 'W', 'envelope', named('w')),
  ];
  assert.equal(
    at(t + 25 * D, [
      ...withLater,
      ...segments.map((segment, index) => ({
        ...v(
          `y${index}`,
          'eat',
          segment.effectiveFrom,
          6,
          'Y',
          'envelope',
          segment.payload as object,
        ),
        effectiveUntil: segment.effectiveUntil,
      })),
    ]),
    'w',
    'a change made after V survives V being cancelled',
  );

  // A stretch cancel restores the amount that was there, and leaves no break at its ends.
  const stretch = [
    ...restored,
    {
      ...v('S', 'eat', t + 40 * D, 9, 'S', 'envelope', named('s')),
      effectiveUntil: t + 50 * D,
    },
  ];
  assert.deepEqual(
    listComingChanges(stretch, 'eat', t + 35 * D).map(({ kind, isReturn }) => [
      kind,
      isReturn,
    ]),
    [
      ['change', false],
      ['change', true],
    ],
    'a stretch shows its start and its return',
  );
  const stretchTarget = getCancelTarget(stretch, eat, 'S', t + 35 * D);
  assert.deepEqual(
    stretchTarget?.kind === 'versions' &&
      stretchTarget.segments.map(
        ({ payload, effectiveFrom, effectiveUntil }) => [
          payload,
          effectiveFrom,
          effectiveUntil,
        ],
      ),
    [[named('jan'), t + 40 * D, t + 50 * D]],
  );
  const afterStretch = [
    ...stretch,
    {
      ...v('z0', 'eat', t + 40 * D, 10, 'Z', 'envelope', named('jan')),
      effectiveUntil: t + 50 * D,
    },
  ];
  assert.deepEqual(
    listComingChanges(afterStretch, 'eat', t + 35 * D),
    [],
    'no phantom change where the restored payload equals the one before',
  );

  // Ending again after a cancelled end gets a fresh entry id.
  assert.equal(getEndEntryId('rent', false, 5), 'ended_rent');
  assert.equal(getEndEntryId('rent', true, 5), 'ended_rent_5');

  // The calendar lists a stop on the day the item is gone, beside the changes.
  const d = (day: number) => Date.UTC(2026, 10, day);
  const header = (id: string, over: object = {}) =>
    ({
      id,
      kind: 'bill',
      parentId: null,
      createdAt: 1,
      endedAt: null,
      archivedAt: null,
      heldReleasedOn: null,
      becameItemId: null,
      ...over,
    }) as never;
  const bill = (id: string) =>
    ({
      id,
      itemId: 'gym',
      kind: 'bill',
      createdAt: 1,
      effectiveFrom: d(1),
      effectiveUntil: null,
      changeId: 'c',
      payload: {
        name: 'Gym',
        emoji: null,
        amount: { lowCents: 4_000, highCents: 4_000 },
      },
    }) as never;
  const stopped = listPlanChangeDays(
    [bill('gym1')],
    [header('gym', { endedAt: d(14) })],
    d(10),
    d(30),
  );
  assert.deepEqual(
    stopped.map((change) => [change.what, change.on, change.itemId]),
    [['stop', d(15), 'gym']],
  );
  assert.equal(
    listPlanChangeDays(
      [bill('gym1')],
      [header('gym', { endedAt: d(14), archivedAt: d(12) })],
      d(10),
      d(30),
    ).length,
    0,
    'an item archived before its last day shows no stop',
  );
  assert.equal(
    listPlanChangeDays(
      [bill('gym1')],
      [header('gym', { endedAt: d(14) })],
      d(16),
      d(30),
    ).length,
    0,
    'a stop that has happened is not ahead',
  );
}

{
  // An envelope's next fill is the first walked day that gives it anything, its parts added together.
  const steps: Lookahead['steps'] = [
    {
      dayKey: 'pay:1',
      on: utc(2027, 0, 1),
      moneyCents: 100_000,
      freeCents: 0,
      lines: [
        { itemId: 'food', cents: 0, shortBy: 0 },
        { itemId: 'rent', cents: 50_000, shortBy: 0 },
      ],
    },
    {
      dayKey: 'pay:2',
      on: utc(2027, 0, 15),
      moneyCents: 100_000,
      freeCents: 0,
      lines: [
        { itemId: 'food', cents: 15_000, shortBy: 0 },
        { itemId: 'food', cents: 5_000, shortBy: 0 },
      ],
    },
  ];
  assert.deepEqual(
    getNextFill(steps, 'food'),
    { dayKey: 'pay:2', on: utc(2027, 0, 15), cents: 20_000 },
    'a day that gives an envelope nothing is skipped, and its must and want parts count as one fill',
  );
  assert.equal(
    getNextFill(steps, 'gym'),
    null,
    'an envelope no walked day gives money to has no next fill',
  );
}

console.log('runway engine: ok');

// Round 7, package G8: money that arrives short. Cover from Free to Spend, then what gets less.
{
  const base: RecordLine = {
    lineId: '',
    itemId: '',
    name: '',
    emoji: null,
    tier: 'must',
    demandCents: 0,
    cents: 0,
    shortBy: 0,
    paidBy: [],
    costId: null,
    costName: null,
    repaysFree: false,
  };
  const line = (
    lineId: string,
    tier: RecordLine['tier'],
    cents: number,
  ): RecordLine => ({ ...base, lineId, itemId: lineId, tier, cents });
  const lines = [
    line('a', 'must', 30_000),
    line('b', 'want', 10_000),
    line('c', 'should', 15_000),
    line('d', 'want', 5_000),
    line('e', 'want', 8_000),
  ];
  const dueBill = new Set(['e']);
  assert.deepEqual(
    suggestShortfall(lines, 12_000, dueBill),
    { d: 0, b: 3_000 },
    'Wants go first, the later one before the earlier, and a bill due before the next income day is left alone',
  );
  assert.deepEqual(
    suggestShortfall(lines, 25_000, dueBill),
    { d: 0, b: 0, c: 5_000 },
    'Shoulds once the Wants are used up, still never a Must or a due bill',
  );
  assert.deepEqual(
    suggestShortfall(lines, 40_000, dueBill),
    { d: 0, b: 0, c: 0, a: 20_000 },
    'a Must only once no Want or Should is left, and the due bill still after it',
  );
  assert.deepEqual(
    suggestShortfall(lines, 68_000, dueBill),
    { d: 0, b: 0, c: 0, a: 0, e: 0 },
    'a due bill only when nothing else is left',
  );
  assert.deepEqual(
    suggestShortfall(lines, 12_000),
    { e: 0, d: 1_000 },
    'without a due bill the same item is an ordinary Want',
  );
  [1, 999, 12_345, 33_333, 59_999, 68_000].forEach((need) => {
    const edits = suggestShortfall(lines, need, dueBill);
    const taken = Object.entries(edits).reduce(
      (sum, [id, cents]) =>
        sum + (lines.find((l) => l.lineId === id)!.cents - cents),
      0,
    );
    assert.equal(taken, need, `the cuts add up to the gap, ${need} cents`);
    assert.ok(Object.values(edits).every((cents) => cents >= 0));
  });

  assert.equal(getCoverable(20_000, 50_000), 20_000, 'an exact cover');
  assert.equal(getCoverable(20_000, 5_000), 5_000, 'a partial cover');
  assert.equal(getCoverable(20_000, 0), 0);
  assert.equal(getCoverable(20_000, -3_000), 0, 'over-assigned covers none');
  assert.equal(getCoverable(20_000, null), 0, 'unknown covers none');
  assert.equal(getCoverable(0, 50_000), 0);
  assert.ok(isWithinCover(-10_000, 10_000));
  assert.ok(!isWithinCover(-10_001, 10_000), 'never past what was covered');
  assert.ok(isWithinCover(0, 0));
  assert.ok(!isWithinCover(-1, 0), 'nothing covered, nothing below zero');

  // A covered day keeps its items and leaves less than nothing; Free to Spend drops by exactly that.
  const start = 10 * DAY_MS;
  const startMoney = (cents: number): OpenMove => ({
    id: 'start-money',
    kind: 'start',
    date: start,
    refId: null,
    reversesMoveId: null,
    createdAt: 1,
    payload: { amountCents: cents, holding: 'money' },
  });
  const kinds = { a: 'envelope', b: 'goal', c: 'envelope' } as const;
  const coveredDay = (
    arrivedCents: number,
    cents: Record<string, number>,
  ): OpenRecord => {
    const confirmedLines = Object.entries(cents).map(([id, amount]) =>
      line(id, 'should', amount),
    );
    return {
      id: 'g8_confirmed',
      dayId: 'g8',
      createdAt: 5,
      kind: 'confirmed',
      payload: {
        fingerprint: 'x',
        stance: 'conservative',
        arrivedCents,
        expectedCents: 50_000,
        freeToSpendCents: getRemainder(arrivedCents, confirmedLines),
        differences: [],
        lines: confirmedLines,
      },
    };
  };
  const arrivedOn = new Map([['g8', start + DAY_MS]]);
  const balancesOf = (money: number, records: OpenRecord[]) =>
    deriveBalances({
      startDate: start,
      moves: [startMoney(money)],
      records,
      arrivedOn,
      kinds,
    }).freeToSpendCents;

  const exact = coveredDay(40_000, { a: 30_000, b: 10_000, c: 10_000 });
  assert.equal(exact.payload.freeToSpendCents, -10_000);
  assert.equal(balancesOf(25_000, []), 25_000);
  assert.equal(
    balancesOf(25_000, [exact]),
    15_000,
    'an exact cover takes the gap, and only the gap, from Free to Spend',
  );

  const gap = 10_000;
  const freeBefore = 6_000;
  const cover = getCoverable(gap, freeBefore);
  const planned = [line('a', 'must', 30_000), line('c', 'want', 20_000)];
  const cuts = suggestShortfall(planned, gap - cover);
  assert.deepEqual(cuts, { c: 16_000 });
  const partial = coveredDay(40_000, { a: 30_000, c: cuts.c });
  assert.equal(partial.payload.freeToSpendCents, -cover);
  assert.ok(isWithinCover(partial.payload.freeToSpendCents, cover));
  assert.equal(
    balancesOf(freeBefore, [partial]),
    0,
    'a partial cover uses all of Free to Spend and the cuts take the rest',
  );

  // A closing rebuilt after a covered day matches a full replay.
  const entries: ClosingEntries = {
    startDate: start,
    days: [{ id: 'g8', expectedOn: start + DAY_MS, arrivedOn: start + DAY_MS }],
    records: [exact],
    moves: [startMoney(25_000)],
    purchases: [],
    billIds: new Set(),
  };
  const month = toMonthKey(start);
  const closed = buildClosing(month, null, entries);
  const fromClosing = deriveBalances({
    startDate: start,
    moves: [startMoney(25_000)],
    records: [],
    arrivedOn: new Map(),
    kinds,
    closing: closed,
  });
  const replayed = deriveBalances({
    startDate: start,
    moves: [startMoney(25_000)],
    records: [exact],
    arrivedOn,
    kinds,
  });
  assert.deepEqual(
    fromClosing,
    replayed,
    'a closing over a covered day equals the replay',
  );
  assert.deepEqual(
    decodeClosing(month, encodeClosing(closed)),
    closed,
    'and reads back sealed',
  );
}

// F1 (round 7 review): a payment paid after its due date draws on money set aside up to the day it was paid.
{
  const jan = (day: number) => Date.UTC(2026, 0, day);
  const kinds = { rent: 'bill' } as const;
  const startOn = jan(10);
  const startMove = (refId: string | null, amountCents: number): OpenMove => ({
    id: 'start_' + (refId ?? 'money'),
    kind: 'start',
    date: startOn,
    refId,
    reversesMoveId: null,
    createdAt: 1,
    payload: {
      amountCents,
      holding: refId === null ? 'money' : 'bill',
    },
  });
  const paidMove = (
    dueOn: number,
    paidOn: number,
    fromFreeCents: number,
  ): OpenMove => ({
    id: 'paid_rent_' + dueOn,
    kind: 'billPaid',
    date: dueOn,
    refId: 'rent',
    reversesMoveId: null,
    createdAt: 5,
    payload: { amountCents: 20_000, paidOn, fromFreeCents },
  });
  const starts = [startMove(null, 100_000), startMove('rent', 20_000)];
  const heldA = getHeldForPayment(
    deriveBillProgress([], new Map(), starts, startOn, null).rent,
    { dueOn: jan(5), amountCents: 20_000, paidOn: jan(12) },
    startOn,
  );
  assert.equal(
    heldA,
    20_000,
    'F1 A: marking a payment due before the start uses what the bill held at the start',
  );
  const movesA = [...starts, paidMove(jan(5), jan(12), 20_000 - heldA)];
  const balancesA = deriveBalances({
    startDate: startOn,
    moves: movesA,
    records: [],
    arrivedOn: new Map(),
    kinds,
  });
  assert.deepEqual(
    [balancesA.freeToSpendCents, balancesA.assignedToBillsCents],
    [80_000, 0],
    'F1 A: the rent held at the start pays it once: Free to Spend 800, rent holds 0',
  );

  const rentLine = (cents: number) => ({
    lineId: 'd20:rent',
    itemId: 'rent',
    name: 'Rent',
    emoji: null,
    tier: 'must' as const,
    demandCents: cents,
    cents,
    shortBy: 0,
    paidBy: [],
    costId: null,
    costName: null,
    repaysFree: false,
  });
  const day20 = {
    id: 'd20_confirmed',
    dayId: 'd20',
    createdAt: 2,
    kind: 'confirmed',
    payload: {
      fingerprint: 'x',
      stance: 'conservative',
      arrivedCents: 50_000,
      expectedCents: 50_000,
      freeToSpendCents: 30_000,
      differences: [],
      lines: [rentLine(20_000)],
    },
  } satisfies OpenRecord;
  const startB = jan(1);
  const moneyB: OpenMove = { ...startMove(null, 0), date: startB };
  const days = new Map([['d20', jan(20)]]);
  const movesB = [moneyB, paidMove(jan(15), jan(21), 0)];
  const balancesB = deriveBalances({
    startDate: startB,
    moves: movesB,
    records: [day20],
    arrivedOn: days,
    expectedOn: days,
    kinds,
  });
  assert.deepEqual(
    [balancesB.freeToSpendCents, balancesB.assignedToBillsCents],
    [30_000, 0],
    'F1 B: a day dated after the due date that funded the rent is used by the payment made after it, so nothing phantom is held',
  );
  const progressB = deriveBillProgress([day20], days, movesB, startB, null);
  assert.deepEqual(
    progressB.rent.paid.map((payment) => payment.fromFreeCents),
    [0],
    'F1 B: and the paid mark says nothing came from Free to Spend',
  );
  const earlyB = deriveBalances({
    startDate: startB,
    moves: [moneyB, paidMove(jan(15), jan(14), 0)],
    records: [day20],
    arrivedOn: days,
    expectedOn: days,
    kinds,
  });
  assert.equal(
    earlyB.assignedToBillsCents,
    20_000,
    'F1 B: a payment made before that day leaves the later day held',
  );

  const closingOf = (
    startDate: number,
    dayList: { id: string; expectedOn: number; arrivedOn: number }[],
    records: OpenRecord[],
    moves: OpenMove[],
  ) =>
    buildClosing('2026-01', null, {
      startDate,
      days: dayList,
      records,
      moves,
      purchases: [],
      billIds: new Set(['rent']),
    });
  const closedA = closingOf(startOn, [], [], movesA);
  const fromClosingA = deriveBalances({
    startDate: startOn,
    moves: starts,
    records: [],
    arrivedOn: new Map(),
    kinds,
    closing: closedA,
  });
  assert.deepEqual(
    [fromClosingA.freeToSpendCents, fromClosingA.assignedToBillsCents],
    [balancesA.freeToSpendCents, balancesA.assignedToBillsCents],
    'F1 A: a closing over the late payment gives the same figures as the ledger',
  );
  const closedB = closingOf(
    startB,
    [{ id: 'd20', expectedOn: jan(20), arrivedOn: jan(20) }],
    [day20],
    movesB,
  );
  const fromClosingB = deriveBalances({
    startDate: startB,
    moves: [moneyB],
    records: [],
    arrivedOn: new Map(),
    kinds,
    closing: closedB,
  });
  assert.deepEqual(
    [fromClosingB.freeToSpendCents, fromClosingB.assignedToBillsCents],
    [balancesB.freeToSpendCents, balancesB.assignedToBillsCents],
    'F1 B: a closing over the day and the late payment gives the same figures as the ledger',
  );
  assert.deepEqual(
    deriveBillProgress([], new Map(), [moneyB], startB, closedB).rent.paid.map(
      (payment) => payment.fromFreeCents,
    ),
    progressB.rent.paid.map((payment) => payment.fromFreeCents),
    'F1 B: and the bill progress from the closing settles the payment the same way',
  );
}

// A pay that pays an envelope or goal first gives one nothing goes into nothing.
{
  const draftWith = (
    cadence: FundingRule['cadence'],
    kind: 'envelope' | 'goal' = 'envelope',
  ) => {
    const groceries = {
      itemId: 'groceries',
      createdAt: 1,
      priority: 'must' as const,
      orderIndex: 0,
      funding: { amount: { kind: 'exact' as const, cents: 20_000 }, cadence },
      extras: null,
      maxCents: null,
      heldCents: 0,
    };
    return (
      buildDraft({
        days: [
          {
            dayKey: 'pay_a',
            sourceId: 'src',
            on: utc(2026, 11, 2),
            amount: { lowCents: 100_000, highCents: 100_000 },
            pairings: {
              day: null,
              payLine: [
                {
                  targetItemId: 'groceries',
                  amount: { kind: 'exact', cents: 30_000 },
                  topUpFromAnySource: false,
                },
              ],
              source: [],
            },
          },
        ],
        plan: {
          envelopes: kind === 'envelope' ? [groceries] : [],
          bills: [],
          goals:
            kind === 'goal' ? [{ ...groceries, targetCents: 100_000 }] : [],
          horizon: utc(2027, 6, 1),
          incomeDays: [
            { dayKey: 'pay_a', on: utc(2026, 11, 2), moneyCents: 100_000 },
          ],
        },
        stance: 'conservative',
        overrides: { dayCents: {} },
      }).lines.find((line) => line.itemId === 'groceries')?.cents ?? 0
    );
  };
  assert.equal(
    draftWith({ kind: 'everyIncomeDay' }),
    30_000,
    'a pay pays an envelope first',
  );
  assert.equal(
    draftWith({ kind: 'none' }),
    0,
    'and gives a paused envelope nothing',
  );
  assert.equal(
    draftWith({ kind: 'everyIncomeDay' }, 'goal'),
    30_000,
    'a pay pays a goal first',
  );
  assert.equal(
    draftWith({ kind: 'none' }, 'goal'),
    0,
    'and gives a goal nothing goes into nothing',
  );
}

// F1 (round 7 review): a pairing's need is counted per payment, so two drafted days can fund two payments of one bill.
{
  const rentPairing: Pairing = {
    targetItemId: 'rent',
    amount: { kind: 'exact', cents: 150_000 },
    topUpFromAnySource: false,
  };
  const paydayOn = (key: string, on: number): DraftDayInput => ({
    dayKey: key,
    sourceId: 'src',
    on,
    amount: { lowCents: 200_000, highCents: 200_000 },
    pairings: { day: null, payLine: [rentPairing], source: [] },
  });
  const rentBill: DraftBillInput = {
    itemId: 'rent',
    createdAt: 1,
    priority: 'must',
    orderIndex: 1,
    amount: { lowCents: 120_000, highCents: 120_000 },
    stanceOverride: null,
    schedule: { kind: 'monthly', anchor: utc(2026, 11, 15), monthDays: [15] },
    ending: NEVER,
    fundedBy: { kind: 'suggested' },
    progress: { funded: [], paid: [] },
  };
  const draftOver = (days: [string, number][]) =>
    buildDraft({
      days: days.map(([key, on]) => paydayOn(key, on)),
      plan: {
        envelopes: [],
        bills: [rentBill],
        goals: [],
        horizon: utc(2027, 6, 1),
        incomeDays: days.map(([dayKey, on]) => ({
          dayKey,
          on,
          moneyCents: 200_000,
        })),
      },
      stance: 'conservative',
      overrides: { dayCents: {} },
    });
  const rentOf = (draft: ReturnType<typeof buildDraft>, dayKey: string) =>
    draft.lines.find((line) => line.lineId === `${dayKey}:rent`)?.cents ?? 0;
  const twoMonths = draftOver([
    ['job_a', utc(2026, 11, 6)],
    ['job_b', utc(2026, 11, 20)],
  ]);
  assert.deepEqual(
    [rentOf(twoMonths, 'job_a'), rentOf(twoMonths, 'job_b')],
    [120_000, 120_000],
    'F1: the Nov\u00a06th pairing fills the Nov\u00a015th rent and the Nov\u00a020th pairing the Dec\u00a015th rent, each in full',
  );
  const oneMonth = draftOver([
    ['job_a', utc(2026, 11, 6)],
    ['job_c', utc(2026, 11, 10)],
  ]);
  assert.deepEqual(
    [rentOf(oneMonth, 'job_a'), rentOf(oneMonth, 'job_c')],
    [120_000, 0],
    'F1: two days before the same payment still send it only what it needs, once',
  );
}

// A share of the bill: "Half" asks half of each payment from every pay that pays it first, follows the bill's amount, and takes a range's high end.
{
  const shareOf = (bps: number): Pairing => ({
    targetItemId: 'rent',
    amount: { kind: 'billShare', bps },
    topUpFromAnySource: false,
  });
  const keys = ['pay_a', 'pay_b'];
  const ons = [utc(2026, 11, 1), utc(2026, 11, 8)];
  const rentShares = (bps: number, amount: MoneyRange) => {
    const draft = buildDraft({
      days: keys.map((dayKey, index) => ({
        dayKey,
        sourceId: 'src',
        on: ons[index],
        amount: { lowCents: 200_000, highCents: 200_000 },
        pairings: { day: null, payLine: [shareOf(bps)], source: [] },
      })),
      plan: {
        envelopes: [],
        bills: [
          {
            itemId: 'rent',
            createdAt: 1,
            priority: 'must',
            orderIndex: 1,
            amount,
            stanceOverride: null,
            schedule: {
              kind: 'monthly',
              anchor: utc(2026, 11, 15),
              monthDays: [15],
            },
            ending: NEVER,
            fundedBy: { kind: 'suggested' },
            progress: { funded: [], paid: [] },
          },
        ],
        goals: [],
        horizon: utc(2027, 6, 1),
        incomeDays: keys.map((dayKey, index) => ({
          dayKey,
          on: ons[index],
          moneyCents: 200_000,
        })),
      },
      stance: 'conservative',
      overrides: { dayCents: {} },
    });
    return keys.map(
      (key) =>
        draft.lines.find((line) => line.lineId === `${key}:rent`)?.cents ?? 0,
    );
  };
  assert.deepEqual(
    rentShares(5_000, { lowCents: 120_000, highCents: 120_000 }),
    [60_000, 60_000],
    'billShare: half the bill from each of two pays covers the payment',
  );
  assert.deepEqual(
    rentShares(5_000, { lowCents: 130_000, highCents: 130_000 }),
    [65_000, 65_000],
    'billShare: half follows the bill when its amount changes',
  );
  assert.deepEqual(
    rentShares(5_000, { lowCents: 100_000, highCents: 140_000 }),
    [70_000, 70_000],
    'billShare: a ranged bill is shared at its high end',
  );
  assert.deepEqual(
    rentShares(10_000, { lowCents: 120_000, highCents: 120_000 }),
    [120_000, 0],
    'billShare: the full bill from two pays asks only what the payment still needs',
  );
  const rentVersion = {
    id: 'rent_v1',
    itemId: 'rent',
    kind: 'bill',
    createdAt: 1,
    effectiveFrom: utc(2026, 1, 1),
    effectiveUntil: null,
    payload: { amount: { lowCents: 100_000, highCents: 140_000 } },
  } as unknown as OpenVersion;
  const coming: ComingDay = {
    dayKey: 'pay_a',
    payLineId: 'job',
    sourceId: null,
    on: utc(2026, 11, 1),
    sourceName: null,
    payLineName: 'Job',
    amount: { lowCents: 200_000, highCents: 200_000 },
    stanceOverride: null,
  };
  assert.deepEqual(
    getPairedByBill(
      [rentVersion],
      [{ id: 'pay_a', override: { pairings: [shareOf(5_000)] } }],
      [coming],
      'conservative',
    ).get('rent'),
    { pay_a: 70_000 },
    'billShare: the lookahead counts a share of the bill at its high end',
  );
}

// A figure pinned on one pay of a pay line that pays the bill first is counted against what its other pays still ask for.
{
  const rentOver = (
    pairedCents: number,
    fixed: Record<string, number>,
    setAsideCents = 0,
  ) => {
    const pairing: Pairing = {
      targetItemId: 'rent',
      amount: { kind: 'exact', cents: pairedCents },
      topUpFromAnySource: false,
    };
    const keys = ['pay_a', 'pay_b', 'pay_c', 'pay_d'];
    const ons = [
      utc(2026, 11, 20),
      utc(2026, 11, 27),
      utc(2026, 12, 4),
      utc(2026, 12, 11),
    ];
    const draft = buildDraft({
      days: keys.map((dayKey, index) => ({
        dayKey,
        sourceId: 'src',
        on: ons[index],
        amount: { lowCents: 300_000, highCents: 300_000 },
        pairings: { day: null, payLine: [pairing], source: [] },
      })),
      plan: {
        envelopes: [],
        bills: [
          {
            itemId: 'rent',
            createdAt: 1,
            priority: 'must',
            orderIndex: 1,
            amount: { lowCents: 100_000, highCents: 100_000 },
            stanceOverride: null,
            schedule: {
              kind: 'monthly',
              anchor: utc(2026, 12, 15),
              monthDays: [15],
            },
            ending: NEVER,
            fundedBy: { kind: 'suggested' },
            fixed,
            progress: {
              funded:
                setAsideCents > 0
                  ? [
                      {
                        dayKey: 'old',
                        on: utc(2026, 11, 18),
                        cents: setAsideCents,
                      },
                    ]
                  : [],
              paid: [],
            },
          },
        ],
        goals: [],
        horizon: utc(2027, 6, 1),
        incomeDays: keys.map((dayKey, index) => ({
          dayKey,
          on: ons[index],
          moneyCents: 300_000,
        })),
      },
      stance: 'conservative',
      overrides: { dayCents: {} },
    });
    return keys.map(
      (key) =>
        draft.lines.find((line) => line.lineId === `${key}:rent`)?.cents ?? 0,
    );
  };
  const total = (parts: number[]) =>
    parts.reduce((sum, cents) => sum + cents, 0);
  assert.deepEqual(
    rentOver(40_000, {}),
    [40_000, 40_000, 20_000, 0],
    'without a figure of its own the pairings fund the bill, once',
  );
  const over = rentOver(40_000, { pay_b: 5_000 });
  assert.equal(over[1], 5_000, 'the pinned pay puts in its figure');
  assert.equal(
    total(over),
    100_000,
    'a pin counts against what the other pairing pays still ask for: the bill is not over-funded',
  );
  const under = rentOver(10_000, { pay_b: 5_000 });
  assert.equal(under[1], 5_000);
  assert.equal(
    total(under),
    100_000,
    'the rest after the pairings goes to the next pay even when that pay also pairs: the bill is not under-funded',
  );
  assert.ok(
    under[2] > 10_000,
    'the carrier pay keeps its pairing and adds the rest',
  );
  const partlySetAside = rentOver(10_000, { pay_b: 5_000 }, 20_000);
  assert.equal(
    total(partlySetAside),
    80_000,
    'what a confirmed day already set aside is not asked for again',
  );
}

// Round 7, package G9: a correction that leaves its day short is covered or cut like Confirm.
{
  const start = 10 * DAY_MS;
  const kinds = { a: 'envelope', c: 'envelope' } as const;
  const startMoney: OpenMove = {
    id: 'start-money',
    kind: 'start',
    date: start,
    refId: null,
    reversesMoveId: null,
    createdAt: 1,
    payload: { amountCents: 25_000, holding: 'money' },
  };
  const recordLine = (
    lineId: string,
    tier: RecordLine['tier'],
    cents: number,
  ): RecordLine => ({
    lineId,
    itemId: lineId,
    name: lineId,
    emoji: null,
    tier,
    demandCents: cents,
    cents,
    shortBy: 0,
    paidBy: [{ dayId: 'g9', cents }],
    costId: null,
    costName: null,
    repaysFree: false,
  });
  const confirmedOf = (arrivedCents: number): OpenRecord => {
    const lines = [
      recordLine('a', 'must', 30_000),
      recordLine('c', 'want', 10_000),
    ];
    return {
      id: 'g9_confirmed',
      dayId: 'g9',
      createdAt: 5,
      kind: 'confirmed',
      payload: {
        fingerprint: 'x',
        stance: 'conservative',
        arrivedCents,
        expectedCents: 40_000,
        freeToSpendCents: getRemainder(arrivedCents, lines),
        differences: [],
        lines,
      },
    };
  };
  const correctionOf = (
    confirmed: OpenRecord,
    arrivedCents: number,
    edits: Record<string, number> = {},
  ): OpenRecord => {
    const base = toSplit(
      confirmed as Exclude<OpenRecord, { kind: 'proposed' }>,
    );
    return {
      id: getCorrectionId(confirmed.id),
      dayId: 'g9',
      createdAt: 9,
      kind: 'correction',
      supersedesId: confirmed.id,
      payload: buildCorrection({ base, arrivedCents, edits, note: null }),
    };
  };
  const arrivedOn = new Map([['g9', start + DAY_MS]]);
  const freeOf = (records: OpenRecord[]) =>
    deriveBalances({
      startDate: start,
      moves: [startMoney],
      records,
      arrivedOn,
      kinds,
    }).freeToSpendCents;

  // Adds cover: $400 confirmed with nothing left, corrected to $300.
  const even = confirmedOf(40_000);
  const evenSplit = toSplit(even as Exclude<OpenRecord, { kind: 'proposed' }>);
  assert.equal(getDayCover(evenSplit), 0);
  assert.equal(freeOf([even]), 25_000);
  const lower = correctionOf(even, 30_000);
  const lowerFree = lower.payload.freeToSpendCents;
  assert.equal(getCorrectionGap(evenSplit, lowerFree), 10_000);
  const added = getCoverable(10_000, freeOf([even]));
  assert.equal(
    added,
    10_000,
    'Free to Spend at that moment covers the whole gap',
  );
  assert.ok(
    isWithinCover(lowerFree, getCorrectionCover(evenSplit, added)),
    'a correction may cover beyond what the confirm covered, once the person chose it',
  );
  assert.ok(
    !isWithinCover(lowerFree, getCorrectionCover(evenSplit, 0)),
    'nothing chosen, nothing below zero',
  );
  assert.equal(
    freeOf([even, lower]),
    15_000,
    'the added cover comes out of Free to Spend, and only that',
  );

  // Removes cover: confirmed $300 with $100 covered, corrected to $450.
  const covered = confirmedOf(30_000);
  const coveredSplit = toSplit(
    covered as Exclude<OpenRecord, { kind: 'proposed' }>,
  );
  assert.equal(getDayCover(coveredSplit), 10_000);
  const raised = correctionOf(covered, 45_000);
  assert.equal(
    getCorrectionGap(coveredSplit, raised.payload.freeToSpendCents),
    0,
  );
  assert.ok(
    isWithinCover(
      raised.payload.freeToSpendCents,
      getCorrectionCover(coveredSplit, 0),
    ),
  );
  assert.deepEqual(
    [freeOf([covered]), freeOf([covered, raised])],
    [15_000, 30_000],
    'removing the cover gives it back to Free to Spend',
  );

  // Beyond the cover it had, a correction asks again: $50 more short is covered or cut.
  const deeper = correctionOf(covered, 25_000);
  assert.equal(
    getCorrectionGap(coveredSplit, deeper.payload.freeToSpendCents),
    5_000,
    'only what goes beyond the cover the day had is asked',
  );
  assert.ok(
    !isWithinCover(
      deeper.payload.freeToSpendCents,
      getCorrectionCover(coveredSplit, 0),
    ),
  );
  assert.deepEqual(
    suggestShortfall(deeper.payload.lines, 5_000),
    { c: 5_000 },
    'what gets less starts with the Want',
  );
  const cut = correctionOf(covered, 25_000, { c: 5_000 });
  assert.ok(
    isWithinCover(
      cut.payload.freeToSpendCents,
      getCorrectionCover(coveredSplit, 0),
    ),
    'the cut keeps the day within the cover it had',
  );

  // A day that left money gives it back first: the cover comes out of what remains after that.
  const left = confirmedOf(45_000);
  const leftSplit = toSplit(left as Exclude<OpenRecord, { kind: 'proposed' }>);
  assert.equal(freeOf([left]), 30_000);
  const short = correctionOf(left, 30_000);
  assert.equal(
    getCorrectionGap(leftSplit, short.payload.freeToSpendCents),
    10_000,
  );
  assert.equal(freeOf([left, short]), 15_000);

  // A closing over each corrected day equals the replay.
  [
    [even, lower],
    [covered, raised],
    [covered, cut],
  ].forEach((records, index) => {
    const closed = buildClosing(toMonthKey(start), null, {
      startDate: start,
      days: [
        { id: 'g9', expectedOn: start + DAY_MS, arrivedOn: start + DAY_MS },
      ],
      records,
      moves: [startMoney],
      purchases: [],
      billIds: new Set(),
    });
    assert.deepEqual(
      deriveBalances({
        startDate: start,
        moves: [startMoney],
        records: [],
        arrivedOn: new Map(),
        kinds,
        closing: closed,
      }),
      deriveBalances({
        startDate: start,
        moves: [startMoney],
        records,
        arrivedOn,
        kinds,
      }),
      `G9: a closing over corrected day ${index + 1} equals the replay`,
    );
  });
}

// Round 7, package G9: archiving or ending an item that holds money asks; each choice and the closings.
{
  const start = utc(2026, 1, 1);
  const startOf = (
    id: string,
    refId: string | null,
    cents: number,
    holding: 'money' | 'goal' | 'envelope',
  ): OpenMove => ({
    id,
    kind: 'start',
    date: start,
    refId,
    reversesMoveId: null,
    createdAt: 1,
    payload: { amountCents: cents, holding },
  });
  const moves = [
    startOf('m', null, 100_000, 'money'),
    startOf('g', 'trip', 30_000, 'goal'),
    startOf('e', 'fun', 10_000, 'envelope'),
  ];
  const kinds = { trip: 'goal', fun: 'envelope' } as const;
  const archivedOn = utc(2026, 3, 1);
  const freeWith = (releasedFrom: Record<string, number>, asOf: number) =>
    deriveBalances({
      startDate: start,
      moves,
      records: [],
      arrivedOn: new Map(),
      kinds,
      releasedFrom,
      asOf,
    }).freeToSpendCents;
  const toReleased = (id: string, day: number | null) =>
    day === null ? {} : { [id]: day };

  const freeDay = getHeldReleaseDay('free', archivedOn);
  assert.equal(
    freeDay,
    archivedOn,
    'G9: "Make it Free to Spend" releases from the archive day',
  );
  assert.equal(
    freeWith(toReleased('trip', freeDay), archivedOn),
    90_000,
    "G9: the goal's $300 is Free to Spend from the archive day",
  );
  const keepDay = getHeldReleaseDay('keep', archivedOn);
  assert.equal(keepDay, null, 'G9: "Keep it held" writes no release day');
  assert.equal(
    freeWith(toReleased('trip', keepDay), archivedOn),
    60_000,
    'G9: a kept goal still holds its $300, so Free to Spend does not move',
  );
  const later = utc(2026, 4, 10);
  const laterDay = getLaterReleaseDay(
    { archivedAt: archivedOn, endedAt: null },
    later,
  );
  assert.equal(
    laterDay,
    later,
    'G9: releasing a kept, archived item later releases from that day',
  );
  assert.deepEqual(
    [
      freeWith(toReleased('trip', laterDay), later - DAY_MS),
      freeWith(toReleased('trip', laterDay), later),
    ],
    [60_000, 90_000],
    'G9: and not a day before',
  );

  const lastDay = utc(2026, 5, 31);
  const endFree = getHeldReleaseDay('free', lastDay + DAY_MS);
  assert.deepEqual(
    [
      freeWith(toReleased('fun', endFree), lastDay),
      freeWith(toReleased('fun', endFree), lastDay + DAY_MS),
    ],
    [60_000, 70_000],
    'G9: an ended envelope made Free to Spend holds through its last day and releases the day after',
  );
  assert.equal(
    getLaterReleaseDay({ archivedAt: null, endedAt: lastDay }, utc(2026, 5, 1)),
    lastDay + DAY_MS,
    'G9: a kept item whose last day is ahead releases the day after it, never sooner',
  );
  assert.equal(
    getLaterReleaseDay({ archivedAt: null, endedAt: lastDay }, utc(2026, 7, 1)),
    utc(2026, 7, 1),
  );

  assert.equal(
    readHeldReleasedOn({ archivedAt: archivedOn, endedAt: null }),
    archivedOn,
    'G9: a header archived before the choice existed reads as released, as round 7 shipped',
  );
  assert.equal(
    readHeldReleasedOn({ archivedAt: null, endedAt: lastDay }),
    lastDay + DAY_MS,
  );
  assert.equal(
    readHeldReleasedOn({ archivedAt: archivedOn, endedAt: lastDay }),
    archivedOn,
    'G9: the earlier of the two',
  );
  assert.equal(readHeldReleasedOn({ archivedAt: null, endedAt: null }), null);
  assert.equal(
    readHeldReleasedOn({
      archivedAt: archivedOn,
      endedAt: null,
      heldReleasedOn: null,
    }),
    null,
    'G9: a stored null is the person keeping it',
  );
  assert.equal(
    readHeldReleasedOn({
      archivedAt: archivedOn,
      endedAt: null,
      heldReleasedOn: later,
    }),
    later,
  );

  // A closing over the plan gives the same figures with each choice.
  const closed = buildClosing(toMonthKey(start), null, {
    startDate: start,
    days: [],
    records: [],
    moves,
    purchases: [],
    billIds: new Set(),
  });
  [freeDay, keepDay, laterDay].forEach((day, index) => {
    const releasedFrom = toReleased('trip', day);
    assert.deepEqual(
      deriveBalances({
        startDate: start,
        moves,
        records: [],
        arrivedOn: new Map(),
        kinds,
        releasedFrom,
        asOf: later,
        closing: closed,
      }),
      deriveBalances({
        startDate: start,
        moves,
        records: [],
        arrivedOn: new Map(),
        kinds,
        releasedFrom,
        asOf: later,
      }),
      `G9: a closing with choice ${index + 1} equals the replay`,
    );
  });
}

{
  const day = utc(2026, 11, 6);
  const draftWith = (mustCents: number) =>
    buildDraft({
      days: [
        {
          dayKey: toDayKey('line-a', day),
          sourceId: 'src-a',
          on: day,
          amount: { lowCents: 100_000, highCents: 100_000 },
        },
      ],
      plan: {
        envelopes: [
          ['must', 'must', 1, mustCents],
          ['a', 'should', 1, 20_000],
          ['b', 'should', 2, 20_000],
          ['c', 'want', 1, 20_000],
        ].map(([itemId, priority, orderIndex, cents]) => ({
          itemId: itemId as string,
          createdAt: 1_000,
          priority: priority as 'must' | 'should' | 'want',
          orderIndex: orderIndex as number,
          funding: {
            amount: { kind: 'exact' as const, cents: cents as number },
            cadence: { kind: 'everyIncomeDay' as const },
          },
        })),
        bills: [],
        goals: [],
        horizon: 0,
        incomeDays: [{ dayKey: toDayKey('line-a', day), on: day }],
      },
      stance: 'conservative',
      overrides: { dayCents: {} },
    });
  const item = (
    itemId: string,
    tier: 'must' | 'should' | 'want',
    orderIndex: number,
    extra: Partial<PriorityItem> = {},
  ): PriorityItem => ({
    itemId,
    kind: 'envelope',
    tier,
    orderIndex,
    createdAt: 1_000,
    isRest: false,
    isDueFirst: false,
    ...extra,
  });
  const items = [
    item('must', 'must', 1),
    item('a', 'should', 1),
    item('b', 'should', 2),
    item('c', 'want', 1),
  ];
  const flat = (order: ReturnType<typeof orderPriorities>) =>
    order.sections.flatMap((section) => section.items.map((i) => i.itemId));

  assert.deepEqual(flat(orderPriorities(items, null)), ['must', 'a', 'b', 'c']);
  assert.equal(
    orderPriorities(items, null).cutIndex,
    null,
    'no draft, no line',
  );
  assert.equal(
    orderPriorities(items, draftWith(30_000)).cutIndex,
    null,
    'every pay covers everything: no line',
  );
  assert.equal(
    orderPriorities(items, draftWith(50_000)).cutIndex,
    3,
    'the line sits above the first item that is short',
  );
  assert.equal(
    orderPriorities(items, draftWith(70_000)).cutIndex,
    2,
    'a larger Must moves the line up the list',
  );
  assert.equal(
    orderPriorities(items, draftWith(40_000)).cutIndex,
    null,
    'a smaller Must moves the line away once nothing is short',
  );

  const due = orderPriorities(
    [item('late', 'should', 9, { isDueFirst: true }), ...items],
    null,
  );
  assert.deepEqual(
    due.sections[1].items.map((i) => i.itemId),
    ['late', 'a', 'b'],
    'a bill due before the next pay goes first in its tier',
  );
  assert.deepEqual(
    flat(
      orderPriorities(
        [item('rest', 'should', 0, { isRest: true }), ...items],
        null,
      ),
    ).slice(1, 4),
    ['a', 'b', 'rest'],
    'an item that asks for what is left goes last in its tier',
  );

  assert.equal(placeBetween(1, 2), 1.5);
  assert.equal(placeBetween(3, null), 4);
  assert.equal(placeBetween(null, 3), 2);
  assert.equal(placeBetween(null, null), 1);

  {
    const D = 86_400_000;
    const v = (
      id: string,
      createdAt: number,
      from: number,
      until: number | null,
      cents: number,
    ) => ({
      id,
      itemId: 'x',
      createdAt,
      effectiveFrom: from,
      effectiveUntil: until,
      payload: { cents },
    });
    assert.deepEqual(
      getVersionStretches([v('base', 1, 0, null, 80)], 'x', 10 * D),
      [{ payload: { cents: 80 }, effectiveFrom: 10 * D, effectiveUntil: null }],
      'an item with one version in force is reranked by one version',
    );
    assert.deepEqual(
      getVersionStretches(
        [v('base', 1, 0, null, 80), v('stretch', 2, 5 * D, 20 * D, 40)],
        'x',
        10 * D,
      ),
      [
        {
          payload: { cents: 40 },
          effectiveFrom: 10 * D,
          effectiveUntil: 20 * D,
        },
        { payload: { cents: 80 }, effectiveFrom: 20 * D, effectiveUntil: null },
      ],
      'a stretch in force keeps its amount and its end, and the amount after it comes back',
    );
    assert.deepEqual(
      getVersionStretches(
        [v('base', 1, 0, null, 80), v('ahead', 2, 30 * D, null, 95)],
        'x',
        10 * D,
      ),
      [
        {
          payload: { cents: 80 },
          effectiveFrom: 10 * D,
          effectiveUntil: 30 * D,
        },
        { payload: { cents: 95 }, effectiveFrom: 30 * D, effectiveUntil: null },
      ],
      'a change ahead keeps its date and amount under the new rank',
    );
  }

  const order = orderPriorities(items, null);
  const working = (should: string[], want: string[] = ['c']) => ({
    must: ['must'],
    should,
    want,
  });
  assert.deepEqual(
    planReorder(order.sections, working(['b', 'a']), new Set(['b'])),
    [{ itemId: 'b', tier: 'should', orderIndex: 0 }],
    'one move writes one version',
  );
  assert.deepEqual(
    planReorder(order.sections, working(['b'], ['a', 'c']), new Set(['a'])),
    [{ itemId: 'a', tier: 'want', orderIndex: 0 }],
    'a move to another tier changes the tier',
  );
  assert.deepEqual(
    planReorder(order.sections, working(['a', 'b']), new Set(['b'])),
    [],
    'putting an item back where it was writes nothing',
  );

  const tied = orderPriorities(
    [
      item('x', 'should', 1, { createdAt: 1 }),
      item('y', 'should', 1, { createdAt: 2 }),
      item('z', 'should', 2),
    ],
    null,
  );
  const reranked = planReorder(
    tied.sections,
    { must: [], should: ['x', 'z', 'y'], want: [] },
    new Set(['z']),
  );
  const finalIndex = new Map([
    ['x', 1],
    ['y', 1],
    ['z', 2],
    ...reranked.map((move): [string, number] => [move.itemId, move.orderIndex]),
  ]);
  assert.deepEqual(
    ['x', 'y', 'z'].sort(
      (p, q) => (finalIndex.get(p) ?? 0) - (finalIndex.get(q) ?? 0),
    ),
    ['x', 'z', 'y'],
    'neighbours that tie are ranked apart so the moved item lands between them',
  );
  assert.ok(
    reranked.some((move) => move.itemId === 'z') &&
      reranked.every((move) => move.itemId !== 'y'),
    'the moved item is written and only the smaller side of the tie is ranked again',
  );

  // Neighbours that tie, with the moved item already sorting between them, write only the moved item.
  {
    const run = orderPriorities(
      [
        item('p', 'should', 1, { createdAt: 1 }),
        item('q', 'should', 1, { createdAt: 2 }),
        item('r', 'should', 1, { createdAt: 3 }),
        item('m', 'should', 5, { createdAt: 2 }),
      ],
      null,
    );
    assert.deepEqual(
      planReorder(
        run.sections,
        { must: [], should: ['p', 'm', 'q', 'r'], want: [] },
        new Set(['m']),
      ),
      [{ itemId: 'm', tier: 'should', orderIndex: 1 }],
      'a tie the sort already settles keeps the rank and writes nothing else',
    );
  }

  // Items that ask for what is left are fixed: never in the working copy, never written.
  {
    const withRest = orderPriorities(
      [
        item('a2', 'should', 5),
        item('b2', 'should', 6),
        item('r1', 'should', 1, { isRest: true }),
        item('r2', 'should', 2, { isRest: true }),
      ],
      null,
    );
    assert.deepEqual(
      withRest.sections[1].items.map((i) => i.itemId),
      ['a2', 'b2', 'r1', 'r2'],
      'rest items sit after the movable ones whatever their rank',
    );
    assert.deepEqual(
      planReorder(
        withRest.sections,
        { must: [], should: ['b2', 'a2', 'r1', 'r2'], want: [] },
        new Set(['b2', 'r1']),
      ),
      [{ itemId: 'b2', tier: 'should', orderIndex: 4 }],
      'a rest item is neither placed nor ranked again',
    );
    assert.deepEqual(
      reconcileWorking(
        { must: [], should: ['gone', 'r1', 'b2', 'a2'], want: [] },
        withRest.sections,
        new Set(['b2']),
      ),
      { must: [], should: ['b2', 'a2'], want: [] },
      'a gone or fixed id drops out of the working copy',
    );
    const grown = orderPriorities(
      [...withRest.sections.flatMap((s) => s.items), item('n', 'should', 9)],
      null,
    );
    assert.deepEqual(
      reconcileWorking(
        { must: [], should: ['b2', 'a2'], want: [] },
        grown.sections,
        new Set(['b2']),
      ),
      { must: [], should: ['b2', 'a2', 'n'], want: [] },
      'a new item goes unmoved at the end of its tier',
    );
    assert.deepEqual(
      reconcileWorking(
        { must: [], should: ['a2', 'b2'], want: [] },
        orderPriorities(
          [
            item('a2', 'should', 5, { isDueFirst: true }),
            item('b2', 'should', 6),
          ],
          null,
        ).sections,
        new Set(),
      ),
      { must: [], should: ['b2'], want: [] },
      'an item whose due-first flips drops out',
    );
  }

  // One builder: a stretch is its own move segment, with its own dates.
  {
    const D = 86_400_000;
    const versions = [
      {
        id: 'v1',
        itemId: 'x',
        kind: 'envelope' as const,
        createdAt: 1,
        effectiveFrom: 0,
        effectiveUntil: null,
        payload: { cents: 1 },
      },
      {
        id: 'v2',
        itemId: 'x',
        kind: 'envelope' as const,
        createdAt: 2,
        effectiveFrom: 30 * D,
        effectiveUntil: null,
        payload: { cents: 2 },
      },
    ];
    const moves = buildMoves(
      [{ itemId: 'x', tier: 'want', orderIndex: 3 }],
      versions,
      10 * D,
    );
    assert.deepEqual(
      moves[0].segments.map((seg) => [
        seg.effectiveFrom,
        seg.effectiveUntil,
        seg.payload.cents,
      ]),
      [
        [10 * D, 30 * D, 1],
        [30 * D, null, 2],
      ],
      'a change ahead is its own segment',
    );
    assert.equal(moves[0].kind, 'envelope');
    assert.deepEqual(
      buildMoves(
        [{ itemId: 'none', tier: 'want', orderIndex: 3 }],
        versions,
        0,
      ),
      [],
      'an item with no version writes nothing',
    );
    const bill = {
      version: { payload: { priority: 'must' as const, orderIndex: 4 } },
    };
    const goal = {
      version: { payload: { priority: 'must' as const, orderIndex: 9 } },
    };
    assert.equal(
      getNextTierRank([bill, goal], 'must'),
      10,
      'a new item takes the highest rank across every kind',
    );
  }

  // A short day that is not the next pay: the list agrees with that day's lines and the cut sits above the first short one.
  {
    const pay = (on: number, key: string) => ({
      dayKey: toDayKey(`line-${key}`, on),
      sourceId: 'src-a',
      on,
      amount: { lowCents: 60_000, highCents: 60_000 },
    });
    const payA = pay(utc(2026, 11, 6), 'a');
    const payB = pay(utc(2026, 11, 20), 'b');
    const payC = pay(utc(2026, 12, 4), 'c');
    const bill = (itemId: string, orderIndex: number, dueOn: number) => ({
      itemId,
      createdAt: 1_000,
      priority: 'should' as const,
      orderIndex,
      amount: { lowCents: 60_000, highCents: 60_000 },
      schedule: { kind: 'once' as const, anchor: dueOn, monthDays: [] },
      ending: { onDate: null, afterCount: null },
      fundedBy: { kind: 'suggested' as const },
    });
    const bills = [
      bill('late-first', 3, utc(2026, 11, 28)),
      bill('early', 1, utc(2026, 12, 20)),
      bill('mid', 2, utc(2026, 12, 25)),
    ];
    const shortDraft = buildDraft({
      days: [payB],
      plan: {
        envelopes: [],
        bills,
        goals: [],
        horizon: utc(2027, 3, 1),
        incomeDays: [payA, payB, payC],
      },
      stance: 'conservative',
      overrides: { dayCents: {} },
    });
    const lineIds = shortDraft.lines
      .filter((line) => line.pairing === null)
      .map((line) => line.itemId);
    const items = bills.map((entry) =>
      item(entry.itemId, 'should', entry.orderIndex, {
        kind: 'bill',
        isDueFirst: isDueBeforeNext(shortDraft, entry.itemId, payC.on) ?? false,
      }),
    );
    const ordered = orderPriorities(items, shortDraft);
    const flatIds = ordered.sections.flatMap((section) =>
      section.items.map((i) => i.itemId),
    );
    assert.deepEqual(
      flatIds.filter((id) => lineIds.includes(id)),
      lineIds,
      "the list order of items with lines is the short day's line order",
    );
    const firstShort = shortDraft.lines.find(
      (line) => line.pairing === null && line.shortBy > 0,
    );
    assert.ok(firstShort, 'the day is short');
    assert.equal(
      ordered.cutIndex,
      flatIds.indexOf(firstShort?.itemId ?? ''),
      'the cut sits above the first short item',
    );
    assert.equal(
      isDueBeforeNext(shortDraft, 'not-here', payC.on),
      null,
      'a bill with no line that day has no answer',
    );
  }
}

{
  const every = (kind: Schedule['kind'], anchor: number | null): Schedule => ({
    kind,
    anchor,
    monthDays: [],
  });
  const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
  const nov = utc(2026, 11, 14);
  const NO_END: Ending = { onDate: null, afterCount: null };
  const member = (
    amount: { lowCents: number; highCents: number },
    schedule: Schedule,
    extra: Partial<{ startsOn: number; ending: typeof NO_END }> = {},
  ) => ({
    amount,
    schedule,
    startsOn: utc(2026, 1, 1),
    ending: NO_END,
    ...extra,
  });

  assert.equal(
    monthlyTotal([member(exact(5_000), every('monthly', null))], nov).total
      .highCents,
    5_000,
    'a monthly bill with no due date yet still counts in the monthly total',
  );

  assert.deepEqual(
    monthlyTotal(
      [
        member(exact(120_000), every('monthly', utc(2026, 11, 1))),
        member(exact(5_200), every('weekly', utc(2026, 11, 3))),
        member(exact(2_600), every('everyOtherWeek', utc(2026, 11, 3))),
        member(exact(1_000), every('twiceMonthly', null)),
      ],
      nov,
    ),
    {
      total: exact(150_167),
      uncounted: 0,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    'G10: each schedule counts at its monthly average, rounded once',
  );
  assert.deepEqual(
    monthlyTotal(
      [
        member(exact(9_000), every('once', utc(2026, 11, 30))),
        member(exact(7_000), every('once', utc(2026, 12, 1))),
      ],
      nov,
    ),
    {
      total: exact(0),
      uncounted: 0,
      oneTime: {
        count: 2,
        range: exact(16_000),
        dueOn: utc(2026, 11, 30),
      },
    },
    'G10: a once bill is never in the usual month; it is named beside it with its earliest day',
  );
  assert.deepEqual(
    monthlyTotal([], nov),
    {
      total: exact(0),
      uncounted: 0,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    'G10: an empty group comes to nothing',
  );

  const yearly: Schedule = {
    kind: 'everyMonths',
    anchor: utc(2027, 3, 1),
    monthDays: [],
    intervalMonths: 12,
  };
  assert.deepEqual(
    toMonthlyRange(exact(15_000), yearly),
    exact(1_250),
    'G11: a yearly payment is a twelfth of itself in a usual month',
  );
  assert.deepEqual(
    toMonthlyRange(exact(30_000), { ...yearly, intervalMonths: 3 }),
    exact(10_000),
    'G11: a payment every 3 months is a third of itself a month',
  );
  assert.deepEqual(
    toMonthlyRange(exact(10_000), every('everyOtherWeek', utc(2026, 11, 3))),
    exact(21_667),
    'G11: a fortnightly payment is 26 a year over 12, rounded once',
  );
  assert.deepEqual(
    toMonthlyRange(exact(2_500), every('weekly', utc(2026, 11, 3))),
    exact(10_833),
    'G11: a weekly payment is 52 a year over 12',
  );
  assert.deepEqual(
    toMonthlyRange(exact(1_000), every('twiceMonthly', null)),
    exact(2_000),
    'G11: twice a month doubles the payment',
  );
  assert.deepEqual(
    toMonthlyRange(
      { lowCents: 14_000, highCents: 18_000 },
      { ...yearly, intervalMonths: 2 },
    ),
    { lowCents: 7_000, highCents: 9_000 },
    'G11: a range converts at both ends',
  );
  assert.equal(
    toMonthlyRange(exact(9_000), every('once', utc(2026, 11, 30))),
    null,
    'G11: a bill paid once has no monthly figure',
  );
  assert.equal(
    toMonthlyRange(exact(9_000), every('irregular', null)),
    null,
    'G11: a bill with no fixed beat has no monthly figure',
  );
  assert.equal(
    monthlyTotal([member(exact(15_000), yearly)], nov).total.highCents,
    toMonthlyRange(exact(15_000), yearly)?.highCents,
    'G11: a row and the group total convert a bill the same way',
  );
  assert.deepEqual(
    describeBillMonthly(exact(15_000), yearly),
    { figure: '$12.50', payment: '$150 yearly' },
    'G11: a yearly bill leads with its month and names the payment',
  );
  assert.deepEqual(
    describeBillMonthly(
      exact(10_000),
      every('everyOtherWeek', utc(2026, 11, 3)),
    ),
    { figure: '$216.67', payment: '$100 every other week' },
    'G11: a fortnightly bill leads with its month and names the payment',
  );
  assert.equal(
    describeBillMonthly(exact(5_000), every('monthly', utc(2026, 11, 1))),
    null,
    'G11: a monthly bill keeps its payment as the figure',
  );
  assert.equal(
    describeBillMonthly(exact(5_000), { ...yearly, intervalMonths: 1 }),
    null,
    'G11: a bill every 1 month is monthly too',
  );
  assert.equal(
    describeBillMonthly(exact(9_000), every('once', utc(2026, 11, 30))),
    null,
    'G11: a bill paid once keeps its payment as the figure',
  );
  assert.equal(
    joinPaymentAndState('$150 yearly', 'Due Mar\u00a01st,\u00a02027'),
    '$150 yearly\u00a0· due Mar\u00a01st,\u00a02027',
    'G11: a converted row names the payment first and keeps the dot with it',
  );
  const calendarFunding = (
    cents: number,
    period: 'yearly' | 'every2Weeks' | 'monthly',
  ): FundingRule => ({
    amount: { kind: 'exact', cents },
    cadence: { kind: 'calendar', period, startsOn: null },
  });
  assert.equal(
    toMonthlyEnvelopeCents(calendarFunding(60_000, 'yearly'), 0),
    5_000,
    'G11: a yearly envelope is a twelfth of itself a month',
  );
  assert.equal(
    toMonthlyEnvelopeCents(calendarFunding(10_000, 'every2Weeks'), 0),
    monthlyTotal([], nov, [
      {
        funding: calendarFunding(10_000, 'every2Weeks'),
        startsOn: 0,
        incomeDaysPerMonth: 0,
      },
    ]).total.highCents,
    'G11: an envelope row and its group total convert a calendar beat the same way',
  );
  assert.deepEqual(
    describeEnvelopeMonthly(calendarFunding(60_000, 'yearly'), 0),
    { figure: '$50', payment: '$600 yearly' },
    'G11: a yearly envelope leads with its month and names the amount',
  );
  assert.equal(
    describeEnvelopeMonthly(calendarFunding(60_000, 'monthly'), 0),
    null,
    'G11: a monthly envelope keeps its amount as the figure',
  );
  const incomeDay = (cadence: FundingRule['cadence']): FundingRule => ({
    amount: { kind: 'exact', cents: 10_000 },
    cadence,
  });
  assert.deepEqual(
    describeEnvelopeMonthly(incomeDay({ kind: 'everyIncomeDay' }), 26 / 12),
    { figure: '$216.67', payment: '$100 every income day' },
    'G11: an envelope on every fortnightly pay reads as its month and names what each pay puts in',
  );
  assert.equal(
    toMonthlyEnvelopeCents(incomeDay({ kind: 'everyIncomeDay' }), 2),
    monthlyTotal([], nov, [
      {
        funding: incomeDay({ kind: 'everyIncomeDay' }),
        startsOn: 0,
        incomeDaysPerMonth: 2,
      },
    ]).total.highCents,
    'G11: an income-day envelope row and its group total agree',
  );
  assert.equal(
    toMonthlyEnvelopeCents(
      incomeDay({ kind: 'everyNth', n: 2, anchorDayKey: 'x' }),
      4,
    ),
    20_000,
    'G11: an every-other-income-day envelope counts half the income days',
  );
  assert.equal(
    describeEnvelopeMonthly(incomeDay({ kind: 'everyIncomeDay' }), 0),
    null,
    'G11: an income-day envelope with no regular pay to count keeps its amount',
  );
  assert.equal(
    describeEnvelopeMonthly(incomeDay({ kind: 'chosen', dayKeys: ['a'] }), 2),
    null,
    'G11: an envelope on chosen days has no monthly figure',
  );
  const idleEnvelope: FundingRule = {
    amount: { kind: 'exact', cents: 0 },
    cadence: { kind: 'none' },
  };
  assert.equal(
    toMonthlyEnvelopeCents(idleEnvelope, 2),
    0,
    'An envelope nothing goes into counts $0 a month, not as left out',
  );
  assert.equal(
    describeEnvelopeMonthly(idleEnvelope, 2),
    null,
    'An envelope nothing goes into has no monthly figure of its own',
  );
  assert.equal(
    describeFundingShort(idleEnvelope),
    'Nothing goes in for now',
    'An envelope nothing goes into says so in its row',
  );
  assert.equal(
    describeFundingShort(idleEnvelope, [], 'goal'),
    'Not saving for it yet',
    'A goal nothing goes into keeps its own words',
  );
  assert.equal(
    describeCadenceLine(idleEnvelope.cadence),
    'Nothing goes in for now',
    'An envelope nothing goes into says so where its beat would be',
  );
  assert.deepEqual(
    monthlyTotal(
      [
        member(
          { lowCents: 14_000, highCents: 18_000 },
          every('monthly', utc(2026, 11, 1)),
        ),
        member(exact(5_000), every('monthly', utc(2026, 11, 5))),
      ],
      nov,
    ),
    {
      total: { lowCents: 19_000, highCents: 23_000 },
      uncounted: 0,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    'G10: a group with a range member shows a range',
  );
  assert.deepEqual(
    monthlyTotal(
      [
        member(exact(120_000), every('monthly', utc(2026, 11, 1))),
        member(exact(18_000), every('irregular', null)),
      ],
      nov,
    ),
    {
      total: exact(120_000),
      uncounted: 1,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    'G10: a bill with no regular beat is named as left out, never counted as 0 silently',
  );
  assert.deepEqual(
    monthlyTotal(
      [
        member(exact(30_000), every('monthly', utc(2026, 1, 5)), {
          ending: { onDate: utc(2026, 10, 5), afterCount: null },
        }),
        member(exact(40_000), every('monthly', utc(2027, 1, 1)), {
          startsOn: utc(2027, 1, 1),
        }),
        member(exact(50_000), every('monthly', utc(2026, 1, 1)), {
          ending: { onDate: utc(2026, 11, 20), afterCount: null },
        }),
      ],
      nov,
    ),
    {
      total: exact(50_000),
      uncounted: 0,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    'G10: a bill that ended before the month or begins after it counts nothing; one ending in it still counts',
  );
  const envelope = (
    funding: FundingRule,
    extra: Partial<{ startsOn: number; incomeDaysPerMonth: number }> = {},
  ) => ({
    funding,
    startsOn: utc(2026, 1, 1),
    incomeDaysPerMonth: 2,
    ...extra,
  });
  const cash = (cents: number) => ({ kind: 'exact' as const, cents });
  const calendar = (
    period: 'weekly' | 'every2Weeks' | 'twiceMonthly' | 'monthly' | 'yearly',
    cents: number,
  ) =>
    envelope({
      amount: cash(cents),
      cadence: { kind: 'calendar', period, startsOn: null },
    });
  assert.deepEqual(
    monthlyTotal([], nov, [
      calendar('weekly', 5_200),
      calendar('every2Weeks', 2_600),
      calendar('twiceMonthly', 1_000),
      calendar('monthly', 10_000),
      calendar('yearly', 120_000),
    ]),
    {
      total: exact(50_167),
      uncounted: 0,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    'G11: a calendar envelope counts at its usual month: weekly x52/12, every 2 weeks x26/12, twice a month x2, monthly x1, yearly /12, rounded once',
  );
  assert.deepEqual(
    monthlyTotal(
      [member(exact(120_000), every('monthly', utc(2026, 11, 1)))],
      nov,
      [
        envelope({
          amount: cash(3_000),
          cadence: { kind: 'everyIncomeDay' },
        }),
        envelope({
          amount: cash(2_000),
          cadence: { kind: 'everyNth', n: 2, anchorDayKey: 'a' },
        }),
        envelope({
          amount: cash(900),
          cadence: { kind: 'chosen', dayKeys: [] },
        }),
        envelope({ amount: cash(900), cadence: { kind: 'none' } }),
        envelope({
          amount: { kind: 'percent', bps: 500, of: 'dayMoney' },
          cadence: { kind: 'everyIncomeDay' },
        }),
        envelope({
          amount: { kind: 'rest' },
          cadence: { kind: 'everyIncomeDay' },
        }),
      ],
    ),
    {
      total: exact(128_000),
      uncounted: 3,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    "G11: income-day envelopes count x the usual month's income days (an Nth one divided by n); one nothing goes into counts $0; chosen, percent and rest are named as left out; bills and envelopes add into one total",
  );
  assert.deepEqual(
    monthlyTotal([], nov, [
      calendar('monthly', 5_000),
      { ...calendar('monthly', 7_000), startsOn: utc(2027, 1, 1) },
      envelope({
        amount: cash(4_000),
        cadence: {
          kind: 'calendar',
          period: 'monthly',
          startsOn: utc(2027, 3, 1),
        },
      }),
    ]),
    {
      total: exact(5_000),
      uncounted: 0,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    'G11: an envelope, or a calendar rule, that begins after the month counts nothing',
  );
  assert.deepEqual(
    monthlyTotal([], nov, [
      envelope(
        { amount: cash(3_000), cadence: { kind: 'everyIncomeDay' } },
        { incomeDaysPerMonth: 0 },
      ),
    ]),
    {
      total: exact(0),
      uncounted: 1,
      oneTime: { count: 0, range: exact(0), dueOn: null },
    },
    'G11: an income-day envelope with no regular pay to count is named as left out, never $0 silently',
  );
  const line = (
    kind: Schedule['kind'],
    extra: Partial<{
      startsOn: number;
      ending: typeof NO_END;
      sourceId: string;
    }> = {},
  ) => ({
    sourceId: 'job-a',
    schedule: every(kind, utc(2026, 1, 1)),
    startsOn: utc(2026, 1, 1),
    ending: NO_END,
    ...extra,
  });
  assert.equal(
    getIncomeDaysPerMonth([line('twiceMonthly')], nov),
    2,
    'G11: a twice-a-month pay line is two income days',
  );
  assert.equal(
    getIncomeDaysPerMonth(
      [
        line('weekly'),
        line('monthly'),
        line('once'),
        line('monthly', {
          ending: { onDate: utc(2026, 10, 5), afterCount: null },
        }),
      ],
      nov,
    ),
    52 / 12 + 1,
    'G11: pay lines add at their monthly beat; a one-off or ended line adds none',
  );
  assert.equal(
    getIncomeDaysPerMonth(
      [line('weekly'), line('monthly', { sourceId: 'job-b' })],
      nov,
      'job-b',
    ),
    1,
    "G11: a rule that counts one source's pay counts only that source's income days",
  );
}

{
  const D = 86_400_000;
  const v = (
    id: string,
    createdAt: number,
    from: number,
    until: number | null,
    cents: number,
  ) => ({
    id,
    itemId: 'x',
    createdAt,
    effectiveFrom: from,
    effectiveUntil: until,
    payload: { cents },
  });
  assert.deepEqual(
    getVersionStretches([v('base', 1, 0, null, 80)], 'x', 10 * D),
    [{ payload: { cents: 80 }, effectiveFrom: 10 * D, effectiveUntil: null }],
    'an item with one version in force is one stretch',
  );
  assert.deepEqual(
    getVersionStretches(
      [v('base', 1, 0, null, 80), v('stretch', 2, 5 * D, 20 * D, 40)],
      'x',
      10 * D,
    ),
    [
      { payload: { cents: 40 }, effectiveFrom: 10 * D, effectiveUntil: 20 * D },
      { payload: { cents: 80 }, effectiveFrom: 20 * D, effectiveUntil: null },
    ],
    'a stretch in force keeps its amount and its end, and the amount after it comes back',
  );
  assert.deepEqual(
    getVersionStretches(
      [v('base', 1, 0, null, 80), v('ahead', 2, 30 * D, null, 95)],
      'x',
      10 * D,
    ),
    [
      { payload: { cents: 80 }, effectiveFrom: 10 * D, effectiveUntil: 30 * D },
      { payload: { cents: 95 }, effectiveFrom: 30 * D, effectiveUntil: null },
    ],
    'a change ahead keeps its date and amount',
  );
}

{
  const reading: ReceiptReading = {
    merchant: 'Corner Cafe',
    kind: 'RESTAURANT',
    address: null,
    date: null,
    time: null,
    currency: 'USD',
    lines: [
      { name: 'Latte', quantity: 2, unitPriceCents: 450, priceCents: 900 },
      { name: 'Bagel', quantity: 1, unitPriceCents: 350, priceCents: 350 },
    ],
    unpricedLineCount: 0,
    subtotalCents: 1_250,
    taxCents: 100,
    feesCents: 200,
    discountCents: 300,
    tipCents: 150,
    suggestedTips: [],
    totalCents: 1_400,
  };
  assert.equal(
    formatReceiptItems(reading),
    'Latte ×2  $9.00\nBagel  $3.50\nSubtotal  $12.50\nTax  $1.00\nFees  $2.00\nDiscount  -$3.00\nTip  $1.50\nTotal  $14.00',
    'items then Subtotal, Tax, Fees, Discount (negative), Tip and Total',
  );
  assert.equal(
    formatReceiptItems({ ...reading, currency: 'EUR' })?.split('\n')[0],
    'Latte ×2  EUR 9.00',
    'another currency is written with its code, never a $',
  );
  assert.ok(
    !formatReceiptItems({ ...reading, currency: 'EUR' })?.includes('$'),
    'no dollar sign on a euro receipt',
  );
  assert.equal(
    formatReceiptItems({ ...reading, currency: 'EUR' })?.split('\n')[5],
    'Discount  -EUR 3.00',
  );
  const many = {
    ...reading,
    lines: Array.from({ length: 80 }, (_, index) => ({
      name: `Item number ${index} with a fairly long name here`,
      quantity: 1,
      unitPriceCents: 100,
      priceCents: 100,
    })),
  };
  const capped = formatReceiptItems(many) ?? '';
  const cappedRows = capped.split('\n');
  assert.ok(capped.length <= 2_000, 'the cap holds');
  assert.ok(cappedRows.at(-1)?.startsWith('Total  '), 'the total always fits');
  assert.match(
    cappedRows.at(-7) ?? '',
    /^…and \d+ more items$/,
    'a cut list says how many items were left out',
  );
  assert.equal(
    countReceiptItems(capped),
    80,
    'kept items plus the ones left out count all 80',
  );
  assert.equal(
    formatReceiptItems({
      ...reading,
      lines: [],
      subtotalCents: null,
      taxCents: null,
      feesCents: null,
      discountCents: null,
      tipCents: null,
      totalCents: null,
    }),
    null,
  );
  assert.deepEqual(splitReceiptRow('Latte ×2  $9.00'), {
    name: 'Latte ×2',
    price: '$9.00',
  });
  assert.deepEqual(splitReceiptRow('Just a name'), {
    name: 'Just a name',
    price: null,
  });
  const outcome = {
    hasTotal: true,
    hasStore: true,
    hasDay: true,
    itemCount: 9,
    foreignCurrency: null,
    isTotalMissing: false,
    isDayRefused: false,
    keptAmount: false,
    keptStore: false,
  };
  assert.equal(
    describeReceiptRead(outcome),
    'Read the total, the store, the day and 9 items. Check them before you add it.',
  );
  assert.equal(
    describeReceiptRead({
      ...outcome,
      hasTotal: false,
      hasDay: false,
      isTotalMissing: true,
    }),
    'Read the store and 9 items. No total was found, so type the amount.',
  );
  assert.equal(
    describeReceiptRead({
      ...outcome,
      hasTotal: false,
      foreignCurrency: 'EUR',
    }),
    'Read the store, the day and 9 items. This receipt is in EUR, so type the amount in dollars.',
  );
}

{
  // A bill set up years ago still offers a pay to pick: payments are counted from today, not from its first due date.
  const today = utc(2026, 11, 2);
  const pays = [5, 20].flatMap((day) =>
    [11, 12].map((month) => ({
      dayKey: `pay_${month}_${day}`,
      on: utc(2026, month, day),
    })),
  );
  const oldRent: Schedule = {
    kind: 'monthly',
    anchor: utc(2021, 12, 22),
    monthDays: [22],
  };
  assert.equal(hasPaysToChoose(pays, oldRent, today), true);
  assert.equal(
    hasPaysToChoose(
      pays.filter((pay) => pay.dayKey.endsWith('_5')),
      oldRent,
      today,
    ),
    false,
  );
}

// A bill every few months: its dates, its monthly share, and saving for one due after the horizon.
{
  const everyMonths = (on: number, intervalMonths: number): Schedule => ({
    kind: 'everyMonths',
    anchor: on,
    monthDays: [],
    intervalMonths,
  });
  assert.deepEqual(
    stamps(
      occurrences(
        everyMonths(utc(2026, 11, 30), 3),
        NEVER,
        utc(2026, 11, 1),
        utc(2027, 12, 31),
      ),
    ),
    ['20261130', '20270228', '20270530', '20270830', '20271130'],
    'every 3 months keeps its day and clamps a short month',
  );
  assert.deepEqual(
    stamps(
      occurrences(
        everyMonths(utc(2028, 2, 29), 12),
        NEVER,
        utc(2028, 1, 1),
        utc(2030, 12, 31),
      ),
    ),
    ['20280229', '20290228', '20300228'],
    'yearly from a leap day lands on February 28 after it',
  );
  assert.deepEqual(
    stamps(
      occurrences(
        everyMonths(utc(2026, 6, 1), 24),
        { onDate: null, afterCount: 2 },
        utc(2026, 1, 1),
        utc(2032, 1, 1),
      ),
    ),
    ['20260601', '20280601'],
    'every 2 years stops after its count',
  );
  assert.deepEqual(
    stamps(
      occurrences(
        { kind: 'everyMonths', anchor: utc(2026, 1, 15), monthDays: [] },
        NEVER,
        utc(2026, 1, 1),
        utc(2027, 2, 1),
      ),
    ),
    ['20260115', '20270115'],
    'a schedule every few months with no gap written reads as yearly',
  );
  assert.equal(
    monthlyTotal(
      [
        {
          amount: { lowCents: 60_000, highCents: 60_000 },
          schedule: everyMonths(utc(2026, 12, 1), 6),
          startsOn: utc(2026, 1, 1),
          ending: NEVER,
        },
      ],
      utc(2026, 11, 14),
    ).total.highCents,
    10_000,
    'a bill every 6 months counts a sixth of itself in a usual month',
  );

  const pays = Array.from({ length: 27 }, (_, index) => ({
    dayKey: `pay_${index}`,
    on: utc(2026, 11, 6) + index * 14 * DAY_MS,
    amount: { lowCents: 200_000, highCents: 200_000 },
    sourceId: null,
  }));
  const horizon = utc(2027, 11, 6);
  const bill = (schedule: Schedule, fundedBy: DraftBillInput['fundedBy']) => ({
    itemId: 'insurance',
    createdAt: 1,
    priority: 'must' as const,
    orderIndex: 1,
    amount: { lowCents: 120_000, highCents: 120_000 },
    ending: NEVER,
    fundedBy,
    schedule,
  });
  const quarterly = planBillPayments(
    bill(everyMonths(utc(2027, 2, 1), 3), { kind: 'suggested' }),
    pays,
    horizon,
  );
  assert.equal(
    quarterly[0].parts.length,
    7,
    'a quarterly bill is saved for over every pay before its first due date',
  );
  assert.equal(
    quarterly[1].parts.length,
    6,
    'the next payment is saved for over the pays after the one before it',
  );
  const beyond = planBillPayments(
    bill(everyMonths(utc(2028, 11, 6), 24), { kind: 'suggested' }),
    pays,
    horizon,
  );
  const beyondCents = beyond[0].parts.reduce(
    (sum, part) => sum + part.cents,
    0,
  );
  assert.equal(
    toDayStamp(beyond[0].dueOn),
    '20281106',
    'a bill due after the horizon is still listed when it repeats every few months',
  );
  assert.equal(
    beyond[0].parts.length,
    27,
    'every pay to the horizon saves for it',
  );
  assert.ok(
    Math.abs(beyondCents - 60_000) <= 1_000,
    `the pays to the horizon carry about their share of the time (${beyondCents})`,
  );
  assert.ok(
    beyond[0].parts.every(
      (part) => Math.abs(part.cents - beyond[0].parts[0].cents) <= 1,
    ),
    'the share is spread evenly',
  );
  const farFirst = planBillPayments(
    bill(everyMonths(utc(2029, 5, 6), 3), { kind: 'suggested' }),
    pays,
    horizon,
  );
  assert.equal(
    farFirst.length > 0 && toDayStamp(farFirst[0].dueOn),
    '20290506',
    'a quarterly bill first due 18 months away is still saved for',
  );
  assert.equal(
    planBillPayments(
      bill(everyMonths(utc(2028, 11, 6), 24), { kind: 'lastBefore' }),
      pays,
      horizon,
    ).length,
    0,
    'a bill paid from the last pay before it waits until that pay is in the plan',
  );
}

// Accounts: which account pays, and what an account holds.
{
  const account = (
    id: string,
    changes: Partial<OpenAccount> = {},
  ): OpenAccount => ({
    id,
    createdAt: 1,
    updatedAt: 1,
    archivedAt: null,
    linkId: null,
    name: id,
    institution: 'Capital One',
    kind: 'checking',
    countedTowardTotal: true,
    isPullAccount: false,
    lastFour: null,
    balanceCents: null,
    balanceOn: null,
    holds: [],
    apyBps: null,
    interestDay: null,
    ...changes,
  });
  const a = account('a');
  const b = account('b', { isPullAccount: true });
  const oldPull = account('c', { isPullAccount: true, archivedAt: 5 });
  {
    const asOf = Date.UTC(2026, 10, 7, 15);
    const linked = account('linked', {
      linkId: 'l1',
      balanceCents: 100,
      balanceOn: Date.UTC(2026, 10, 1),
    });
    const unlinked = account('typed', { balanceCents: 500 });
    const waiting = account('waiting', { linkId: 'l1', balanceCents: 300 });
    const banks = [
      {
        id: 'linked',
        asOf,
        cents: 9_999,
        availableCents: 9_000,
        limitCents: null,
        hasInstantBalance: true,
      },
      {
        id: 'typed',
        asOf,
        cents: 1,
        availableCents: null,
        limitCents: null,
        hasInstantBalance: null,
      },
    ];
    const [fromBank, keptTyped, notSentYet] = withBankBalances(
      [linked, unlinked, waiting],
      banks,
    );
    assert.equal(
      fromBank.balanceCents,
      9_999,
      'a linked account takes the bank figure',
    );
    assert.equal(
      fromBank.balanceOn,
      todayAsUtcDate(asOf),
      'dated the day the bank gave it',
    );
    assert.equal(
      keptTyped,
      unlinked,
      'an account no longer linked keeps what was typed',
    );
    assert.equal(
      notSentYet.balanceCents,
      300,
      'a linked account the bank has not sent keeps its own',
    );
    assert.equal(hasBankBalance(linked, banks), true);
    assert.equal(hasBankBalance(unlinked, banks), false);
    assert.equal(hasBankBalance(waiting, banks), false);
    assert.equal(
      fromBank.balanceCents,
      9_999,
      'the posted balance stands, not the available one',
    );
    assert.equal(
      getPendingCents(banks[0]),
      999,
      'pending is posted less available',
    );
    assert.equal(
      getPendingCents(banks[1]),
      0,
      'no available figure is no pending',
    );
    assert.equal(getPendingCents(undefined), null, 'no bank figure is unknown');
    assert.equal(
      getPendingCents({ cents: 100, availableCents: 150 }),
      0,
      'available above posted (money in on hold) is never negative pending',
    );
  }
  assert.deepEqual(
    getPullAccounts([a, b, oldPull]).map((entry) => entry.id),
    ['b'],
    'only open pull accounts pull',
  );
  assert.equal(
    resolvePayFromAccountId(null, [a, b]),
    'b',
    'the one pull account pays by default',
  );
  assert.equal(
    resolvePayFromAccountId(undefined, [a, b, oldPull]),
    'b',
    'an archived pull account is not counted',
  );
  const e = account('e', { isPullAccount: true });
  assert.equal(
    resolvePayFromAccountId('e', [a, b, e]),
    'e',
    'a named open pull account wins',
  );
  assert.equal(
    resolvePayFromAccountId('a', [a, b]),
    'b',
    'a named account that no longer pulls falls back',
  );
  assert.equal(
    resolvePayFromAccountId('a', [a, b, e]),
    null,
    'a named account that no longer pulls is not kept between two pull accounts',
  );
  assert.equal(
    keepPullAccountId('a', [a, b]),
    null,
    'a saved account that no longer pulls is dropped',
  );
  assert.equal(
    keepPullAccountId('b', [a, b]),
    'b',
    'an open pull account is kept',
  );
  assert.equal(
    resolvePayFromAccountId('c', [a, b, oldPull]),
    'b',
    'a named archived account falls back',
  );
  assert.equal(
    resolvePayFromAccountId('gone', [a]),
    null,
    'no pull account means none',
  );
  assert.equal(
    resolvePayFromAccountId(null, [b, account('d', { isPullAccount: true })]),
    null,
    'two pull accounts are not guessed between',
  );
  const held = getAccountHoldings(
    account('w', { holds: ['g1', 'g2', 'g3'], balanceCents: 100_000 }),
    { byId: { g1: 40_000, g2: 25_000, other: 9 } },
  );
  assert.deepEqual(held.items, [
    { id: 'g1', cents: 40_000 },
    { id: 'g2', cents: 25_000 },
    { id: 'g3', cents: 0 },
  ]);
  assert.equal(held.heldCents, 65_000);
  assert.equal(held.unassignedCents, 35_000);
  assert.equal(
    getAccountHoldings(account('x', { holds: ['g1'], balanceCents: 10_000 }), {
      byId: { g1: 40_000 },
    }).unassignedCents,
    -30_000,
    'holding more than the balance is negative',
  );
  assert.equal(
    getAccountHoldings(account('y', { holds: ['g1'] }), { byId: { g1: 5 } })
      .unassignedCents,
    null,
    'no balance means no unassigned figure',
  );
}

// Moves to accounts.
{
  const account = (
    id: string,
    changes: Partial<OpenAccount> = {},
  ): OpenAccount => ({
    id,
    createdAt: 1,
    updatedAt: 1,
    archivedAt: null,
    linkId: null,
    name: id,
    institution: 'Capital One',
    kind: 'checking',
    countedTowardTotal: true,
    isPullAccount: false,
    lastFour: null,
    balanceCents: null,
    balanceOn: null,
    holds: [],
    apyBps: null,
    interestDay: null,
    ...changes,
  });
  const a = account('a');
  const b = account('b', { isPullAccount: true });
  const dayOn = utc(2026, 10, 5);
  const nextOn = utc(2026, 10, 19);
  const bill = (
    id: string,
    day: number,
    cents: number,
    changes: Partial<{
      paidByCardId: string | null;
      accountId: string | null;
    }> = {},
  ) => ({
    id,
    name: id,
    dueOn: utc(2026, 10, day),
    cents,
    paidByCardId: null,
    accountId: null,
    ...changes,
  });
  const card = (id: string, day: number, cents: number) => ({
    id,
    name: id,
    dueOn: utc(2026, 10, day),
    cents,
    payFromAccountId: null,
  });
  const run = (changes: Partial<Parameters<typeof getAccountMoves>[0]> = {}) =>
    getAccountMoves({
      accounts: [a, b],
      dayOn,
      nextIncomeOn: nextOn,
      payAccountId: 'a',
      today: dayOn,
      bills: [bill('Phone', 12, 8_000)],
      cards: [card('Citi', 15, 116_000)],
      ...changes,
    });
  const [both] = run();
  assert.equal(
    run().length,
    1,
    'a bill and a card pulling from B are one move',
  );
  assert.equal(both.accountId, 'b');
  assert.equal(both.fromAccountId, 'a');
  assert.equal(both.moveCents, 124_000);
  assert.equal(both.pullsCents, 124_000);
  assert.equal(both.balanceCents, null);
  assert.equal(both.byOn, utc(2026, 10, 12), 'by the earliest item');
  assert.deepEqual(
    both.items.map((item) => [item.kind, item.id]),
    [
      ['bill', 'Phone'],
      ['card', 'Citi'],
    ],
    'items are in due order',
  );
  assert.deepEqual(
    run({ today: utc(2026, 10, 13) })[0]?.items.map((item) => item.id),
    ['Citi'],
    'a payment due before today is not moved for',
  );
  assert.equal(
    run({ today: utc(2026, 10, 16) }).length,
    0,
    'nothing left to pull before the next income day asks nothing',
  );
  assert.deepEqual(
    run({
      cards: [card('Citi', 15, 116_000), card('Chase', 22, 5_000)],
    })[0].items.map((item) => item.id),
    ['Phone', 'Citi'],
    'a card due after the next income day is left out',
  );
  assert.deepEqual(
    run({
      bills: [bill('Early', 3, 1_000), bill('Phone', 12, 8_000)],
    })[0].items.map((item) => item.id),
    ['Phone', 'Citi'],
    'a bill due before the day is left out',
  );
  assert.deepEqual(
    run({ accounts: [a, { ...b, balanceCents: 200_000, balanceOn: dayOn }] }),
    [],
    'a fresh balance that covers it asks nothing',
  );
  const covering = run({
    accounts: [a, { ...b, balanceCents: 30_000, balanceOn: dayOn }],
  })[0];
  assert.equal(covering.moveCents, 94_000, 'a part cover asks the difference');
  assert.equal(covering.balanceCents, 30_000);
  assert.equal(covering.pullsCents, 124_000);
  assert.equal(
    run({
      accounts: [a, { ...b, balanceCents: 200_000, balanceOn: dayOn - DAY_MS }],
    })[0].moveCents,
    124_000,
    'a balance typed before the day is ignored',
  );
  const later = run({
    accounts: [a, { ...b, balanceCents: 10_000, balanceOn: utc(2026, 10, 13) }],
  })[0];
  assert.deepEqual(
    later.items.map((item) => item.id),
    ['Citi'],
    'items due before a fresh balance are not counted',
  );
  assert.equal(later.moveCents, 106_000);
  assert.deepEqual(
    run({
      bills: [bill('Phone', 12, 8_000, { paidByCardId: 'x' })],
      cards: [],
    }),
    [],
    'a bill charged to a card is not counted against B',
  );
  assert.deepEqual(
    run({ payAccountId: 'b' }),
    [],
    'the pay landing in B needs no move',
  );
  assert.equal(
    run({ payAccountId: 'gone' })[0].fromAccountId,
    null,
    'a pay account that is not open names no source',
  );
  assert.deepEqual(run({ accounts: [a] }), [], 'no pull account means no move');
  const two = account('c', { isPullAccount: true });
  assert.equal(
    run({
      accounts: [a, b, two],
      bills: [bill('Phone', 12, 8_000, { accountId: 'c' })],
      cards: [],
    })[0].accountId,
    'c',
    'a bill names the account it comes out of',
  );
  assert.equal(
    run({ nextIncomeOn: null, cards: [card('Citi', 30, 5_000)] })[0].items
      .length,
    2,
    'with no later income day, 31 days are covered',
  );
}

// Horizon: the pays carry what the item's money does not cover.
{
  const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
  const cost = (
    id: string,
    name: string,
    cents: number,
    anchor: number,
    schedule: 'once' | 'monthly' = 'once',
  ): HorizonCost => ({
    id,
    name,
    amount: exact(cents),
    schedule:
      schedule === 'once'
        ? { kind: 'once', anchor, monthDays: [] }
        : {
            kind: 'monthly',
            anchor,
            monthDays: [new Date(anchor).getUTCDate()],
          },
    ending: { onDate: null, afterCount: null },
    isOutside: false,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
  });
  const jan15 = utc(2027, 0, 15);
  const jan31 = utc(2027, 0, 31);
  const feb1 = utc(2027, 1, 1);
  const storage = cost('storage', 'Storage unit', 10_000, feb1, 'monthly');
  const days = [
    jan15,
    jan31,
    utc(2027, 1, 14),
    utc(2027, 1, 28),
    utc(2027, 2, 14),
  ].map((on) => ({
    dayKey: toDayKey('pay', on),
    sourceId: 'src',
    on,
    amount: exact(200_000),
  }));
  const item = (
    rest: Parameters<typeof planCostShares>[0]['rest'],
    costs: HorizonCost[],
    heldCents = 0,
    extra: Partial<Parameters<typeof planCostShares>[0]> = {},
  ) => ({
    itemId: 'moving',
    createdAt: 1_000,
    priority: 'should' as const,
    orderIndex: 1,
    rest,
    costs,
    heldCents,
    ...extra,
  });
  const draftOn = (
    on: number,
    horizonItem: ReturnType<typeof item>,
    upcoming = days,
  ) =>
    buildDraft({
      days: upcoming.filter((entry) => entry.on === on),
      plan: {
        envelopes: [],
        bills: [],
        goals: [],
        horizonItems: [horizonItem],
        horizon: utc(2027, 11, 31),
        incomeDays: upcoming,
      },
      stance: 'conservative',
      overrides: { dayCents: {} },
    });
  const costLines = (draft: ReturnType<typeof draftOn>) =>
    draft.lines.filter((line) => line.costId);

  const paysItem = item({ kind: 'pays' }, [storage]);
  assert.deepEqual(
    [jan15, jan31].map((on) =>
      costLines(draftOn(on, paysItem)).map((line) => line.cents),
    ),
    [[5_000], [5_000]],
    "a repeating cost's first payment spreads over the pays before it: Jan 15th and Jan 31st for Feb 1st",
  );
  assert.deepEqual(
    costLines(draftOn(utc(2027, 1, 14), paysItem)).map((line) => line.cents),
    [5_000],
    'and the next payment spreads over the pays after the first one',
  );
  const plans = planCostShares(
    paysItem,
    days,
    utc(2027, 11, 31),
    'conservative',
  );
  assert.ok(
    plans.slice(0, 3).every((plan) => plan.parts.length > 0),
    'every payment with pays before it has pays to carry it',
  );

  const held = item({ kind: 'pays' }, [storage], 3_000);
  const heldPlan = planCostShares(
    held,
    days,
    utc(2027, 11, 31),
    'conservative',
  )[0];
  assert.equal(
    heldPlan.coveredCents + heldPlan.parts.reduce((sum, p) => sum + p.cents, 0),
    heldPlan.totalCents,
    'covered plus the days demands equals the payment total',
  );
  assert.equal(heldPlan.coveredCents, 3_000);

  const confirmedUp = item({ kind: 'pays' }, [storage], 8_000);
  const laterShare = (horizonItem: ReturnType<typeof item>) =>
    costLines(draftOn(jan31, horizonItem))[0]?.cents ?? 0;
  assert.ok(
    laterShare(confirmedUp) < laterShare(paysItem),
    'a confirmed day raises what the item holds and lowers the later days shares',
  );
  assert.equal(laterShare(confirmedUp), 1_000);

  const onePay = item({ kind: 'onePay', dayKey: days[1].dayKey }, [storage]);
  assert.deepEqual(
    [jan15, jan31].map((on) =>
      costLines(draftOn(on, onePay)).map((line) => line.cents),
    ),
    [[], [10_000]],
    'the picked pay carries the first payment of a repeating cost',
  );
  const laterPayments = planCostShares(
    onePay,
    days,
    utc(2027, 11, 31),
    'conservative',
  );
  assert.deepEqual(
    laterPayments[1].parts.map((part) => part.day.on),
    [utc(2027, 1, 14), utc(2027, 1, 28)],
    'a later payment of a repeating cost spreads as the pays between the last payment and its own',
  );

  const movers = cost('movers', 'Movers', 60_000, utc(2027, 0, 10));
  const early = [
    {
      dayKey: toDayKey('pay', utc(2027, 0, 5)),
      sourceId: 'src',
      on: utc(2027, 0, 5),
      amount: exact(200_000),
    },
    ...days,
  ];
  const fronted = item(
    { kind: 'onePay', dayKey: days[0].dayKey },
    [movers],
    0,
    {
      paid: [
        {
          costId: 'movers',
          dueOn: utc(2027, 0, 10),
          paidOn: utc(2027, 0, 5),
          fromFreeCents: 60_000,
        },
      ],
    },
  );
  assert.deepEqual(
    costLines(draftOn(utc(2027, 0, 5), fronted, early)),
    [],
    'a payment due before the picked pay asks no earlier day',
  );
  const repaying = costLines(draftOn(jan15, fronted, early));
  assert.equal(repaying.length, 1);
  assert.equal(repaying[0].repaysFree, true);
  assert.equal(
    repaying[0].cents,
    60_000,
    "the picked day repaysFree equals the payment's fromFreeCents",
  );
  const goneFronted = item(
    { kind: 'onePay', dayKey: 'pay:gone' },
    [movers],
    0,
    {
      paid: [
        {
          costId: 'movers',
          dueOn: utc(2027, 0, 10),
          paidOn: utc(2027, 0, 5),
          fromFreeCents: 60_000,
        },
      ],
    },
  );
  const goneRepays = costLines(draftOn(jan15, goneFronted));
  assert.equal(goneRepays.length, 1);
  assert.equal(
    goneRepays[0].repaysFree,
    true,
    'a fronted payment is given back on the first coming pay when the picked pay is gone',
  );
  assert.equal(goneRepays[0].cents, 60_000);
  assert.deepEqual(
    costLines(draftOn(jan31, goneFronted)),
    [],
    'and on that pay alone',
  );
  const earlyGone = costLines(draftOn(utc(2027, 0, 5), goneFronted, early));
  assert.deepEqual(
    earlyGone,
    [],
    'a payment paid on the first coming pay is not repaid by it',
  );
  const givenBack = item(
    { kind: 'onePay', dayKey: 'pay:confirmed' },
    [movers],
    0,
    {
      paid: [
        {
          costId: 'movers',
          dueOn: utc(2027, 0, 10),
          paidOn: utc(2027, 0, 5),
          fromFreeCents: 60_000,
        },
      ],
      repaid: [{ costId: 'movers', on: utc(2027, 0, 8) }],
    },
  );
  assert.deepEqual(
    costLines(draftOn(jan15, givenBack)),
    [],
    'a give-back a confirmed day already carries is not asked again by the next pay',
  );
  assert.deepEqual(
    planCostShares(givenBack, days, utc(2027, 11, 31), 'conservative').filter(
      (plan) => plan.repays !== null,
    ),
    [],
    'and the plan has no repays line for it',
  );
  assert.equal(
    costLines(
      draftOn(
        jan15,
        item({ kind: 'onePay', dayKey: 'pay:confirmed' }, [movers], 0, {
          paid: givenBack.paid,
          repaid: [{ costId: 'movers', on: utc(2027, 0, 4) }],
        }),
      ),
    ).length,
    1,
    'a give-back dated before the mark does not count as repaying it',
  );
  const goneSpread = costLines(
    draftOn(jan15, item({ kind: 'onePay', dayKey: 'pay:gone' }, [storage], 0)),
  );
  assert.equal(
    goneSpread[0]?.reason.cadence,
    'horizonPays',
    'a pick that is gone reads as the pays, not as the pay you picked',
  );
  const withoutRepay = draftOn(
    jan15,
    item({ kind: 'onePay', dayKey: days[0].dayKey }, [movers], 0),
    early,
  );
  const withRepay = draftOn(jan15, fronted, early);
  assert.equal(
    withRepay.freeToSpend.cents,
    withoutRepay.freeToSpend.cents + 60_000,
    'a repays line goes back to Free to Spend, not to the item',
  );
  const sealed = toRecordLines(withRepay, {
    moving: { name: 'Moving', emoji: null },
    'moving:cost:movers': { name: 'Movers', emoji: null },
  });
  const sealedLine = sealed.find((line) => line.costId === 'movers');
  assert.equal(
    sealedLine?.repaysFree,
    true,
    'a record line seals its cost and what it gives back',
  );
  assert.equal(sealedLine?.name, 'Moving');
  assert.equal(sealedLine?.costName, 'Movers');
  assert.ok(
    sealed
      .filter((line) => !line.costId)
      .every((line) => line.costName === null),
    'a line that is not a cost has no cost name',
  );
  const sealedDay = [
    {
      id: 'r',
      dayId: 'd',
      createdAt: 1,
      kind: 'confirmed' as const,
      payload: {
        fingerprint: 'x',
        stance: 'conservative' as const,
        arrivedCents: 200_000,
        expectedCents: 200_000,
        freeToSpendCents: 0,
        lines: sealed,
        differences: [],
      },
    },
  ];
  const sealedDays = [
    { id: 'd', expectedOn: utc(2027, 0, 8), arrivedOn: utc(2027, 0, 8) },
  ];
  const sealedClosing = buildClosing('2027-01', null, {
    startDate: utc(2027, 0, 1),
    days: sealedDays,
    records: sealedDay,
    moves: [],
    purchases: [],
    billIds: new Set(),
  });
  const reread = decodeClosing('2027-01', encodeClosing(sealedClosing));
  assert.deepEqual(
    reread.repaid.moving,
    [{ costId: 'movers', on: utc(2027, 0, 8) }],
    'a closing seals the day that gave a fronted payment back and reads it again',
  );
  const closedProgress = deriveBillProgress(
    [],
    new Map(),
    [],
    utc(2027, 0, 1),
    reread,
  );
  assert.deepEqual(
    closedProgress.moving?.repaid,
    [{ costId: 'movers', on: utc(2027, 0, 8) }],
    'and the progress read from a closing carries it',
  );
  assert.deepEqual(
    costLines(
      draftOn(
        jan15,
        item({ kind: 'onePay', dayKey: 'pay:confirmed' }, [movers], 0, {
          paid: givenBack.paid,
          repaid: closedProgress.moving?.repaid,
        }),
      ),
    ),
    [],
    'a mark and its give-back sealed into a closing leave the next draft asking nothing',
  );
  const { repaid: dropped, ...beforeRepaid } = encodeClosing(sealedClosing);
  assert.ok(dropped !== undefined);
  assert.deepEqual(
    decodeClosing('2027-01', beforeRepaid).repaid,
    {},
    'a closing written before give-backs were sealed reads repaid as {}',
  );
  assert.deepEqual(
    sumConfirmedByItem([
      {
        id: 'r',
        dayId: 'd',
        createdAt: 1,
        kind: 'confirmed',
        payload: {
          fingerprint: 'x',
          stance: 'conservative',
          arrivedCents: 200_000,
          expectedCents: 200_000,
          freeToSpendCents: 0,
          lines: sealed,
          differences: [],
        },
      },
    ]),
    {},
    'a line that gives back to Free to Spend adds nothing to the item',
  );

  const moving = [
    cost('truck', 'Truck rental', 12_000, utc(2027, 0, 14)),
    { ...cost('movers', 'Movers', 60_000, jan15) },
    cost('deposit', 'Deposit', 25_000, utc(2027, 0, 10)),
    storage,
  ];
  const seeded = item({ kind: 'pays' }, moving, 80_000);
  const sheet = planHorizon(
    seeded,
    80_000,
    listHorizonPayments(moving, utc(2027, 11, 31), 'conservative'),
  );
  assert.deepEqual(
    planCostShares(seeded, days, utc(2027, 11, 31), 'conservative').map(
      (plan) => [plan.costId, plan.dueOn, plan.needCents],
    ),
    sheet.covers
      .filter((cover) => cover.coveredCents < cover.totalCents)
      .map((cover) => [
        cover.costId,
        cover.dueOn,
        cover.totalCents - cover.coveredCents,
      ]),
    "the pays' figures are the item sheet's covers line",
  );

  // A fronted payment is given back by the picked pay when it was paid before it, whenever it fell due.
  const dueAfterPick = cost('late', 'Late fee', 30_000, utc(2027, 0, 20));
  const frontedLate = (paidOn: number) =>
    planCostShares(
      item({ kind: 'onePay', dayKey: days[0].dayKey }, [dueAfterPick], 0, {
        paid: [
          {
            costId: 'late',
            dueOn: utc(2027, 0, 20),
            paidOn,
            fromFreeCents: 30_000,
          },
        ],
      }),
      early,
      utc(2027, 11, 31),
      'conservative',
    ).filter((plan) => plan.repays !== null);
  assert.equal(
    frontedLate(utc(2027, 0, 5)).length,
    1,
    'due after the picked pay but paid before it: the pick repays it',
  );
  assert.equal(
    frontedLate(utc(2027, 0, 16)).length,
    0,
    'paid after the picked pay: nothing to give back',
  );

  // The cost's pays that are not set by the person share what the set ones leave.
  const surgery = cost('surgery', 'Surgery', 90_000, jan31);
  const threePays = [early[0], days[0], days[1]];
  const pinned = (fixed: Record<string, number>) =>
    planCostShares(
      item({ kind: 'pays' }, [surgery], 0, { fixed: { surgery: fixed } }),
      threePays,
      utc(2027, 11, 31),
      'conservative',
    )[0].parts.map((part) => part.cents);
  assert.deepEqual(
    pinned({ [days[0].dayKey]: 60_000 }),
    [15_000, 60_000, 15_000],
    'the rest of a pinned cost is spread over its other pays, not lumped on one',
  );
  assert.deepEqual(
    pinned({
      [early[0].dayKey]: 30_000,
      [days[0].dayKey]: 30_000,
      [days[1].dayKey]: 10_000,
    }),
    [30_000, 30_000, 10_000],
    'with every pay set, what they leave stays unfunded',
  );

  // A picked pay that is no longer coming falls back to the pays.
  assert.deepEqual(
    planCostShares(
      item({ kind: 'onePay', dayKey: 'pay:gone' }, [storage]),
      days,
      utc(2027, 11, 31),
      'conservative',
    ).map((plan) => plan.parts.map((part) => part.cents)),
    plans.map((plan) => plan.parts.map((part) => part.cents)),
    'a picked pay that has gone funds like the pays do, not nobody',
  );

  // One pay carries a repeating cost's payments that both reach it: one line, the figures added.
  const lateOnePay = costLines(
    draftOn(
      utc(2027, 1, 14),
      item({ kind: 'onePay', dayKey: days[2].dayKey }, [storage]),
    ),
  );
  assert.equal(lateOnePay.length, 1, 'two payments on one pay are one line');
  assert.equal(lateOnePay[0].cents, 15_000);
  assert.equal(lateOnePay[0].cost?.totalCents, 20_000);

  // Several costs due on one day give one line each.
  const twoCosts = costLines(
    draftOn(
      jan15,
      item({ kind: 'pays' }, [
        cost('a', 'Alpha', 4_000, jan31),
        cost('b', 'Beta', 6_000, jan31),
      ]),
    ),
  );
  assert.deepEqual(
    twoCosts.map((line) => [line.costId, line.cents]),
    [
      ['a', 2_000],
      ['b', 3_000],
    ],
    'each cost on a day has its own line',
  );

  // Money a pay is told to put toward the item sits on top of what its costs ask, on that pay only.
  const extraLines = (draft: ReturnType<typeof draftOn>) =>
    draft.lines.filter((line) => line.reason.cadence === 'horizonExtra');
  const withExtra = (rest: Parameters<typeof item>[0], extra: number) =>
    item(rest, [storage], 0, { extra: { [days[0].dayKey]: extra } });
  const extraItem = withExtra({ kind: 'pays' }, 4_000);
  assert.deepEqual(
    [jan15, jan31].map((on) =>
      extraLines(draftOn(on, extraItem)).map((line) => line.cents),
    ),
    [[4_000], []],
    'the extra appears on the pay it was set for and no other',
  );
  assert.deepEqual(
    costLines(draftOn(jan15, extraItem)).map((line) => line.cents),
    costLines(draftOn(jan15, paysItem)).map((line) => line.cents),
    'the extra stacks on top of the cost shares and never takes from them',
  );
  const extraLine = extraLines(draftOn(jan15, extraItem))[0];
  assert.equal(extraLine.itemId, 'moving');
  assert.equal(extraLine.costId, null);
  assert.notEqual(
    extraLine.lineId,
    costLines(draftOn(jan15, extraItem))[0].lineId,
    'the extra has its own line id',
  );
  assert.equal(
    draftOn(jan15, extraItem).freeToSpend.cents,
    draftOn(jan15, paysItem).freeToSpend.cents - 4_000,
    'the extra leaves that pay with that much less',
  );
  assert.deepEqual(
    extraLines(draftOn(jan15, withExtra({ kind: 'pays' }, 0))),
    [],
    'zero asks nothing',
  );
  assert.deepEqual(
    extraLines(draftOn(jan15, paysItem)),
    [],
    'an item with no extra gives no extra line',
  );
  assert.deepEqual(
    draftOn(
      jan15,
      item({ kind: 'pays' }, [storage], 0, { extra: undefined }),
    ).lines.map((line) => [line.lineId, line.cents]),
    draftOn(jan15, paysItem).lines.map((line) => [line.lineId, line.cents]),
    'a day written before the extra existed is unchanged',
  );
  assert.ok(
    laterShare(item({ kind: 'pays' }, [storage], 4_000)) < laterShare(paysItem),
    'once the extra is confirmed the item holds it and later cost shares shrink',
  );
  ['later', 'outside'].forEach((kind) =>
    assert.deepEqual(
      extraLines(
        draftOn(
          jan15,
          withExtra({ kind } as Parameters<typeof item>[0], 4_000),
        ),
      ).map((line) => line.cents),
      [4_000],
      `an item whose rest is ${kind} still gets the extra`,
    ),
  );
  assert.equal(
    hashOverride({
      pairings: null,
      holdResolutions: {},
      horizonCents: { moving: 4_000 },
    }) === hashOverride({ pairings: null, holdResolutions: {} }),
    false,
    'an extra changes the day fingerprint',
  );
  assert.equal(
    hashOverride({ pairings: null, holdResolutions: {}, horizonCents: null }),
    hashOverride({ pairings: null, holdResolutions: {} }),
    'no extra leaves an old day fingerprint as it was',
  );

  // A record sealed before costs opens with the new keys, and a repays line takes nothing from the money.
  const oldLine = {
    lineId: 'l',
    itemId: 'i',
    name: 'Rent',
    emoji: null,
    tier: 'must',
    cents: 500,
    shortBy: 0,
  } as unknown as RecordLine;
  const opened = withLineDefaults({ lines: [oldLine] }).lines[0];
  assert.equal(opened.costId, null);
  assert.equal(opened.repaysFree, false);
  assert.equal(opened.costName, null, 'a legacy line opens with no cost name');
  assert.equal(
    sumLines([opened, { ...opened, cents: 900, repaysFree: true }]),
    500,
    'sumLines skips a line that gives back to Free to Spend',
  );

  // The lookahead carries nothing forward from a repays line, and flags a short cost line due before the next pay.
  const lookDay = (on: number): ComingDay => ({
    dayKey: `pay:${on}`,
    payLineId: 'pay',
    sourceId: 'src',
    on,
    sourceName: 'Acme',
    payLineName: 'Paycheck',
    amount: exact(200_000),
    stanceOverride: null,
  });
  const costLine = (
    costId: string,
    over: Record<string, unknown> = {},
  ): Draft['lines'][number] =>
    ({
      lineId: costId,
      itemId: 'moving',
      cents: 1_000,
      shortBy: 0,
      tier: 'should',
      bill: null,
      pairing: null,
      costId,
      repaysFree: false,
      cost: { costId, dueOn: jan31 },
      ...over,
    }) as unknown as Draft['lines'][number];
  const carries: LookaheadCarry[] = [];
  const looked = lookahead({
    today: utc(2027, 0, 1),
    horizon: utc(2027, 2, 1),
    days: [lookDay(jan15), lookDay(utc(2027, 1, 14))],
    bills: [],
    payments: {},
    draftOf: (_, carry) => {
      carries.push(carry);
      return {
        draft: {
          days: [],
          moneyCents: 0,
          heldCents: 0,
          freeToSpend: { cents: 0, bySource: [] },
          lines: [
            costLine('repaid', { repaysFree: true }),
            costLine('a', { shortBy: 200 }),
            costLine('b', { shortBy: 300 }),
            costLine('x', { itemId: 'trip', shortBy: 100 }),
          ],
        } as unknown as Draft,
        names: {
          moving: { name: 'Moving' },
          [getCostNameKey('moving', 'a')]: { name: 'Alpha' },
          [getCostNameKey('moving', 'b')]: { name: 'Beta' },
          trip: { name: 'Trip' },
          [getCostNameKey('trip', 'x')]: { name: 'Alpha' },
        },
      };
    },
  });
  assert.deepEqual(
    carries[1].added,
    { moving: 2_000, trip: 1_000 },
    'a cost line is held for the later days, and a repays line gives back to Free to Spend',
  );

  assert.deepEqual(
    looked.problems
      .filter((problem) => problem.on === jan15)
      .map((problem) => problem.kind === 'short' && problem.name),
    ['Alpha\u00A0· Moving', 'Alpha\u00A0· Trip', 'Beta'],
    "a short cost line due before the next pay is flagged by its cost, whatever its tier, and joined with its item only when another item's cost shares the name",
  );

  // A cost can carry its own priority; null follows its item.
  const trip = cost('trip', 'Trip', 30_000, feb1);
  const mixed = item(
    { kind: 'pays' },
    [{ ...storage, priority: 'want' }, trip],
    0,
    { priority: 'must' },
  );
  const mixedLines = costLines(draftOn(jan15, mixed));
  assert.deepEqual(
    mixedLines.map((line) => [line.costId, line.tier]).sort(),
    [
      ['storage', 'want'],
      ['trip', 'must'],
    ],
    'a Want cost inside a Must item is drafted at its own priority, and a cost with none follows its item',
  );
  const shouldInMust = item(
    { kind: 'pays' },
    [{ ...trip, priority: 'should' }],
    0,
    { priority: 'must' },
  );
  assert.equal(
    costLines(draftOn(jan15, shouldInMust))[0].tier,
    'should',
    'a Should cost inside a Must item is drafted as a Should',
  );
  const paceDay = utc(2027, 1, 1);
  const inMonths = (months: number) =>
    paceDay + months * (365.25 / 12) * DAY_MS;
  const cover = (
    costId: string,
    dueOn: number,
    totalCents: number,
    coveredCents = 0,
  ) => ({ costId, dueOn, totalCents, coveredCents });
  assert.equal(
    getHorizonPaceCents(
      [cover('trip', inMonths(6), 300_000)],
      new Set(['trip']),
      paceDay,
    ),
    50_000,
    'one cost due in six months asks a sixth of itself each month, the pace a dated goal keeps',
  );
  assert.equal(
    getHorizonPaceCents(
      [cover('trip', inMonths(6), 300_000, 120_000)],
      new Set(['trip']),
      paceDay,
    ),
    30_000,
    'money already held for it is not asked again',
  );
  assert.equal(
    getHorizonPaceCents(
      [1, 2, 3].map((k) => cover('rent', inMonths(k), 10_000)),
      new Set(['rent']),
      paceDay,
    ),
    10_000,
    'a cost paid every month asks its own amount a month, not a sum of shares',
  );
  assert.equal(
    getHorizonPaceCents(
      [
        cover('storage', inMonths(1), 20_000),
        cover('trip', inMonths(6), 300_000),
      ],
      new Set(['trip']),
      paceDay,
    ),
    50_000,
    'a cost the dial leaves out adds nothing',
  );
  assert.equal(
    getHorizonPaceCents(
      [
        cover('storage', inMonths(1), 20_000),
        cover('trip', inMonths(6), 300_000),
      ],
      new Set(['trip', 'storage']),
      paceDay,
    ),
    53_334,
    'two counted costs share one steady pace that meets both dates',
  );
  assert.equal(
    getHorizonPaceCents(
      [cover('trip', paceDay - 3 * DAY_MS, 5_000)],
      new Set(['trip']),
      paceDay,
    ),
    5_000,
    'a payment already due asks all of itself now',
  );
  assert.equal(
    getHorizonPaceCents(
      [cover('trip', inMonths(6), 300_000, 300_000)],
      new Set(['trip']),
      paceDay,
    ),
    0,
    'a cost the money held covers asks nothing',
  );
  const later = planHorizon(
    {
      rest: { kind: 'later' },
      costs: [{ ...storage, priority: 'want' }, trip],
    },
    0,
    listHorizonPayments(
      [{ ...storage, priority: 'want' }, trip],
      utc(2027, 5, 1),
      'conservative',
    ),
  );
  assert.equal(
    sumCountedShortCents(later, new Set(['trip'])),
    30_000,
    "only the counted cost's shortfall is added up",
  );
  assert.ok(
    sumCountedShortCents(later, new Set(['trip', 'storage'])) >
      sumCountedShortCents(later, new Set(['trip'])),
    'and a second counted cost adds its own',
  );
  assert.equal(
    getCostPriority({ priority: null }, 'must'),
    'must',
    'a cost with no priority is its item’s',
  );
  assert.equal(
    getCostPriority({ priority: 'should' }, 'must'),
    'should',
    'and one with its own keeps it',
  );
}

// Horizon: money moved into a bill, the share a cost brings, and the refusals.
const checkHorizonMoves = () => {
  const nov1 = utc(2026, 11, 1);
  const transfer = (
    moveId: string,
    on: number,
    fromId: string | null,
    toId: string | null,
    cents: number,
  ) => ({ moveId, on, fromId, toId, cents, isOutside: false });
  const flat = (entries: ReturnType<typeof transfer>[], id: string) =>
    (collectMovedIn(entries)[id] ?? []).map(({ cents }) => cents);

  assert.deepEqual(
    flat([transfer('a', nov1, 'moving', 'bill-1', 20_000)], 'bill-1'),
    [20_000],
    'money moved into a bill counts as set aside',
  );
  assert.deepEqual(
    flat(
      [
        transfer('a', nov1, 'moving', 'bill-1', 20_000),
        transfer('b', nov1 + DAY_MS, 'bill-1', null, 5_000),
      ],
      'bill-1',
    ),
    [15_000],
    'a transfer out of the bill takes back from what moved in',
  );
  assert.deepEqual(
    flat(
      [
        transfer('a', nov1, 'moving', 'bill-1', 20_000),
        transfer('c', nov1 + DAY_MS, 'moving', 'bill-1', 10_000),
        transfer('b', nov1 + 2 * DAY_MS, 'bill-1', 'goal', 25_000),
      ],
      'bill-1',
    ),
    [5_000],
    'the latest money in goes out first, and an earlier entry is trimmed only as far as needed',
  );
  assert.deepEqual(
    flat([transfer('b', nov1, 'bill-1', null, 5_000)], 'bill-1'),
    [],
    'a transfer out with nothing moved in leaves nothing',
  );
  assert.deepEqual(
    flat(
      [
        transfer('d', nov1 + DAY_MS, 'moving', 'bill-1', 5_000),
        transfer('b', nov1, 'bill-1', null, 6_000),
      ],
      'bill-1',
    ),
    [5_000],
    'a transfer out never takes back money that moved in after it',
  );
  assert.deepEqual(
    collectMovedIn([transfer('f', nov1, 'moving', null, 20_000)]),
    {},
    'a transfer to Free to Spend is moved into no item',
  );

  const start = utc(2026, 10, 1);
  const kinds = { moving: 'horizon', 'bill-1': 'bill' } as never;
  const startMove = (
    id: string,
    refId: string | null,
    cents: number,
    holding: 'money' | 'bill' | 'horizon',
  ) =>
    ({
      id,
      kind: 'start',
      date: start,
      refId,
      reversesMoveId: null,
      createdAt: 1,
      payload: { amountCents: cents, holding },
    }) as unknown as OpenMove;
  const moveOf = (
    id: string,
    on: number,
    fromId: string | null,
    toId: string | null,
    cents: number,
  ) =>
    ({
      id,
      kind: 'transfer',
      date: on,
      refId: fromId,
      reversesMoveId: null,
      createdAt: 2,
      payload: { fromId, toId, cents, note: null, isOutside: false },
    }) as unknown as OpenMove;
  const bases = [startMove('m', null, 100_000, 'money')];
  const paidMove = (fromFreeCents: number) =>
    ({
      id: 'paid_bill-1_1',
      kind: 'billPaid',
      date: utc(2026, 12, 1),
      refId: 'bill-1',
      reversesMoveId: null,
      createdAt: 3,
      payload: {
        amountCents: 10_000,
        paidOn: utc(2026, 12, 1),
        fromFreeCents,
      },
    }) as unknown as OpenMove;
  const into = moveOf('t1', nov1, null, 'bill-1', 10_000);
  const progress = deriveBillProgress(
    [],
    new Map(),
    [...bases, into],
    start,
    null,
  )['bill-1'];
  const held = getHeldForPayment(
    progress,
    { dueOn: utc(2026, 12, 1), amountCents: 10_000, paidOn: utc(2026, 12, 1) },
    start,
  );
  assert.equal(
    held,
    10_000,
    'a payment after the transfer uses the moved money',
  );
  const afterPay = deriveBalances({
    startDate: start,
    moves: [...bases, into, paidMove(10_000 - held)],
    records: [],
    arrivedOn: new Map(),
    kinds,
  });
  assert.equal(
    afterPay.assignedByItem['bill-1'] ?? 0,
    0,
    'the bill holds nothing once the moved money is paid out',
  );
  const outOf = moveOf('t2', nov1 + DAY_MS, 'bill-1', null, 4_000);
  const afterOut = deriveBillProgress(
    [],
    new Map(),
    [...bases, into, outOf],
    start,
    null,
  )['bill-1'];
  assert.equal(
    afterOut.funded.reduce((sum, { cents }) => sum + cents, 0),
    6_000,
    'a transfer out of the bill lowers what progress counts as set aside',
  );
  const toFree = deriveBalances({
    startDate: start,
    moves: [
      ...bases,
      startMove('h', 'moving', 30_000, 'horizon'),
      moveOf('t3', nov1, 'moving', null, 30_000),
    ],
    records: [],
    arrivedOn: new Map(),
    kinds,
  });
  assert.deepEqual(
    [toFree.assignedByItem.moving ?? 0, toFree.freeToSpendCents],
    [0, 100_000],
    'a transfer to Free to Spend empties the item and leaves the money on hand',
  );

  const dueFeb = utc(2027, 2, 1);
  const monthly = {
    itemId: 'bill-1',
    createdAt: 1,
    priority: 'should' as const,
    orderIndex: 1,
    amount: { lowCents: 10_000, highCents: 10_000 },
    schedule: {
      kind: 'monthly' as const,
      anchor: utc(2026, 12, 1),
      monthDays: [1],
    },
    ending: NEVER,
    fundedBy: { kind: 'suggested' as const },
    progress: {
      funded: [{ dayKey: 'moved_t1', on: nov1, cents: 35_000, isMoved: true }],
      paid: [],
    },
  } satisfies DraftBillInput;
  const weekly = Array.from({ length: 16 }, (_, week) => {
    const on = utc(2026, 11, 10) + week * 7 * DAY_MS;
    return { dayKey: `pay_${toDayStamp(on)}`, on };
  });
  const windows = planBillPayments(monthly, weekly, dueFeb + 10 * DAY_MS).slice(
    0,
    3,
  );
  assert.deepEqual(
    windows.map(({ fundedCents }) => fundedCents),
    [35_000, 25_000, 15_000],
    'a surplus moved in carries to each next payment',
  );
  assert.deepEqual(
    windows.map(({ parts }) =>
      parts.reduce((sum, part) => sum + part.cents, 0),
    ),
    [0, 0, 0],
    'and the pays ask nothing while the surplus covers them',
  );
  const fromStart = planBillPayments(
    {
      ...monthly,
      progress: {
        funded: [{ dayKey: START_DAY_KEY, on: nov1, cents: 35_000 }],
        paid: [],
      },
    },
    weekly,
    dueFeb + 10 * DAY_MS,
  ).slice(0, 3);
  assert.deepEqual(
    fromStart.map(({ fundedCents }) => fundedCents),
    [35_000, 25_000, 15_000],
    'what a bill held on the start day carries to each next payment like money moved in',
  );

  const cost = (
    id: string,
    cents: number,
    over: Record<string, unknown> = {},
  ) => ({
    id,
    name: id,
    amount: { lowCents: cents, highCents: cents },
    schedule: {
      kind: 'monthly' as const,
      anchor: utc(2027, 2, 1),
      monthDays: [1],
    },
    ending: { onDate: null, afterCount: 2 },
    isOutside: false,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
    ...over,
  });
  const item = {
    rest: { kind: 'later' as const },
    costs: [
      cost('storage', 10_000),
      cost('movers', 30_000, { ending: { onDate: null, afterCount: 1 } }),
    ],
  };
  const horizonOn = utc(2027, 12, 31);
  const payments = listHorizonPayments(
    item.costs as never,
    horizonOn,
    'conservative',
  );
  assert.equal(
    getCostShare(item, 'storage', 100_000, payments),
    70_000,
    'the cost brings what the item holds less what its other open costs still need',
  );
  assert.equal(
    getCostShare(item, 'storage', 20_000, payments),
    0,
    'it brings nothing when the other costs need everything held',
  );
  assert.equal(
    getCostShare(item, 'storage', -5_000, payments),
    0,
    'and never a negative amount',
  );
  const withOutside = {
    costs: [item.costs[0], cost('movers', 30_000, { isOutside: true })],
  };
  assert.equal(
    getCostShare(
      withOutside,
      'storage',
      50_000,
      listHorizonPayments(
        withOutside.costs as never,
        horizonOn,
        'conservative',
      ),
    ),
    50_000,
    'an outside cost needs nothing from the item',
  );
  assert.equal(
    hasOtherOpenCost(item, 'storage', utc(2026, 11, 4), 'conservative'),
    true,
    'another live cost with a payment to come is open',
  );
  assert.equal(
    hasOtherOpenCost(
      {
        costs: [item.costs[0], cost('movers', 30_000, { becameBillId: 'x' })],
      },
      'storage',
      utc(2026, 11, 4),
      'conservative',
    ),
    false,
    'a cost that is already a bill is not open',
  );
  assert.equal(
    hasOtherOpenCost(
      {
        costs: [
          item.costs[0],
          cost('far', 100, {
            schedule: { kind: 'once', anchor: utc(2033, 1, 1), monthDays: [] },
            ending: { onDate: null, afterCount: null },
          }),
        ],
      },
      'storage',
      utc(2026, 11, 4),
      'conservative',
    ),
    true,
    'a payment beyond the lookahead still counts as open',
  );

  const storagePayments = listCostPayments(
    item.costs[0] as never,
    horizonOn,
    'conservative',
  );
  assert.equal(
    getMakeBillBlock(storagePayments, utc(2026, 11, 4)),
    null,
    'a cost with its next payment ahead can be made a bill',
  );
  assert.deepEqual(
    getMakeBillBlock(storagePayments, utc(2027, 2, 10)),
    { kind: 'pastDue', dueOn: utc(2027, 2, 1) },
    'a next payment before today asks to be paid first',
  );
  const laterMark: CostPaidEntry = {
    moveId: 'm',
    costId: 'r',
    dueOn: utc(2027, 3, 1),
    amountCents: 10_000,
    paidOn: utc(2027, 3, 1),
    fromFreeCents: 0,
    mark: 'item',
    purchaseId: null,
    fromGoalCents: 0,
    goalId: null,
    isPart: false,
    closesParts: false,
  };
  assert.deepEqual(
    getMakeBillBlock(
      listCostPayments(
        cost('r', 10_000, {
          ending: { onDate: null, afterCount: null },
        }) as never,
        utc(2027, 6, 1),
        'conservative',
        [laterMark],
      ),
      utc(2026, 11, 4),
    ),
    { kind: 'laterPaid', dueOn: utc(2027, 3, 1) },
    'a later payment already marked paid has to be taken back first',
  );
  assert.equal(
    getMadeBillId('item', 'cost'),
    'bill_item_cost',
    'a cost makes one bill, whoever makes it',
  );

  const legacy = readHorizon({
    name: 'Old',
    emoji: null,
    priority: 'should',
    costs: [
      {
        id: 'c',
        name: 'Old cost',
        amount: { lowCents: 100, highCents: 100 },
        schedule: { kind: 'once', anchor: utc(2027, 1, 1), monthDays: [] },
        note: null,
      },
    ],
  } as never);
  assert.deepEqual(
    [legacy.costs[0].becameBillId, legacy.costs[0].becameBillOn],
    [null, null],
    'a cost saved before Make it a bill reads as not a bill',
  );
  assert.equal(
    legacy.costs[0].priority,
    null,
    'a cost saved before it had its own priority follows its item',
  );
};
checkHorizonMoves();

// Where your cash is (Issue 61).
{
  const account = (
    id: string,
    changes: Partial<OpenAccount> = {},
  ): OpenAccount => ({
    id,
    createdAt: 1,
    updatedAt: 1,
    archivedAt: null,
    linkId: null,
    name: id,
    institution: 'Capital One',
    kind: 'checking',
    countedTowardTotal: true,
    isPullAccount: false,
    lastFour: null,
    balanceCents: null,
    balanceOn: null,
    holds: [],
    apyBps: null,
    interestDay: null,
    ...changes,
  });
  const balances = {
    assignedByItem: { g1: 20_000, g2: 30_000, e1: 11_000, e2: 4_000 },
    assignedToBillsCents: 10_000,
    assignedToHorizonCents: 5_000,
    assignedToCardsCents: 7_000,
    assignedToEnvelopesCents: 15_000,
  };
  const charge = (
    amountCents: number,
    accountId: string | null,
    changes: { source?: 'link' | 'manual'; status?: 'pending' | 'posted' } = {},
  ) => ({
    source: 'link' as const,
    status: 'pending' as const,
    amountCents,
    accountId,
    ...changes,
  });
  const base = {
    accounts: [
      account('a', { linkId: 'l', balanceCents: 1 }),
      account('b', { balanceCents: 50_000 }),
      account('c', {
        countedTowardTotal: false,
        balanceCents: 900_000,
        holds: ['g2', 'e2'],
      }),
    ],
    bankBalances: { a: 100_000 },
    balances,
    goalIds: ['g1', 'g2'],
    envelopeIds: ['e1', 'e2'],
    purchases: [],
  };
  const sumParts = (p: ReturnType<typeof getCashPosition>) =>
    p.committedCents +
    p.envelopesCents +
    (p.freeCents ?? 0) -
    p.overAssignedCents;

  const position = getCashPosition({
    ...base,
    purchases: [
      charge(2_500, 'a'),
      charge(4_000, null),
      charge(3_000, 'c'),
      charge(1_000, 'a', { status: 'posted' }),
      charge(-900, 'a'),
      charge(800, 'a', { source: 'manual' }),
    ],
  });
  assert.equal(position.cashCents, 150_000, 'counted accounts only');
  assert.deepEqual(
    position.accounts.map((entry) => [entry.id, entry.cents, entry.isBank]),
    [
      ['a', 100_000, true],
      ['b', 50_000, false],
    ],
    'the bank figure wins over the typed one for a linked account',
  );
  assert.equal(
    position.goalsCents,
    20_000,
    "a left-out account's goals are not committed",
  );
  assert.equal(
    position.pendingCents,
    2_500,
    'a pending charge on a counted account counts; a card, an uncounted account, a posted, a refund and a typed one do not',
  );
  assert.equal(
    position.committedCents,
    10_000 + 20_000 + 5_000 + 7_000 + 2_500,
  );
  assert.equal(
    position.envelopesCents,
    11_000,
    "a left-out account's envelopes are not taken off the cash that counts",
  );
  assert.deepEqual(position.leftOut, ['c'], 'a left-out account is named');
  assert.equal(position.freeCents, 150_000 - 44_500 - 11_000);
  assert.equal(position.overAssignedCents, 0);
  assert.equal(
    sumParts(position),
    position.cashCents,
    'the parts add up to the cent',
  );

  const over = getCashPosition({
    ...base,
    accounts: [account('b', { balanceCents: 30_000 })],
    goalIds: ['g1'],
    envelopeIds: ['e1'],
  });
  assert.equal(over.freeCents, 0);
  assert.equal(
    over.overAssignedCents,
    10_000 + 20_000 + 5_000 + 7_000 + 15_000 - 30_000,
  );
  assert.equal(
    sumParts(over),
    over.cashCents,
    'over-assigned parts add up too',
  );

  const unknown = getCashPosition({
    ...base,
    accounts: [
      account('b', { balanceCents: 50_000 }),
      account('n'),
      account('m', { linkId: 'l' }),
    ],
    bankBalances: {},
  });
  assert.deepEqual(
    unknown.accounts.map((entry) => [entry.id, entry.cents]),
    [
      ['b', 50_000],
      ['n', null],
      ['m', null],
    ],
    'an account with no balance is listed with none',
  );
  assert.equal(
    unknown.cashCents,
    null,
    'an account that counts with no balance leaves the cash unknown, never short',
  );
  assert.equal(unknown.freeCents, null, 'and what is free with it');
  assert.equal(unknown.overAssignedCents, 0, 'so nothing reads as over');
  assert.equal(
    getCashPosition({
      ...base,
      accounts: [account('x', { linkId: 'l', balanceCents: 7_000 })],
      bankBalances: {},
    }).cashCents,
    7_000,
    'a linked account with no bank figure yet falls back to the typed one',
  );
}

const checkRulePlacements = () => {
  const rule = (id: string, over: Partial<OpenRule>): OpenRule => ({
    id,
    createdAt: 1,
    updatedAt: 1,
    merchantKey: null,
    merchantName: null,
    category: null,
    cardId: null,
    target: 'e-main',
    ...over,
  });
  const before: OpenPurchase = {
    id: 'p',
    date: 86_400_000,
    source: 'manual',
    status: null,
    accountId: null,
    notSameAs: null,
    incomeDayId: null,
    assignedBy: null,
    pairedWithId: null,
    pairKind: null,
    cardPaymentMoveId: null,
    tickedDayKey: null,
    emailEventId: null,
    emailWaiting: null,
    emailWaitUntil: null,
    wasPending: null,
    category: null,
    ruleId: null,
    needsHome: false,
    createdAt: 1,
    updatedAt: 1,
    amountCents: 4_000,
    merchant: 'Safeway',
    label: null,
    note: null,
    refundOfId: null,
    paidByCardId: null,
    link: null,
    receiptText: null,
    expenseId: null,
    lines: [],
  };
  const merchantRule = rule('m', {
    merchantKey: 'safeway',
    merchantName: 'Safeway',
    target: 'e-merchant',
  });
  const kindCardRule = rule('kc', {
    category: 'FOOD',
    cardId: 'c1',
    target: 'e-kc',
  });
  const kindRule = rule('k', { category: 'FOOD', target: 'e-kind' });
  const cardRule = rule('c', { cardId: 'c1', target: 'e-card' });
  const all = [cardRule, kindRule, kindCardRule, merchantRule];
  const fact = (
    merchant: string | null,
    category: string | null,
    cardId: string | null,
  ) => ({ merchant, category, cardId });
  assert.equal(
    findRule(fact('Safeway', 'FOOD', 'c1'), all)?.rule.id,
    'm',
    'a merchant rule beats the rest',
  );
  assert.equal(
    findRule(fact('Chipotle', 'FOOD', 'c1'), all)?.rule.id,
    'kc',
    'a rule whose kind and card both fit beats a kind alone',
  );
  assert.equal(
    findRule(fact('Chipotle', 'FOOD', 'c2'), [cardRule, kindRule])?.rule.id,
    'k',
    'a kind beats a card',
  );
  assert.equal(
    findRule(fact('Chipotle', 'GAS', 'c1'), [kindRule, cardRule])?.rule.id,
    'c',
    'a card rule is the last resort',
  );
  assert.equal(
    findRule(fact('Chipotle', 'GAS', 'c2'), all),
    null,
    'nothing fits, nothing is chosen',
  );
  assert.equal(
    findRule(fact('SAFEWAY #12', null, null), [merchantRule])?.rule.id === 'm',
    false,
    'a different store name is not the merchant',
  );
  assert.equal(
    findRule(fact(null, null, null), [rule('empty', {})]),
    null,
    'a rule that looks at nothing fits nothing',
  );
  assert.equal(
    findRule(fact('Amazon', 'FOOD', 'c2'), [kindRule]),
    null,
    'a broad merchant escapes a kind rule',
  );
  assert.equal(
    findRule(fact('Amazon', 'FOOD', 'c2'), [kindCardRule]),
    null,
    'also the kind tick of a rule that ticks a card',
  );
  assert.equal(
    findRule(fact('Amazon', 'FOOD', 'c1'), [cardRule])?.rule.id,
    'c',
    'but a card rule still fits it',
  );
  assert.equal(
    findRule(fact("BJ's Wholesale Club Fuel", 'GAS', 'c1'), [kindCardRule])
      ?.rule.id,
    'kc',
    'each tick catches on its own: everything on the card, even a broad store',
  );
  assert.equal(
    findRule(fact('Chipotle', 'FOOD', 'c2'), [kindCardRule])?.rule.id,
    'kc',
    'and the kind of place on any card',
  );
  assert.equal(
    findRule(fact('Chipotle', 'GAS', 'c2'), [kindCardRule]),
    null,
    'a purchase that fits neither tick is not caught',
  );
  assert.equal(
    describeRule(
      { ...kindCardRule, target: 'e-kc' },
      { envelope: 'Gas', card: 'Citi' },
    ),
    'Food on any card, and everything on Citi, go to Gas',
    'a rule with both ticks reads as two catches',
  );
  assert.equal(
    describeRule(
      { ...kindCardRule, target: 'e-kc' },
      { envelope: 'Gas', card: 'Citi', isCardLeftOut: true },
    ),
    'Food on any card, and everything on this card, go to Gas',
    'and keeps the card under its heading',
  );
  assert.equal(
    findRule(fact('Chipotle', 'GAS', 'c1'), [
      { ...kindCardRule, createdAt: 2 },
      { ...cardRule, createdAt: 1 },
    ])?.rule.id,
    'c',
    'two rules that fit by the card alone: the older one wins',
  );
  assert.equal(
    describeRule(cardRule, { envelope: 'Gas', card: 'Citi' }),
    'Everything on Citi goes to Gas',
    'a card alone reads as everything on it',
  );
  assert.equal(
    describeRule(cardRule, {
      envelope: 'Gas',
      card: 'Citi',
      isCardLeftOut: true,
    }),
    'Everything goes to Gas',
    'and under its heading needs no card',
  );
  assert.equal(
    describeRule(rule('g', { category: 'GAS' }), {
      envelope: 'Fuel',
      card: null,
    }),
    'Gas goes to Fuel',
    'a kind alone reads on its own',
  );
  assert.equal(
    describeRule(kindCardRule, { envelope: 'Gas', card: null }),
    'Food on any card, and everything on a card, go to Gas',
    'a missing card name still reads',
  );
  assert.deepEqual(
    describeRuleParts(kindCardRule, {
      envelope: 'Gas',
      card: 'Citi',
      isCardLeftOut: true,
    }),
    {
      subject: 'Food on any card, and everything on this card',
      outcome: 'Go to Gas',
    },
    'a rule row splits what it catches from where it goes',
  );
  assert.deepEqual(
    describeRuleParts(
      rule('v2', {
        merchantKey: 'corner shop',
        merchantName: 'Corner Shop',
        target: RULE_VARIES,
      }),
      { envelope: '', card: null },
    ),
    { subject: 'Corner Shop', outcome: 'Ask which envelope each time' },
    'and a rule that asks says so on its second line',
  );
  {
    const live = new Set(['e-kc', 'e-card', 'e-kind']);
    const covered = findCoveringRules(
      fact("BJ's Wholesale Club Fuel", 'GAS', 'c1'),
      [
        { ...kindCardRule, category: 'GAS', createdAt: 2 },
        { ...cardRule, id: 'c-old', createdAt: 1 },
      ],
      live,
    );
    assert.equal(
      covered.card?.id,
      'c-old',
      'a card tick an older rule already catches is covered by that rule',
    );
    assert.equal(
      covered.kind,
      null,
      'a broad store is never covered by a kind of place',
    );
    const kindCovered = findCoveringRules(
      fact('Shell', 'GAS', 'c2'),
      [
        { ...kindCardRule, category: 'GAS' },
        rule('m', { merchantKey: 'shell', merchantName: 'Shell' }),
      ],
      live,
    );
    assert.equal(
      kindCovered.kind?.id,
      'kc',
      'a two-tick rule covers the kind on any card',
    );
    assert.equal(
      kindCovered.card,
      null,
      'but not a card it does not name, and a merchant rule covers no tick',
    );
    const ended = findCoveringRules(
      fact('Shell', 'FOOD', 'c1'),
      [cardRule, kindRule, rule('cv', { cardId: 'c1', target: RULE_VARIES })],
      new Set(['e-kind']),
    );
    assert.equal(
      ended.card,
      null,
      'a rule whose envelope ended, or that asks, covers nothing',
    );
    assert.equal(ended.kind?.id, 'k', 'while a live one still does');
  }
  const variesRule = rule('v', {
    merchantKey: 'corner shop',
    merchantName: 'Corner Shop',
    target: RULE_VARIES,
  });
  assert.equal(
    findRule(fact('Corner Shop', 'FOOD', null), [variesRule, kindRule])?.isAsk,
    true,
    'a merchant that varies asks',
  );
  assert.equal(
    isBroadMerchant('corner shop', [variesRule]),
    true,
    'a varies merchant is broad',
  );
  assert.equal(isBroadMerchant('corner shop', [kindRule]), false);
  assert.equal(
    findRule(fact('Safeway', null, null), [
      { ...merchantRule, id: 'old', category: null, cardId: null },
    ])?.rule.id,
    'old',
    'an old merchant-only rule still fits',
  );

  const waitingCharge = (
    id: string,
    over: Partial<OpenPurchase>,
  ): OpenPurchase => ({
    ...before,
    id,
    source: 'link' as const,
    needsHome: true,
    lines: [],
    amountCents: 2_500,
    merchant: 'Safeway',
    ...over,
  });
  const ids = new Set(['e-merchant', 'e-kind']);
  const placed = findRulePlacements(
    [
      waitingCharge('ok', {}),
      waitingCharge('deposit', { amountCents: -2_500 }),
      waitingCharge('hand', { assignedBy: 'person' }),
      waitingCharge('paired', { pairedWithId: 'x' }),
      waitingCharge('income', { incomeDayId: 'd' }),
      waitingCharge('typed', { source: 'manual' as const }),
    ],
    [],
    [merchantRule],
    ids,
  );
  assert.deepEqual(
    placed.map((entry) => entry.purchase.id),
    ['ok'],
    'only a waiting charge nobody has touched is placed',
  );
  assert.deepEqual(
    findRulePlacements(
      [
        waitingCharge('mail', { source: 'email' as const }),
        waitingCharge('mail-hand', {
          source: 'email' as const,
          assignedBy: 'person',
        }),
        waitingCharge('mail-placed', {
          source: 'email' as const,
          needsHome: false,
        }),
      ],
      [],
      [merchantRule],
      ids,
    ).map((entry) => entry.purchase.id),
    ['mail'],
    'a rule places a purchase read from email like a bank charge',
  );
  assert.deepEqual(
    findRulePlacements(
      [waitingCharge('ok', {}), waitingCharge('other', {})],
      [],
      [merchantRule],
      ids,
      new Set(['ok']),
    ).map((entry) => entry.purchase.id),
    ['other'],
    'a bank charge a waiting email is or may be is left to the pair',
  );
  assert.deepEqual(
    findRulePlacements(
      [waitingCharge('ok', {})],
      [],
      [merchantRule],
      new Set(),
    ),
    [],
    'a rule whose envelope is gone places nothing',
  );
  assert.deepEqual(
    findRulePlacements(
      [waitingCharge('ok', {})],
      [],
      [{ ...merchantRule, target: RULE_VARIES }],
      ids,
    ),
    [],
    'a rule that asks places nothing',
  );

  const planDay = Date.UTC(2026, 10, 9);
  const planInput = (
    charges: OpenPurchase[],
    over: Partial<Parameters<typeof planRulePlacements>[0]> = {},
  ): Parameters<typeof planRulePlacements>[0] => ({
    level: 'link',
    today: planDay,
    needsHome: charges,
    purchases: [],
    rules: [merchantRule],
    matchBills: [],
    accounts: [],
    spill: {
      trackingPeriods: [
        { from: planDay - 90 * LINK_DAY_MS, to: null, linkedFrom: null },
      ],
      envelopes: [
        {
          item: { id: 'e-merchant' },
          version: { payload: { spillTo: [] } },
        },
      ] as unknown as Parameters<
        typeof planRulePlacements
      >[0]['spill']['envelopes'],
      assignedByItem: () => ({ 'e-merchant': 10_000 }),
    },
    twinHeld: new Set<string>(),
    isLinkHistory: () => false,
    ...over,
  });
  const planned = (
    charges: OpenPurchase[],
    postedOnly: boolean,
    over: Partial<Parameters<typeof planRulePlacements>[0]> = {},
  ) =>
    planRulePlacements(planInput(charges, over), { postedOnly }).map(
      ({ purchase }) => purchase.id,
    );
  const posted = waitingCharge('posted', { status: 'posted' as const });
  const pending = waitingCharge('pending', { status: 'pending' as const });
  assert.deepEqual(
    planned([posted, pending], false),
    ['posted', 'pending'],
    'the phone places a pending charge too',
  );
  assert.deepEqual(
    planned([posted, pending], true),
    ['posted'],
    'a posted-only pass leaves a pending charge until it posts',
  );
  assert.deepEqual(
    planned([posted, waitingCharge('mine', { assignedBy: 'person' })], false),
    ['posted'],
    'a charge the person placed is untouched',
  );
  const bill = {
    id: 'safeway-bill',
    name: 'Safeway',
    since: planDay - 60 * LINK_DAY_MS,
    paysItself: true,
    cardId: 'c1',
    accountId: null,
    merchantKeys: [],
    sourceKeys: [],
    payments: [
      {
        dueOn: planDay - LINK_DAY_MS,
        lowCents: 2_500,
        highCents: 2_500,
        paid: null,
      },
    ],
    undoneDueOn: [],
  };
  const onCard = (id: string, date: number) =>
    waitingCharge(id, { paidByCardId: 'c1', date });
  assert.deepEqual(
    planned([onCard('bill-held', planDay - LINK_DAY_MS)], false, {
      matchBills: [bill],
    }),
    [],
    'a charge a bill that pays itself is waiting for is left to the bill',
  );
  assert.deepEqual(
    planned([onCard('bill-held', planDay - LINK_DAY_MS)], false),
    ['bill-held'],
    'the same charge is placed once no bill is waiting for it',
  );
  assert.deepEqual(
    planned([posted, waitingCharge('twin', {})], false, {
      twinHeld: new Set(['twin']),
    }),
    ['posted'],
    'a charge a waiting emailed purchase is or may be is left to the pair',
  );
  assert.deepEqual(
    planned([posted, waitingCharge('old', {})], false, {
      isLinkHistory: (purchase) => purchase.id === 'old',
    }),
    ['posted'],
    'bank history is never placed',
  );
  assert.deepEqual(
    planRulePlacements(planInput([posted]), { postedOnly: false })[0].lines,
    [{ envelopeId: 'e-merchant', cents: 2_500, via: 'chosen' }],
    'a charge the envelope covers is one chosen line',
  );

  const own = (
    id: string,
    date: number,
    envelopeId: string,
    over: Partial<OpenPurchase> = {},
  ): OpenPurchase => ({
    ...before,
    id,
    date,
    source: 'link' as const,
    lines: [{ envelopeId, cents: 4_000, via: 'chosen' as const }],
    ...over,
  });
  const three = [own('a', 3, 'x'), own('b', 2, 'x'), own('c', 1, 'x')];
  assert.deepEqual(
    findPlacementRun('safeway', three, []),
    { envelopeId: 'x', purchaseIds: ['a', 'b', 'c'] },
    'three in a row to one envelope',
  );
  assert.equal(
    findPlacementRun('safeway', [...three.slice(0, 2), own('c', 1, 'y')], []),
    null,
    'a different envelope breaks the run',
  );
  assert.equal(
    findPlacementRun(
      'safeway',
      [...three.slice(0, 2), own('c', 1, 'x', { assignedBy: 'auto' })],
      [],
    ),
    null,
    'a placement by a rule is not theirs',
  );
  assert.equal(
    findPlacementRun('safeway', three, [merchantRule]),
    null,
    'no suggestion once a rule names the merchant',
  );

  const chains = { 'e-merchant': ['e-spare'] };
  const rulePlaced = resolveSpill(
    [{ envelopeId: 'e-merchant', cents: 2_500, via: 'chosen' as const }],
    { 'e-merchant': 1_000, 'e-spare': 5_000 },
    chains,
  );
  assert.deepEqual(
    rulePlaced,
    resolveSpill(
      [{ envelopeId: 'e-merchant', cents: 2_500, via: 'chosen' as const }],
      { 'e-merchant': 1_000, 'e-spare': 5_000 },
      chains,
    ),
    'a rule-placed overspend splits exactly as one added by hand',
  );
  assert.equal(
    rulePlaced.reduce((sum, line) => sum + line.cents, 0),
    2_500,
    'and the split still adds up',
  );
  assert.equal(rulePlaced.length, 2, 'the chain pays what the envelope cannot');
};
checkRulePlacements();

// A goal linked to a Horizon event: the walk covers each cost from the goal first, a payment takes from the goal then the event, and the nudge asks as the date nears.
{
  const jan1 = utc(2027, 0, 1);
  const jan15 = utc(2027, 0, 15);
  const mar1 = utc(2027, 2, 1);
  const exact = (cents: number) => ({ lowCents: cents, highCents: cents });
  const once = (id: string, cents: number, on: number): HorizonCost => ({
    id,
    name: id,
    amount: exact(cents),
    schedule: { kind: 'once', anchor: on, monthDays: [] },
    ending: { onDate: null, afterCount: null },
    isOutside: false,
    pricedOn: null,
    endsAfter: null,
    becameBillId: null,
    becameBillOn: null,
    priority: null,
    note: null,
    hasNoDate: false,
  });
  const suit = once('suit', 30_000, jan15);
  const venue = once('venue', 100_000, mar1);
  const end = utc(2027, 11, 31);
  const payments = listHorizonPayments([venue, suit], end, 'conservative');
  const cover = {
    goalId: 'g1',
    heldCents: 20_000,
    contributions: [
      { on: utc(2027, 0, 10), cents: 15_000 },
      { on: utc(2027, 1, 10), cents: 120_000 },
    ],
  };

  assert.equal(
    getGoalBalanceAt(cover, jan1),
    20_000,
    'the goal holds what it holds before any planned day',
  );
  assert.equal(
    getGoalBalanceAt(cover, jan15),
    35_000,
    'and what the plan has put in through the day',
  );
  assert.equal(
    getGoalBalanceAt(
      { goalId: 'g1', heldCents: -500, contributions: [] },
      jan15,
    ),
    0,
    'a negative balance covers nothing',
  );

  const without = planHorizon(
    { rest: { kind: 'later' }, costs: [suit, venue] },
    0,
    payments,
  );
  assert.equal(
    without.covers.every((cover) => cover.coveredCents === 0),
    true,
    'with no goal and no money nothing is covered',
  );
  assert.equal(
    without.covers.some((entry) => 'fromGoalCents' in entry),
    false,
    'and a cover carries no goal part without a goal',
  );

  const covered = planHorizon(
    { rest: { kind: 'later' }, costs: [suit, venue] },
    0,
    payments,
    cover,
  );
  assert.deepEqual(
    covered.covers.map(({ costId, coveredCents, fromGoalCents }) => [
      costId,
      coveredCents,
      fromGoalCents,
    ]),
    [
      ['suit', 30_000, 30_000],
      ['venue', 100_000, 100_000],
    ],
    'each cost is covered from the goal as projected by its due date, less what the earlier cost took',
  );
  assert.equal(covered.shortfall, null, 'so the event reads covered');

  const tight = planHorizon(
    { rest: { kind: 'later' }, costs: [suit, venue] },
    10_000,
    payments,
    { goalId: 'g1', heldCents: 20_000, contributions: [] },
  );
  assert.deepEqual(
    tight.covers.map(({ costId, coveredCents, fromGoalCents }) => [
      costId,
      coveredCents,
      fromGoalCents,
    ]),
    [
      ['suit', 30_000, 20_000],
      ['venue', 0, 0],
    ],
    'the goal pays first and the event own money tops it up; once both are used the rest is short',
  );
  assert.equal(
    tight.shortfall?.shortCents,
    100_000,
    'the event is short only by what neither holds',
  );
  assert.equal(
    tight.shortfall?.dueOn,
    mar1,
    'and names the first payment neither covers',
  );

  const goalCost = once(getGoalCostId('g1'), 50_000, jan15);
  const tie = planHorizon(
    { rest: { kind: 'later' }, costs: [suit, goalCost] },
    0,
    listHorizonPayments([suit, goalCost], end, 'conservative'),
    { goalId: 'g1', heldCents: 50_000, contributions: [] },
  );
  assert.deepEqual(
    tie.covers.map(({ costId, fromGoalCents }) => [costId, fromGoalCents]),
    [
      [getGoalCostId('g1'), 50_000],
      ['suit', 0],
    ],
    'on the same day the goal pays its own cost before any other, whatever the cost ids sort to',
  );

  const live = { archivedAt: null, endedAt: null };
  assert.equal(isGoalCovering(live, jan15), true, 'a live goal covers');
  assert.equal(
    isGoalCovering({ archivedAt: jan1, endedAt: null }, jan1 - 1),
    false,
    'an archived goal gives no cover',
  );
  assert.equal(
    isGoalCovering({ archivedAt: null, endedAt: jan15 }, jan15),
    false,
    'a goal ended on the day gives no cover',
  );
  assert.equal(
    isGoalCovering({ archivedAt: null, endedAt: jan15 }, jan1),
    true,
    'and one that ends later still covers before then',
  );

  // Paying: the goal first, then the event's own money, then Free to Spend.
  assert.deepEqual(
    settleCostPaidWithGoal(60_000, 20_000, 30_000, 'item'),
    { fromGoalCents: 20_000, fromItemCents: 30_000, fromFreeCents: 10_000 },
    'a payment takes the goal first, then the event, and Free to Spend fronts the rest',
  );
  assert.deepEqual(
    settleCostPaidWithGoal(10_000, 20_000, 30_000, 'item'),
    { fromGoalCents: 10_000, fromItemCents: 0, fromFreeCents: 0 },
    'a payment the goal covers leaves the event untouched',
  );
  assert.deepEqual(
    settleCostPaidWithGoal(60_000, 20_000, 30_000, 'outside'),
    { fromGoalCents: 0, fromItemCents: 0, fromFreeCents: 0 },
    'an outside mark takes nothing from the goal',
  );
  assert.deepEqual(
    settleCostPaidWithGoal(60_000, 0, 30_000, 'item'),
    { fromGoalCents: 0, fromItemCents: 30_000, fromFreeCents: 30_000 },
    'without a goal it settles as before',
  );

  const wedding: HorizonSealed = {
    name: 'Wedding',
    emoji: null,
    happensOn: jan15,
    happensUntil: null,
    priority: 'should',
    orderIndex: 1,
    rest: { kind: 'later' },
    note: null,
    goalId: 'goal',
    state: 'open' as const,
    stateOn: null,
    stateMoney: null,
    links: [],
    costs: [suit],
  };
  const starts: OpenMove[] = [
    {
      id: 's1',
      kind: 'start',
      date: jan1,
      refId: null,
      reversesMoveId: null,
      createdAt: 1,
      payload: { amountCents: 200_000, holding: 'money' },
    },
    {
      id: 's2',
      kind: 'start',
      date: jan1,
      refId: 'wedding',
      reversesMoveId: null,
      createdAt: 1,
      payload: { amountCents: 10_000, holding: 'bill' },
    },
    {
      id: 's3',
      kind: 'start',
      date: jan1,
      refId: 'goal',
      reversesMoveId: null,
      createdAt: 1,
      payload: { amountCents: 50_000, holding: 'goal' },
    },
  ];
  const paidEntry: CostPaidEntry = {
    moveId: 'paid_wedding_suit_1',
    costId: 'suit',
    dueOn: jan15,
    amountCents: 60_000,
    paidOn: jan15,
    fromFreeCents: 5_000,
    mark: 'item',
    purchaseId: null,
    fromGoalCents: 45_000,
    goalId: 'goal',
    isPart: false,
    closesParts: false,
  };
  const paidMove: OpenMove = {
    id: paidEntry.moveId,
    kind: 'costPaid',
    date: jan15,
    refId: 'wedding',
    reversesMoveId: null,
    createdAt: 5,
    payload: {
      costId: 'suit',
      dueOn: jan15,
      amountCents: 60_000,
      paidOn: jan15,
      fromFreeCents: 5_000,
      mark: 'item',
      purchaseId: null,
      fromGoalCents: 45_000,
      goalId: 'goal',
    },
  };
  const derive = (moves: OpenMove[]) =>
    deriveBalances({
      startDate: jan1,
      moves: [...starts, ...moves],
      records: [],
      arrivedOn: new Map(),
      kinds: { wedding: 'horizon', goal: 'goal' },
    });
  const before = derive([]);
  const after = derive([paidMove]);
  assert.equal(
    after.assignedByItem.goal,
    (before.assignedByItem.goal ?? 0) - 45_000,
    'a payment lowers the goal by the part it paid',
  );
  assert.equal(
    after.assignedByItem.wedding,
    (before.assignedByItem.wedding ?? 0) - 10_000,
    'and the event by what its own money paid',
  );
  assert.equal(
    after.freeToSpendCents,
    before.freeToSpendCents - 5_000,
    'Free to Spend falls only by what it fronted, so nothing counts twice',
  );
  assert.equal(
    after.costPaidByItem.wedding,
    60_000,
    'the whole payment is spent by the event',
  );
  const takenBack = derive([
    paidMove,
    {
      id: `unpaid_${paidEntry.moveId}`,
      kind: 'costPaid',
      date: jan15,
      refId: 'wedding',
      reversesMoveId: paidEntry.moveId,
      createdAt: 6,
      payload: paidMove.payload,
    },
  ]);
  assert.equal(
    takenBack.assignedByItem.goal,
    before.assignedByItem.goal,
    'taking the payment back gives the goal its part again',
  );
  assert.equal(
    takenBack.freeToSpendCents,
    before.freeToSpendCents,
    'and Free to Spend its own',
  );

  const closed = buildClosing(toMonthKey(jan1), null, {
    startDate: jan1,
    days: [],
    records: [],
    moves: [...starts, paidMove],
    purchases: [],
    billIds: new Set(),
  });
  const read = decodeClosing(toMonthKey(jan1), encodeClosing(closed));
  assert.deepEqual(
    [
      read.costPaid.wedding?.[0].fromGoalCents,
      read.costPaid.wedding?.[0].goalId,
    ],
    [45_000, 'goal'],
    'a closing keeps what a goal paid and which goal',
  );
  assert.equal(
    getHorizonFigures(0, 60_000, 5_000, 45_000).setAsideCents,
    10_000,
    "set aside counts only what the event's own money was given",
  );
  assert.equal(
    readHorizon({ ...wedding, goalId: undefined }).goalId,
    null,
    'an event sealed before goals could be linked reads no goal',
  );

  // Links: a goal feeds one event and an event draws from one goal.
  const events = [
    { id: 'wedding', horizon: { goalId: 'goal', state: 'open' as const } },
    { id: 'trip', horizon: { goalId: null, state: 'open' as const } },
    { id: 'old', horizon: { goalId: 'gone', state: 'finished' as const } },
  ];
  assert.equal(
    getLinkedEventId('goal', events),
    'wedding',
    'an open event reads as the goal link',
  );
  assert.equal(
    getLinkedEventId('gone', events),
    null,
    'a finished event no longer draws from its goal',
  );
  assert.equal(
    getGoalLinkBlock('goal', 'trip', events),
    'goalTaken',
    'a goal already feeding an event is refused',
  );
  assert.equal(
    getGoalLinkBlock('other', 'wedding', events),
    'eventHasGoal',
    'an event that already has a goal is refused',
  );
  assert.equal(
    getGoalLinkBlock('goal', 'wedding', events),
    null,
    'the same pair is not a conflict',
  );
  assert.equal(
    getGoalLinkBlock('other', 'trip', events),
    null,
    'two free items link',
  );
  assert.equal(
    getGoalCost({ name: 'Wedding fund', targetCents: 600_000 }, 'goal', jan15)
      .amount.lowCents,
    600_000,
    'the goal target becomes an exact cost',
  );
  assert.equal(
    getGoalCost({ name: 'Wedding fund', targetCents: 600_000 }, 'goal', jan15)
      .schedule.kind,
    'once',
    'paid once',
  );

  // The nudge: a quarter of the time between the day the date was set and the date, never under 60 days or over a year.
  const dayNum = (from: number, to: number) =>
    Math.round((to - from) / LINK_DAY_MS);
  const setOn = utc(2027, 0, 1);
  const farDate = utc(2032, 0, 1);
  assert.equal(
    dayNum(getHorizonNudgeFrom(farDate, setOn), farDate),
    365,
    'a date years away asks a year ahead',
  );
  const shortDate = utc(2027, 3, 1);
  assert.equal(
    dayNum(getHorizonNudgeFrom(shortDate, setOn), shortDate),
    60,
    'a date a few months after it was set asks at 60 days',
  );
  const midDate = utc(2028, 0, 1);
  assert.equal(
    dayNum(getHorizonNudgeFrom(midDate, setOn), midDate),
    Math.round(dayNum(setOn, midDate) * 0.25),
    'in between it is a quarter of the time',
  );
  assert.equal(
    dayNum(getHorizonNudgeFrom(utc(2027, 0, 20), setOn), utc(2027, 0, 20)),
    60,
    'a date under 60 days away asks 60 days before it',
  );
  assert.equal(
    getTargetDateSetOn(
      [
        { effectiveFrom: utc(2027, 0, 1), targetDate: midDate },
        { effectiveFrom: utc(2027, 2, 1), targetDate: midDate },
        { effectiveFrom: utc(2027, 5, 1), targetDate: farDate },
      ],
      farDate,
    ),
    utc(2027, 5, 1),
    'the day a date was set is the earliest version carrying it',
  );
  assert.equal(
    getTargetDateSetOn(
      [
        { effectiveFrom: utc(2027, 0, 1), targetDate: midDate },
        { effectiveFrom: utc(2027, 2, 1), targetDate: midDate },
      ],
      midDate,
    ),
    utc(2027, 0, 1),
    'a later edit that keeps the date does not reset it',
  );
  assert.equal(
    getTargetDateSetOn(
      [{ effectiveFrom: utc(2027, 0, 1), targetDate: midDate }],
      farDate,
    ),
    null,
    'a date no version carries has no day',
  );
  const asks = (today: number, extra = {}) =>
    shouldNudgeHorizon({
      targetDate: midDate,
      setOn,
      today,
      isLinked: false,
      dismissedDate: undefined,
      ...extra,
    });
  const from = getHorizonNudgeFrom(midDate, setOn);
  assert.equal(
    asks(from - LINK_DAY_MS),
    false,
    'it stays quiet the day before it starts',
  );
  assert.equal(asks(from), true, 'it asks from its day');
  assert.equal(asks(midDate), true, 'and keeps asking through the date');
  assert.equal(
    asks(midDate + LINK_DAY_MS),
    false,
    'a date that has passed is not asked about',
  );
  assert.equal(
    asks(from, { isLinked: true }),
    false,
    'a goal an event draws from is not asked',
  );
  assert.equal(
    asks(from, { targetDate: null }),
    false,
    'an undated goal is not asked',
  );
  assert.equal(
    asks(from, { dismissedDate: midDate }),
    false,
    'Do not ask again keeps it quiet for that date',
  );
  assert.equal(
    asks(from, { dismissedDate: farDate }),
    true,
    'and a changed date brings it back',
  );
  assert.equal(
    getGoalCover(
      'g1',
      [
        {
          from: 0,
          until: null,
          payload: {
            name: 'Fund',
            emoji: null,
            priority: 'should',
            orderIndex: 1,
            targetCents: 100_000,
            targetDate: null,
            funding: {
              cadence: { kind: 'none' },
              amount: { kind: 'exact', cents: 10_000 },
            } as unknown as GoalSealed['funding'],
            state: 'active',
            groupId: null,
          },
        },
      ],
      12_000,
      [],
    ).contributions.length,
    0,
    'a goal that is not being saved for puts nothing in ahead, so only its balance now covers',
  );
}

console.log('runway engine: ok');
