import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { getBillSince } from '@apps/runway/utils/billFill';
import { LOOKAHEAD_MONTHS } from '@apps/runway/constants';
import { addUtcMonths } from '@apps/runway/engine/dates';
import {
  getStanceCushion,
  lookaheadSteps,
  runNow,
  type Lookahead,
  type LookaheadCarry,
} from '@apps/runway/engine/lookahead';
import {
  NO_PROGRESS,
  type BillProgressInput,
} from '@apps/runway/engine/progress';
import { selectSelfPayingBills } from '@apps/runway/store/selectors/autoPaySelectors';
import {
  selectBillCover,
  selectFreeToSpend,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import { hashText } from '@apps/runway/engine/fingerprint';
import { getDayPairingMap } from '@apps/runway/engine/comingDays';
import { getEffectiveRest } from '@apps/runway/engine/horizonGoal';
import {
  computeDraftView,
  selectDraft,
  selectLinkedDeposit,
  getEventGoalCover,
  selectBillPayments,
  selectBillProgress,
  selectBills,
  selectComingDays,
  selectDraftHeldByItem,
  selectRefillWaitingIds,
  selectAllHorizonItems,
  selectSettledKey,
  selectStance,
  type DraftView,
} from '@apps/runway/store/selectors/runwaySelectors';

type Slice = RootState['runway'];

const selectOn = (_state: RootState, on: number) => on;
const selectItems = (state: RootState) => state.runway.items;
const selectVersions = (state: RootState) => state.runway.versions;
const selectOpenDays = (state: RootState) => state.runway.days;
const selectStartDate = (state: RootState) =>
  state.runway.plan?.startDate ?? null;

/** Each item's progress with what the walked days of a lookahead gave it added. */
const withCarry = (
  progress: Record<string, BillProgressInput>,
  carry: LookaheadCarry,
) =>
  [...Object.keys(carry.funded), ...Object.keys(carry.paid)].reduce(
    (acc, id) => {
      const own = progress[id] ?? NO_PROGRESS;
      return {
        ...acc,
        [id]: {
          ...own,
          isOneStep: true,
          funded: [...own.funded, ...(carry.funded[id] ?? [])],
          costPaid: [...(own.costPaid ?? []), ...(carry.paid[id] ?? [])],
        },
      };
    },
    progress,
  );

const withAdded = (
  held: Record<string, number>,
  added: Record<string, number>,
) =>
  Object.keys(added).reduce(
    (acc, id) => ({ ...acc, [id]: (acc[id] ?? 0) + added[id] }),
    held,
  );

interface LookaheadPlanInputs {
  items: Slice['items'];
  versions: Slice['versions'];
  openDays: Slice['days'];
}

interface WalkedDay {
  view: DraftView;
  /** The same pay under other day changes, on the money the walk left it. */
  redraft: (openDays: RootState['runway']['days']) => DraftView | null;
}

const walkedDays = new WeakMap<Lookahead, Record<string, WalkedDay>>();

/** A coming pay's draft as the walk behind the warnings drafted it, after the pays before it; `draftAlone` for today's and late pays, or before the walk is ready. */
export function getComingView<Alone extends DraftView | null>(
  lookahead: Lookahead | null | undefined,
  day: { dayKey: string; on: number },
  today: number,
  draftAlone: () => Alone,
  openDays?: RootState['runway']['days'],
): DraftView | Alone {
  const walked =
    lookahead && day.on > today
      ? walkedDays.get(lookahead)?.[day.dayKey]
      : undefined;
  if (!walked) return draftAlone();
  return openDays ? (walked.redraft(openDays) ?? draftAlone()) : walked.view;
}

const printed = new WeakMap<DraftView, DraftView>();

// The walk drafts without a fingerprint, and a confirm records one.
const withFingerprint = (view: DraftView): DraftView => {
  const known = printed.get(view);
  if (known) return known;
  const result = {
    ...view,
    fingerprint: hashText(
      JSON.stringify([view.overrideFingerprint, view.draft]),
    ),
  };
  printed.set(view, result);
  return result;
};

/** Whether a pay is drafted by the walk: a coming one whose money isn't found. */
export const selectIsDraftWalked = (
  state: RootState,
  dayKey: string,
  today: number,
) =>
  selectComingDays(state, today).some(
    (day) => day.dayKey === dayKey && day.on > today,
  ) && selectLinkedDeposit(state, dayKey) === null;

/** The draft of a pay not yet confirmed, the one every screen shows and saves. A pay whose money is found is drafted on what is held now. */
export function selectComingDraft(
  state: RootState,
  dayKey: string,
  today: number,
  {
    lookahead,
    openDays,
  }: {
    lookahead?: Lookahead | null;
    openDays?: RootState['runway']['days'];
  } = {},
): DraftView | null {
  const draftAlone = () =>
    selectDraft(
      openDays
        ? { ...state, runway: { ...state.runway, days: openDays } }
        : state,
      dayKey,
      today,
    );
  if (!selectIsDraftWalked(state, dayKey, today)) return draftAlone();
  const walked = getComingView(
    lookahead === undefined ? selectLookahead(state, today) : lookahead,
    { dayKey, on: Infinity },
    today,
    () => null,
    openDays,
  );
  return walked ? withFingerprint(walked) : draftAlone();
}

const hasTicks = (openDays: RootState['runway']['days'], dayKey: string) => {
  const open = openDays.find((entry) => entry.id === dayKey);
  return (
    open !== undefined &&
    (open.doneLineIds.length > 0 ||
      open.handUndoneLineIds.length > 0 ||
      Object.keys(open.moveNotes).length > 0)
  );
};

/** How far the plan holds on the plan as given: each coming income day drafted after the ones before it. */
export function* computeLookaheadSteps(
  plan: LookaheadPlanInputs,
  inputs: {
    stance: ReturnType<typeof selectStance>;
    today: number;
    heldByItem: Record<string, number>;
    /** The envelopes waiting to fall below their start-again level (`selectRefillWaitingIds`). */
    waitingIds: ReadonlySet<string>;
    settledKey: string;
    billProgress: Record<string, BillProgressInput>;
    startDate: number | null;
    /** Where the ledger read since the closing starts; a payment due before it that was not marked paid is not reported late. */
    recentFrom: number | null;
    comingDays: ReturnType<typeof selectComingDays>;
    bills: ReturnType<typeof selectBills>;
    payments: ReturnType<typeof selectBillPayments>;
    /** The Horizon items in the plan; their payments are read against what each holds. */
    horizonItems?: ReturnType<typeof selectAllHorizonItems>;
    /** Free to Spend now; a payment fronted by it is checked against it. */
    freeToSpendCents?: number | null;
    /** What Free to Spend covers of the bills its pays won't carry in time. */
    billCover?: ReturnType<typeof selectBillCover> | null;
    /** The bills that pay themselves; none when the caller has none. */
    selfPaying?: ReturnType<typeof selectSelfPayingBills>;
  },
): Generator<void, Lookahead> {
  const { items, versions, openDays } = plan;
  const { stance, today, heldByItem, settledKey, billProgress } = inputs;
  const walked: Record<string, WalkedDay> = {};
  const result = yield* lookaheadSteps({
    today,
    horizon: addUtcMonths(today, LOOKAHEAD_MONTHS),
    days: inputs.comingDays,
    bills: inputs.bills.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
      isUndated: version.payload.timing.schedule.anchor === null,
      isPick: version.payload.fundedBy.kind === 'pay',
      ...inputs.selfPaying?.[item.id],
      since: getBillSince(item.createdAt, inputs.startDate, inputs.recentFrom),
    })),
    payments: inputs.payments,
    stance,
    freeToSpendCents: inputs.freeToSpendCents ?? null,
    billCover: inputs.billCover ?? null,
    horizonItems: (inputs.horizonItems ?? []).map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
      rest: getEffectiveRest(version.payload),
      costs: version.payload.costs,
      state: version.payload.state,
      heldCents: heldByItem[item.id] ?? 0,
      goalCover: getEventGoalCover(
        version.payload,
        items,
        versions,
        today,
        inputs.comingDays,
        heldByItem,
        stance,
        getDayPairingMap(openDays),
      ),
      paid: billProgress[item.id]?.costPaid ?? [],
    })),
    draftOf: (day, carry) => {
      const draftWith = (source: typeof openDays) =>
        computeDraftView(
          items,
          versions,
          stance,
          source,
          day.dayKey,
          today,
          withAdded(heldByItem, carry.added),
          inputs.waitingIds,
          settledKey,
          withCarry(billProgress, carry),
          {
            coming: inputs.comingDays,
            isCached: false,
            carriesEarlier: true,
          },
        );
      const view = draftWith(openDays);
      if (!view) return null;
      // A pay already ticked in part stays on what it was ticked against.
      if (!hasTicks(openDays, day.dayKey)) {
        walked[day.dayKey] = { view, redraft: draftWith };
      }
      return { draft: view.draft, names: view.items };
    },
  });
  walkedDays.set(result, walked);
  return result;
}

export const computeLookahead = (
  ...args: Parameters<typeof computeLookaheadSteps>
): Lookahead => runNow(computeLookaheadSteps(...args));

/** What `selectLookahead` walks, for a caller that walks it in slices. */
export const selectLookaheadArgs = createSelector(
  [
    selectItems,
    selectVersions,
    selectOpenDays,
    selectStance,
    selectOn,
    selectDraftHeldByItem,
    selectRefillWaitingIds,
    selectSettledKey,
    selectBillProgress,
    selectStartDate,
    selectRecentFrom,
    selectComingDays,
    selectBills,
    selectBillPayments,
    selectAllHorizonItems,
    selectFreeToSpend,
    selectBillCover,
    selectSelfPayingBills,
    (_state: RootState, _today?: number, extraHeld?: Record<string, number>) =>
      extraHeld,
  ],
  (
    items,
    versions,
    openDays,
    stance,
    today,
    heldByItem,
    waitingIds,
    settledKey,
    billProgress,
    startDate,
    recentFrom,
    comingDays,
    bills,
    payments,
    horizonItems,
    freeToSpendCents,
    billCover,
    selfPaying,
    extraHeld,
  ): Parameters<typeof computeLookaheadSteps> => [
    { items, versions, openDays },
    {
      stance,
      today,
      heldByItem: extraHeld ? { ...heldByItem, ...extraHeld } : heldByItem,
      waitingIds,
      settledKey,
      billProgress,
      startDate,
      recentFrom,
      comingDays,
      bills,
      payments,
      horizonItems,
      freeToSpendCents,
      billCover,
      selfPaying,
    },
  ],
);

/** The lookahead of the plan as it stands. */
export const selectLookahead = createSelector([selectLookaheadArgs], (args) =>
  computeLookahead(...args),
);

/** What the plan's stance holds back over the next weeks, or null when it holds nothing back. */
export const selectStanceCushion = createSelector(
  [selectStance, selectOn, selectComingDays, selectBillPayments],
  (stance, today, days, payments) =>
    getStanceCushion(stance, today, days, payments),
);

/** Whether any pay or bill in play is a range, so a figure built from them says which end it plans at. */
export const selectRangeSides = createSelector(
  [selectComingDays, selectBillPayments],
  (days, payments) => ({
    income: days.some((day) => day.amount.lowCents !== day.amount.highCents),
    expense: Object.values(payments).some((list) =>
      list.some((payment) => payment.ranged !== null),
    ),
  }),
);
